mod addresses;
mod admin;
mod auth;
mod customizer;
mod delivery;
mod health;
mod mattresses;

use axum::{
    http::{header, HeaderValue, Method},
    routing::get,
    Router,
};
use tower_http::{
    compression::CompressionLayer,
    cors::{AllowOrigin, CorsLayer},
    trace::TraceLayer,
};

use crate::state::AppState;

pub fn build_router(state: AppState) -> Router {
    let cors = build_cors_layer(&state.config.allowed_origins);

    let api_v1 = Router::new()
        .nest("/auth", auth::router(state.clone()))
        .nest("/addresses", addresses::router(state.clone()))
        .nest("/mattresses", mattresses::router())
        .nest("/customizer", customizer::router())
        .nest("/admin", admin::router(state.clone()))
        .nest("/delivery", delivery::router(state.clone()));

    Router::new()
        .route("/health", get(health::liveness))
        .route("/health/db", get(health::readiness))
        .nest("/api/v1", api_v1)
        .layer(CompressionLayer::new())
        .layer(TraceLayer::new_for_http())
        .layer(cors)
        .with_state(state)
}

fn build_cors_layer(origins: &[String]) -> CorsLayer {
    let parsed: Vec<HeaderValue> = origins
        .iter()
        .filter_map(|origin| origin.parse::<HeaderValue>().ok())
        .collect();

    let allow_origin = if parsed.is_empty() {
        AllowOrigin::any()
    } else {
        AllowOrigin::list(parsed)
    };

    CorsLayer::new()
        .allow_origin(allow_origin)
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PUT,
            Method::PATCH,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers([header::CONTENT_TYPE, header::AUTHORIZATION, header::ACCEPT])
}
