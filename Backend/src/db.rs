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
/// Retries transient startup failures caused by high-latency or unstable links.
pub async fn init_pool(db_uri: &str, max_connections: u32) -> Result<PgPool, DbInitError> {
    let mut connect_options =
        PgConnectOptions::from_str(db_uri).map_err(DbInitError::InvalidUri)?;

    // Enforce TLS (`Require`) for remote hosts; allow `Prefer` only for loopback dev databases.
    if !db_uri.contains("sslmode=") {
        let is_local = db_uri.contains("@localhost")
            || db_uri.contains("@127.0.0.1")
            || db_uri.contains("@[::1]");
        connect_options = connect_options.ssl_mode(if is_local {
            PgSslMode::Prefer
        } else {
            PgSslMode::Require
        });
    }

    let max_attempts = 3_u32;
    let mut last_err = None;

    for attempt in 1..=max_attempts {
        let min_conns = max_connections.min(2);
        let pool_result = PgPoolOptions::new()
            .max_connections(max_connections)
            .min_connections(min_conns)
            .test_before_acquire(true)
            .acquire_timeout(Duration::from_secs(30))
            .idle_timeout(Duration::from_secs(600))
            .max_lifetime(Duration::from_secs(1800))
            .connect_with(connect_options.clone())
            .await;

        match pool_result {
            Ok(pool) => match sqlx::query("SELECT 1").execute(&pool).await {
                Ok(_) => return Ok(pool),
                Err(err) => {
                    tracing::warn!(attempt, max_attempts, error = %err, "PostgreSQL health query failed; retrying");
                    last_err = Some(err);
                    pool.close().await;
                }
            },
            Err(err) => {
                tracing::warn!(attempt, max_attempts, error = %err, "PostgreSQL connection attempt failed; retrying");
                last_err = Some(err);
            }
        }

        if attempt < max_attempts {
            tokio::time::sleep(Duration::from_secs(2)).await;
        }
    }

    Err(DbInitError::Connect(
        last_err.expect("last_err is set after failed attempts"),
    ))
}

// /// Runs embedded SQL migrations from `Backend/migrations/`.
// pub async fn run_migrations(pool: &PgPool) -> Result<(), DbInitError> {
//     sqlx::migrate!("./migrations").run(pool).await?;
//     Ok(())
// }
/// Skips automatic migrations for the existing shared development database.
pub async fn run_migrations(_pool: &PgPool) -> Result<(), DbInitError> {
    tracing::warn!("Automatic database migrations skipped");
    Ok(())
}