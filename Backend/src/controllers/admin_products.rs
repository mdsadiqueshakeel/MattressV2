use axum::{
    extract::{Multipart, Path, Query, State},
    http::StatusCode,
    Json,
};
use serde_json::Value;
use sqlx::{Postgres, QueryBuilder};
use uuid::Uuid;

use crate::{
    error::AppError,
    models::{
        product::{
            CreateProductRequest, Product, ProductDetail, ProductImage, ProductListQuery,
            ToggleFeaturedRequest, UpdateProductImageRequest, UpdateProductRequest,
            UploadImageQuery,
        },
        user::MessageResponse,
    },
    services::media::{read_multipart_image, MediaFolder},
    state::AppState,
    utils::{
        order_status::normalize_slug,
        pagination::{PaginatedResponse, PaginationParams},
    },
};

const MAX_PRODUCT_IMAGES: i64 = 4;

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

fn validate_pricing(actual: i64, discounted: Option<i64>) -> Result<(), AppError> {
    if actual < 0 {
        return Err(AppError::BadRequest(
            "actual_price_minor cannot be negative".to_string(),
        ));
    }
    if let Some(disc) = discounted {
        if disc < 0 {
            return Err(AppError::BadRequest(
                "discounted_price_minor cannot be negative".to_string(),
            ));
        }
        if disc > actual {
            return Err(AppError::BadRequest(
                "discounted_price_minor must be less than or equal to actual_price_minor"
                    .to_string(),
            ));
        }
    }
    Ok(())
}

/// GET /api/v1/admin/products
pub async fn list_products(
    State(state): State<AppState>,
    Query(query): Query<ProductListQuery>,
) -> Result<Json<PaginatedResponse<ProductDetail>>, AppError> {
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

    let mut count_qb: QueryBuilder<Postgres> =
        QueryBuilder::new("SELECT COUNT(*) FROM products WHERE 1=1");
    if !include_deleted {
        count_qb.push(" AND is_deleted = FALSE");
    }
    if let Some(is_active) = query.is_active {
        count_qb.push(" AND is_active = ").push_bind(is_active);
    }
    if let Some(is_featured) = query.is_featured {
        count_qb.push(" AND is_featured = ").push_bind(is_featured);
    }
    if let Some(ref cat) = category {
        count_qb
            .push(" AND LOWER(category) = LOWER(")
            .push_bind(cat)
            .push(")");
    }
    if let Some(ref s) = search {
        count_qb
            .push(" AND (name ILIKE ")
            .push_bind(s)
            .push(" OR slug ILIKE ")
            .push_bind(s)
            .push(")");
    }
    let mut qb: QueryBuilder<Postgres> = QueryBuilder::new(
        r#"
        SELECT
            id, name, slug, category, short_description, description,
            actual_price_minor, discounted_price_minor,
            COALESCE(discounted_price_minor, actual_price_minor) AS selling_price_minor,
            currency, specifications, is_active, is_featured, is_deleted, stock_quantity,
            created_at, updated_at
        FROM products
        WHERE 1=1
        "#,
    );
    if !include_deleted {
        qb.push(" AND is_deleted = FALSE");
    }
    if let Some(is_active) = query.is_active {
        qb.push(" AND is_active = ").push_bind(is_active);
    }
    if let Some(is_featured) = query.is_featured {
        qb.push(" AND is_featured = ").push_bind(is_featured);
    }
    if let Some(ref cat) = category {
        qb.push(" AND LOWER(category) = LOWER(")
            .push_bind(cat)
            .push(")");
    }
    if let Some(ref s) = search {
        qb.push(" AND (name ILIKE ")
            .push_bind(s)
            .push(" OR slug ILIKE ")
            .push_bind(s)
            .push(")");
    }
    qb.push(" ORDER BY created_at DESC LIMIT ")
        .push_bind(per_page)
        .push(" OFFSET ")
        .push_bind(offset);

    let (total, products) = tokio::try_join!(
        count_qb.build_query_scalar::<i64>().fetch_one(&state.db),
        qb.build_query_as::<Product>().fetch_all(&state.db),
    )?;
    let ids: Vec<Uuid> = products.iter().map(|p| p.id).collect();
    let images = if ids.is_empty() {
        Vec::new()
    } else {
        sqlx::query_as::<_, ProductImage>(
            r#"
            SELECT id, product_id, image_url, is_primary, display_order,
                   width, height, size_bytes, created_at
            FROM product_images
            WHERE product_id = ANY($1)
            ORDER BY is_primary DESC, display_order ASC, created_at ASC
            "#,
        )
        .bind(&ids)
        .fetch_all(&state.db)
        .await?
    };

    let items = products
        .into_iter()
        .map(|product| {
            let pid = product.id;
            let imgs = images
                .iter()
                .filter(|img| img.product_id == pid)
                .cloned()
                .collect();
            ProductDetail {
                product,
                images: imgs,
            }
        })
        .collect();

    Ok(Json(PaginatedResponse::new(items, page, per_page, total)))
}

/// POST /api/v1/admin/products
pub async fn create_product(
    State(state): State<AppState>,
    Json(payload): Json<CreateProductRequest>,
) -> Result<(StatusCode, Json<ProductDetail>), AppError> {
    let name = payload.name.trim().to_string();
    if name.chars().count() < 2 || name.chars().count() > 200 {
        return Err(AppError::BadRequest(
            "name must be between 2 and 200 characters".to_string(),
        ));
    }
    let slug = match payload.slug.as_deref().filter(|s| !s.trim().is_empty()) {
        Some(raw) => normalize_slug(raw)?,
        None => normalize_slug(&name)?,
    };
    let category = payload.category.trim().to_string();
    if category.is_empty() || category.chars().count() > 100 {
        return Err(AppError::BadRequest(
            "category must be between 1 and 100 characters".to_string(),
        ));
    }
    validate_pricing(payload.actual_price_minor, payload.discounted_price_minor)?;
    let currency = validate_currency(payload.currency)?;
    let stock_quantity = payload.stock_quantity.unwrap_or(0);
    if stock_quantity < 0 {
        return Err(AppError::BadRequest(
            "stock_quantity cannot be negative".to_string(),
        ));
    }
    let specs = payload
        .specifications
        .unwrap_or_else(|| Value::Object(serde_json::Map::new()));
    if !specs.is_object() {
        return Err(AppError::BadRequest(
            "specifications must be a JSON object".to_string(),
        ));
    }

    let id = Uuid::new_v4();
    let res = sqlx::query_as::<_, Product>(
        r#"
        INSERT INTO products (
            id, name, slug, category, short_description, description,
            actual_price_minor, discounted_price_minor, currency,
            specifications, is_active, is_featured, stock_quantity
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
        RETURNING
            id, name, slug, category, short_description, description,
            actual_price_minor, discounted_price_minor,
            COALESCE(discounted_price_minor, actual_price_minor) AS selling_price_minor,
            currency, specifications, is_active, is_featured, is_deleted, stock_quantity,
            created_at, updated_at
        "#,
    )
    .bind(id)
    .bind(&name)
    .bind(&slug)
    .bind(&category)
    .bind(
        payload
            .short_description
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
    .bind(payload.actual_price_minor)
    .bind(payload.discounted_price_minor)
    .bind(&currency)
    .bind(&specs)
    .bind(payload.is_active.unwrap_or(true))
    .bind(payload.is_featured.unwrap_or(false))
    .bind(stock_quantity)
    .fetch_one(&state.db)
    .await;

    let product = match res {
        Ok(p) => p,
        Err(sqlx::Error::Database(db_err)) if db_err.code().as_deref() == Some("23505") => {
            return Err(AppError::Conflict(format!(
                "A product with slug '{slug}' already exists"
            )));
        }
        Err(e) => return Err(AppError::Database(e)),
    };

    state.catalog_cache.invalidate_all().await;

    Ok((
        StatusCode::CREATED,
        Json(ProductDetail {
            product,
            images: Vec::new(),
        }),
    ))
}

/// GET /api/v1/admin/products/{id}
pub async fn get_product(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<ProductDetail>, AppError> {
    let product = fetch_product_by_id(&state, id, true).await?;
    let images = fetch_product_images(&state, id).await?;
    Ok(Json(ProductDetail { product, images }))
}

/// PATCH /api/v1/admin/products/{id}
pub async fn update_product(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateProductRequest>,
) -> Result<Json<ProductDetail>, AppError> {
    let existing = fetch_product_by_id(&state, id, false).await?;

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

    let slug = match payload.slug {
        Some(raw) => normalize_slug(&raw)?,
        None => existing.slug,
    };

    let category = match payload.category {
        Some(raw) => {
            let trimmed = raw.trim().to_string();
            if trimmed.is_empty() || trimmed.chars().count() > 100 {
                return Err(AppError::BadRequest(
                    "category must be between 1 and 100 characters".to_string(),
                ));
            }
            trimmed
        }
        None => existing.category,
    };

    let actual_price_minor = payload
        .actual_price_minor
        .unwrap_or(existing.actual_price_minor);
    let discounted_price_minor = if payload.clear_discount.unwrap_or(false) {
        None
    } else if payload.discounted_price_minor.is_some() {
        payload.discounted_price_minor
    } else {
        existing.discounted_price_minor
    };
    validate_pricing(actual_price_minor, discounted_price_minor)?;

    let currency = match payload.currency {
        Some(c) => validate_currency(Some(c))?,
        None => existing.currency,
    };
    let stock_quantity = payload.stock_quantity.unwrap_or(existing.stock_quantity);
    if stock_quantity < 0 {
        return Err(AppError::BadRequest(
            "stock_quantity cannot be negative".to_string(),
        ));
    }
    let specifications = match payload.specifications {
        Some(s) => {
            if !s.is_object() {
                return Err(AppError::BadRequest(
                    "specifications must be a JSON object".to_string(),
                ));
            }
            s
        }
        None => existing.specifications,
    };

    let short_description = match payload.short_description {
        Some(s) => {
            let t = s.trim();
            if t.is_empty() {
                None
            } else {
                Some(t.to_string())
            }
        }
        None => existing.short_description,
    };
    let description = match payload.description {
        Some(s) => {
            let t = s.trim();
            if t.is_empty() {
                None
            } else {
                Some(t.to_string())
            }
        }
        None => existing.description,
    };

    let res = sqlx::query_as::<_, Product>(
        r#"
        UPDATE products
        SET
            name = $1,
            slug = $2,
            category = $3,
            short_description = $4,
            description = $5,
            actual_price_minor = $6,
            discounted_price_minor = $7,
            currency = $8,
            specifications = $9,
            is_active = $10,
            is_featured = $11,
            stock_quantity = $12,
            updated_at = NOW()
        WHERE id = $13 AND is_deleted = FALSE
        RETURNING
            id, name, slug, category, short_description, description,
            actual_price_minor, discounted_price_minor,
            COALESCE(discounted_price_minor, actual_price_minor) AS selling_price_minor,
            currency, specifications, is_active, is_featured, is_deleted, stock_quantity,
            created_at, updated_at
        "#,
    )
    .bind(&name)
    .bind(&slug)
    .bind(&category)
    .bind(&short_description)
    .bind(&description)
    .bind(actual_price_minor)
    .bind(discounted_price_minor)
    .bind(&currency)
    .bind(&specifications)
    .bind(payload.is_active.unwrap_or(existing.is_active))
    .bind(payload.is_featured.unwrap_or(existing.is_featured))
    .bind(stock_quantity)
    .bind(id)
    .fetch_one(&state.db)
    .await;

    let product = match res {
        Ok(p) => p,
        Err(sqlx::Error::Database(db_err)) if db_err.code().as_deref() == Some("23505") => {
            return Err(AppError::Conflict(format!(
                "A product with slug '{slug}' already exists"
            )));
        }
        Err(e) => return Err(AppError::Database(e)),
    };

    state.catalog_cache.invalidate_all().await;

    let images = fetch_product_images(&state, id).await?;
    Ok(Json(ProductDetail { product, images }))
}

/// PATCH /api/v1/admin/products/{id}/featured
/// Quickly toggles a product's featured status for the Home page.
pub async fn toggle_featured(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<ToggleFeaturedRequest>,
) -> Result<Json<ProductDetail>, AppError> {
    let product = sqlx::query_as::<_, Product>(
        r#"
        UPDATE products
        SET is_featured = $1, updated_at = NOW()
        WHERE id = $2 AND is_deleted = FALSE
        RETURNING
            id, name, slug, category, short_description, description,
            actual_price_minor, discounted_price_minor,
            COALESCE(discounted_price_minor, actual_price_minor) AS selling_price_minor,
            currency, specifications, is_active, is_featured, is_deleted, stock_quantity,
            created_at, updated_at
        "#,
    )
    .bind(payload.is_featured)
    .bind(id)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::NotFound("Product not found".to_string()))?;

    state.catalog_cache.invalidate_all().await;

    let images = fetch_product_images(&state, id).await?;
    Ok(Json(ProductDetail { product, images }))
}

/// DELETE /api/v1/admin/products/{id}
/// Soft-deletes the product so historical order references remain readable.
pub async fn delete_product(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<MessageResponse>, AppError> {
    let updated = sqlx::query(
        r#"
        UPDATE products
        SET is_deleted = TRUE, is_active = FALSE, updated_at = NOW()
        WHERE id = $1 AND is_deleted = FALSE
        "#,
    )
    .bind(id)
    .execute(&state.db)
    .await?;

    if updated.rows_affected() == 0 {
        return Err(AppError::NotFound("Product not found".to_string()));
    }

    state.catalog_cache.invalidate_all().await;

    Ok(Json(MessageResponse {
        message: "Product deleted (soft-deleted) successfully.".to_string(),
    }))
}

/// POST /api/v1/admin/products/{id}/images
/// Multipart field: `image` or `file`. Optional query params: `is_primary`, `display_order`, `replace_image_id`.
pub async fn upload_product_image(
    State(state): State<AppState>,
    Path(product_id): Path<Uuid>,
    Query(query): Query<UploadImageQuery>,
    mut multipart: Multipart,
) -> Result<(StatusCode, Json<ProductImage>), AppError> {
    // Verify product exists before spending CPU on image decoding.
    let exists: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM products WHERE id = $1 AND is_deleted = FALSE")
            .bind(product_id)
            .fetch_optional(&state.db)
            .await?;
    if exists.is_none() {
        return Err(AppError::NotFound("Product not found".to_string()));
    }

    let raw_bytes = read_multipart_image(
        &mut multipart,
        &["image", "file"],
        state.media.config().max_upload_bytes,
    )
    .await?;

    // Check max-4 limit before storing unless replacing an existing image.
    if query.replace_image_id.is_none() {
        let count: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM product_images WHERE product_id = $1")
                .bind(product_id)
                .fetch_one(&state.db)
                .await?;
        if count >= MAX_PRODUCT_IMAGES {
            return Err(AppError::BadRequest(format!(
                "Maximum {MAX_PRODUCT_IMAGES} images allowed per product (1 primary + 3 additional)"
            )));
        }
    }

    let stored = state
        .media
        .process_and_store(MediaFolder::Products, raw_bytes)
        .await?;

    let db_result = persist_product_image(&state, product_id, &query, &stored).await;
    match db_result {
        Ok((img, old_url_to_delete)) => {
            if let Some(old_url) = old_url_to_delete {
                state.media.delete_url(&old_url).await;
            }
            state.catalog_cache.invalidate_all().await;
            Ok((StatusCode::CREATED, Json(img)))
        }
        Err(err) => {
            // Avoid orphaned media files when DB transaction fails.
            state.media.delete_url(&stored.url).await;
            Err(err)
        }
    }
}

async fn persist_product_image(
    state: &AppState,
    product_id: Uuid,
    query: &UploadImageQuery,
    stored: &crate::services::media::StoredImage,
) -> Result<(ProductImage, Option<String>), AppError> {
    let mut tx = state.db.begin().await?;

    // Lock product row to serialize concurrent image count checks.
    let locked: Option<Uuid> = sqlx::query_scalar(
        "SELECT id FROM products WHERE id = $1 AND is_deleted = FALSE FOR UPDATE",
    )
    .bind(product_id)
    .fetch_optional(&mut *tx)
    .await?;
    if locked.is_none() {
        tx.rollback().await.ok();
        return Err(AppError::NotFound("Product not found".to_string()));
    }

    if let Some(replace_id) = query.replace_image_id {
        let old_url: Option<String> = sqlx::query_scalar(
            "SELECT image_url FROM product_images WHERE id = $1 AND product_id = $2",
        )
        .bind(replace_id)
        .bind(product_id)
        .fetch_optional(&mut *tx)
        .await?;
        let Some(old_url) = old_url else {
            tx.rollback().await.ok();
            return Err(AppError::NotFound("Image to replace not found".to_string()));
        };

        let img = sqlx::query_as::<_, ProductImage>(
            r#"
            UPDATE product_images
            SET image_url = $1, width = $2, height = $3, size_bytes = $4
            WHERE id = $5 AND product_id = $6
            RETURNING id, product_id, image_url, is_primary, display_order,
                      width, height, size_bytes, created_at
            "#,
        )
        .bind(&stored.url)
        .bind(stored.width as i32)
        .bind(stored.height as i32)
        .bind(stored.size_bytes as i64)
        .bind(replace_id)
        .bind(product_id)
        .fetch_one(&mut *tx)
        .await?;

        tx.commit().await?;
        return Ok((img, Some(old_url)));
    }

    let count: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM product_images WHERE product_id = $1")
            .bind(product_id)
            .fetch_one(&mut *tx)
            .await?;
    if count >= MAX_PRODUCT_IMAGES {
        tx.rollback().await.ok();
        return Err(AppError::BadRequest(format!(
            "Maximum {MAX_PRODUCT_IMAGES} images allowed per product (1 primary + 3 additional)"
        )));
    }

    let make_primary = count == 0 || query.is_primary.unwrap_or(false);
    if make_primary {
        sqlx::query("UPDATE product_images SET is_primary = FALSE WHERE product_id = $1 AND is_primary = TRUE")
            .bind(product_id)
            .execute(&mut *tx)
            .await?;
    }

    let display_order = query.display_order.unwrap_or(count as i32).max(0);
    let img = sqlx::query_as::<_, ProductImage>(
        r#"
        INSERT INTO product_images (
            id, product_id, image_url, is_primary, display_order,
            width, height, size_bytes
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id, product_id, image_url, is_primary, display_order,
                  width, height, size_bytes, created_at
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(product_id)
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

/// PATCH /api/v1/admin/products/{id}/images/{image_id}
pub async fn update_product_image(
    State(state): State<AppState>,
    Path((product_id, image_id)): Path<(Uuid, Uuid)>,
    Json(payload): Json<UpdateProductImageRequest>,
) -> Result<Json<ProductImage>, AppError> {
    if payload.is_primary.is_none() && payload.display_order.is_none() {
        return Err(AppError::BadRequest(
            "Provide is_primary and/or display_order to update".to_string(),
        ));
    }
    if let Some(order) = payload.display_order {
        if order < 0 {
            return Err(AppError::BadRequest(
                "display_order cannot be negative".to_string(),
            ));
        }
    }

    let mut tx = state.db.begin().await?;
    let exists: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM product_images WHERE id = $1 AND product_id = $2")
            .bind(image_id)
            .bind(product_id)
            .fetch_optional(&mut *tx)
            .await?;
    if exists.is_none() {
        tx.rollback().await.ok();
        return Err(AppError::NotFound("Product image not found".to_string()));
    }

    if payload.is_primary == Some(true) {
        sqlx::query("UPDATE product_images SET is_primary = FALSE WHERE product_id = $1 AND is_primary = TRUE")
            .bind(product_id)
            .execute(&mut *tx)
            .await?;
    }

    let img = sqlx::query_as::<_, ProductImage>(
        r#"
        UPDATE product_images
        SET
            is_primary = COALESCE($1, is_primary),
            display_order = COALESCE($2, display_order)
        WHERE id = $3 AND product_id = $4
        RETURNING id, product_id, image_url, is_primary, display_order,
                  width, height, size_bytes, created_at
        "#,
    )
    .bind(payload.is_primary)
    .bind(payload.display_order)
    .bind(image_id)
    .bind(product_id)
    .fetch_one(&mut *tx)
    .await?;

    tx.commit().await?;
    state.catalog_cache.invalidate_all().await;
    Ok(Json(img))
}

/// DELETE /api/v1/admin/products/{id}/images/{image_id}
pub async fn delete_product_image(
    State(state): State<AppState>,
    Path((product_id, image_id)): Path<(Uuid, Uuid)>,
) -> Result<Json<MessageResponse>, AppError> {
    let mut tx = state.db.begin().await?;

    let deleted: Option<(String, bool)> = sqlx::query_as(
        "DELETE FROM product_images WHERE id = $1 AND product_id = $2 RETURNING image_url, is_primary",
    )
    .bind(image_id)
    .bind(product_id)
    .fetch_optional(&mut *tx)
    .await?;

    let Some((deleted_url, was_primary)) = deleted else {
        tx.rollback().await.ok();
        return Err(AppError::NotFound("Product image not found".to_string()));
    };

    if was_primary {
        sqlx::query(
            r#"
            UPDATE product_images
            SET is_primary = TRUE
            WHERE id = (
                SELECT id FROM product_images
                WHERE product_id = $1
                ORDER BY display_order ASC, created_at ASC
                LIMIT 1
            )
            "#,
        )
        .bind(product_id)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    state.media.delete_url(&deleted_url).await;
    state.catalog_cache.invalidate_all().await;

    Ok(Json(MessageResponse {
        message: "Product image deleted successfully.".to_string(),
    }))
}

async fn fetch_product_by_id(
    state: &AppState,
    id: Uuid,
    include_deleted: bool,
) -> Result<Product, AppError> {
    let sql = if include_deleted {
        r#"
        SELECT
            id, name, slug, category, short_description, description,
            actual_price_minor, discounted_price_minor,
            COALESCE(discounted_price_minor, actual_price_minor) AS selling_price_minor,
            currency, specifications, is_active, is_featured, is_deleted, stock_quantity,
            created_at, updated_at
        FROM products
        WHERE id = $1
        "#
    } else {
        r#"
        SELECT
            id, name, slug, category, short_description, description,
            actual_price_minor, discounted_price_minor,
            COALESCE(discounted_price_minor, actual_price_minor) AS selling_price_minor,
            currency, specifications, is_active, is_featured, is_deleted, stock_quantity,
            created_at, updated_at
        FROM products
        WHERE id = $1 AND is_deleted = FALSE
        "#
    };

    sqlx::query_as::<_, Product>(sql)
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound("Product not found".to_string()))
}

async fn fetch_product_images(
    state: &AppState,
    product_id: Uuid,
) -> Result<Vec<ProductImage>, AppError> {
    let imgs = sqlx::query_as::<_, ProductImage>(
        r#"
        SELECT id, product_id, image_url, is_primary, display_order,
               width, height, size_bytes, created_at
        FROM product_images
        WHERE product_id = $1
        ORDER BY is_primary DESC, display_order ASC, created_at ASC
        "#,
    )
    .bind(product_id)
    .fetch_all(&state.db)
    .await?;
    Ok(imgs)
}
