use std::env;
use std::net::SocketAddr;

use thiserror::Error;

#[derive(Debug, Clone)]
pub struct GoogleOAuthConfig {
    pub client_id: String,
    pub client_secret: String,
    pub redirect_uri: String,
}

#[derive(Debug, Clone)]
pub struct SmtpConfig {
    pub host: String,
    pub port: u16,
    pub username: String,
    pub app_password: String,
    pub from_email: String,
    pub from_name: String,
    pub reset_expires_minutes: u64,
}

#[derive(Debug, Clone)]
pub struct AppConfig {
    pub host: String,
    pub port: u16,
    pub db_uri: String,
    pub db_max_connections: u32,
    pub run_migrations: bool,
    pub allowed_origins: Vec<String>,
    pub jwt_secret: String,
    pub jwt_expires_in_hours: u64,
    pub oauth_frontend_url: String,
    pub google_oauth: Option<GoogleOAuthConfig>,
    pub smtp: Option<SmtpConfig>,
}

#[derive(Debug, Error)]
pub enum ConfigError {
    #[error("Missing required environment variable: {0}")]
    MissingVar(&'static str),
    #[error("Invalid value for {var}: {value}")]
    InvalidVar { var: &'static str, value: String },
    #[error("Invalid server bind address: {0}")]
    InvalidAddr(String),
}

impl AppConfig {
    pub fn from_env() -> Result<Self, ConfigError> {
        let host = env::var("HOST").unwrap_or_else(|_| "0.0.0.0".to_string());

        let port = match env::var("PORT") {
            Ok(val) => val.parse::<u16>().map_err(|_| ConfigError::InvalidVar {
                var: "PORT",
                value: val,
            })?,
            Err(_) => 8080,
        };

        // Prefer DB_URI (as configured in Backend/.env), with DATABASE_URL fallback.
        let db_uri = env::var("DB_URI")
            .or_else(|_| env::var("DATABASE_URL"))
            .map_err(|_| ConfigError::MissingVar("DB_URI"))?;

        if db_uri.trim().is_empty() {
            return Err(ConfigError::MissingVar("DB_URI"));
        }

        let db_max_connections = match env::var("DB_MAX_CONNECTIONS") {
            Ok(val) => val.parse::<u32>().map_err(|_| ConfigError::InvalidVar {
                var: "DB_MAX_CONNECTIONS",
                value: val,
            })?,
            Err(_) => 10,
        };

        let run_migrations = match env::var("RUN_MIGRATIONS") {
            Ok(val) => matches!(val.trim().to_ascii_lowercase().as_str(), "1" | "true" | "yes"),
            Err(_) => true,
        };

        let mut allowed_origins = Vec::new();
        let prod_frontend = env::var("PROD_FRONTEND_URL")
            .ok()
            .map(|v| v.trim().trim_end_matches('/').to_string())
            .filter(|v| !v.is_empty());
        if let Some(ref prod) = prod_frontend {
            allowed_origins.push(prod.clone());
        }

        let dev_frontend = env::var("DEV_FRONTEND_URL")
            .unwrap_or_else(|_| "http://localhost:5173".to_string());
        let dev_trimmed = dev_frontend.trim().trim_end_matches('/').to_string();
        if !dev_trimmed.is_empty() && !allowed_origins.contains(&dev_trimmed) {
            allowed_origins.push(dev_trimmed.clone());
        }

        let oauth_frontend_url = env::var("OAUTH_FRONTEND_URL")
            .ok()
            .map(|v| v.trim().trim_end_matches('/').to_string())
            .filter(|v| !v.is_empty())
            .or_else(|| {
                if !dev_trimmed.is_empty() {
                    Some(dev_trimmed.clone())
                } else {
                    prod_frontend.clone()
                }
            })
            .unwrap_or_else(|| "http://localhost:5173".to_string());

        let jwt_secret = env::var("JWT_SECRET").map_err(|_| ConfigError::MissingVar("JWT_SECRET"))?;
        if jwt_secret.trim().len() < 32 {
            return Err(ConfigError::InvalidVar {
                var: "JWT_SECRET",
                value: "must be at least 32 characters long".to_string(),
            });
        }

        let jwt_expires_in_hours = match env::var("JWT_EXPIRES_IN_HOURS") {
            Ok(val) => {
                let parsed = val.parse::<u64>().map_err(|_| ConfigError::InvalidVar {
                    var: "JWT_EXPIRES_IN_HOURS",
                    value: val.clone(),
                })?;
                if parsed == 0 {
                    return Err(ConfigError::InvalidVar {
                        var: "JWT_EXPIRES_IN_HOURS",
                        value: "must be greater than 0".to_string(),
                    });
                }
                parsed
            }
            Err(_) => 24,
        };

        let google_client_id = optional_non_empty("GOOGLE_CLIENT_ID");
        let google_client_secret = optional_non_empty("GOOGLE_CLIENT_SECRET");
        let google_redirect_uri = optional_non_empty("GOOGLE_REDIRECT_URI");

        let google_oauth = match (google_client_id, google_client_secret, google_redirect_uri) {
            (Some(client_id), Some(client_secret), Some(redirect_uri)) => Some(GoogleOAuthConfig {
                client_id,
                client_secret,
                redirect_uri,
            }),
            (None, None, None) => None,
            _ => {
                return Err(ConfigError::InvalidVar {
                    var: "GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REDIRECT_URI",
                    value: "all three must be set together to enable Google OAuth".to_string(),
                });
            }
        };

        let smtp = match optional_non_empty("SMTP_APP_PASSWORD") {
            Some(raw_app_password) => {
                // Google displays 16-char App Passwords in groups with spaces (e.g. "abcd efgh ...").
                // Strip quotes and all whitespace so SMTP auth receives the exact continuous secret.
                let app_password: String = raw_app_password
                    .trim_matches(|c| c == '"' || c == '\'')
                    .chars()
                    .filter(|c| !c.is_whitespace())
                    .collect();

                if app_password.is_empty() {
                    return Err(ConfigError::InvalidVar {
                        var: "SMTP_APP_PASSWORD",
                        value: "must not be empty".to_string(),
                    });
                }

                let smtp_host = optional_non_empty("SMTP_HOST")
                    .map(|v| v.trim_matches(|c| c == '"' || c == '\'').to_string())
                    .unwrap_or_else(|| "smtp.gmail.com".to_string());

                let smtp_port = match env::var("SMTP_PORT") {
                    Ok(val) => val.trim().parse::<u16>().map_err(|_| ConfigError::InvalidVar {
                        var: "SMTP_PORT",
                        value: val,
                    })?,
                    Err(_) => 587,
                };

                let username = optional_non_empty("SMTP_USERNAME")
                    .map(|v| v.trim_matches(|c| c == '"' || c == '\'').to_string())
                    .unwrap_or_else(|| "diymattress1@gmail.com".to_string());
                let from_email = optional_non_empty("SMTP_FROM_EMAIL")
                    .map(|v| v.trim_matches(|c| c == '"' || c == '\'').to_string())
                    .unwrap_or_else(|| username.clone());
                let from_name = optional_non_empty("SMTP_FROM_NAME")
                    .map(|v| v.trim_matches(|c| c == '"' || c == '\'').to_string())
                    .unwrap_or_else(|| "DIY Mattress".to_string());

                let reset_expires_minutes = match env::var("PASSWORD_RESET_EXPIRES_MINUTES") {
                    Ok(val) => {
                        let parsed = val.trim().parse::<u64>().map_err(|_| ConfigError::InvalidVar {
                            var: "PASSWORD_RESET_EXPIRES_MINUTES",
                            value: val.clone(),
                        })?;
                        if !(5..=120).contains(&parsed) {
                            return Err(ConfigError::InvalidVar {
                                var: "PASSWORD_RESET_EXPIRES_MINUTES",
                                value: "must be between 5 and 120".to_string(),
                            });
                        }
                        parsed
                    }
                    Err(_) => 5,
                };

                Some(SmtpConfig {
                    host: smtp_host,
                    port: smtp_port,
                    username,
                    app_password,
                    from_email,
                    from_name,
                    reset_expires_minutes,
                })
            }
            None => None,
        };

        Ok(Self {
            host,
            port,
            db_uri,
            db_max_connections,
            run_migrations,
            allowed_origins,
            jwt_secret,
            jwt_expires_in_hours,
            oauth_frontend_url,
            google_oauth,
            smtp,
        })
    }

    pub fn bind_addr(&self) -> Result<SocketAddr, ConfigError> {
        let raw = format!("{}:{}", self.host, self.port);
        raw.parse::<SocketAddr>()
            .map_err(|_| ConfigError::InvalidAddr(raw))
    }
}

fn optional_non_empty(var: &str) -> Option<String> {
    env::var(var)
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}
