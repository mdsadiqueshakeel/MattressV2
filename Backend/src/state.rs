use std::sync::Arc;

use sqlx::PgPool;

use crate::{
    config::AppConfig,
    services::{cache::CatalogCache, media::MediaService},
};

#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub config: AppConfig,
    pub http_client: reqwest::Client,
    pub media: Arc<MediaService>,
    pub catalog_cache: Arc<CatalogCache>,
}
