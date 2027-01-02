use std::str::FromStr;

use axum::{
    extract::{Request, State},
    http::header::AUTHORIZATION,
    middleware::Next,
    response::Response,
};
use uuid::Uuid;

use crate::{
    error::AppError,
    models::user::{AuthUser, UserResponse, UserRole, UserRow},
    state::AppState,
    utils::jwt::{self, TOKEN_USE_ACCESS},
};

/// Extracts the raw Bearer token from the `Authorization` header.
pub fn extract_bearer_token(req: &Request) -> Result<&str, AppError> {
    let header_value = req
        .headers()
        .get(AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .ok_or_else(|| AppError::Unauthorized("Missing Authorization header".to_string()))?;

    header_value
        .strip_prefix("Bearer ")
        .or_else(|| header_value.strip_prefix("bearer "))
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .ok_or_else(|| {
            AppError::Unauthorized("Authorization header must be 'Bearer <token>'".to_string())
        })
}

/// Verifies a full-access `Authorization: Bearer <jwt>` header, then loads the user's
/// current record, role, active state, and password fingerprint directly from PostgreSQL
/// (so role changes, deactivated accounts, and password resets/changes take effect immediately).
pub async fn require_auth(
    State(state): State<AppState>,
    mut req: Request,
    next: Next,
) -> Result<Response, AppError> {
    let token = extract_bearer_token(&req)?;
    let claims = jwt::verify_token(token, &state.config.jwt_secret)?;

    if claims.token_use != TOKEN_USE_ACCESS {
        return Err(AppError::Forbidden(
            "Complete profile setup before accessing this resource".to_string(),
        ));
    }

    let user_id = Uuid::from_str(&claims.sub)
        .map_err(|_| AppError::Unauthorized("Invalid token subject".to_string()))?;

    let row = sqlx::query_as::<_, UserRow>(
        r#"
        SELECT
            id, full_name, email, phone, password_hash, role,
            auth_provider, avatar_url, email_verified, profile_completed,
            is_active, created_at, updated_at
        FROM users
        WHERE id = $1 AND is_active = TRUE
        "#,
    )
    .bind(user_id)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::Unauthorized("Account not found or inactive".to_string()))?;

    let expected_phf = jwt::password_fingerprint(row.password_hash.as_deref());
    if claims.phf.is_empty() || claims.phf != expected_phf {
        return Err(AppError::Unauthorized(
            "Session expired due to security update. Please sign in again.".to_string(),
        ));
    }

    if !row.profile_completed {
        return Err(AppError::Forbidden(
            "Complete profile setup before accessing this resource".to_string(),
        ));
    }

    let user = UserResponse::try_from(row).map_err(AppError::Internal)?;
    req.extensions_mut().insert(AuthUser::from(user));

    Ok(next.run(req).await)
}

/// Checks that the authenticated user's database-backed role is in `allowed_roles`.
/// Must be layered *inside* `require_auth` so `AuthUser` is already in extensions.
pub async fn require_roles(
    State(allowed_roles): State<&'static [UserRole]>,
    req: Request,
    next: Next,
) -> Result<Response, AppError> {
    let auth_user = req
        .extensions()
        .get::<AuthUser>()
        .ok_or_else(|| AppError::Unauthorized("Authentication required".to_string()))?;

    if !allowed_roles.contains(&auth_user.role) {
        return Err(AppError::Forbidden(format!(
            "Role '{}' does not have permission to access this resource",
            auth_user.role
        )));
    }

    Ok(next.run(req).await)
}
