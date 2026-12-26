use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct Fabric {
    pub id: Uuid,
    pub name: String,
    pub brand: Option<String>,
    pub description: Option<String>,
    pub price_per_meter_minor: i64,
    pub roll_width_ft: f64,
    pub currency: String,
    pub is_active: bool,
    pub is_deleted: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct FabricImage {
    pub id: Uuid,
    pub fabric_id: Uuid,
    pub image_url: String,
    pub is_primary: bool,
    pub display_order: i32,
    pub width: Option<i32>,
    pub height: Option<i32>,
    pub size_bytes: Option<i64>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct FabricColor {
    pub id: Uuid,
    pub fabric_id: Uuid,
    pub color_name: String,
    pub hex_color: String,
    pub texture_image_url: Option<String>,
    pub display_order: i32,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize)]
pub struct FabricDetail {
    #[serde(flatten)]
    pub fabric: Fabric,
    pub images: Vec<FabricImage>,
    pub colors: Vec<FabricColor>,
}

#[derive(Debug, Deserialize)]
pub struct FabricListQuery {
    pub page: Option<i64>,
    pub per_page: Option<i64>,
    pub search: Option<String>,
    pub is_active: Option<bool>,
    pub include_deleted: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub struct CreateFabricRequest {
    pub name: String,
    pub brand: Option<String>,
    pub description: Option<String>,
    pub price_per_meter_minor: i64,
    pub roll_width_ft: f64,
    pub currency: Option<String>,
    pub is_active: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateFabricRequest {
    pub name: Option<String>,
    pub brand: Option<String>,
    pub description: Option<String>,
    pub price_per_meter_minor: Option<i64>,
    pub roll_width_ft: Option<f64>,
    pub currency: Option<String>,
    pub is_active: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub struct CreateFabricColorRequest {
    pub color_name: String,
    pub hex_color: String,
    pub display_order: Option<i32>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateFabricColorRequest {
    pub color_name: Option<String>,
    pub hex_color: Option<String>,
    pub display_order: Option<i32>,
}
