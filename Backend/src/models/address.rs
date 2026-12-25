use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct Address {
    pub id: Uuid,
    pub user_id: Uuid,
    pub label: String,
    pub recipient_name: String,
    pub recipient_phone: String,
    pub house_no: String,
    pub floor: Option<String>,
    pub landmark: Option<String>,
    pub area_locality: Option<String>,
    pub city: String,
    pub state: String,
    pub pincode: String,
    pub country: String,
    pub formatted_address: String,
    pub latitude: f64,
    pub longitude: f64,
    pub is_default: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateAddressRequest {
    pub label: Option<String>,
    pub recipient_name: String,
    pub recipient_phone: String,
    pub house_no: String,
    pub floor: Option<String>,
    pub landmark: Option<String>,
    pub area_locality: Option<String>,
    pub city: String,
    pub state: String,
    pub pincode: String,
    pub country: Option<String>,
    pub formatted_address: String,
    pub latitude: f64,
    pub longitude: f64,
    pub is_default: Option<bool>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UpdateAddressRequest {
    pub label: Option<String>,
    pub recipient_name: Option<String>,
    pub recipient_phone: Option<String>,
    pub house_no: Option<String>,
    pub floor: Option<String>,
    pub landmark: Option<String>,
    pub area_locality: Option<String>,
    pub city: Option<String>,
    pub state: Option<String>,
    pub pincode: Option<String>,
    pub country: Option<String>,
    pub formatted_address: Option<String>,
    pub latitude: Option<f64>,
    pub longitude: Option<f64>,
    pub is_default: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
pub struct GeocodedLocation {
    pub formatted_address: String,
    pub area_locality: String,
    pub city: String,
    pub state: String,
    pub pincode: String,
    pub country: String,
    pub latitude: f64,
    pub longitude: f64,
}
