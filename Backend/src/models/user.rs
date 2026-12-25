use std::fmt;
use std::str::FromStr;

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum UserRole {
    User,
    Admin,
    Delivery,
}

impl UserRole {
    pub fn as_str(&self) -> &'static str {
        match self {
            UserRole::User => "user",
            UserRole::Admin => "admin",
            UserRole::Delivery => "delivery",
        }
    }
}

impl fmt::Display for UserRole {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

impl FromStr for UserRole {
    type Err = String;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s.trim().to_ascii_lowercase().as_str() {
            "user" => Ok(UserRole::User),
            "admin" => Ok(UserRole::Admin),
            "delivery" => Ok(UserRole::Delivery),
            other => Err(format!("Invalid user role: {other}")),
        }
    }
}

/// Internal DB row — never serialize directly to clients (contains `password_hash`).
#[derive(Debug, Clone, FromRow)]
pub struct UserRow {
    pub id: Uuid,
    pub full_name: String,
    pub email: String,
    pub phone: Option<String>,
    pub password_hash: Option<String>,
    pub role: String,
    pub auth_provider: String,
    pub avatar_url: Option<String>,
    pub email_verified: bool,
    pub profile_completed: bool,
    pub is_active: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Safe public DB projection — omits `password_hash`.
#[derive(Debug, Clone, FromRow)]
pub struct PublicUserRow {
    pub id: Uuid,
    pub full_name: String,
    pub email: String,
    pub phone: Option<String>,
    pub role: String,
    pub auth_provider: String,
    pub avatar_url: Option<String>,
    pub email_verified: bool,
    pub profile_completed: bool,
    pub has_password: bool,
    pub is_active: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize)]
pub struct UserResponse {
    pub id: Uuid,
    pub full_name: String,
    pub email: String,
    pub phone: Option<String>,
    pub role: UserRole,
    pub auth_provider: String,
    pub avatar_url: Option<String>,
    pub email_verified: bool,
    pub profile_completed: bool,
    pub has_password: bool,
    pub is_active: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

impl TryFrom<UserRow> for UserResponse {
    type Error = String;

    fn try_from(row: UserRow) -> Result<Self, Self::Error> {
        let has_password = row.password_hash.is_some();
        Ok(Self {
            id: row.id,
            full_name: row.full_name,
            email: row.email,
            phone: row.phone,
            role: UserRole::from_str(&row.role)?,
            auth_provider: row.auth_provider,
            avatar_url: row.avatar_url,
            email_verified: row.email_verified,
            profile_completed: row.profile_completed,
            has_password,
            is_active: row.is_active,
            created_at: row.created_at,
            updated_at: row.updated_at,
        })
    }
}

impl TryFrom<PublicUserRow> for UserResponse {
    type Error = String;

    fn try_from(row: PublicUserRow) -> Result<Self, Self::Error> {
        Ok(Self {
            id: row.id,
            full_name: row.full_name,
            email: row.email,
            phone: row.phone,
            role: UserRole::from_str(&row.role)?,
            auth_provider: row.auth_provider,
            avatar_url: row.avatar_url,
            email_verified: row.email_verified,
            profile_completed: row.profile_completed,
            has_password: row.has_password,
            is_active: row.is_active,
            created_at: row.created_at,
            updated_at: row.updated_at,
        })
    }
}

/// Authenticated user context attached to request extensions by `middleware::auth`.
#[derive(Debug, Clone)]
pub struct AuthUser {
    pub id: Uuid,
    pub full_name: String,
    pub email: String,
    pub phone: Option<String>,
    pub role: UserRole,
    pub auth_provider: String,
    pub avatar_url: Option<String>,
    pub email_verified: bool,
    pub profile_completed: bool,
    pub has_password: bool,
    pub is_active: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

impl From<UserResponse> for AuthUser {
    fn from(user: UserResponse) -> Self {
        Self {
            id: user.id,
            full_name: user.full_name,
            email: user.email,
            phone: user.phone,
            role: user.role,
            auth_provider: user.auth_provider,
            avatar_url: user.avatar_url,
            email_verified: user.email_verified,
            profile_completed: user.profile_completed,
            has_password: user.has_password,
            is_active: user.is_active,
            created_at: user.created_at,
            updated_at: user.updated_at,
        }
    }
}

impl From<AuthUser> for UserResponse {
    fn from(user: AuthUser) -> Self {
        Self {
            id: user.id,
            full_name: user.full_name,
            email: user.email,
            phone: user.phone,
            role: user.role,
            auth_provider: user.auth_provider,
            avatar_url: user.avatar_url,
            email_verified: user.email_verified,
            profile_completed: user.profile_completed,
            has_password: user.has_password,
            is_active: user.is_active,
            created_at: user.created_at,
            updated_at: user.updated_at,
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct SignupRequest {
    pub full_name: String,
    pub email: String,
    pub phone: String,
    pub password: String,
}

#[derive(Debug, Deserialize)]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
}

#[derive(Debug, Deserialize)]
pub struct CompleteProfileRequest {
    pub phone: String,
    pub full_name: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ForgotPasswordRequest {
    pub email: String,
}

#[derive(Debug, Deserialize)]
pub struct ResetPasswordRequest {
    pub token: String,
    pub new_password: String,
}

#[derive(Debug, Deserialize)]
pub struct UpdateProfileRequest {
    pub full_name: Option<String>,
    pub phone: Option<String>,
    pub avatar_url: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct VerifyPasswordRequest {
    pub current_password: String,
}

#[derive(Debug, Deserialize)]
pub struct ChangePasswordRequest {
    pub current_password: Option<String>,
    pub new_password: String,
}

#[derive(Debug, Serialize)]
pub struct MessageResponse {
    pub message: String,
}

#[derive(Debug, Serialize)]
pub struct AuthResponse {
    pub access_token: String,
    pub token_type: &'static str,
    pub expires_in_seconds: u64,
    pub user: UserResponse,
}
