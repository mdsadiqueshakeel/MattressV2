use axum::{
    extract::DefaultBodyLimit,
    middleware::from_fn_with_state,
    routing::{delete, get, patch, post},
    Extension, Json, Router,
};
use serde::Serialize;

use crate::{
    controllers::{
        admin_dashboard, admin_delivery_partners, admin_fabrics, admin_foam, admin_orders,
        admin_products,
    },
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
    // Allow raw multipart uploads up to MAX_UPLOAD_BYTES + 1 MiB header/boundary overhead.
    let upload_body_limit = state
        .media
        .config()
        .max_upload_bytes
        .saturating_add(1024 * 1024);

    let upload_routes = Router::new()
        .route(
            "/products/{id}/images",
            post(admin_products::upload_product_image),
        )
        .route("/foam/{id}/images", post(admin_foam::upload_foam_image))
        .route(
            "/fabrics/{id}/images",
            post(admin_fabrics::upload_fabric_image),
        )
        .route(
            "/fabrics/{id}/colors/{color_id}/texture",
            post(admin_fabrics::upload_fabric_color_texture),
        )
        .route(
            "/delivery-partners/{id}/avatar",
            post(admin_delivery_partners::upload_partner_avatar),
        )
        .layer(DefaultBodyLimit::max(upload_body_limit));

    Router::new()
        // RBAC probe & dashboard
        .route("/me", get(check_access))
        .route(
            "/studio",
            get(crate::services::studio::settings).post(crate::services::studio::save),
        )
        .route("/dashboard", get(admin_dashboard::get_dashboard_stats))
        // Products CRUD + image metadata/delete
        .route(
            "/products",
            get(admin_products::list_products).post(admin_products::create_product),
        )
        .route(
            "/products/{id}",
            get(admin_products::get_product)
                .patch(admin_products::update_product)
                .delete(admin_products::delete_product),
        )
        .route(
            "/products/{id}/featured",
            patch(admin_products::toggle_featured),
        )
        .route(
            "/products/{id}/images/{image_id}",
            patch(admin_products::update_product_image)
                .delete(admin_products::delete_product_image),
        )
        // Foam CRUD + image delete
        .route(
            "/foam",
            get(admin_foam::list_foam).post(admin_foam::create_foam),
        )
        .route(
            "/foam/{id}",
            get(admin_foam::get_foam)
                .patch(admin_foam::update_foam)
                .delete(admin_foam::delete_foam),
        )
        .route(
            "/foam/{id}/images/{image_id}",
            delete(admin_foam::delete_foam_image),
        )
        // Fabrics CRUD + image delete + color variants
        .route(
            "/fabrics",
            get(admin_fabrics::list_fabrics).post(admin_fabrics::create_fabric),
        )
        .route(
            "/fabrics/{id}",
            get(admin_fabrics::get_fabric)
                .patch(admin_fabrics::update_fabric)
                .delete(admin_fabrics::delete_fabric),
        )
        .route(
            "/fabrics/{id}/images/{image_id}",
            delete(admin_fabrics::delete_fabric_image),
        )
        .route(
            "/fabrics/{id}/colors",
            post(admin_fabrics::create_fabric_color),
        )
        .route(
            "/fabrics/{id}/colors/{color_id}",
            patch(admin_fabrics::update_fabric_color).delete(admin_fabrics::delete_fabric_color),
        )
        // Delivery Partners management
        .route(
            "/delivery-partners",
            get(admin_delivery_partners::list_partners)
                .post(admin_delivery_partners::create_partner),
        )
        .route(
            "/delivery-partners/{id}",
            get(admin_delivery_partners::get_partner)
                .patch(admin_delivery_partners::update_partner),
        )
        .route(
            "/delivery-partners/{id}/status",
            patch(admin_delivery_partners::update_partner_status),
        )
        .route(
            "/delivery-partners/{id}/reset-password",
            post(admin_delivery_partners::reset_partner_password),
        )
        // Orders management
        .route("/orders", get(admin_orders::list_orders))
        .route("/orders/{id}", get(admin_orders::get_order))
        .route(
            "/orders/{id}/status",
            patch(admin_orders::update_order_status),
        )
        .route(
            "/orders/{id}/assign-delivery",
            post(admin_orders::assign_delivery_partner),
        )
        .route(
            "/orders/{id}/collect-cash",
            post(admin_orders::collect_cash),
        )
        .route("/orders/{id}/history", get(admin_orders::get_order_history))
        .merge(upload_routes)
        // Layer order in Axum: last added runs first (`require_auth` -> `require_roles`).
        .route_layer(from_fn_with_state(ADMIN_ROLES, require_roles))
        .route_layer(from_fn_with_state(state, require_auth))
}
