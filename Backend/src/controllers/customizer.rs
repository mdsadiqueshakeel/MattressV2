use std::collections::HashMap;

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use serde::Deserialize;
use uuid::Uuid;

use crate::{
    error::AppError,
    models::customizer::{CreateCustomConfigRequest, CustomizerOption, SavedConfiguration},
    state::AppState,
};

#[derive(Debug, Deserialize)]
pub struct OptionsQuery {
    pub layer_type: Option<String>,
}

/// GET /api/v1/customizer/options?layer_type=comfort
pub async fn list_options(
    State(state): State<AppState>,
    Query(query): Query<OptionsQuery>,
) -> Result<Json<Vec<CustomizerOption>>, AppError> {
    let options = match query.layer_type {
        Some(layer_type) => {
            sqlx::query_as::<_, CustomizerOption>(
                r#"
                SELECT
                    id,
                    layer_type,
                    code,
                    name,
                    description,
                    thickness_cm::float8 AS thickness_cm,
                    firmness_score,
                    price_minor,
                    currency,
                    material_3d,
                    sort_order
                FROM customizer_options
                WHERE is_active = TRUE AND layer_type = $1
                ORDER BY sort_order ASC, name ASC
                "#,
            )
            .bind(layer_type)
            .fetch_all(&state.db)
            .await?
        }
        None => {
            sqlx::query_as::<_, CustomizerOption>(
                r#"
                SELECT
                    id,
                    layer_type,
                    code,
                    name,
                    description,
                    thickness_cm::float8 AS thickness_cm,
                    firmness_score,
                    price_minor,
                    currency,
                    material_3d,
                    sort_order
                FROM customizer_options
                WHERE is_active = TRUE
                ORDER BY layer_type ASC, sort_order ASC, name ASC
                "#,
            )
            .fetch_all(&state.db)
            .await?
        }
    };

    Ok(Json(options))
}

/// POST /api/v1/customizer/configs
/// Validates dimensions & layers against DB and calculates price server-side.
pub async fn create_configuration(
    State(state): State<AppState>,
    Json(payload): Json<CreateCustomConfigRequest>,
) -> Result<(StatusCode, Json<SavedConfiguration>), AppError> {
    if !(150.0..=240.0).contains(&payload.length_cm) {
        return Err(AppError::BadRequest(
            "length_cm must be between 150 and 240".to_string(),
        ));
    }
    if !(70.0..=220.0).contains(&payload.width_cm) {
        return Err(AppError::BadRequest(
            "width_cm must be between 70 and 220".to_string(),
        ));
    }
    if payload.layer_ids.is_empty() {
        return Err(AppError::BadRequest(
            "At least one layer_id is required".to_string(),
        ));
    }
    if payload.layer_ids.len() > 10 {
        return Err(AppError::BadRequest(
            "A configuration cannot contain more than 10 layers".to_string(),
        ));
    }

    let db_options = sqlx::query_as::<_, CustomizerOption>(
        r#"
        SELECT
            id,
            layer_type,
            code,
            name,
            description,
            thickness_cm::float8 AS thickness_cm,
            firmness_score,
            price_minor,
            currency,
            material_3d,
            sort_order
        FROM customizer_options
        WHERE is_active = TRUE AND id = ANY($1)
        "#,
    )
    .bind(&payload.layer_ids)
    .fetch_all(&state.db)
    .await?;

    let by_id: HashMap<Uuid, CustomizerOption> =
        db_options.into_iter().map(|opt| (opt.id, opt)).collect();

    // Preserve requested layer stacking order (allows duplicate layers if desired).
    let mut ordered_layers = Vec::with_capacity(payload.layer_ids.len());
    let mut total_thickness_cm = 0.0_f64;
    let mut layers_base_price: i64 = 0;

    for id in &payload.layer_ids {
        let opt = by_id.get(id).ok_or_else(|| {
            AppError::BadRequest(format!("Unknown or inactive layer_id: {id}"))
        })?;
        total_thickness_cm += opt.thickness_cm;
        layers_base_price = layers_base_price
            .checked_add(opt.price_minor)
            .ok_or_else(|| AppError::BadRequest("Price overflow".to_string()))?;
        ordered_layers.push(opt.clone());
    }

    if total_thickness_cm <= 0.0 {
        return Err(AppError::BadRequest(
            "Total mattress thickness must be greater than 0 cm".to_string(),
        ));
    }

    // Simple baseline dimension factor relative to standard Single (190x90 cm).
    let reference_area = 190.0_f64 * 90.0_f64;
    let area_ratio = ((payload.length_cm * payload.width_cm) / reference_area).max(0.5);
    let computed_price_minor = (layers_base_price as f64 * area_ratio).round() as i64;

    let currency = ordered_layers
        .first()
        .map(|l| l.currency.clone())
        .unwrap_or_else(|| "INR".to_string());

    let selected_ids_json = serde_json::to_value(&payload.layer_ids)
        .map_err(|e| AppError::Internal(e.to_string()))?;
    let snapshot_json = serde_json::to_value(&ordered_layers)
        .map_err(|e| AppError::Internal(e.to_string()))?;

    let config_id = Uuid::new_v4();

    let saved = sqlx::query_as::<_, SavedConfiguration>(
        r#"
        INSERT INTO saved_configurations (
            id,
            name,
            length_cm,
            width_cm,
            selected_layer_ids,
            layers_snapshot,
            total_thickness_cm,
            computed_price_minor,
            currency
        )
        VALUES (
            $1,
            $2,
            $3::float8::numeric,
            $4::float8::numeric,
            $5,
            $6,
            $7::float8::numeric,
            $8,
            $9
        )
        RETURNING
            id,
            name,
            length_cm::float8 AS length_cm,
            width_cm::float8 AS width_cm,
            selected_layer_ids,
            layers_snapshot,
            total_thickness_cm::float8 AS total_thickness_cm,
            computed_price_minor,
            currency,
            created_at
        "#,
    )
    .bind(config_id)
    .bind(payload.name)
    .bind(payload.length_cm)
    .bind(payload.width_cm)
    .bind(selected_ids_json)
    .bind(snapshot_json)
    .bind(total_thickness_cm)
    .bind(computed_price_minor)
    .bind(currency)
    .fetch_one(&state.db)
    .await?;

    Ok((StatusCode::CREATED, Json(saved)))
}

/// GET /api/v1/customizer/configs/{id}
pub async fn get_configuration(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<SavedConfiguration>, AppError> {
    let config = sqlx::query_as::<_, SavedConfiguration>(
        r#"
        SELECT
            id,
            name,
            length_cm::float8 AS length_cm,
            width_cm::float8 AS width_cm,
            selected_layer_ids,
            layers_snapshot,
            total_thickness_cm::float8 AS total_thickness_cm,
            computed_price_minor,
            currency,
            created_at
        FROM saved_configurations
        WHERE id = $1
        "#,
    )
    .bind(id)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::NotFound(format!("Configuration '{id}' not found")))?;

    Ok(Json(config))
}
