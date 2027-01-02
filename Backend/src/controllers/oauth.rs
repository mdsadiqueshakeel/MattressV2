use std::str::FromStr;

use axum::{
    extract::{Query, State},
    http::{header::AUTHORIZATION, HeaderMap},
    response::Redirect,
    Json,
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use rand_core::{OsRng, RngCore};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use url::Url;
use uuid::Uuid;

use crate::{
    config::GoogleOAuthConfig,
    error::AppError,
    models::user::{AuthResponse, CompleteProfileRequest, UserResponse, UserRole, UserRow},
    state::AppState,
    utils::{
        jwt::{self, TOKEN_USE_OAUTH_ONBOARDING},
        validation,
    },
};

const GOOGLE_AUTH_URL: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL: &str = "https://openidconnect.googleapis.com/v1/userinfo";

#[derive(Debug, Deserialize)]
pub struct OAuthCallbackQuery {
    pub code: Option<String>,
    pub state: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GoogleTokenResponse {
    access_token: String,
}

#[derive(Debug, Deserialize)]
struct GoogleUserInfo {
    sub: String,
    email: String,
    #[serde(default)]
    email_verified: bool,
    name: Option<String>,
    picture: Option<String>,
}

fn require_google_config(state: &AppState) -> Result<&GoogleOAuthConfig, AppError> {
    state.config.google_oauth.as_ref().ok_or_else(|| {
        AppError::ServiceUnavailable(
            "Google OAuth is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI in Backend/.env"
                .to_string(),
        )
    })
}

fn generate_random_urlsafe() -> String {
    let mut bytes = [0u8; 32];
    OsRng.fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

fn pkce_challenge_s256(verifier: &str) -> String {
    let hash = Sha256::digest(verifier.as_bytes());
    URL_SAFE_NO_PAD.encode(hash)
}

fn frontend_fragment_redirect(base_url: &str, path: &str, params: &[(&str, &str)]) -> Redirect {
    let mut url = format!("{}{}", base_url.trim_end_matches('/'), path);
    if !params.is_empty() {
        let mut serializer = url::form_urlencoded::Serializer::new(String::new());
        for (k, v) in params {
            serializer.append_pair(k, v);
        }
        url.push('#');
        url.push_str(&serializer.finish());
    }
    Redirect::temporary(&url)
}

/// GET /api/v1/auth/oauth/google
/// Starts the Google OAuth 2.0 Authorization Code + PKCE flow.
/// Stores CSRF `state` and `pkce_verifier` server-side for 10 minutes.
pub async fn google_start(State(state): State<AppState>) -> Result<Redirect, AppError> {
    let google = require_google_config(&state)?;

    // Opportunistically purge expired OAuth state rows.
    let _ = sqlx::query("DELETE FROM oauth_states WHERE expires_at <= NOW()")
        .execute(&state.db)
        .await;

    let csrf_state = generate_random_urlsafe();
    let pkce_verifier = generate_random_urlsafe();
    let code_challenge = pkce_challenge_s256(&pkce_verifier);

    sqlx::query(
        r#"
        INSERT INTO oauth_states (state, provider, pkce_verifier, expires_at)
        VALUES ($1, 'google', $2, NOW() + INTERVAL '10 minutes')
        "#,
    )
    .bind(&csrf_state)
    .bind(&pkce_verifier)
    .execute(&state.db)
    .await?;

    let mut auth_url =
        Url::parse(GOOGLE_AUTH_URL).map_err(|e| AppError::Internal(e.to_string()))?;
    auth_url
        .query_pairs_mut()
        .append_pair("client_id", &google.client_id)
        .append_pair("redirect_uri", &google.redirect_uri)
        .append_pair("response_type", "code")
        .append_pair("scope", "openid email profile")
        .append_pair("state", &csrf_state)
        .append_pair("code_challenge", &code_challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("access_type", "online")
        .append_pair("prompt", "select_account");

    Ok(Redirect::temporary(auth_url.as_str()))
}

/// GET /api/v1/auth/oauth/google/callback
/// Validates CSRF `state` (single-use), exchanges auth code + PKCE verifier with Google,
/// verifies email, links or creates user (default role `'user'`), and redirects to frontend.
/// - Existing complete users receive a full access JWT in `#access_token=...`.
/// - New OAuth users without a phone number receive a scoped onboarding JWT in
///   `#onboarding_token=...` and are redirected to `/auth/complete-profile`.
pub async fn google_callback(
    State(state): State<AppState>,
    Query(query): Query<OAuthCallbackQuery>,
) -> Result<Redirect, AppError> {
    let frontend = &state.config.oauth_frontend_url;

    if let Some(err) = query.error {
        tracing::warn!(provider = "google", oauth_error = %err, "OAuth authorization denied or failed");
        return Ok(frontend_fragment_redirect(
            frontend,
            "/auth/callback",
            &[("error", "oauth_denied")],
        ));
    }

    let google = require_google_config(&state)?;

    let (Some(code), Some(csrf_state)) = (query.code, query.state) else {
        return Ok(frontend_fragment_redirect(
            frontend,
            "/auth/callback",
            &[("error", "missing_oauth_params")],
        ));
    };

    // Atomically consume single-use state row and ensure it has not expired.
    let pkce_verifier: Option<String> = sqlx::query_scalar(
        r#"
        DELETE FROM oauth_states
        WHERE state = $1 AND provider = 'google' AND expires_at > NOW()
        RETURNING pkce_verifier
        "#,
    )
    .bind(&csrf_state)
    .fetch_optional(&state.db)
    .await?;

    let Some(pkce_verifier) = pkce_verifier else {
        return Ok(frontend_fragment_redirect(
            frontend,
            "/auth/callback",
            &[("error", "invalid_or_expired_state")],
        ));
    };

    // Exchange authorization code for Google access token using PKCE verifier.
    let token_res = state
        .http_client
        .post(GOOGLE_TOKEN_URL)
        .form(&[
            ("code", code.as_str()),
            ("client_id", google.client_id.as_str()),
            ("client_secret", google.client_secret.as_str()),
            ("redirect_uri", google.redirect_uri.as_str()),
            ("grant_type", "authorization_code"),
            ("code_verifier", pkce_verifier.as_str()),
        ])
        .send()
        .await
        .map_err(|e| AppError::Internal(format!("Google token request failed: {e}")))?;

    if !token_res.status().is_success() {
        tracing::warn!(status = %token_res.status(), "Google token exchange rejected");
        return Ok(frontend_fragment_redirect(
            frontend,
            "/auth/callback",
            &[("error", "token_exchange_failed")],
        ));
    }

    let token_body: GoogleTokenResponse = token_res
        .json()
        .await
        .map_err(|e| AppError::Internal(format!("Invalid Google token JSON: {e}")))?;

    // Fetch verified user profile from Google OpenID Connect UserInfo endpoint.
    let userinfo_res = state
        .http_client
        .get(GOOGLE_USERINFO_URL)
        .bearer_auth(&token_body.access_token)
        .send()
        .await
        .map_err(|e| AppError::Internal(format!("Google userinfo request failed: {e}")))?;

    if !userinfo_res.status().is_success() {
        tracing::warn!(status = %userinfo_res.status(), "Google userinfo request rejected");
        return Ok(frontend_fragment_redirect(
            frontend,
            "/auth/callback",
            &[("error", "userinfo_failed")],
        ));
    }

    let profile: GoogleUserInfo = userinfo_res
        .json()
        .await
        .map_err(|e| AppError::Internal(format!("Invalid Google userinfo JSON: {e}")))?;

    if !profile.email_verified {
        return Ok(frontend_fragment_redirect(
            frontend,
            "/auth/callback",
            &[("error", "email_not_verified")],
        ));
    }

    let email = match validation::normalize_email(&profile.email) {
        Ok(email) => email,
        Err(_) => {
            return Ok(frontend_fragment_redirect(
                frontend,
                "/auth/callback",
                &[("error", "invalid_email")],
            ));
        }
    };

    let display_name = profile
        .name
        .as_deref()
        .map(str::trim)
        .filter(|n| n.chars().count() >= 2)
        .map(|n| n.chars().take(120).collect::<String>())
        .unwrap_or_else(|| {
            let local = email.split('@').next().unwrap_or("User");
            let padded = if local.chars().count() < 2 {
                format!("{local}_user")
            } else {
                local.to_string()
            };
            padded.chars().take(120).collect()
        });

    // 1. Try finding existing account linked to this Google subject ID.
    let existing_by_sub = sqlx::query_as::<_, UserRow>(
        r#"
        SELECT
            id, full_name, email, phone, password_hash, role,
            auth_provider, avatar_url, email_verified, profile_completed,
            is_active, created_at, updated_at
        FROM users
        WHERE auth_provider = 'google' AND oauth_subject = $1
        "#,
    )
    .bind(&profile.sub)
    .fetch_optional(&state.db)
    .await?;

    let user_row = if let Some(row) = existing_by_sub {
        row
    } else {
        // 2. Otherwise check for an existing account with the same verified email.
        let existing_by_email = sqlx::query_as::<_, UserRow>(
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
        .await?;

        if let Some(row) = existing_by_email {
            if !row.is_active {
                return Ok(frontend_fragment_redirect(
                    frontend,
                    "/auth/callback",
                    &[("error", "account_deactivated")],
                ));
            }

            // Never silently link Google onto privileged staff accounts that use password auth.
            if row.role != UserRole::User.as_str() && row.auth_provider != "google" {
                return Ok(frontend_fragment_redirect(
                    frontend,
                    "/auth/callback",
                    &[("error", "use_password_login")],
                ));
            }

            // Prevent pre-account takeover: if an unverified local customer account exists with
            // this Google-verified email, clear password_hash so an attacker who pre-registered
            // the email cannot keep password login access (and any prior JWTs revoke via `phf`).
            let should_clear_password = row.auth_provider == "local" && !row.email_verified;

            sqlx::query_as::<_, UserRow>(
                r#"
                UPDATE users
                SET
                    auth_provider = CASE WHEN $4 THEN 'google' ELSE auth_provider END,
                    oauth_subject = COALESCE(oauth_subject, $1),
                    password_hash = CASE WHEN $4 THEN NULL ELSE password_hash END,
                    avatar_url = COALESCE($2, avatar_url),
                    email_verified = TRUE,
                    updated_at = NOW()
                WHERE id = $3
                RETURNING
                    id, full_name, email, phone, password_hash, role,
                    auth_provider, avatar_url, email_verified, profile_completed,
                    is_active, created_at, updated_at
                "#,
            )
            .bind(&profile.sub)
            .bind(&profile.picture)
            .bind(row.id)
            .bind(should_clear_password)
            .fetch_one(&state.db)
            .await?
        } else {
            // 3. New OAuth account: role ALWAYS defaults to 'user', phone collected in onboarding.
            let insert_res = sqlx::query_as::<_, UserRow>(
                r#"
                INSERT INTO users (
                    id, full_name, email, phone, password_hash, role,
                    auth_provider, oauth_subject, avatar_url,
                    email_verified, profile_completed
                )
                VALUES ($1, $2, $3, NULL, NULL, $4, 'google', $5, $6, TRUE, FALSE)
                RETURNING
                    id, full_name, email, phone, password_hash, role,
                    auth_provider, avatar_url, email_verified, profile_completed,
                    is_active, created_at, updated_at
                "#,
            )
            .bind(Uuid::new_v4())
            .bind(&display_name)
            .bind(&email)
            .bind(UserRole::User.as_str())
            .bind(&profile.sub)
            .bind(&profile.picture)
            .fetch_one(&state.db)
            .await;

            match insert_res {
                Ok(created) => created,
                Err(sqlx::Error::Database(db_err)) if db_err.code().as_deref() == Some("23505") => {
                    return Ok(frontend_fragment_redirect(
                        frontend,
                        "/auth/callback",
                        &[("error", "please_retry_signin")],
                    ));
                }
                Err(err) => return Err(AppError::Database(err)),
            }
        }
    };

    if !user_row.is_active {
        return Ok(frontend_fragment_redirect(
            frontend,
            "/auth/callback",
            &[("error", "account_deactivated")],
        ));
    }

    let password_hash_for_jwt = user_row.password_hash.clone();
    let user = UserResponse::try_from(user_row).map_err(AppError::Internal)?;

    // Redirect new OAuth accounts to phone-number onboarding before granting a full session.
    if !user.profile_completed || user.phone.is_none() {
        let (onboarding_token, expires_in_seconds) =
            jwt::issue_onboarding_token(user.id, &user.email, user.role, &state.config.jwt_secret)?;
        let exp_str = expires_in_seconds.to_string();
        return Ok(frontend_fragment_redirect(
            frontend,
            "/auth/complete-profile",
            &[
                ("onboarding_token", &onboarding_token),
                ("expires_in_seconds", &exp_str),
                ("full_name", &user.full_name),
            ],
        ));
    }

    let (access_token, expires_in_seconds) = jwt::issue_token(
        user.id,
        &user.email,
        user.role,
        password_hash_for_jwt.as_deref(),
        &state.config.jwt_secret,
        state.config.jwt_expires_in_hours,
    )?;
    let exp_str = expires_in_seconds.to_string();

    Ok(frontend_fragment_redirect(
        frontend,
        "/auth/callback",
        &[
            ("access_token", &access_token),
            ("token_type", "Bearer"),
            ("expires_in_seconds", &exp_str),
        ],
    ))
}

/// POST /api/v1/auth/oauth/complete-profile
/// Accepts a scoped `oauth_onboarding` Bearer token plus `{ phone, full_name? }`,
/// finalizes the OAuth user profile, and returns a full-access JWT + DB role.
pub async fn complete_profile(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<CompleteProfileRequest>,
) -> Result<Json<AuthResponse>, AppError> {
    let header_value = headers
        .get(AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| AppError::Unauthorized("Missing Authorization header".to_string()))?;

    let token = header_value
        .strip_prefix("Bearer ")
        .or_else(|| header_value.strip_prefix("bearer "))
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .ok_or_else(|| {
            AppError::Unauthorized("Authorization header must be 'Bearer <token>'".to_string())
        })?;

    let claims = jwt::verify_token(token, &state.config.jwt_secret)?;
    if claims.token_use != TOKEN_USE_OAUTH_ONBOARDING {
        return Err(AppError::Forbidden(
            "Invalid token type for profile completion".to_string(),
        ));
    }

    let user_id = Uuid::from_str(&claims.sub)
        .map_err(|_| AppError::Unauthorized("Invalid token subject".to_string()))?;

    let phone = validation::normalize_phone(&payload.phone)?;
    let full_name = match payload.full_name {
        Some(raw) if !raw.trim().is_empty() => Some(validation::normalize_full_name(&raw)?),
        _ => None,
    };

    let result = sqlx::query_as::<_, UserRow>(
        r#"
        UPDATE users
        SET
            phone = $1,
            full_name = COALESCE($2, full_name),
            profile_completed = TRUE,
            updated_at = NOW()
        WHERE id = $3 AND is_active = TRUE AND profile_completed = FALSE
        RETURNING
            id, full_name, email, phone, password_hash, role,
            auth_provider, avatar_url, email_verified, profile_completed,
            is_active, created_at, updated_at
        "#,
    )
    .bind(&phone)
    .bind(&full_name)
    .bind(user_id)
    .fetch_optional(&state.db)
    .await;

    let row = match result {
        Ok(Some(row)) => row,
        Ok(None) => {
            return Err(AppError::Conflict(
                "Profile is already completed or account is inactive. Please sign in.".to_string(),
            ));
        }
        Err(sqlx::Error::Database(db_err)) if db_err.code().as_deref() == Some("23505") => {
            return Err(AppError::Conflict(
                "An account with this phone number already exists".to_string(),
            ));
        }
        Err(err) => return Err(AppError::Database(err)),
    };

    let password_hash_for_jwt = row.password_hash.clone();
    let user = UserResponse::try_from(row).map_err(AppError::Internal)?;
    let (access_token, expires_in_seconds) = jwt::issue_token(
        user.id,
        &user.email,
        user.role,
        password_hash_for_jwt.as_deref(),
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
