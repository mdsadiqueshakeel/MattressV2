use axum::{middleware::from_fn_with_state, routing::get, Extension, Json, Router};
use serde::Serialize;

use crate::{
    middleware::auth::{require_auth, require_roles},
    models::user::{AuthUser, UserRole},
    state::AppState,
};

const ADMIN_ROLES: &[UserRole] = &[UserRole::Admin];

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

/// Admin-only routes (`/api/v1/admin/*`).
pub fn router(state: AppState) -> Router<AppState> {
    Router::new()
        .route("/me", get(check_access))
        // Layer order in Axum: last added runs first (`require_auth` -> `require_roles`).
        .route_layer(from_fn_with_state(ADMIN_ROLES, require_roles))
        .route_layer(from_fn_with_state(state, require_auth))
}
