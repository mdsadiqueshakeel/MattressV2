use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct FoamMaterial {
    pub id: Uuid,
    pub name: String,
    pub category: String,
    pub description: Option<String>,
    pub base_sheet_length_ft: f64,
    pub base_sheet_width_ft: f64,
    pub pricing_strategy: String,
    pub texture_image_url: Option<String>,
    pub is_active: bool,
    pub is_deleted: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct FoamImage {
    pub id: Uuid,
    pub foam_id: Uuid,
    pub image_url: String,
    pub is_primary: bool,
    pub display_order: i32,
    pub width: Option<i32>,
    pub height: Option<i32>,
    pub size_bytes: Option<i64>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct FoamDensityRange {
    pub id: Uuid,
    pub foam_id: Uuid,
    pub range_name: String,
    pub min_density: f64,
    pub max_density: f64,
    pub price_per_mm_minor: i64,
    pub display_order: i32,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct FoamDensityPrice {
    pub id: Uuid,
    pub foam_id: Uuid,
    pub density: f64,
    pub price_per_mm_minor: i64,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct FoamThicknessPrice {
    pub id: Uuid,
    pub foam_id: Uuid,
    pub thickness_mm: i32,
    pub fixed_price_minor: i64,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize)]
pub struct FoamDetail {
    #[serde(flatten)]
    pub foam: FoamMaterial,
    pub available_thickness_mm: Vec<i32>,
    pub density_ranges: Vec<FoamDensityRange>,
    pub density_prices: Vec<FoamDensityPrice>,
    pub thickness_prices: Vec<FoamThicknessPrice>,
    pub images: Vec<FoamImage>,
}

#[derive(Debug, Deserialize)]
pub struct FoamListQuery {
    pub page: Option<i64>,
    pub per_page: Option<i64>,
    pub search: Option<String>,
    pub category: Option<String>,
    pub pricing_strategy: Option<String>,
    pub is_active: Option<bool>,
    pub include_deleted: Option<bool>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct DensityRangeInput {
    pub range_name: String,
    pub min_density: f64,
    pub max_density: f64,
    pub price_per_mm_minor: i64,
    pub display_order: Option<i32>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct DensityPriceInput {
    pub density: f64,
    pub price_per_mm_minor: i64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ThicknessPriceInput {
    pub thickness_mm: i32,
    pub fixed_price_minor: i64,
}

#[derive(Debug, Deserialize)]
pub struct CreateFoamRequest {
    pub name: String,
    pub category: String,
    pub description: Option<String>,
    pub base_sheet_length_ft: Option<f64>,
    pub base_sheet_width_ft: Option<f64>,
    pub pricing_strategy: String,
    pub available_thickness_mm: Option<Vec<i32>>,
    pub density_ranges: Option<Vec<DensityRangeInput>>,
    pub density_prices: Option<Vec<DensityPriceInput>>,
    pub thickness_prices: Option<Vec<ThicknessPriceInput>>,
    pub is_active: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateFoamRequest {
    pub name: Option<String>,
    pub category: Option<String>,
    pub description: Option<String>,
    pub base_sheet_length_ft: Option<f64>,
    pub base_sheet_width_ft: Option<f64>,
    pub pricing_strategy: Option<String>,
    pub available_thickness_mm: Option<Vec<i32>>,
    /// When `Some(...)`, replaces existing rows transactionally (empty vec clears them).
    pub density_ranges: Option<Vec<DensityRangeInput>>,
    pub density_prices: Option<Vec<DensityPriceInput>>,
    pub thickness_prices: Option<Vec<ThicknessPriceInput>>,
    pub is_active: Option<bool>,
}
