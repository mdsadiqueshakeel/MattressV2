mod addresses;
mod admin;
mod auth;
mod cart;
mod customizer;
mod delivery;
mod health;
mod mattresses;
mod orders;
mod products;

use axum::{
    extract::Request,
    http::{header, HeaderValue, Method},
    middleware::{self, Next},
    response::Response,
    routing::get,
    Router,
};
use tower_http::{
    compression::CompressionLayer,
    cors::{AllowOrigin, CorsLayer},
    services::ServeDir,
    trace::TraceLayer,
};

use crate::state::AppState;

async fn security_headers(req: Request, next: Next) -> Response {
    let is_media = req.uri().path().starts_with("/media/");
    let mut res = next.run(req).await;
    let headers = res.headers_mut();
    headers.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    headers.insert(header::X_FRAME_OPTIONS, HeaderValue::from_static("DENY"));
    headers.insert(
        header::REFERRER_POLICY,
        HeaderValue::from_static("strict-origin-when-cross-origin"),
    );
    if is_media && !headers.contains_key(header::CACHE_CONTROL) {
        headers.insert(
            header::CACHE_CONTROL,
            HeaderValue::from_static("public, max-age=86400"),
        );
    }
    res
}

pub fn build_router(state: AppState) -> Router {
    let cors = build_cors_layer(&state.config.allowed_origins);
    let media_dir = state.config.media.upload_dir.clone();

    let api_v1 = Router::new()
        .nest("/auth", auth::router(state.clone()))
        .nest("/addresses", addresses::router(state.clone()))
        .nest("/mattresses", mattresses::router())
        .nest("/customizer", customizer::router())
        .nest("/products", products::router())
        .nest("/cart", cart::router(state.clone()))
        .nest("/orders", orders::router(state.clone()))
        .nest("/admin", admin::router(state.clone()))
        .nest("/delivery", delivery::router(state.clone()));

    // Log method + path only (never query strings, so OAuth code/state and address searches aren't logged).
    let trace_layer = TraceLayer::new_for_http().make_span_with(|req: &Request| {
        tracing::info_span!(
            "http_request",
            method = %req.method(),
            path = %req.uri().path(),
        )
    });

    Router::new()
        .route("/health", get(health::liveness))
        .route("/health/db", get(health::readiness))
        .nest_service("/media", ServeDir::new(media_dir))
        .nest("/api/v1", api_v1)
        .layer(middleware::from_fn(security_headers))
        .layer(CompressionLayer::new())
        .layer(trace_layer)
        .layer(cors)
        .with_state(state)
}

fn build_cors_layer(origins: &[String]) -> CorsLayer {
    let parsed: Vec<HeaderValue> = origins
        .iter()
        .filter_map(|origin| origin.parse::<HeaderValue>().ok())
        .collect();

    // Deny-by-default if no valid origin is configured (never fall back to AllowOrigin::any).
    let allow_origin = AllowOrigin::list(parsed);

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
        .allow_headers([
            header::CONTENT_TYPE,
            header::AUTHORIZATION,
            header::ACCEPT,
            header::IF_NONE_MATCH,
        ])
        .expose_headers([header::ETAG])
}
