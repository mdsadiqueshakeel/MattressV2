use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

pub const MAX_CART_ITEM_QUANTITY: i32 = 20;
pub const MAX_MERGE_ITEMS: usize = 50;

#[derive(Debug, Clone, Serialize)]
pub struct CartItemView {
    pub id: Uuid,
    pub product_id: Option<Uuid>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub studio_snapshot: Option<serde_json::Value>,
    pub name: String,
    pub slug: String,
    pub category: String,
    pub image_url: Option<String>,
    pub selected_size: String,
    pub quantity: i32,
    pub unit_actual_price_minor: i64,
    pub unit_discounted_price_minor: Option<i64>,
    pub unit_selling_price_minor: i64,
    pub line_actual_minor: i64,
    pub line_discount_minor: i64,
    pub line_selling_minor: i64,
    pub currency: String,
    pub stock_quantity: i32,
    pub is_active: bool,
    pub is_available: bool,
    pub stock_issue: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize)]
pub struct CartResponse {
    pub items: Vec<CartItemView>,
    pub item_count: i64,
    pub unique_items: usize,
    pub subtotal_minor: i64,
    pub discount_minor: i64,
    pub total_minor: i64,
    pub currency: String,
    pub has_issues: bool,
    pub warnings: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub struct AddCartItemRequest {
    pub product_id: Uuid,
    pub selected_size: Option<String>,
    pub quantity: Option<i32>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateCartItemRequest {
    pub quantity: i32,
}

#[derive(Debug, Clone, Deserialize)]
pub struct MergeCartItemInput {
    pub product_id: Uuid,
    pub selected_size: Option<String>,
    pub quantity: i32,
}

#[derive(Debug, Deserialize)]
pub struct MergeCartRequest {
    pub items: Vec<MergeCartItemInput>,
}

#[derive(Debug, Deserialize)]
pub struct PlaceOrderRequest {
    pub address_id: Uuid,
    pub payment_method: String,
    pub note: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CancelOrderRequest {
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct CustomerOrderSummary {
    pub id: Uuid,
    pub order_number: String,
    pub subtotal_minor: i64,
    pub discount_minor: i64,
    pub total_minor: i64,
    pub currency: String,
    pub payment_status: String,
    pub payment_method: String,
    pub delivery_status: String,
    pub item_count: i64,
    pub unique_items: i64,
    pub preview_item_name: Option<String>,
    pub preview_image_url: Option<String>,
    pub preview_size: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}
