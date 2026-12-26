use axum::{
    middleware::from_fn_with_state,
    routing::{get, post},
    Router,
};

use crate::{
    controllers::{delivery_portal, orders},
    middleware::auth::require_auth,
    state::AppState,
};

/// Authenticated customer order routes (`/api/v1/orders/*`).
pub fn router(state: AppState) -> Router<AppState> {
    Router::new()
        .route("/", get(orders::list_my_orders).post(orders::place_order))
        .route("/{id}", get(orders::get_my_order))
        .route("/{id}/cancel", post(orders::cancel_my_order))
        .route(
            "/{id}/tracking",
            get(delivery_portal::get_customer_order_tracking),
        )
        .route_layer(from_fn_with_state(state, require_auth))
}
