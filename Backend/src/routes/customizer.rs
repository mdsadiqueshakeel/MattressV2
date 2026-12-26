use axum::{
    routing::{get, post},
    Router,
};

use crate::{controllers::customizer, state::AppState};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/materials", get(crate::services::studio::materials))
        .route("/quote", post(crate::services::studio::quote))
        .route("/options", get(customizer::list_options))
        .route("/configs", post(customizer::create_configuration))
        .route("/configs/{id}", get(customizer::get_configuration))
}
