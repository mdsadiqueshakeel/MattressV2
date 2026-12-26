use axum::{middleware::from_fn_with_state, routing::get, Router};

use crate::{controllers::delivery_portal, middleware::auth::require_auth, state::AppState};

/// Authenticated customer order tracking routes (`/api/v1/orders/*`).
pub fn router(state: AppState) -> Router<AppState> {
    Router::new()
        .route(
            "/{id}/tracking",
            get(delivery_portal::get_customer_order_tracking),
        )
        .route_layer(from_fn_with_state(state, require_auth))
}
