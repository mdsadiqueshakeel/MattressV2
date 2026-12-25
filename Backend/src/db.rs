use std::time::Duration;

use sqlx::postgres::{PgConnectOptions, PgPoolOptions, PgSslMode};
use sqlx::{migrate::MigrateError, PgPool};
use std::str::FromStr;

#[derive(Debug, thiserror::Error)]
pub enum DbInitError {
    #[error("Failed to parse PostgreSQL URI: {0}")]
    InvalidUri(#[source] sqlx::Error),
    #[error("Failed to connect to PostgreSQL: {0}")]
    Connect(#[source] sqlx::Error),
    #[error("Database migration failed: {0}")]
    Migrate(#[from] MigrateError),
}

/// Initializes a pooled PostgreSQL connection using the URI from `DB_URI`.
/// TLS defaults to `Prefer` (works cleanly with Supabase pooler and local Postgres).
pub async fn init_pool(db_uri: &str, max_connections: u32) -> Result<PgPool, DbInitError> {
    let mut connect_options =
        PgConnectOptions::from_str(db_uri).map_err(DbInitError::InvalidUri)?;

    // Ensure SSL is preferred if the URI didn't explicitly specify sslmode.
    if !db_uri.contains("sslmode=") {
        connect_options = connect_options.ssl_mode(PgSslMode::Prefer);
    }

    let pool = PgPoolOptions::new()
        .max_connections(max_connections)
        .min_connections(1)
        .acquire_timeout(Duration::from_secs(10))
        .idle_timeout(Duration::from_secs(300))
        .max_lifetime(Duration::from_secs(1800))
        .connect_with(connect_options)
        .await
        .map_err(DbInitError::Connect)?;

    // Verify the connection immediately on startup.
    sqlx::query("SELECT 1")
        .execute(&pool)
        .await
        .map_err(DbInitError::Connect)?;

    Ok(pool)
}

/// Runs embedded SQL migrations from `Backend/migrations/`.
pub async fn run_migrations(pool: &PgPool) -> Result<(), DbInitError> {
    sqlx::migrate!("./migrations").run(pool).await?;
    Ok(())
}
