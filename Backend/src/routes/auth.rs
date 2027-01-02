use std::time::Duration;

use axum::{
    middleware::from_fn_with_state,
    routing::{get, patch, post},
    Router,
};

use crate::{
    controllers::{auth, oauth, password_reset, profile},
    middleware::{
        auth::require_auth,
        rate_limit::{rate_limit, RateLimiter},
    },
    state::AppState,
};

pub fn router(state: AppState) -> Router<AppState> {
    let auth_limiter = RateLimiter::new(30, Duration::from_secs(60));
    let reset_limiter = RateLimiter::new(10, Duration::from_secs(60));

    let reset_routes = Router::new()
        .route("/forgot-password", post(password_reset::forgot_password))
        .route("/reset-password", post(password_reset::reset_password))
        .route_layer(from_fn_with_state(reset_limiter, rate_limit));

    let public_auth = Router::new()
        .route("/signup", post(auth::signup))
        .route("/login", post(auth::login))
        .route("/oauth/google", get(oauth::google_start))
        .route("/oauth/google/callback", get(oauth::google_callback))
        .route("/oauth/complete-profile", post(oauth::complete_profile))
        .route_layer(from_fn_with_state(auth_limiter, rate_limit));

    let protected = Router::new()
        .route("/me", get(auth::me))
        .route("/profile", patch(profile::update_profile))
        .route("/verify-password", post(profile::verify_current_password))
        .route("/change-password", post(profile::change_password))
        .route_layer(from_fn_with_state(state, require_auth));

    Router::new()
        .merge(reset_routes)
        .merge(public_auth)
        .merge(protected)
}
