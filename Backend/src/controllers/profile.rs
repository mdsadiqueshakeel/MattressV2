use axum::{extract::State, Extension, Json};
use url::Url;

use crate::{
    error::AppError,
    models::user::{
        AuthUser, ChangePasswordRequest, MessageResponse, PublicUserRow, UpdateProfileRequest,
        UserResponse, UserRole, VerifyPasswordRequest,
    },
    state::AppState,
    utils::{password, validation},
};

/// PATCH /api/v1/auth/profile
/// Protected by `require_auth`. Allows an authenticated user to update only their
/// own safe profile fields (`full_name`, `phone`, `avatar_url`).
/// Never accepts `user_id`, `role`, `email`, or `is_active` from the client.
pub async fn update_profile(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
    Json(payload): Json<UpdateProfileRequest>,
) -> Result<Json<UserResponse>, AppError> {
    if payload.full_name.is_none() && payload.phone.is_none() && payload.avatar_url.is_none() {
        return Err(AppError::BadRequest(
            "Provide at least one field to update (full_name, phone, or avatar_url)".to_string(),
        ));
    }

    let full_name = match payload.full_name {
        Some(raw) => Some(validation::normalize_full_name(&raw)?),
        None => None,
    };

    let phone = match payload.phone {
        Some(raw) => Some(validation::normalize_phone(&raw)?),
        None => None,
    };

    let (update_avatar, avatar_url) = match payload.avatar_url {
        Some(raw) => {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                (true, None)
            } else {
                if trimmed.len() > 500 {
                    return Err(AppError::BadRequest(
                        "avatar_url must not exceed 500 characters".to_string(),
                    ));
                }
                let parsed = Url::parse(trimmed).map_err(|_| {
                    AppError::BadRequest("avatar_url must be a valid URL".to_string())
                })?;
                if !matches!(parsed.scheme(), "https" | "http") {
                    return Err(AppError::BadRequest(
                        "avatar_url must use http or https".to_string(),
                    ));
                }
                (true, Some(parsed.to_string()))
            }
        }
        None => (false, None),
    };

    let result = sqlx::query_as::<_, PublicUserRow>(
        r#"
        UPDATE users
        SET
            full_name = COALESCE($1, full_name),
            phone = COALESCE($2, phone),
            avatar_url = CASE WHEN $3 THEN $4 ELSE avatar_url END,
            updated_at = NOW()
        WHERE id = $5 AND is_active = TRUE
        RETURNING
            id, full_name, email, phone, role,
            auth_provider, avatar_url, email_verified, profile_completed,
            (password_hash IS NOT NULL) AS has_password,
            is_active, created_at, updated_at
        "#,
    )
    .bind(&full_name)
    .bind(&phone)
    .bind(update_avatar)
    .bind(&avatar_url)
    .bind(auth_user.id)
    .fetch_optional(&state.db)
    .await;

    let row = match result {
        Ok(Some(row)) => row,
        Ok(None) => {
            return Err(AppError::Unauthorized(
                "Account not found or inactive".to_string(),
            ));
        }
        Err(sqlx::Error::Database(db_err)) if db_err.code().as_deref() == Some("23505") => {
            return Err(AppError::Conflict(
                "An account with this phone number already exists".to_string(),
            ));
        }
        Err(err) => return Err(AppError::Database(err)),
    };

    let user = UserResponse::try_from(row).map_err(AppError::Internal)?;
    Ok(Json(user))
}

/// POST /api/v1/auth/verify-password
/// Protected by `require_auth`. Step 1 of the change-password flow:
/// verifies the user's current password against PostgreSQL before allowing
/// them to proceed to enter a new password.
pub async fn verify_current_password(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
    Json(payload): Json<VerifyPasswordRequest>,
) -> Result<Json<MessageResponse>, AppError> {
    if auth_user.role != UserRole::User {
        return Err(AppError::Forbidden(
            "Password change is disabled for Admin and Delivery Partner accounts.".to_string(),
        ));
    }

    if payload.current_password.is_empty() {
        return Err(AppError::BadRequest(
            "current_password is required".to_string(),
        ));
    }

    let existing_hash: Option<Option<String>> = sqlx::query_scalar(
        r#"
        SELECT password_hash
        FROM users
        WHERE id = $1 AND is_active = TRUE
        "#,
    )
    .bind(auth_user.id)
    .fetch_optional(&state.db)
    .await?;

    let Some(existing_hash) = existing_hash else {
        return Err(AppError::Unauthorized(
            "Account not found or inactive".to_string(),
        ));
    };

    let Some(stored_hash) = existing_hash else {
        return Err(AppError::BadRequest(
            "This account does not have a local password yet".to_string(),
        ));
    };

    let is_valid = password::verify_password(payload.current_password, stored_hash).await?;
    if !is_valid {
        return Err(AppError::Unauthorized(
            "Current password is incorrect".to_string(),
        ));
    }

    Ok(Json(MessageResponse {
        message: "Current password verified.".to_string(),
    }))
}

/// POST /api/v1/auth/change-password
/// Protected by `require_auth`. Allows customer (`user`) accounts only to change
/// their own password after verifying their current password.
/// Disabled for `admin` and `delivery` accounts (`403 Forbidden`).
pub async fn change_password(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
    Json(payload): Json<ChangePasswordRequest>,
) -> Result<Json<MessageResponse>, AppError> {
    if auth_user.role != UserRole::User {
        return Err(AppError::Forbidden(
            "Password change is disabled for Admin and Delivery Partner accounts.".to_string(),
        ));
    }

    validation::validate_password(&payload.new_password)?;

    let existing_hash: Option<Option<String>> = sqlx::query_scalar(
        r#"
        SELECT password_hash
        FROM users
        WHERE id = $1 AND is_active = TRUE
        "#,
    )
    .bind(auth_user.id)
    .fetch_optional(&state.db)
    .await?;

    let Some(existing_hash) = existing_hash else {
        return Err(AppError::Unauthorized(
            "Account not found or inactive".to_string(),
        ));
    };

    let had_password = existing_hash.is_some();

    if let Some(stored_hash) = existing_hash {
        let current = payload
            .current_password
            .as_deref()
            .filter(|s| !s.is_empty())
            .ok_or_else(|| AppError::BadRequest("current_password is required".to_string()))?;

        if current == payload.new_password {
            return Err(AppError::BadRequest(
                "New password must be different from your current password".to_string(),
            ));
        }

        let is_valid = password::verify_password(current.to_string(), stored_hash).await?;
        if !is_valid {
            return Err(AppError::Unauthorized(
                "Current password is incorrect".to_string(),
            ));
        }
    }

    let new_hash = password::hash_password(payload.new_password).await?;

    let mut tx = state.db.begin().await?;

    sqlx::query(
        r#"
        UPDATE users
        SET password_hash = $1, updated_at = NOW()
        WHERE id = $2 AND is_active = TRUE
        "#,
    )
    .bind(&new_hash)
    .bind(auth_user.id)
    .execute(&mut *tx)
    .await?;

    // Invalidate any pending password reset tokens once password changes.
    sqlx::query(
        r#"
        UPDATE password_resets
        SET used_at = NOW()
        WHERE user_id = $1 AND used_at IS NULL
        "#,
    )
    .bind(auth_user.id)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;

    let message = if had_password {
        "Password changed successfully."
    } else {
        "Local password set successfully."
    };

    Ok(Json(MessageResponse {
        message: message.to_string(),
    }))
}
