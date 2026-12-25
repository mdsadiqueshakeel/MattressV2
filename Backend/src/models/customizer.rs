use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct CustomizerOption {
    pub id: Uuid,
    pub layer_type: String,
    pub code: String,
    pub name: String,
    pub description: Option<String>,
    pub thickness_cm: f64,
    pub firmness_score: Option<i16>,
    pub price_minor: i64,
    pub currency: String,
    pub material_3d: Value,
    pub sort_order: i32,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateCustomConfigRequest {
    pub name: Option<String>,
    pub length_cm: f64,
    pub width_cm: f64,
    /// Ordered list of `customizer_options` UUIDs forming the 3D mattress stack.
    pub layer_ids: Vec<Uuid>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct SavedConfiguration {
    pub id: Uuid,
    pub name: Option<String>,
    pub length_cm: f64,
    pub width_cm: f64,
    pub selected_layer_ids: Value,
    pub layers_snapshot: Value,
    pub total_thickness_cm: f64,
    pub computed_price_minor: i64,
    pub currency: String,
    pub created_at: DateTime<Utc>,
}
