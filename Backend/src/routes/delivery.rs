use axum::{
    middleware::from_fn_with_state,
    routing::{get, patch, post},
    Extension, Json, Router,
};
use serde::Serialize;

use crate::{
    controllers::delivery_portal,
    middleware::auth::{require_auth, require_roles},
    models::user::{AuthUser, UserRole},
    state::AppState,
};

const DELIVERY_ROLES: &[UserRole] = &[UserRole::Delivery, UserRole::Admin];

#[derive(Serialize)]
struct RoleCheckResponse {
    status: &'static str,
    role: UserRole,
    email: String,
}

async fn check_access(Extension(auth_user): Extension<AuthUser>) -> Json<RoleCheckResponse> {
    Json(RoleCheckResponse {
        status: "ok",
        role: auth_user.role,
        email: auth_user.email,
    })
}

/// Delivery Partner routes (`/api/v1/delivery/*`) — accessible to `delivery` and `admin`.
pub fn router(state: AppState) -> Router<AppState> {
    Router::new()
        .route("/me", get(check_access))
        .route("/orders", get(delivery_portal::list_assigned_orders))
        .route("/orders/{id}", get(delivery_portal::get_assigned_order))
        .route(
            "/orders/{id}/status",
            patch(delivery_portal::update_assigned_order_status),
        )
        .route(
            "/orders/{id}/delivery-attempt",
            post(delivery_portal::record_delivery_attempt),
        )
        .route(
            "/orders/{id}/collect-cash",
            post(delivery_portal::collect_cash_as_partner),
        )
        // Layer order in Axum: last added runs first (`require_auth` -> `require_roles`).
        .route_layer(from_fn_with_state(DELIVERY_ROLES, require_roles))
        .route_layer(from_fn_with_state(state, require_auth))
}
