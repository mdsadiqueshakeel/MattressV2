use axum::{extract::State, http::StatusCode, Extension, Json};
use uuid::Uuid;

use crate::{
    error::AppError,
    models::user::{
        AuthResponse, AuthUser, LoginRequest, PublicUserRow, SignupRequest, UserResponse, UserRole,
        UserRow,
    },
    state::AppState,
    utils::{jwt, password, validation},
};

/// POST /api/v1/auth/signup
/// Creates a new local account using full_name, email, phone, and password.
/// Always assigns `role = 'user'` as the default (ignores any client role input).
pub async fn signup(
    State(state): State<AppState>,
    Json(payload): Json<SignupRequest>,
) -> Result<(StatusCode, Json<AuthResponse>), AppError> {
    let full_name = validation::normalize_full_name(&payload.full_name)?;
    let email = validation::normalize_email(&payload.email)?;
    let phone = validation::normalize_phone(&payload.phone)?;
    validation::validate_password(&payload.password)?;

    let password_hash = password::hash_password(payload.password).await?;
    let user_id = Uuid::new_v4();
    let default_role = UserRole::User;

    let result = sqlx::query_as::<_, PublicUserRow>(
        r#"
        INSERT INTO users (
            id, full_name, email, phone, password_hash, role,
            auth_provider, email_verified, profile_completed
        )
        VALUES ($1, $2, $3, $4, $5, $6, 'local', FALSE, TRUE)
        RETURNING
            id, full_name, email, phone, role,
            auth_provider, avatar_url, email_verified, profile_completed,
            (password_hash IS NOT NULL) AS has_password,
            is_active, created_at, updated_at
        "#,
    )
    .bind(user_id)
    .bind(&full_name)
    .bind(&email)
    .bind(&phone)
    .bind(&password_hash)
    .bind(default_role.as_str())
    .fetch_one(&state.db)
    .await;

    let row = match result {
        Ok(row) => row,
        Err(sqlx::Error::Database(db_err)) if db_err.code().as_deref() == Some("23505") => {
            let constraint = db_err.constraint().unwrap_or_default();
            let message = if constraint.contains("phone") {
                "An account with this phone number already exists"
            } else {
                "An account with this email already exists"
            };
            return Err(AppError::Conflict(message.to_string()));
        }
        Err(err) => return Err(AppError::Database(err)),
    };

    let user = UserResponse::try_from(row).map_err(AppError::Internal)?;
    let (access_token, expires_in_seconds) = jwt::issue_token(
        user.id,
        &user.email,
        user.role,
        Some(&password_hash),
        &state.config.jwt_secret,
        state.config.jwt_expires_in_hours,
    )?;

    Ok((
        StatusCode::CREATED,
        Json(AuthResponse {
            access_token,
            token_type: "Bearer",
            expires_in_seconds,
            user,
        }),
    ))
}

/// POST /api/v1/auth/login
/// Authenticates a user by email & password, returning a JWT and their
/// database-stored role (`user`, `admin`, or `delivery`).
pub async fn login(
    State(state): State<AppState>,
    Json(payload): Json<LoginRequest>,
) -> Result<Json<AuthResponse>, AppError> {
    let email = validation::normalize_email(&payload.email)?;
    if payload.password.is_empty() {
        return Err(AppError::BadRequest("password is required".to_string()));
    }

    let row = sqlx::query_as::<_, UserRow>(
        r#"
        SELECT
            id, full_name, email, phone, password_hash, role,
            auth_provider, avatar_url, email_verified, profile_completed,
            is_active, created_at, updated_at
        FROM users
        WHERE email = $1
        "#,
    )
    .bind(&email)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::Unauthorized("Invalid email or password".to_string()))?;

    // OAuth-only accounts do not have a local password hash.
    let password_hash = row
        .password_hash
        .clone()
        .ok_or_else(|| AppError::Unauthorized("Invalid email or password".to_string()))?;

    // Always verify password BEFORE revealing account deactivation status (prevents enumeration).
    let is_valid = password::verify_password(payload.password, password_hash.clone()).await?;
    if !is_valid {
        return Err(AppError::Unauthorized(
            "Invalid email or password".to_string(),
        ));
    }

    if !row.is_active {
        return Err(AppError::Forbidden(
            "This account has been deactivated".to_string(),
        ));
    }

    let user = UserResponse::try_from(row).map_err(AppError::Internal)?;
    let (access_token, expires_in_seconds) = jwt::issue_token(
        user.id,
        &user.email,
        user.role,
        Some(&password_hash),
        &state.config.jwt_secret,
        state.config.jwt_expires_in_hours,
    )?;

    Ok(Json(AuthResponse {
        access_token,
        token_type: "Bearer",
        expires_in_seconds,
        user,
    }))
}

/// GET /api/v1/auth/me
/// Protected by `middleware::auth::require_auth` — returns the authenticated user
/// along with their current database role.
pub async fn me(Extension(auth_user): Extension<AuthUser>) -> Json<UserResponse> {
    Json(UserResponse::from(auth_user))
}
