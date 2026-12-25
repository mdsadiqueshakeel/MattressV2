use axum::{
    middleware::from_fn_with_state,
    routing::{get, post},
    Router,
};

use crate::{
    controllers::{auth, oauth},
    middleware::auth::require_auth,
    state::AppState,
};

pub fn router(state: AppState) -> Router<AppState> {
    let protected = Router::new()
        .route("/me", get(auth::me))
        .route_layer(from_fn_with_state(state, require_auth));

    Router::new()
        .route("/signup", post(auth::signup))
        .route("/login", post(auth::login))
        .route("/oauth/google", get(oauth::google_start))
        .route("/oauth/google/callback", get(oauth::google_callback))
        .route("/oauth/complete-profile", post(oauth::complete_profile))
        .merge(protected)
}
