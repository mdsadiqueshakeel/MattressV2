use chrono::Utc;
use jsonwebtoken::{decode, encode, Algorithm, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{error::AppError, models::user::UserRole};

pub const TOKEN_USE_ACCESS: &str = "access";
pub const TOKEN_USE_OAUTH_ONBOARDING: &str = "oauth_onboarding";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Claims {
    /// Subject — user UUID string
    pub sub: String,
    pub email: String,
    pub role: UserRole,
    /// Distinguishes full access tokens from short-lived OAuth onboarding tokens.
    #[serde(default = "default_token_use")]
    pub token_use: String,
    pub iat: usize,
    pub exp: usize,
}

fn default_token_use() -> String {
    TOKEN_USE_ACCESS.to_string()
}

/// Issues a signed HS256 full-access JWT for an authenticated user.
pub fn issue_token(
    user_id: Uuid,
    email: &str,
    role: UserRole,
    secret: &str,
    expires_in_hours: u64,
) -> Result<(String, u64), AppError> {
    let expires_in_seconds = expires_in_hours * 3600;
    let token = encode_with_use(
        user_id,
        email,
        role,
        TOKEN_USE_ACCESS,
        secret,
        expires_in_seconds,
    )?;
    Ok((token, expires_in_seconds))
}

/// Issues a short-lived (15 min) scoped JWT solely for completing OAuth phone onboarding.
/// Rejected by `middleware::auth::require_auth`, so it cannot access protected APIs.
pub fn issue_onboarding_token(
    user_id: Uuid,
    email: &str,
    role: UserRole,
    secret: &str,
) -> Result<(String, u64), AppError> {
    let expires_in_seconds = 15 * 60;
    let token = encode_with_use(
        user_id,
        email,
        role,
        TOKEN_USE_OAUTH_ONBOARDING,
        secret,
        expires_in_seconds,
    )?;
    Ok((token, expires_in_seconds))
}

fn encode_with_use(
    user_id: Uuid,
    email: &str,
    role: UserRole,
    token_use: &str,
    secret: &str,
    expires_in_seconds: u64,
) -> Result<String, AppError> {
    let now = Utc::now().timestamp() as usize;
    let exp = now + expires_in_seconds as usize;

    let claims = Claims {
        sub: user_id.to_string(),
        email: email.to_string(),
        role,
        token_use: token_use.to_string(),
        iat: now,
        exp,
    };

    encode(
        &Header::new(Algorithm::HS256),
        &claims,
        &EncodingKey::from_secret(secret.as_bytes()),
    )
    .map_err(|e| AppError::Internal(format!("failed to sign JWT: {e}")))
}

/// Validates signature and expiration of an HS256 JWT.
pub fn verify_token(token: &str, secret: &str) -> Result<Claims, AppError> {
    let validation = Validation::new(Algorithm::HS256);
    let data = decode::<Claims>(
        token,
        &DecodingKey::from_secret(secret.as_bytes()),
        &validation,
    )
    .map_err(|_| AppError::Unauthorized("Invalid or expired token".to_string()))?;

    Ok(data.claims)
}
