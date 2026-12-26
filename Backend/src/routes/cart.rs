use axum::{
    middleware::from_fn_with_state,
    routing::{get, patch, post},
    Router,
};

use crate::{controllers::cart, middleware::auth::require_auth, state::AppState};

/// Authenticated persistent shopping cart routes (`/api/v1/cart/*`).
pub fn router(state: AppState) -> Router<AppState> {
    Router::new()
        .route("/", get(cart::get_cart).delete(cart::clear_cart))
        .route("/studio", post(cart::add_studio))
        .route("/items", post(cart::add_item))
        .route(
            "/items/{item_id}",
            patch(cart::update_item).delete(cart::remove_item),
        )
        .route("/merge", post(cart::merge_guest_cart))
        .route_layer(from_fn_with_state(state, require_auth))
}
