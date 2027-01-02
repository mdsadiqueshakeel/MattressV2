use std::sync::Arc;

use tokio::net::TcpListener;
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt, EnvFilter};

use mattress_backend::{
    config::AppConfig,
    db, routes,
    services::{
        cache::CatalogCache,
        media::{LocalMediaStorage, MediaService},
    },
    state::AppState,
};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    // Load Backend/.env before configuring tracing so RUST_LOG is respected.
    dotenvy::dotenv().ok();

    let env_filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("mattress_backend=debug,tower_http=info,sqlx=warn"));

    tracing_subscriber::registry()
        .with(env_filter)
        .with(tracing_subscriber::fmt::layer())
        .init();

    let config = AppConfig::from_env()?;
    let addr = config.bind_addr()?;

    if let Some(ref smtp) = config.smtp {
        tracing::info!(
            host = %smtp.host,
            port = smtp.port,
            username = %smtp.username,
            from_email = %smtp.from_email,
            app_password_len = smtp.app_password.len(),
            "SMTP email transport configured"
        );
        if smtp.host.contains("gmail.com") && smtp.app_password.len() != 16 {
            tracing::warn!(
                app_password_len = smtp.app_password.len(),
                "Gmail App Passwords are always 16 characters; check SMTP_APP_PASSWORD in Backend/.env"
            );
        }
    }

    // Ensure local media subdirectories exist before serving requests.
    let local_storage = Arc::new(LocalMediaStorage::new(
        config.media.upload_dir.clone(),
        config.media.base_url.clone(),
    ));
    local_storage.ensure_directories().await?;
    tracing::info!(
        upload_dir = %config.media.upload_dir.display(),
        base_url = %config.media.base_url,
        max_upload_bytes = config.media.max_upload_bytes,
        max_output_bytes = config.media.max_output_bytes,
        "media storage initialized"
    );
    let media = Arc::new(MediaService::new(config.media.clone(), local_storage));

    tracing::info!(
        max_connections = config.db_max_connections,
        "connecting to PostgreSQL database..."
    );
    let pool = db::init_pool(&config.db_uri, config.db_max_connections).await?;
    tracing::info!("PostgreSQL connection established");

    if config.run_migrations {
        tracing::info!("running database migrations...");
        db::run_migrations(&pool).await?;
        tracing::info!("database migrations up to date");
    }

    let http_client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()?;

    let app_state = AppState {
        db: pool.clone(),
        config,
        http_client,
        media,
        catalog_cache: Arc::new(CatalogCache::default()),
    };

    let router = routes::build_router(app_state);
    let listener = TcpListener::bind(addr).await?;
    tracing::info!(%addr, "DIY Mattress backend listening");

    axum::serve(
        listener,
        router.into_make_service_with_connect_info::<std::net::SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown_signal())
    .await?;

    pool.close().await;
    tracing::info!("server shut down gracefully");
    Ok(())
}

async fn shutdown_signal() {
    let ctrl_c = async {
        tokio::signal::ctrl_c()
            .await
            .expect("failed to install Ctrl+C handler");
    };

    #[cfg(unix)]
    let terminate = async {
        tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
            .expect("failed to install SIGTERM handler")
            .recv()
            .await;
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }

    tracing::info!("shutdown signal received");
}
