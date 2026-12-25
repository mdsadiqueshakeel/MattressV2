use axum::{
    middleware::from_fn_with_state,
    routing::{get, patch, post},
    Router,
};

use crate::{
    controllers::{auth, oauth, password_reset, profile},
    middleware::auth::require_auth,
    state::AppState,
};

pub fn router(state: AppState) -> Router<AppState> {
    let protected = Router::new()
        .route("/me", get(auth::me))
        .route("/profile", patch(profile::update_profile))
        .route("/verify-password", post(profile::verify_current_password))
        .route("/change-password", post(profile::change_password))
        .route_layer(from_fn_with_state(state, require_auth));

    Router::new()
        .route("/signup", post(auth::signup))
        .route("/login", post(auth::login))
        .route("/forgot-password", post(password_reset::forgot_password))
        .route("/reset-password", post(password_reset::reset_password))
        .route("/oauth/google", get(oauth::google_start))
        .route("/oauth/google/callback", get(oauth::google_callback))
        .route("/oauth/complete-profile", post(oauth::complete_profile))
        .merge(protected)
}
