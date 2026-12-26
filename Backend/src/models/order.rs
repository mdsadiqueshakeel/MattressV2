use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct Order {
    pub id: Uuid,
    pub order_number: String,
    pub user_id: Uuid,
    pub customer_name: String,
    pub customer_email: String,
    pub customer_phone: Option<String>,
    pub delivery_address_snapshot: Value,
    pub subtotal_minor: i64,
    pub discount_minor: i64,
    pub total_minor: i64,
    pub currency: String,
    pub payment_status: String,
    pub payment_method: String,
    pub delivery_status: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct OrderItem {
    pub id: Uuid,
    pub order_id: Uuid,
    pub product_id: Option<Uuid>,
    pub item_type: String,
    pub product_name_snapshot: String,
    pub quantity: i32,
    pub unit_price_minor: i64,
    pub discount_minor: i64,
    pub final_amount_minor: i64,
    pub configuration_snapshot: Value,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct OrderStatusHistory {
    pub id: Uuid,
    pub order_id: Uuid,
    pub previous_status: Option<String>,
    pub new_status: String,
    pub changed_by: Option<Uuid>,
    pub note: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct PaymentRecord {
    pub id: Uuid,
    pub order_id: Uuid,
    pub payment_method: String,
    pub amount_minor: i64,
    pub currency: String,
    pub status: String,
    pub provider_reference: Option<String>,
    pub collected_by: Option<Uuid>,
    pub collected_at: Option<DateTime<Utc>>,
    pub note: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct DeliveryAssignment {
    pub id: Uuid,
    pub order_id: Uuid,
    pub delivery_partner_id: Uuid,
    pub partner_name: String,
    pub partner_email: String,
    pub partner_phone: Option<String>,
    pub partner_avatar_url: Option<String>,
    pub assigned_by: Option<Uuid>,
    pub assigned_at: DateTime<Utc>,
    pub assignment_status: String,
    pub unassigned_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct DeliveryAttempt {
    pub id: Uuid,
    pub order_id: Uuid,
    pub delivery_partner_id: Uuid,
    pub attempt_number: i32,
    pub status: String,
    pub note: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize)]
pub struct OrderDetail {
    #[serde(flatten)]
    pub order: Order,
    pub items: Vec<OrderItem>,
    pub payments: Vec<PaymentRecord>,
    pub total_collected_minor: i64,
    pub outstanding_minor: i64,
    pub current_assignment: Option<DeliveryAssignment>,
    pub assignment_history: Vec<DeliveryAssignment>,
    pub status_history: Vec<OrderStatusHistory>,
    pub delivery_attempts: Vec<DeliveryAttempt>,
}

#[derive(Debug, Clone, Serialize)]
pub struct PublicDeliveryPartnerInfo {
    pub id: Uuid,
    pub full_name: String,
    pub phone: Option<String>,
    pub avatar_url: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct CustomerOrderTracking {
    pub order_id: Uuid,
    pub order_number: String,
    pub delivery_status: String,
    pub payment_status: String,
    pub payment_method: String,
    pub total_minor: i64,
    pub currency: String,
    pub assigned_delivery_partner: Option<PublicDeliveryPartnerInfo>,
    pub status_history: Vec<OrderStatusHistory>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct OrderListQuery {
    pub page: Option<i64>,
    pub per_page: Option<i64>,
    pub search: Option<String>,
    pub payment_status: Option<String>,
    pub delivery_status: Option<String>,
    pub payment_method: Option<String>,
    pub from_date: Option<String>,
    pub to_date: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateOrderStatusRequest {
    pub status: String,
    pub note: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct AssignDeliveryRequest {
    pub delivery_partner_id: Uuid,
    pub note: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CollectCashRequest {
    pub amount_minor: i64,
    pub note: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct DeliveryAttemptRequest {
    pub status: String,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct RecentOrderSummary {
    pub id: Uuid,
    pub order_number: String,
    pub customer_name: String,
    pub date: DateTime<Utc>,
    pub total_amount_minor: i64,
    pub currency: String,
    pub payment_status: String,
    pub delivery_status: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct DashboardStats {
    pub total_orders: i64,
    pub total_products: i64,
    pub total_foam_materials: i64,
    pub total_fabrics: i64,
    pub total_amount_collected: i64,
    pub total_amount_pending: i64,
    pub currency: &'static str,
    pub accounting_note: &'static str,
    pub recent_orders: Vec<RecentOrderSummary>,
}

#[derive(Debug, Deserialize)]
pub struct CreateDeliveryPartnerRequest {
    pub full_name: String,
    pub email: String,
    pub phone: String,
    pub password: String,
}

#[derive(Debug, Deserialize)]
pub struct UpdateDeliveryPartnerRequest {
    pub full_name: Option<String>,
    pub email: Option<String>,
    pub phone: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateDeliveryPartnerStatusRequest {
    pub is_active: bool,
}

#[derive(Debug, Deserialize)]
pub struct ResetDeliveryPartnerPasswordRequest {
    pub new_password: String,
}

#[derive(Debug, Deserialize)]
pub struct DeliveryPartnerListQuery {
    pub page: Option<i64>,
    pub per_page: Option<i64>,
    pub search: Option<String>,
    pub is_active: Option<bool>,
}
