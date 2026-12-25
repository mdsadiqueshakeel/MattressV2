use axum::{routing::get, Router};

use crate::{controllers::mattresses, state::AppState};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(mattresses::list_mattresses))
        .route("/{slug}", get(mattresses::get_mattress_by_slug))
}
