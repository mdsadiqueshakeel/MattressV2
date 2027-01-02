use axum::{extract::State, Json};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use rand_core::{OsRng, RngCore};
use sha2::{Digest, Sha256};
use url::Url;
use uuid::Uuid;

use crate::{
    error::AppError,
    models::user::{ForgotPasswordRequest, MessageResponse, ResetPasswordRequest, UserRole},
    state::AppState,
    utils::{email, password, validation},
};

const GENERIC_FORGOT_MESSAGE: &str =
    "If an account exists for that email, a password reset link has been sent.";

#[derive(sqlx::FromRow)]
struct ResetUserLookup {
    id: Uuid,
    full_name: String,
    email: String,
    role: String,
}

fn generate_reset_token() -> String {
    let mut bytes = [0u8; 32];
    OsRng.fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

fn sha256_hex(input: &str) -> String {
    let digest = Sha256::digest(input.as_bytes());
    let mut hex = String::with_capacity(digest.len() * 2);
    for byte in digest {
        use std::fmt::Write;
        let _ = write!(&mut hex, "{byte:02x}");
    }
    hex
}

/// POST /api/v1/auth/forgot-password
/// Generates a single-use password reset token (SHA-256 hash stored in DB) and sends
/// a reset link via Gmail SMTP (`diymattress1@gmail.com`).
/// Always returns the same generic message to prevent email enumeration.
pub async fn forgot_password(
    State(state): State<AppState>,
    Json(payload): Json<ForgotPasswordRequest>,
) -> Result<Json<MessageResponse>, AppError> {
    let smtp = state.config.smtp.as_ref().ok_or_else(|| {
        AppError::ServiceUnavailable(
            "Email service is not configured. Set SMTP_APP_PASSWORD (and SMTP_USERNAME if different) in Backend/.env"
                .to_string(),
        )
    })?;

    let email_addr = validation::normalize_email(&payload.email)?;

    // Opportunistically clean up expired reset tokens.
    let _ = sqlx::query("DELETE FROM password_resets WHERE expires_at <= NOW()")
        .execute(&state.db)
        .await;

    let user = sqlx::query_as::<_, ResetUserLookup>(
        r#"
        SELECT id, full_name, email, role
        FROM users
        WHERE email = $1 AND is_active = TRUE
        "#,
    )
    .bind(&email_addr)
    .fetch_optional(&state.db)
    .await?;

    let Some(user) = user else {
        return Ok(Json(MessageResponse {
            message: GENERIC_FORGOT_MESSAGE.to_string(),
        }));
    };

    // Only customer (`user`) accounts may use self-service password reset.
    // Return the same generic 200 OK response to prevent role/email enumeration.
    if user.role != UserRole::User.as_str() {
        tracing::info!(user_id = %user.id, role = %user.role, "password reset ignored for privileged account");
        return Ok(Json(MessageResponse {
            message: GENERIC_FORGOT_MESSAGE.to_string(),
        }));
    }

    // Invalidate any prior unused reset tokens for this user.
    sqlx::query(
        r#"
        UPDATE password_resets
        SET used_at = NOW()
        WHERE user_id = $1 AND used_at IS NULL
        "#,
    )
    .bind(user.id)
    .execute(&state.db)
    .await?;

    let raw_token = generate_reset_token();
    let token_hash = sha256_hex(&raw_token);
    let reset_id = Uuid::new_v4();
    let ttl_minutes = smtp.reset_expires_minutes as i64;

    sqlx::query(
        r#"
        INSERT INTO password_resets (id, user_id, token_hash, expires_at)
        VALUES ($1, $2, $3, NOW() + make_interval(mins => $4::int))
        "#,
    )
    .bind(reset_id)
    .bind(user.id)
    .bind(&token_hash)
    .bind(ttl_minutes as i32)
    .execute(&state.db)
    .await?;

    let mut reset_url = Url::parse(&format!(
        "{}/auth/reset-password",
        state.config.oauth_frontend_url.trim_end_matches('/')
    ))
    .map_err(|e| AppError::Internal(format!("invalid frontend reset URL: {e}")))?;
    reset_url.query_pairs_mut().append_pair("token", &raw_token);

    if let Err(err) =
        email::send_password_reset_email(smtp, &user.email, &user.full_name, reset_url.as_str())
            .await
    {
        // Remove the undelivered token row so no dangling token remains.
        let _ = sqlx::query("DELETE FROM password_resets WHERE id = $1")
            .bind(reset_id)
            .execute(&state.db)
            .await;
        return Err(err);
    }

    tracing::info!(user_id = %user.id, "password reset email dispatched");

    Ok(Json(MessageResponse {
        message: GENERIC_FORGOT_MESSAGE.to_string(),
    }))
}

/// POST /api/v1/auth/reset-password
/// Atomically verifies & consumes the single-use reset token, updates the user's
/// Argon2id password hash, and invalidates all remaining reset tokens for that user.
pub async fn reset_password(
    State(state): State<AppState>,
    Json(payload): Json<ResetPasswordRequest>,
) -> Result<Json<MessageResponse>, AppError> {
    let raw_token = payload.token.trim();
    if raw_token.is_empty() {
        return Err(AppError::BadRequest("token is required".to_string()));
    }
    validation::validate_password(&payload.new_password)?;

    let token_hash = sha256_hex(raw_token);

    // Verify reset token exists and is valid BEFORE running expensive Argon2id hashing.
    let precheck_user_id: Option<Uuid> = sqlx::query_scalar(
        r#"
        SELECT user_id
        FROM password_resets
        WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
        "#,
    )
    .bind(&token_hash)
    .fetch_optional(&state.db)
    .await?;

    if precheck_user_id.is_none() {
        return Err(AppError::BadRequest(
            "Invalid or expired password reset token".to_string(),
        ));
    }

    let new_password_hash = password::hash_password(payload.new_password).await?;

    let mut tx = state.db.begin().await?;

    let user_id: Option<Uuid> = sqlx::query_scalar(
        r#"
        UPDATE password_resets
        SET used_at = NOW()
        WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
        RETURNING user_id
        "#,
    )
    .bind(&token_hash)
    .fetch_optional(&mut *tx)
    .await?;

    let Some(user_id) = user_id else {
        tx.rollback().await.ok();
        return Err(AppError::BadRequest(
            "Invalid or expired password reset token".to_string(),
        ));
    };

    let target_role: Option<String> = sqlx::query_scalar(
        r#"
        SELECT role
        FROM users
        WHERE id = $1 AND is_active = TRUE
        "#,
    )
    .bind(user_id)
    .fetch_optional(&mut *tx)
    .await?;

    match target_role.as_deref() {
        Some(role) if role == UserRole::User.as_str() => {}
        Some(_) => {
            tx.rollback().await.ok();
            return Err(AppError::Forbidden(
                "Password reset is disabled for Admin and Delivery Partner accounts.".to_string(),
            ));
        }
        None => {
            tx.rollback().await.ok();
            return Err(AppError::Forbidden(
                "This account has been deactivated".to_string(),
            ));
        }
    }

    sqlx::query(
        r#"
        UPDATE users
        SET password_hash = $1, updated_at = NOW()
        WHERE id = $2 AND is_active = TRUE AND role = $3
        "#,
    )
    .bind(&new_password_hash)
    .bind(user_id)
    .bind(UserRole::User.as_str())
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        r#"
        UPDATE password_resets
        SET used_at = NOW()
        WHERE user_id = $1 AND used_at IS NULL
        "#,
    )
    .bind(user_id)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;

    Ok(Json(MessageResponse {
        message:
            "Password has been reset successfully. You can now sign in with your new password."
                .to_string(),
    }))
}
