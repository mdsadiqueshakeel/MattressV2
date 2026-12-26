use std::collections::HashSet;

use axum::{
    extract::{Multipart, Path, Query, State},
    http::StatusCode,
    Json,
};
use sqlx::{Postgres, QueryBuilder, Transaction};
use uuid::Uuid;

use crate::{
    error::AppError,
    models::{
        foam::{
            CreateFoamRequest, DensityPriceInput, DensityRangeInput, FoamDensityPrice,
            FoamDensityRange, FoamDetail, FoamImage, FoamListQuery, FoamMaterial,
            FoamThicknessPrice, ThicknessPriceInput, UpdateFoamRequest,
        },
        product::UploadImageQuery,
        user::MessageResponse,
    },
    services::media::{read_multipart_image, MediaFolder},
    state::AppState,
    utils::{
        order_status::validate_non_overlapping_ranges,
        pagination::{PaginatedResponse, PaginationParams},
    },
};

const MAX_FOAM_IMAGES: i64 = 4;

fn validate_pricing_strategy(raw: &str) -> Result<String, AppError> {
    let s = raw.trim().to_ascii_lowercase();
    if matches!(
        s.as_str(),
        "density_range" | "per_density" | "fixed_thickness"
    ) {
        Ok(s)
    } else {
        Err(AppError::BadRequest(
            "pricing_strategy must be 'density_range', 'per_density', or 'fixed_thickness'"
                .to_string(),
        ))
    }
}

fn validate_density_ranges(inputs: &[DensityRangeInput]) -> Result<(), AppError> {
    let tuples: Vec<(String, f64, f64, i64)> = inputs
        .iter()
        .map(|r| {
            (
                r.range_name.clone(),
                r.min_density,
                r.max_density,
                r.price_per_mm_minor,
            )
        })
        .collect();
    validate_non_overlapping_ranges(&tuples)
}

fn validate_density_prices(inputs: &[DensityPriceInput]) -> Result<(), AppError> {
    let mut seen = HashSet::new();
    for item in inputs {
        if !item.density.is_finite() || item.density <= 0.0 {
            return Err(AppError::BadRequest(
                "density must be a positive number".to_string(),
            ));
        }
        if item.price_per_mm_minor < 0 {
            return Err(AppError::BadRequest(
                "price_per_mm_minor cannot be negative".to_string(),
            ));
        }
        let key = format!("{:.2}", item.density);
        if !seen.insert(key) {
            return Err(AppError::BadRequest(format!(
                "Duplicate density price entry for density {}",
                item.density
            )));
        }
    }
    Ok(())
}

fn validate_thickness_prices(inputs: &[ThicknessPriceInput]) -> Result<(), AppError> {
    let mut seen = HashSet::new();
    for item in inputs {
        if item.thickness_mm <= 0 {
            return Err(AppError::BadRequest(
                "thickness_mm must be greater than 0".to_string(),
            ));
        }
        if item.fixed_price_minor < 0 {
            return Err(AppError::BadRequest(
                "fixed_price_minor cannot be negative".to_string(),
            ));
        }
        if !seen.insert(item.thickness_mm) {
            return Err(AppError::BadRequest(format!(
                "Duplicate fixed price entry for thickness {} mm",
                item.thickness_mm
            )));
        }
    }
    Ok(())
}

fn validate_thickness_options(inputs: &[i32]) -> Result<Vec<i32>, AppError> {
    let mut dedup = Vec::with_capacity(inputs.len());
    let mut seen = HashSet::new();
    for &t in inputs {
        if t <= 0 {
            return Err(AppError::BadRequest(
                "available_thickness_mm values must be greater than 0".to_string(),
            ));
        }
        if seen.insert(t) {
            dedup.push(t);
        }
    }
    dedup.sort();
    Ok(dedup)
}

/// GET /api/v1/admin/foam
pub async fn list_foam(
    State(state): State<AppState>,
    Query(query): Query<FoamListQuery>,
) -> Result<Json<PaginatedResponse<FoamDetail>>, AppError> {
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
    let category = query
        .category
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    let pricing_strategy = match query
        .pricing_strategy
        .as_deref()
        .filter(|s| !s.trim().is_empty())
    {
        Some(raw) => Some(validate_pricing_strategy(raw)?),
        None => None,
    };

    let mut count_qb: QueryBuilder<Postgres> =
        QueryBuilder::new("SELECT COUNT(*) FROM foam_materials WHERE 1=1");
    if !include_deleted {
        count_qb.push(" AND is_deleted = FALSE");
    }
    if let Some(is_active) = query.is_active {
        count_qb.push(" AND is_active = ").push_bind(is_active);
    }
    if let Some(ref cat) = category {
        count_qb
            .push(" AND LOWER(category) = LOWER(")
            .push_bind(cat)
            .push(")");
    }
    if let Some(ref ps) = pricing_strategy {
        count_qb.push(" AND pricing_strategy = ").push_bind(ps);
    }
    if let Some(ref s) = search {
        count_qb.push(" AND name ILIKE ").push_bind(s);
    }

    let mut qb: QueryBuilder<Postgres> = QueryBuilder::new(
        r#"
        SELECT
            id, name, category, description,
            base_sheet_length_ft::float8 AS base_sheet_length_ft,
            base_sheet_width_ft::float8 AS base_sheet_width_ft,
            pricing_strategy, texture_image_url, is_active, is_deleted,
            created_at, updated_at
        FROM foam_materials
        WHERE 1=1
        "#,
    );
    if !include_deleted {
        qb.push(" AND is_deleted = FALSE");
    }
    if let Some(is_active) = query.is_active {
        qb.push(" AND is_active = ").push_bind(is_active);
    }
    if let Some(ref cat) = category {
        qb.push(" AND LOWER(category) = LOWER(")
            .push_bind(cat)
            .push(")");
    }
    if let Some(ref ps) = pricing_strategy {
        qb.push(" AND pricing_strategy = ").push_bind(ps);
    }
    if let Some(ref s) = search {
        qb.push(" AND name ILIKE ").push_bind(s);
    }
    qb.push(" ORDER BY created_at DESC LIMIT ")
        .push_bind(per_page)
        .push(" OFFSET ")
        .push_bind(offset);

    let (total, foams) = tokio::try_join!(
        count_qb.build_query_scalar::<i64>().fetch_one(&state.db),
        qb.build_query_as::<FoamMaterial>().fetch_all(&state.db),
    )?;
    let items = hydrate_foam_details_batch(&state, foams).await?;

    Ok(Json(PaginatedResponse::new(items, page, per_page, total)))
}

/// POST /api/v1/admin/foam
pub async fn create_foam(
    State(state): State<AppState>,
    Json(payload): Json<CreateFoamRequest>,
) -> Result<(StatusCode, Json<FoamDetail>), AppError> {
    let name = payload.name.trim().to_string();
    if name.chars().count() < 2 || name.chars().count() > 200 {
        return Err(AppError::BadRequest(
            "name must be between 2 and 200 characters".to_string(),
        ));
    }
    let category = payload.category.trim().to_ascii_uppercase();
    if category.is_empty() || category.chars().count() > 80 {
        return Err(AppError::BadRequest(
            "category must be between 1 and 80 characters".to_string(),
        ));
    }
    let length_ft = payload.base_sheet_length_ft.unwrap_or(6.0);
    let width_ft = payload.base_sheet_width_ft.unwrap_or(3.0);
    if !length_ft.is_finite() || length_ft <= 0.0 || !width_ft.is_finite() || width_ft <= 0.0 {
        return Err(AppError::BadRequest(
            "base_sheet_length_ft and base_sheet_width_ft must be positive".to_string(),
        ));
    }
    let pricing_strategy = validate_pricing_strategy(&payload.pricing_strategy)?;

    let thickness_options = match payload.available_thickness_mm {
        Some(ref list) => validate_thickness_options(list)?,
        None => Vec::new(),
    };
    let density_ranges = payload.density_ranges.unwrap_or_default();
    validate_density_ranges(&density_ranges)?;
    let density_prices = payload.density_prices.unwrap_or_default();
    validate_density_prices(&density_prices)?;
    let thickness_prices = payload.thickness_prices.unwrap_or_default();
    validate_thickness_prices(&thickness_prices)?;

    let mut tx = state.db.begin().await?;
    let foam_id = Uuid::new_v4();

    let foam = sqlx::query_as::<_, FoamMaterial>(
        r#"
        INSERT INTO foam_materials (
            id, name, category, description,
            base_sheet_length_ft, base_sheet_width_ft,
            pricing_strategy, is_active
        )
        VALUES ($1, $2, $3, $4, $5::float8::numeric, $6::float8::numeric, $7, $8)
        RETURNING
            id, name, category, description,
            base_sheet_length_ft::float8 AS base_sheet_length_ft,
            base_sheet_width_ft::float8 AS base_sheet_width_ft,
            pricing_strategy, texture_image_url, is_active, is_deleted,
            created_at, updated_at
        "#,
    )
    .bind(foam_id)
    .bind(&name)
    .bind(&category)
    .bind(
        payload
            .description
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty()),
    )
    .bind(length_ft)
    .bind(width_ft)
    .bind(&pricing_strategy)
    .bind(payload.is_active.unwrap_or(true))
    .fetch_one(&mut *tx)
    .await?;

    insert_thickness_options(&mut tx, foam_id, &thickness_options).await?;
    insert_density_ranges(&mut tx, foam_id, &density_ranges).await?;
    insert_density_prices(&mut tx, foam_id, &density_prices).await?;
    insert_thickness_prices(&mut tx, foam_id, &thickness_prices).await?;

    tx.commit().await?;

    let detail = hydrate_foam_detail(&state, foam).await?;
    Ok((StatusCode::CREATED, Json(detail)))
}

/// GET /api/v1/admin/foam/{id}
pub async fn get_foam(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<FoamDetail>, AppError> {
    let foam = fetch_foam_by_id(&state, id, true).await?;
    Ok(Json(hydrate_foam_detail(&state, foam).await?))
}

/// PATCH /api/v1/admin/foam/{id}
pub async fn update_foam(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateFoamRequest>,
) -> Result<Json<FoamDetail>, AppError> {
    let existing = fetch_foam_by_id(&state, id, false).await?;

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
    let category = match payload.category {
        Some(raw) => {
            let trimmed = raw.trim().to_ascii_uppercase();
            if trimmed.is_empty() || trimmed.chars().count() > 80 {
                return Err(AppError::BadRequest(
                    "category must be between 1 and 80 characters".to_string(),
                ));
            }
            trimmed
        }
        None => existing.category,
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
    let length_ft = payload
        .base_sheet_length_ft
        .unwrap_or(existing.base_sheet_length_ft);
    let width_ft = payload
        .base_sheet_width_ft
        .unwrap_or(existing.base_sheet_width_ft);
    if !length_ft.is_finite() || length_ft <= 0.0 || !width_ft.is_finite() || width_ft <= 0.0 {
        return Err(AppError::BadRequest(
            "base_sheet_length_ft and base_sheet_width_ft must be positive".to_string(),
        ));
    }
    let pricing_strategy = match payload.pricing_strategy {
        Some(ref raw) => validate_pricing_strategy(raw)?,
        None => existing.pricing_strategy,
    };

    if let Some(ref list) = payload.density_ranges {
        validate_density_ranges(list)?;
    }
    if let Some(ref list) = payload.density_prices {
        validate_density_prices(list)?;
    }
    if let Some(ref list) = payload.thickness_prices {
        validate_thickness_prices(list)?;
    }
    let thickness_options = match payload.available_thickness_mm {
        Some(ref list) => Some(validate_thickness_options(list)?),
        None => None,
    };

    let mut tx = state.db.begin().await?;

    let foam = sqlx::query_as::<_, FoamMaterial>(
        r#"
        UPDATE foam_materials
        SET
            name = $1,
            category = $2,
            description = $3,
            base_sheet_length_ft = $4::float8::numeric,
            base_sheet_width_ft = $5::float8::numeric,
            pricing_strategy = $6,
            is_active = $7,
            updated_at = NOW()
        WHERE id = $8 AND is_deleted = FALSE
        RETURNING
            id, name, category, description,
            base_sheet_length_ft::float8 AS base_sheet_length_ft,
            base_sheet_width_ft::float8 AS base_sheet_width_ft,
            pricing_strategy, texture_image_url, is_active, is_deleted,
            created_at, updated_at
        "#,
    )
    .bind(&name)
    .bind(&category)
    .bind(&description)
    .bind(length_ft)
    .bind(width_ft)
    .bind(&pricing_strategy)
    .bind(payload.is_active.unwrap_or(existing.is_active))
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;

    if let Some(ref opts) = thickness_options {
        sqlx::query("DELETE FROM foam_thickness_options WHERE foam_id = $1")
            .bind(id)
            .execute(&mut *tx)
            .await?;
        insert_thickness_options(&mut tx, id, opts).await?;
    }
    if let Some(ref ranges) = payload.density_ranges {
        sqlx::query("DELETE FROM foam_density_ranges WHERE foam_id = $1")
            .bind(id)
            .execute(&mut *tx)
            .await?;
        insert_density_ranges(&mut tx, id, ranges).await?;
    }
    if let Some(ref prices) = payload.density_prices {
        sqlx::query("DELETE FROM foam_density_prices WHERE foam_id = $1")
            .bind(id)
            .execute(&mut *tx)
            .await?;
        insert_density_prices(&mut tx, id, prices).await?;
    }
    if let Some(ref prices) = payload.thickness_prices {
        sqlx::query("DELETE FROM foam_thickness_prices WHERE foam_id = $1")
            .bind(id)
            .execute(&mut *tx)
            .await?;
        insert_thickness_prices(&mut tx, id, prices).await?;
    }

    tx.commit().await?;
    Ok(Json(hydrate_foam_detail(&state, foam).await?))
}

/// DELETE /api/v1/admin/foam/{id}
pub async fn delete_foam(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<MessageResponse>, AppError> {
    let updated = sqlx::query(
        r#"
        UPDATE foam_materials
        SET is_deleted = TRUE, is_active = FALSE, updated_at = NOW()
        WHERE id = $1 AND is_deleted = FALSE
        "#,
    )
    .bind(id)
    .execute(&state.db)
    .await?;

    if updated.rows_affected() == 0 {
        return Err(AppError::NotFound("Foam material not found".to_string()));
    }

    Ok(Json(MessageResponse {
        message: "Foam material deleted (soft-deleted) successfully.".to_string(),
    }))
}

/// POST /api/v1/admin/foam/{id}/images
pub async fn upload_foam_image(
    State(state): State<AppState>,
    Path(foam_id): Path<Uuid>,
    Query(query): Query<UploadImageQuery>,
    mut multipart: Multipart,
) -> Result<(StatusCode, Json<FoamImage>), AppError> {
    let exists: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM foam_materials WHERE id = $1 AND is_deleted = FALSE")
            .bind(foam_id)
            .fetch_optional(&state.db)
            .await?;
    if exists.is_none() {
        return Err(AppError::NotFound("Foam material not found".to_string()));
    }

    let raw_bytes = read_multipart_image(
        &mut multipart,
        &["image", "texture", "file"],
        state.media.config().max_upload_bytes,
    )
    .await?;

    if query.replace_image_id.is_none() {
        let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM foam_images WHERE foam_id = $1")
            .bind(foam_id)
            .fetch_one(&state.db)
            .await?;
        if count >= MAX_FOAM_IMAGES {
            return Err(AppError::BadRequest(format!(
                "Maximum {MAX_FOAM_IMAGES} images allowed per foam material (including primary texture)"
            )));
        }
    }

    let stored = state
        .media
        .process_and_store(MediaFolder::Foam, raw_bytes)
        .await?;

    match persist_foam_image(&state, foam_id, &query, &stored).await {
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

async fn persist_foam_image(
    state: &AppState,
    foam_id: Uuid,
    query: &UploadImageQuery,
    stored: &crate::services::media::StoredImage,
) -> Result<(FoamImage, Option<String>), AppError> {
    let mut tx = state.db.begin().await?;
    let locked: Option<Uuid> = sqlx::query_scalar(
        "SELECT id FROM foam_materials WHERE id = $1 AND is_deleted = FALSE FOR UPDATE",
    )
    .bind(foam_id)
    .fetch_optional(&mut *tx)
    .await?;
    if locked.is_none() {
        tx.rollback().await.ok();
        return Err(AppError::NotFound("Foam material not found".to_string()));
    }

    if let Some(replace_id) = query.replace_image_id {
        let old: Option<(String, bool)> = sqlx::query_as(
            "SELECT image_url, is_primary FROM foam_images WHERE id = $1 AND foam_id = $2",
        )
        .bind(replace_id)
        .bind(foam_id)
        .fetch_optional(&mut *tx)
        .await?;
        let Some((old_url, is_primary)) = old else {
            tx.rollback().await.ok();
            return Err(AppError::NotFound(
                "Foam image to replace not found".to_string(),
            ));
        };

        let img = sqlx::query_as::<_, FoamImage>(
            r#"
            UPDATE foam_images
            SET image_url = $1, width = $2, height = $3, size_bytes = $4
            WHERE id = $5 AND foam_id = $6
            RETURNING id, foam_id, image_url, is_primary, display_order,
                      width, height, size_bytes, created_at
            "#,
        )
        .bind(&stored.url)
        .bind(stored.width as i32)
        .bind(stored.height as i32)
        .bind(stored.size_bytes as i64)
        .bind(replace_id)
        .bind(foam_id)
        .fetch_one(&mut *tx)
        .await?;

        if is_primary {
            sqlx::query("UPDATE foam_materials SET texture_image_url = $1, updated_at = NOW() WHERE id = $2")
                .bind(&stored.url)
                .bind(foam_id)
                .execute(&mut *tx)
                .await?;
        }
        tx.commit().await?;
        return Ok((img, Some(old_url)));
    }

    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM foam_images WHERE foam_id = $1")
        .bind(foam_id)
        .fetch_one(&mut *tx)
        .await?;
    if count >= MAX_FOAM_IMAGES {
        tx.rollback().await.ok();
        return Err(AppError::BadRequest(format!(
            "Maximum {MAX_FOAM_IMAGES} images allowed per foam material (including primary texture)"
        )));
    }

    let make_primary = count == 0 || query.is_primary.unwrap_or(false);
    if make_primary {
        sqlx::query(
            "UPDATE foam_images SET is_primary = FALSE WHERE foam_id = $1 AND is_primary = TRUE",
        )
        .bind(foam_id)
        .execute(&mut *tx)
        .await?;
        sqlx::query(
            "UPDATE foam_materials SET texture_image_url = $1, updated_at = NOW() WHERE id = $2",
        )
        .bind(&stored.url)
        .bind(foam_id)
        .execute(&mut *tx)
        .await?;
    }

    let display_order = query.display_order.unwrap_or(count as i32).max(0);
    let img = sqlx::query_as::<_, FoamImage>(
        r#"
        INSERT INTO foam_images (
            id, foam_id, image_url, is_primary, display_order,
            width, height, size_bytes
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id, foam_id, image_url, is_primary, display_order,
                  width, height, size_bytes, created_at
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(foam_id)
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

/// DELETE /api/v1/admin/foam/{id}/images/{image_id}
pub async fn delete_foam_image(
    State(state): State<AppState>,
    Path((foam_id, image_id)): Path<(Uuid, Uuid)>,
) -> Result<Json<MessageResponse>, AppError> {
    let mut tx = state.db.begin().await?;

    let deleted: Option<(String, bool)> = sqlx::query_as(
        "DELETE FROM foam_images WHERE id = $1 AND foam_id = $2 RETURNING image_url, is_primary",
    )
    .bind(image_id)
    .bind(foam_id)
    .fetch_optional(&mut *tx)
    .await?;

    let Some((deleted_url, was_primary)) = deleted else {
        tx.rollback().await.ok();
        return Err(AppError::NotFound("Foam image not found".to_string()));
    };

    if was_primary {
        let next_primary: Option<(Uuid, String)> = sqlx::query_as(
            r#"
            SELECT id, image_url FROM foam_images
            WHERE foam_id = $1
            ORDER BY display_order ASC, created_at ASC
            LIMIT 1
            "#,
        )
        .bind(foam_id)
        .fetch_optional(&mut *tx)
        .await?;

        if let Some((next_id, next_url)) = next_primary {
            sqlx::query("UPDATE foam_images SET is_primary = TRUE WHERE id = $1")
                .bind(next_id)
                .execute(&mut *tx)
                .await?;
            sqlx::query("UPDATE foam_materials SET texture_image_url = $1, updated_at = NOW() WHERE id = $2")
                .bind(&next_url)
                .bind(foam_id)
                .execute(&mut *tx)
                .await?;
        } else {
            sqlx::query("UPDATE foam_materials SET texture_image_url = NULL, updated_at = NOW() WHERE id = $1")
                .bind(foam_id)
                .execute(&mut *tx)
                .await?;
        }
    }

    tx.commit().await?;
    state.media.delete_url(&deleted_url).await;

    Ok(Json(MessageResponse {
        message: "Foam image deleted successfully.".to_string(),
    }))
}

async fn insert_thickness_options(
    tx: &mut Transaction<'_, Postgres>,
    foam_id: Uuid,
    options: &[i32],
) -> Result<(), AppError> {
    for &mm in options {
        sqlx::query(
            "INSERT INTO foam_thickness_options (id, foam_id, thickness_mm) VALUES ($1, $2, $3)",
        )
        .bind(Uuid::new_v4())
        .bind(foam_id)
        .bind(mm)
        .execute(&mut **tx)
        .await?;
    }
    Ok(())
}

async fn insert_density_ranges(
    tx: &mut Transaction<'_, Postgres>,
    foam_id: Uuid,
    ranges: &[DensityRangeInput],
) -> Result<(), AppError> {
    for (idx, r) in ranges.iter().enumerate() {
        sqlx::query(
            r#"
            INSERT INTO foam_density_ranges (
                id, foam_id, range_name, min_density, max_density,
                price_per_mm_minor, display_order
            )
            VALUES ($1, $2, $3, $4::float8::numeric, $5::float8::numeric, $6, $7)
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(foam_id)
        .bind(r.range_name.trim())
        .bind(r.min_density)
        .bind(r.max_density)
        .bind(r.price_per_mm_minor)
        .bind(r.display_order.unwrap_or(idx as i32).max(0))
        .execute(&mut **tx)
        .await?;
    }
    Ok(())
}

async fn insert_density_prices(
    tx: &mut Transaction<'_, Postgres>,
    foam_id: Uuid,
    prices: &[DensityPriceInput],
) -> Result<(), AppError> {
    for p in prices {
        sqlx::query(
            r#"
            INSERT INTO foam_density_prices (id, foam_id, density, price_per_mm_minor)
            VALUES ($1, $2, $3::float8::numeric, $4)
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(foam_id)
        .bind(p.density)
        .bind(p.price_per_mm_minor)
        .execute(&mut **tx)
        .await?;
    }
    Ok(())
}

async fn insert_thickness_prices(
    tx: &mut Transaction<'_, Postgres>,
    foam_id: Uuid,
    prices: &[ThicknessPriceInput],
) -> Result<(), AppError> {
    for p in prices {
        sqlx::query(
            r#"
            INSERT INTO foam_thickness_prices (id, foam_id, thickness_mm, fixed_price_minor)
            VALUES ($1, $2, $3, $4)
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(foam_id)
        .bind(p.thickness_mm)
        .bind(p.fixed_price_minor)
        .execute(&mut **tx)
        .await?;
    }
    Ok(())
}

async fn fetch_foam_by_id(
    state: &AppState,
    id: Uuid,
    include_deleted: bool,
) -> Result<FoamMaterial, AppError> {
    let sql = if include_deleted {
        r#"
        SELECT
            id, name, category, description,
            base_sheet_length_ft::float8 AS base_sheet_length_ft,
            base_sheet_width_ft::float8 AS base_sheet_width_ft,
            pricing_strategy, texture_image_url, is_active, is_deleted,
            created_at, updated_at
        FROM foam_materials
        WHERE id = $1
        "#
    } else {
        r#"
        SELECT
            id, name, category, description,
            base_sheet_length_ft::float8 AS base_sheet_length_ft,
            base_sheet_width_ft::float8 AS base_sheet_width_ft,
            pricing_strategy, texture_image_url, is_active, is_deleted,
            created_at, updated_at
        FROM foam_materials
        WHERE id = $1 AND is_deleted = FALSE
        "#
    };
    sqlx::query_as::<_, FoamMaterial>(sql)
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound("Foam material not found".to_string()))
}

async fn hydrate_foam_details_batch(
    state: &AppState,
    foams: Vec<FoamMaterial>,
) -> Result<Vec<FoamDetail>, AppError> {
    if foams.is_empty() {
        return Ok(Vec::new());
    }
    let ids: Vec<Uuid> = foams.iter().map(|f| f.id).collect();

    let (thickness_rows, density_ranges, density_prices, thickness_prices, images) = tokio::try_join!(
        sqlx::query_as::<_, (Uuid, i32)>(
            "SELECT foam_id, thickness_mm FROM foam_thickness_options WHERE foam_id = ANY($1) ORDER BY thickness_mm ASC",
        )
        .bind(&ids)
        .fetch_all(&state.db),
        sqlx::query_as::<_, FoamDensityRange>(
            r#"
            SELECT id, foam_id, range_name,
                   min_density::float8 AS min_density,
                   max_density::float8 AS max_density,
                   price_per_mm_minor, display_order, created_at
            FROM foam_density_ranges
            WHERE foam_id = ANY($1)
            ORDER BY display_order ASC, min_density ASC
            "#,
        )
        .bind(&ids)
        .fetch_all(&state.db),
        sqlx::query_as::<_, FoamDensityPrice>(
            r#"
            SELECT id, foam_id, density::float8 AS density, price_per_mm_minor, created_at
            FROM foam_density_prices
            WHERE foam_id = ANY($1)
            ORDER BY density ASC
            "#,
        )
        .bind(&ids)
        .fetch_all(&state.db),
        sqlx::query_as::<_, FoamThicknessPrice>(
            r#"
            SELECT id, foam_id, thickness_mm, fixed_price_minor, created_at
            FROM foam_thickness_prices
            WHERE foam_id = ANY($1)
            ORDER BY thickness_mm ASC
            "#,
        )
        .bind(&ids)
        .fetch_all(&state.db),
        sqlx::query_as::<_, FoamImage>(
            r#"
            SELECT id, foam_id, image_url, is_primary, display_order,
                   width, height, size_bytes, created_at
            FROM foam_images
            WHERE foam_id = ANY($1)
            ORDER BY is_primary DESC, display_order ASC, created_at ASC
            "#,
        )
        .bind(&ids)
        .fetch_all(&state.db),
    )?;

    let items = foams
        .into_iter()
        .map(|foam| {
            let fid = foam.id;
            FoamDetail {
                foam,
                available_thickness_mm: thickness_rows
                    .iter()
                    .filter(|(id, _)| *id == fid)
                    .map(|(_, mm)| *mm)
                    .collect(),
                density_ranges: density_ranges
                    .iter()
                    .filter(|r| r.foam_id == fid)
                    .cloned()
                    .collect(),
                density_prices: density_prices
                    .iter()
                    .filter(|p| p.foam_id == fid)
                    .cloned()
                    .collect(),
                thickness_prices: thickness_prices
                    .iter()
                    .filter(|p| p.foam_id == fid)
                    .cloned()
                    .collect(),
                images: images.iter().filter(|i| i.foam_id == fid).cloned().collect(),
            }
        })
        .collect();

    Ok(items)
}

async fn hydrate_foam_detail(state: &AppState, foam: FoamMaterial) -> Result<FoamDetail, AppError> {
    let mut list = hydrate_foam_details_batch(state, vec![foam]).await?;
    Ok(list.remove(0))
}
