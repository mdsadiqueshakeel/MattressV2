use std::time::Duration;

use axum::{
    middleware::from_fn_with_state,
    routing::{get, post},
    Router,
};

use crate::{
    controllers::customizer,
    middleware::rate_limit::{rate_limit, RateLimiter},
    state::AppState,
};

pub fn router() -> Router<AppState> {
    let config_limiter = RateLimiter::new(20, Duration::from_secs(60));
    let write_route = Router::new()
        .route("/configs", post(customizer::create_configuration))
        .route_layer(from_fn_with_state(config_limiter, rate_limit));

    Router::new()
        .route("/materials", get(crate::services::studio::materials))
        .route("/quote", post(crate::services::studio::quote))
        .route("/options", get(customizer::list_options))
        .merge(write_route)
        .route("/configs/{id}", get(customizer::get_configuration))
}
