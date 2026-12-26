use axum::{routing::get, Router};

use crate::{controllers::products, state::AppState};

/// Public storefront product routes (`/api/v1/products/*`).
pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(products::list_products))
        .route("/categories", get(products::list_categories))
        .route("/{id_or_slug}", get(products::get_product))
}
