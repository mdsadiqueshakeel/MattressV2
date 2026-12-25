use axum::{
    extract::{Path, State},
    Json,
};

use crate::{
    error::AppError,
    models::mattress::{Mattress, MattressDetail, MattressSize},
    state::AppState,
};

/// GET /api/v1/mattresses
pub async fn list_mattresses(
    State(state): State<AppState>,
) -> Result<Json<Vec<Mattress>>, AppError> {
    let items = sqlx::query_as::<_, Mattress>(
        r#"
        SELECT
            id,
            slug,
            name,
            tagline,
            description,
            firmness_score,
            height_cm::float8 AS height_cm,
            base_price_minor,
            currency,
            model_3d_url,
            thumbnail_url,
            is_active,
            created_at,
            updated_at
        FROM mattresses
        WHERE is_active = TRUE
        ORDER BY created_at ASC
        "#,
    )
    .fetch_all(&state.db)
    .await?;

    Ok(Json(items))
}

/// GET /api/v1/mattresses/{slug}
pub async fn get_mattress_by_slug(
    State(state): State<AppState>,
    Path(slug): Path<String>,
) -> Result<Json<MattressDetail>, AppError> {
    let mattress = sqlx::query_as::<_, Mattress>(
        r#"
        SELECT
            id,
            slug,
            name,
            tagline,
            description,
            firmness_score,
            height_cm::float8 AS height_cm,
            base_price_minor,
            currency,
            model_3d_url,
            thumbnail_url,
            is_active,
            created_at,
            updated_at
        FROM mattresses
        WHERE slug = $1 AND is_active = TRUE
        "#,
    )
    .bind(&slug)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::NotFound(format!("Mattress '{slug}' not found")))?;

    let sizes = sqlx::query_as::<_, MattressSize>(
        r#"
        SELECT
            id,
            mattress_id,
            code,
            label,
            length_cm::float8 AS length_cm,
            width_cm::float8 AS width_cm,
            price_delta_minor,
            sku,
            stock_qty
        FROM mattress_sizes
        WHERE mattress_id = $1
        ORDER BY (length_cm * width_cm) ASC
        "#,
    )
    .bind(mattress.id)
    .fetch_all(&state.db)
    .await?;

    Ok(Json(MattressDetail { mattress, sizes }))
}
