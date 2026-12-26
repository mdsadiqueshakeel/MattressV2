use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct ProductImage {
    pub id: Uuid,
    pub product_id: Uuid,
    pub image_url: String,
    pub is_primary: bool,
    pub display_order: i32,
    pub width: Option<i32>,
    pub height: Option<i32>,
    pub size_bytes: Option<i64>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct Product {
    pub id: Uuid,
    pub name: String,
    pub slug: String,
    pub category: String,
    pub short_description: Option<String>,
    pub description: Option<String>,
    pub actual_price_minor: i64,
    pub discounted_price_minor: Option<i64>,
    pub selling_price_minor: i64,
    pub currency: String,
    pub specifications: Value,
    pub is_active: bool,
    pub is_featured: bool,
    pub is_deleted: bool,
    pub stock_quantity: i32,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ProductDetail {
    #[serde(flatten)]
    pub product: Product,
    pub images: Vec<ProductImage>,
}

#[derive(Debug, Deserialize)]
pub struct ProductListQuery {
    pub page: Option<i64>,
    pub per_page: Option<i64>,
    pub search: Option<String>,
    pub category: Option<String>,
    pub is_active: Option<bool>,
    pub is_featured: Option<bool>,
    pub include_deleted: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub struct CreateProductRequest {
    pub name: String,
    pub slug: Option<String>,
    pub category: String,
    pub short_description: Option<String>,
    pub description: Option<String>,
    pub actual_price_minor: i64,
    pub discounted_price_minor: Option<i64>,
    pub currency: Option<String>,
    pub specifications: Option<Value>,
    pub is_active: Option<bool>,
    pub is_featured: Option<bool>,
    pub stock_quantity: Option<i32>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateProductRequest {
    pub name: Option<String>,
    pub slug: Option<String>,
    pub category: Option<String>,
    pub short_description: Option<String>,
    pub description: Option<String>,
    pub actual_price_minor: Option<i64>,
    /// Use double-option semantics via explicit `clear_discount` flag for clarity in JSON.
    pub discounted_price_minor: Option<i64>,
    pub clear_discount: Option<bool>,
    pub currency: Option<String>,
    pub specifications: Option<Value>,
    pub is_active: Option<bool>,
    pub is_featured: Option<bool>,
    pub stock_quantity: Option<i32>,
}

#[derive(Debug, Deserialize)]
pub struct ToggleFeaturedRequest {
    pub is_featured: bool,
}

#[derive(Debug, Deserialize)]
pub struct UpdateProductImageRequest {
    pub is_primary: Option<bool>,
    pub display_order: Option<i32>,
}

#[derive(Debug, Deserialize)]
pub struct UploadImageQuery {
    pub is_primary: Option<bool>,
    pub display_order: Option<i32>,
    /// Optional image ID to replace in-place (keeps slot, deletes old file after DB commit).
    pub replace_image_id: Option<Uuid>,
}
