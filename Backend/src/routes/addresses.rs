use std::time::Duration;

use axum::{
    middleware::from_fn_with_state,
    routing::{get, patch},
    Router,
};

use crate::{
    controllers::addresses,
    middleware::{
        auth::require_auth,
        rate_limit::{rate_limit, RateLimiter},
    },
    state::AppState,
};

/// Delivery address routes (`/api/v1/addresses/*`) — strictly authenticated.
pub fn router(state: AppState) -> Router<AppState> {
    let geo_limiter = RateLimiter::new(60, Duration::from_secs(60));

    let geo_routes = Router::new()
        .route("/reverse-geocode", get(addresses::reverse_geocode))
        .route("/search", get(addresses::search_places))
        .route_layer(from_fn_with_state(geo_limiter, rate_limit));

    Router::new()
        .route(
            "/",
            get(addresses::list_addresses).post(addresses::create_address),
        )
        .merge(geo_routes)
        .route(
            "/{id}",
            get(addresses::get_address)
                .patch(addresses::update_address)
                .delete(addresses::delete_address),
        )
        .route("/{id}/default", patch(addresses::set_default_address))
        .route_layer(from_fn_with_state(state, require_auth))
}
