use chrono::Utc;
use jsonwebtoken::{decode, encode, Algorithm, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::{error::AppError, models::user::UserRole};

pub const TOKEN_USE_ACCESS: &str = "access";
pub const TOKEN_USE_OAUTH_ONBOARDING: &str = "oauth_onboarding";
pub const JWT_ISSUER: &str = "mattress-backend";
pub const JWT_AUDIENCE: &str = "mattress-api";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Claims {
    /// Subject — user UUID string
    pub sub: String,
    pub email: String,
    pub role: UserRole,
    /// Distinguishes full access tokens from short-lived OAuth onboarding tokens.
    #[serde(default = "default_token_use")]
    pub token_use: String,
    /// Truncated SHA-256 fingerprint of current password hash (revokes JWTs on password change/reset).
    #[serde(default)]
    pub phf: String,
    /// Unique token ID.
    #[serde(default)]
    pub jti: String,
    /// Issuer & audience.
    #[serde(default)]
    pub iss: String,
    #[serde(default)]
    pub aud: String,
    pub iat: usize,
    pub exp: usize,
}

fn default_token_use() -> String {
    TOKEN_USE_ACCESS.to_string()
}

/// Computes a short non-reversible fingerprint of the user's current `password_hash`
/// (or empty marker if OAuth-only) so changing/resetting a password immediately revokes
/// previously issued JWTs without requiring a schema migration.
pub fn password_fingerprint(password_hash: Option<&str>) -> String {
    let input = password_hash.unwrap_or("no-local-password");
    let digest = Sha256::digest(input.as_bytes());
    let mut hex = String::with_capacity(16);
    for byte in &digest[..8] {
        use std::fmt::Write;
        let _ = write!(&mut hex, "{byte:02x}");
    }
    hex
}

/// Issues a signed HS256 full-access JWT for an authenticated user.
pub fn issue_token(
    user_id: Uuid,
    email: &str,
    role: UserRole,
    password_hash: Option<&str>,
    secret: &str,
    expires_in_hours: u64,
) -> Result<(String, u64), AppError> {
    let safe_hours = expires_in_hours.clamp(1, 720);
    let expires_in_seconds = safe_hours.saturating_mul(3600);
    let token = encode_with_use(
        user_id,
        email,
        role,
        TOKEN_USE_ACCESS,
        password_fingerprint(password_hash),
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
        String::new(),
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
    phf: String,
    secret: &str,
    expires_in_seconds: u64,
) -> Result<String, AppError> {
    let now_u64 = Utc::now().timestamp().max(0) as u64;
    let exp_u64 = now_u64.saturating_add(expires_in_seconds);
    let now = usize::try_from(now_u64).unwrap_or(usize::MAX);
    let exp = usize::try_from(exp_u64).unwrap_or(usize::MAX);

    let claims = Claims {
        sub: user_id.to_string(),
        email: email.to_string(),
        role,
        token_use: token_use.to_string(),
        phf,
        jti: Uuid::new_v4().to_string(),
        iss: JWT_ISSUER.to_string(),
        aud: JWT_AUDIENCE.to_string(),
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

/// Validates signature, issuer, audience, and expiration of an HS256 JWT.
pub fn verify_token(token: &str, secret: &str) -> Result<Claims, AppError> {
    let mut validation = Validation::new(Algorithm::HS256);
    validation.set_issuer(&[JWT_ISSUER]);
    validation.set_audience(&[JWT_AUDIENCE]);
    validation.set_required_spec_claims(&["exp", "sub", "iss", "aud"]);

    let data = decode::<Claims>(
        token,
        &DecodingKey::from_secret(secret.as_bytes()),
        &validation,
    )
    .map_err(|_| AppError::Unauthorized("Invalid or expired token".to_string()))?;

    Ok(data.claims)
}
