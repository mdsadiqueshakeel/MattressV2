use axum::{
    extract::{Multipart, Path, Query, State},
    http::StatusCode,
    Json,
};
use sqlx::{Postgres, QueryBuilder};
use uuid::Uuid;

use crate::{
    error::AppError,
    models::{
        fabric::{
            CreateFabricColorRequest, CreateFabricRequest, Fabric, FabricColor, FabricDetail,
            FabricImage, FabricListQuery, UpdateFabricColorRequest, UpdateFabricRequest,
        },
        product::UploadImageQuery,
        user::MessageResponse,
    },
    services::media::{read_multipart_image, MediaFolder},
    state::AppState,
    utils::{
        order_status::normalize_hex_color,
        pagination::{PaginatedResponse, PaginationParams},
    },
};

const MAX_FABRIC_IMAGES: i64 = 4;

fn validate_currency(raw: Option<String>) -> Result<String, AppError> {
    let cur = raw
        .unwrap_or_else(|| "INR".to_string())
        .trim()
        .to_ascii_uppercase();
    if cur.len() != 3 || !cur.chars().all(|c| c.is_ascii_alphabetic()) {
        return Err(AppError::BadRequest(
            "currency must be a 3-letter ISO code (e.g. INR)".to_string(),
        ));
    }
    Ok(cur)
}

/// GET /api/v1/admin/fabrics
pub async fn list_fabrics(
    State(state): State<AppState>,
    Query(query): Query<FabricListQuery>,
) -> Result<Json<PaginatedResponse<FabricDetail>>, AppError> {
    let (page, per_page, offset) = (PaginationParams {
        page: query.page,
        per_page: query.per_page,
    })
    .normalized();

    let include_deleted = query.include_deleted.unwrap_or(false);
    let search = query
        .search
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| format!("%{s}%"));

    let mut count_qb: QueryBuilder<Postgres> =
        QueryBuilder::new("SELECT COUNT(*) FROM fabrics WHERE 1=1");
    if !include_deleted {
        count_qb.push(" AND is_deleted = FALSE");
    }
    if let Some(is_active) = query.is_active {
        count_qb.push(" AND is_active = ").push_bind(is_active);
    }
    if let Some(ref s) = search {
        count_qb
            .push(" AND (name ILIKE ")
            .push_bind(s)
            .push(" OR COALESCE(brand, '') ILIKE ")
            .push_bind(s)
            .push(")");
    }
    let mut qb: QueryBuilder<Postgres> = QueryBuilder::new(
        r#"
        SELECT
            id, name, brand, description, price_per_meter_minor,
            roll_width_ft::float8 AS roll_width_ft,
            currency, is_active, is_deleted, created_at, updated_at
        FROM fabrics
        WHERE 1=1
        "#,
    );
    if !include_deleted {
        qb.push(" AND is_deleted = FALSE");
    }
    if let Some(is_active) = query.is_active {
        qb.push(" AND is_active = ").push_bind(is_active);
    }
    if let Some(ref s) = search {
        qb.push(" AND (name ILIKE ")
            .push_bind(s)
            .push(" OR COALESCE(brand, '') ILIKE ")
            .push_bind(s)
            .push(")");
    }
    qb.push(" ORDER BY created_at DESC LIMIT ")
        .push_bind(per_page)
        .push(" OFFSET ")
        .push_bind(offset);

    let (total, fabrics) = tokio::try_join!(
        count_qb.build_query_scalar::<i64>().fetch_one(&state.db),
        qb.build_query_as::<Fabric>().fetch_all(&state.db),
    )?;
    let ids: Vec<Uuid> = fabrics.iter().map(|f| f.id).collect();
    let (images, colors) = if ids.is_empty() {
        (Vec::new(), Vec::new())
    } else {
        tokio::try_join!(
            sqlx::query_as::<_, FabricImage>(
                r#"
                SELECT id, fabric_id, image_url, is_primary, display_order,
                       width, height, size_bytes, created_at
                FROM fabric_images
                WHERE fabric_id = ANY($1)
                ORDER BY is_primary DESC, display_order ASC, created_at ASC
                "#,
            )
            .bind(&ids)
            .fetch_all(&state.db),
            sqlx::query_as::<_, FabricColor>(
                r#"
                SELECT id, fabric_id, color_name, hex_color, texture_image_url,
                       display_order, created_at, updated_at
                FROM fabric_colors
                WHERE fabric_id = ANY($1)
                ORDER BY display_order ASC, created_at ASC
                "#,
            )
            .bind(&ids)
            .fetch_all(&state.db),
        )?
    };

    let items = fabrics
        .into_iter()
        .map(|fabric| {
            let fid = fabric.id;
            FabricDetail {
                fabric,
                images: images
                    .iter()
                    .filter(|i| i.fabric_id == fid)
                    .cloned()
                    .collect(),
                colors: colors
                    .iter()
                    .filter(|c| c.fabric_id == fid)
                    .cloned()
                    .collect(),
            }
        })
        .collect();

    Ok(Json(PaginatedResponse::new(items, page, per_page, total)))
}

/// POST /api/v1/admin/fabrics
pub async fn create_fabric(
    State(state): State<AppState>,
    Json(payload): Json<CreateFabricRequest>,
) -> Result<(StatusCode, Json<FabricDetail>), AppError> {
    let name = payload.name.trim().to_string();
    if name.chars().count() < 2 || name.chars().count() > 200 {
        return Err(AppError::BadRequest(
            "name must be between 2 and 200 characters".to_string(),
        ));
    }
    if payload.price_per_meter_minor < 0 {
        return Err(AppError::BadRequest(
            "price_per_meter_minor cannot be negative".to_string(),
        ));
    }
    if !payload.roll_width_ft.is_finite() || payload.roll_width_ft <= 0.0 {
        return Err(AppError::BadRequest(
            "roll_width_ft must be greater than 0".to_string(),
        ));
    }
    let currency = validate_currency(payload.currency)?;

    let fabric = sqlx::query_as::<_, Fabric>(
        r#"
        INSERT INTO fabrics (
            id, name, brand, description, price_per_meter_minor,
            roll_width_ft, currency, is_active
        )
        VALUES ($1, $2, $3, $4, $5, $6::float8::numeric, $7, $8)
        RETURNING
            id, name, brand, description, price_per_meter_minor,
            roll_width_ft::float8 AS roll_width_ft,
            currency, is_active, is_deleted, created_at, updated_at
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(&name)
    .bind(
        payload
            .brand
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty()),
    )
    .bind(
        payload
            .description
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty()),
    )
    .bind(payload.price_per_meter_minor)
    .bind(payload.roll_width_ft)
    .bind(&currency)
    .bind(payload.is_active.unwrap_or(true))
    .fetch_one(&state.db)
    .await?;

    Ok((
        StatusCode::CREATED,
        Json(FabricDetail {
            fabric,
            images: Vec::new(),
            colors: Vec::new(),
        }),
    ))
}

/// GET /api/v1/admin/fabrics/{id}
pub async fn get_fabric(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<FabricDetail>, AppError> {
    let fabric = fetch_fabric_by_id(&state, id, true).await?;
    Ok(Json(hydrate_fabric(&state, fabric).await?))
}

/// PATCH /api/v1/admin/fabrics/{id}
pub async fn update_fabric(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateFabricRequest>,
) -> Result<Json<FabricDetail>, AppError> {
    let existing = fetch_fabric_by_id(&state, id, false).await?;

    let name = match payload.name {
        Some(raw) => {
            let trimmed = raw.trim().to_string();
            if trimmed.chars().count() < 2 || trimmed.chars().count() > 200 {
                return Err(AppError::BadRequest(
                    "name must be between 2 and 200 characters".to_string(),
                ));
            }
            trimmed
        }
        None => existing.name,
    };
    let brand = match payload.brand {
        Some(raw) => {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                None
            } else {
                Some(trimmed.to_string())
            }
        }
        None => existing.brand,
    };
    let description = match payload.description {
        Some(raw) => {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                None
            } else {
                Some(trimmed.to_string())
            }
        }
        None => existing.description,
    };
    let price_per_meter_minor = payload
        .price_per_meter_minor
        .unwrap_or(existing.price_per_meter_minor);
    if price_per_meter_minor < 0 {
        return Err(AppError::BadRequest(
            "price_per_meter_minor cannot be negative".to_string(),
        ));
    }
    let roll_width_ft = payload.roll_width_ft.unwrap_or(existing.roll_width_ft);
    if !roll_width_ft.is_finite() || roll_width_ft <= 0.0 {
        return Err(AppError::BadRequest(
            "roll_width_ft must be greater than 0".to_string(),
        ));
    }
    let currency = match payload.currency {
        Some(c) => validate_currency(Some(c))?,
        None => existing.currency,
    };

    let fabric = sqlx::query_as::<_, Fabric>(
        r#"
        UPDATE fabrics
        SET
            name = $1,
            brand = $2,
            description = $3,
            price_per_meter_minor = $4,
            roll_width_ft = $5::float8::numeric,
            currency = $6,
            is_active = $7,
            updated_at = NOW()
        WHERE id = $8 AND is_deleted = FALSE
        RETURNING
            id, name, brand, description, price_per_meter_minor,
            roll_width_ft::float8 AS roll_width_ft,
            currency, is_active, is_deleted, created_at, updated_at
        "#,
    )
    .bind(&name)
    .bind(&brand)
    .bind(&description)
    .bind(price_per_meter_minor)
    .bind(roll_width_ft)
    .bind(&currency)
    .bind(payload.is_active.unwrap_or(existing.is_active))
    .bind(id)
    .fetch_one(&state.db)
    .await?;

    Ok(Json(hydrate_fabric(&state, fabric).await?))
}

/// DELETE /api/v1/admin/fabrics/{id}
pub async fn delete_fabric(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<MessageResponse>, AppError> {
    let updated = sqlx::query(
        r#"
        UPDATE fabrics
        SET is_deleted = TRUE, is_active = FALSE, updated_at = NOW()
        WHERE id = $1 AND is_deleted = FALSE
        "#,
    )
    .bind(id)
    .execute(&state.db)
    .await?;

    if updated.rows_affected() == 0 {
        return Err(AppError::NotFound("Fabric not found".to_string()));
    }

    Ok(Json(MessageResponse {
        message: "Fabric deleted (soft-deleted) successfully.".to_string(),
    }))
}

/// POST /api/v1/admin/fabrics/{id}/images
/// General fabric images (max 4, separate from per-color textures).
pub async fn upload_fabric_image(
    State(state): State<AppState>,
    Path(fabric_id): Path<Uuid>,
    Query(query): Query<UploadImageQuery>,
    mut multipart: Multipart,
) -> Result<(StatusCode, Json<FabricImage>), AppError> {
    let exists: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM fabrics WHERE id = $1 AND is_deleted = FALSE")
            .bind(fabric_id)
            .fetch_optional(&state.db)
            .await?;
    if exists.is_none() {
        return Err(AppError::NotFound("Fabric not found".to_string()));
    }

    let raw_bytes = read_multipart_image(
        &mut multipart,
        &["image", "file"],
        state.media.config().max_upload_bytes,
    )
    .await?;

    if query.replace_image_id.is_none() {
        let count: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM fabric_images WHERE fabric_id = $1")
                .bind(fabric_id)
                .fetch_one(&state.db)
                .await?;
        if count >= MAX_FABRIC_IMAGES {
            return Err(AppError::BadRequest(format!(
                "Maximum {MAX_FABRIC_IMAGES} general images allowed per fabric (1 primary + 3 additional)"
            )));
        }
    }

    let stored = state
        .media
        .process_and_store(MediaFolder::Fabrics, raw_bytes)
        .await?;

    match persist_fabric_image(&state, fabric_id, &query, &stored).await {
        Ok((img, old_url)) => {
            if let Some(url) = old_url {
                state.media.delete_url(&url).await;
            }
            Ok((StatusCode::CREATED, Json(img)))
        }
        Err(err) => {
            state.media.delete_url(&stored.url).await;
            Err(err)
        }
    }
}

async fn persist_fabric_image(
    state: &AppState,
    fabric_id: Uuid,
    query: &UploadImageQuery,
    stored: &crate::services::media::StoredImage,
) -> Result<(FabricImage, Option<String>), AppError> {
    let mut tx = state.db.begin().await?;
    let locked: Option<Uuid> = sqlx::query_scalar(
        "SELECT id FROM fabrics WHERE id = $1 AND is_deleted = FALSE FOR UPDATE",
    )
    .bind(fabric_id)
    .fetch_optional(&mut *tx)
    .await?;
    if locked.is_none() {
        tx.rollback().await.ok();
        return Err(AppError::NotFound("Fabric not found".to_string()));
    }

    if let Some(replace_id) = query.replace_image_id {
        let old_url: Option<String> = sqlx::query_scalar(
            "SELECT image_url FROM fabric_images WHERE id = $1 AND fabric_id = $2",
        )
        .bind(replace_id)
        .bind(fabric_id)
        .fetch_optional(&mut *tx)
        .await?;
        let Some(old_url) = old_url else {
            tx.rollback().await.ok();
            return Err(AppError::NotFound(
                "Fabric image to replace not found".to_string(),
            ));
        };

        let img = sqlx::query_as::<_, FabricImage>(
            r#"
            UPDATE fabric_images
            SET image_url = $1, width = $2, height = $3, size_bytes = $4
            WHERE id = $5 AND fabric_id = $6
            RETURNING id, fabric_id, image_url, is_primary, display_order,
                      width, height, size_bytes, created_at
            "#,
        )
        .bind(&stored.url)
        .bind(stored.width as i32)
        .bind(stored.height as i32)
        .bind(stored.size_bytes as i64)
        .bind(replace_id)
        .bind(fabric_id)
        .fetch_one(&mut *tx)
        .await?;

        tx.commit().await?;
        return Ok((img, Some(old_url)));
    }

    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM fabric_images WHERE fabric_id = $1")
        .bind(fabric_id)
        .fetch_one(&mut *tx)
        .await?;
    if count >= MAX_FABRIC_IMAGES {
        tx.rollback().await.ok();
        return Err(AppError::BadRequest(format!(
            "Maximum {MAX_FABRIC_IMAGES} general images allowed per fabric (1 primary + 3 additional)"
        )));
    }

    let make_primary = count == 0 || query.is_primary.unwrap_or(false);
    if make_primary {
        sqlx::query("UPDATE fabric_images SET is_primary = FALSE WHERE fabric_id = $1 AND is_primary = TRUE")
            .bind(fabric_id)
            .execute(&mut *tx)
            .await?;
    }

    let display_order = query.display_order.unwrap_or(count as i32).max(0);
    let img = sqlx::query_as::<_, FabricImage>(
        r#"
        INSERT INTO fabric_images (
            id, fabric_id, image_url, is_primary, display_order,
            width, height, size_bytes
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id, fabric_id, image_url, is_primary, display_order,
                  width, height, size_bytes, created_at
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(fabric_id)
    .bind(&stored.url)
    .bind(make_primary)
    .bind(display_order)
    .bind(stored.width as i32)
    .bind(stored.height as i32)
    .bind(stored.size_bytes as i64)
    .fetch_one(&mut *tx)
    .await?;

    tx.commit().await?;
    Ok((img, None))
}

/// DELETE /api/v1/admin/fabrics/{id}/images/{image_id}
pub async fn delete_fabric_image(
    State(state): State<AppState>,
    Path((fabric_id, image_id)): Path<(Uuid, Uuid)>,
) -> Result<Json<MessageResponse>, AppError> {
    let mut tx = state.db.begin().await?;

    let deleted: Option<(String, bool)> = sqlx::query_as(
        "DELETE FROM fabric_images WHERE id = $1 AND fabric_id = $2 RETURNING image_url, is_primary",
    )
    .bind(image_id)
    .bind(fabric_id)
    .fetch_optional(&mut *tx)
    .await?;

    let Some((deleted_url, was_primary)) = deleted else {
        tx.rollback().await.ok();
        return Err(AppError::NotFound("Fabric image not found".to_string()));
    };

    if was_primary {
        sqlx::query(
            r#"
            UPDATE fabric_images
            SET is_primary = TRUE
            WHERE id = (
                SELECT id FROM fabric_images
                WHERE fabric_id = $1
                ORDER BY display_order ASC, created_at ASC
                LIMIT 1
            )
            "#,
        )
        .bind(fabric_id)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    state.media.delete_url(&deleted_url).await;

    Ok(Json(MessageResponse {
        message: "Fabric image deleted successfully.".to_string(),
    }))
}

/// POST /api/v1/admin/fabrics/{id}/colors
pub async fn create_fabric_color(
    State(state): State<AppState>,
    Path(fabric_id): Path<Uuid>,
    Json(payload): Json<CreateFabricColorRequest>,
) -> Result<(StatusCode, Json<FabricColor>), AppError> {
    let exists: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM fabrics WHERE id = $1 AND is_deleted = FALSE")
            .bind(fabric_id)
            .fetch_optional(&state.db)
            .await?;
    if exists.is_none() {
        return Err(AppError::NotFound("Fabric not found".to_string()));
    }

    let color_name = payload.color_name.trim().to_string();
    if color_name.is_empty() || color_name.chars().count() > 100 {
        return Err(AppError::BadRequest(
            "color_name must be between 1 and 100 characters".to_string(),
        ));
    }
    let hex_color = normalize_hex_color(&payload.hex_color)?;
    let display_order = payload.display_order.unwrap_or(0).max(0);

    let color = sqlx::query_as::<_, FabricColor>(
        r#"
        INSERT INTO fabric_colors (id, fabric_id, color_name, hex_color, display_order)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id, fabric_id, color_name, hex_color, texture_image_url,
                  display_order, created_at, updated_at
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(fabric_id)
    .bind(&color_name)
    .bind(&hex_color)
    .bind(display_order)
    .fetch_one(&state.db)
    .await?;

    Ok((StatusCode::CREATED, Json(color)))
}

/// PATCH /api/v1/admin/fabrics/{id}/colors/{color_id}
pub async fn update_fabric_color(
    State(state): State<AppState>,
    Path((fabric_id, color_id)): Path<(Uuid, Uuid)>,
    Json(payload): Json<UpdateFabricColorRequest>,
) -> Result<Json<FabricColor>, AppError> {
    let color_name = match payload.color_name {
        Some(raw) => {
            let trimmed = raw.trim().to_string();
            if trimmed.is_empty() || trimmed.chars().count() > 100 {
                return Err(AppError::BadRequest(
                    "color_name must be between 1 and 100 characters".to_string(),
                ));
            }
            Some(trimmed)
        }
        None => None,
    };
    let hex_color = match payload.hex_color {
        Some(raw) => Some(normalize_hex_color(&raw)?),
        None => None,
    };
    if let Some(order) = payload.display_order {
        if order < 0 {
            return Err(AppError::BadRequest(
                "display_order cannot be negative".to_string(),
            ));
        }
    }

    let color = sqlx::query_as::<_, FabricColor>(
        r#"
        UPDATE fabric_colors
        SET
            color_name = COALESCE($1, color_name),
            hex_color = COALESCE($2, hex_color),
            display_order = COALESCE($3, display_order),
            updated_at = NOW()
        WHERE id = $4 AND fabric_id = $5
        RETURNING id, fabric_id, color_name, hex_color, texture_image_url,
                  display_order, created_at, updated_at
        "#,
    )
    .bind(&color_name)
    .bind(&hex_color)
    .bind(payload.display_order)
    .bind(color_id)
    .bind(fabric_id)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::NotFound("Fabric color not found".to_string()))?;

    Ok(Json(color))
}

/// DELETE /api/v1/admin/fabrics/{id}/colors/{color_id}
pub async fn delete_fabric_color(
    State(state): State<AppState>,
    Path((fabric_id, color_id)): Path<(Uuid, Uuid)>,
) -> Result<Json<MessageResponse>, AppError> {
    let old_texture: Option<Option<String>> = sqlx::query_scalar(
        "DELETE FROM fabric_colors WHERE id = $1 AND fabric_id = $2 RETURNING texture_image_url",
    )
    .bind(color_id)
    .bind(fabric_id)
    .fetch_optional(&state.db)
    .await?;

    let Some(old_texture) = old_texture else {
        return Err(AppError::NotFound("Fabric color not found".to_string()));
    };

    if let Some(url) = old_texture {
        state.media.delete_url(&url).await;
    }

    Ok(Json(MessageResponse {
        message: "Fabric color deleted successfully.".to_string(),
    }))
}

/// POST /api/v1/admin/fabrics/{id}/colors/{color_id}/texture
pub async fn upload_fabric_color_texture(
    State(state): State<AppState>,
    Path((fabric_id, color_id)): Path<(Uuid, Uuid)>,
    mut multipart: Multipart,
) -> Result<Json<FabricColor>, AppError> {
    let old_texture: Option<Option<String>> = sqlx::query_scalar(
        "SELECT texture_image_url FROM fabric_colors WHERE id = $1 AND fabric_id = $2",
    )
    .bind(color_id)
    .bind(fabric_id)
    .fetch_optional(&state.db)
    .await?;

    let Some(old_texture) = old_texture else {
        return Err(AppError::NotFound("Fabric color not found".to_string()));
    };

    let raw_bytes = read_multipart_image(
        &mut multipart,
        &["texture", "image", "file"],
        state.media.config().max_upload_bytes,
    )
    .await?;

    let stored = state
        .media
        .process_and_store(MediaFolder::FabricColors, raw_bytes)
        .await?;

    let res = sqlx::query_as::<_, FabricColor>(
        r#"
        UPDATE fabric_colors
        SET texture_image_url = $1, updated_at = NOW()
        WHERE id = $2 AND fabric_id = $3
        RETURNING id, fabric_id, color_name, hex_color, texture_image_url,
                  display_order, created_at, updated_at
        "#,
    )
    .bind(&stored.url)
    .bind(color_id)
    .bind(fabric_id)
    .fetch_one(&state.db)
    .await;

    match res {
        Ok(color) => {
            if let Some(old_url) = old_texture {
                state.media.delete_url(&old_url).await;
            }
            Ok(Json(color))
        }
        Err(err) => {
            state.media.delete_url(&stored.url).await;
            Err(AppError::Database(err))
        }
    }
}

async fn fetch_fabric_by_id(
    state: &AppState,
    id: Uuid,
    include_deleted: bool,
) -> Result<Fabric, AppError> {
    let sql = if include_deleted {
        r#"
        SELECT id, name, brand, description, price_per_meter_minor,
               roll_width_ft::float8 AS roll_width_ft,
               currency, is_active, is_deleted, created_at, updated_at
        FROM fabrics WHERE id = $1
        "#
    } else {
        r#"
        SELECT id, name, brand, description, price_per_meter_minor,
               roll_width_ft::float8 AS roll_width_ft,
               currency, is_active, is_deleted, created_at, updated_at
        FROM fabrics WHERE id = $1 AND is_deleted = FALSE
        "#
    };

    sqlx::query_as::<_, Fabric>(sql)
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound("Fabric not found".to_string()))
}

async fn hydrate_fabric(state: &AppState, fabric: Fabric) -> Result<FabricDetail, AppError> {
    let fid = fabric.id;
    let images = sqlx::query_as::<_, FabricImage>(
        r#"
        SELECT id, fabric_id, image_url, is_primary, display_order,
               width, height, size_bytes, created_at
        FROM fabric_images
        WHERE fabric_id = $1
        ORDER BY is_primary DESC, display_order ASC, created_at ASC
        "#,
    )
    .bind(fid)
    .fetch_all(&state.db)
    .await?;

    let colors = sqlx::query_as::<_, FabricColor>(
        r#"
        SELECT id, fabric_id, color_name, hex_color, texture_image_url,
               display_order, created_at, updated_at
        FROM fabric_colors
        WHERE fabric_id = $1
        ORDER BY display_order ASC, created_at ASC
        "#,
    )
    .bind(fid)
    .fetch_all(&state.db)
    .await?;

    Ok(FabricDetail {
        fabric,
        images,
        colors,
    })
}
