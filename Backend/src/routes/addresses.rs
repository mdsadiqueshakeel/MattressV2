use axum::{
    middleware::from_fn_with_state,
    routing::{get, patch},
    Router,
};

use crate::{controllers::addresses, middleware::auth::require_auth, state::AppState};

/// Delivery address routes (`/api/v1/addresses/*`) — strictly authenticated.
pub fn router(state: AppState) -> Router<AppState> {
    Router::new()
        .route(
            "/",
            get(addresses::list_addresses).post(addresses::create_address),
        )
        .route("/reverse-geocode", get(addresses::reverse_geocode))
        .route("/search", get(addresses::search_places))
        .route(
            "/{id}",
            get(addresses::get_address)
                .patch(addresses::update_address)
                .delete(addresses::delete_address),
        )
        .route("/{id}/default", patch(addresses::set_default_address))
        .route_layer(from_fn_with_state(state, require_auth))
}
