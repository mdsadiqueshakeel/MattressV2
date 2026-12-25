use chrono::{DateTime, Utc};
use serde::Serialize;
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct Mattress {
    pub id: Uuid,
    pub slug: String,
    pub name: String,
    pub tagline: Option<String>,
    pub description: Option<String>,
    pub firmness_score: i16,
    pub height_cm: f64,
    pub base_price_minor: i64,
    pub currency: String,
    pub model_3d_url: Option<String>,
    pub thumbnail_url: Option<String>,
    pub is_active: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct MattressSize {
    pub id: Uuid,
    pub mattress_id: Uuid,
    pub code: String,
    pub label: String,
    pub length_cm: f64,
    pub width_cm: f64,
    pub price_delta_minor: i64,
    pub sku: String,
    pub stock_qty: i32,
}

#[derive(Debug, Clone, Serialize)]
pub struct MattressDetail {
    #[serde(flatten)]
    pub mattress: Mattress,
    pub sizes: Vec<MattressSize>,
}
