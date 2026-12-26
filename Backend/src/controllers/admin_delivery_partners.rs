use axum::{
    extract::{Multipart, Path, Query, State},
    http::StatusCode,
    Json,
};
use serde::Serialize;
use sqlx::{Postgres, QueryBuilder};
use uuid::Uuid;

use crate::{
    error::AppError,
    models::{
        order::{
            CreateDeliveryPartnerRequest, DeliveryPartnerListQuery, Order,
            ResetDeliveryPartnerPasswordRequest, UpdateDeliveryPartnerRequest,
            UpdateDeliveryPartnerStatusRequest,
        },
        user::{MessageResponse, PublicUserRow, UserResponse, UserRole},
    },
    services::media::{read_multipart_image, MediaFolder},
    state::AppState,
    utils::{
        pagination::{PaginatedResponse, PaginationParams},
        password, validation,
    },
};

#[derive(Debug, Serialize)]
pub struct DeliveryPartnerDetail {
    #[serde(flatten)]
    pub partner: UserResponse,
    pub assigned_orders: Vec<Order>,
}

/// GET /api/v1/admin/delivery-partners
pub async fn list_partners(
    State(state): State<AppState>,
    Query(query): Query<DeliveryPartnerListQuery>,
) -> Result<Json<PaginatedResponse<UserResponse>>, AppError> {
    let (page, per_page, offset) = (PaginationParams {
        page: query.page,
        per_page: query.per_page,
    })
    .normalized();

    let search = query
        .search
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| format!("%{s}%"));

    let mut count_qb: QueryBuilder<Postgres> =
        QueryBuilder::new("SELECT COUNT(*) FROM users WHERE role = 'delivery'");
    if let Some(is_active) = query.is_active {
        count_qb.push(" AND is_active = ").push_bind(is_active);
    }
    if let Some(ref s) = search {
        count_qb
            .push(" AND (full_name ILIKE ")
            .push_bind(s)
            .push(" OR email ILIKE ")
            .push_bind(s)
            .push(" OR COALESCE(phone, '') ILIKE ")
            .push_bind(s)
            .push(")");
    }

    let mut qb: QueryBuilder<Postgres> = QueryBuilder::new(
        r#"
        SELECT
            id, full_name, email, phone, role,
            auth_provider, avatar_url, email_verified, profile_completed,
            (password_hash IS NOT NULL) AS has_password,
            is_active, created_at, updated_at
        FROM users
        WHERE role = 'delivery'
        "#,
    );
    if let Some(is_active) = query.is_active {
        qb.push(" AND is_active = ").push_bind(is_active);
    }
    if let Some(ref s) = search {
        qb.push(" AND (full_name ILIKE ")
            .push_bind(s)
            .push(" OR email ILIKE ")
            .push_bind(s)
            .push(" OR COALESCE(phone, '') ILIKE ")
            .push_bind(s)
            .push(")");
    }
    qb.push(" ORDER BY created_at DESC LIMIT ")
        .push_bind(per_page)
        .push(" OFFSET ")
        .push_bind(offset);

    let (total, rows) = tokio::try_join!(
        count_qb.build_query_scalar::<i64>().fetch_one(&state.db),
        qb.build_query_as::<PublicUserRow>().fetch_all(&state.db),
    )?;
    let items: Vec<UserResponse> = rows
        .into_iter()
        .map(|r| UserResponse::try_from(r).map_err(AppError::Internal))
        .collect::<Result<_, _>>()?;

    Ok(Json(PaginatedResponse::new(items, page, per_page, total)))
}

/// POST /api/v1/admin/delivery-partners
pub async fn create_partner(
    State(state): State<AppState>,
    Json(payload): Json<CreateDeliveryPartnerRequest>,
) -> Result<(StatusCode, Json<UserResponse>), AppError> {
    let full_name = validation::normalize_full_name(&payload.full_name)?;
    let email = validation::normalize_email(&payload.email)?;
    let phone = validation::normalize_phone(&payload.phone)?;
    validation::validate_password(&payload.password)?;

    let password_hash = password::hash_password(payload.password).await?;

    let result = sqlx::query_as::<_, PublicUserRow>(
        r#"
        INSERT INTO users (
            id, full_name, email, phone, password_hash, role,
            auth_provider, email_verified, profile_completed, is_active
        )
        VALUES ($1, $2, $3, $4, $5, $6, 'local', TRUE, TRUE, TRUE)
        RETURNING
            id, full_name, email, phone, role,
            auth_provider, avatar_url, email_verified, profile_completed,
            (password_hash IS NOT NULL) AS has_password,
            is_active, created_at, updated_at
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(&full_name)
    .bind(&email)
    .bind(&phone)
    .bind(&password_hash)
    .bind(UserRole::Delivery.as_str())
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
        Err(e) => return Err(AppError::Database(e)),
    };

    let user = UserResponse::try_from(row).map_err(AppError::Internal)?;
    Ok((StatusCode::CREATED, Json(user)))
}

/// GET /api/v1/admin/delivery-partners/{id}
pub async fn get_partner(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<DeliveryPartnerDetail>, AppError> {
    let partner = fetch_partner_row(&state, id).await?;
    let assigned_orders = sqlx::query_as::<_, Order>(
        r#"
        SELECT
            o.id, o.order_number, o.user_id,
            u.full_name AS customer_name,
            u.email AS customer_email,
            u.phone AS customer_phone,
            o.delivery_address_snapshot,
            o.subtotal_minor, o.discount_minor, o.total_minor,
            o.currency, o.payment_status, o.payment_method,
            o.delivery_status, o.created_at, o.updated_at
        FROM delivery_assignments da
        INNER JOIN orders o ON o.id = da.order_id
        INNER JOIN users u ON u.id = o.user_id
        WHERE da.delivery_partner_id = $1 AND da.assignment_status = 'active'
        ORDER BY da.assigned_at DESC
        "#,
    )
    .bind(id)
    .fetch_all(&state.db)
    .await?;

    Ok(Json(DeliveryPartnerDetail {
        partner,
        assigned_orders,
    }))
}

/// PATCH /api/v1/admin/delivery-partners/{id}
pub async fn update_partner(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateDeliveryPartnerRequest>,
) -> Result<Json<UserResponse>, AppError> {
    if payload.full_name.is_none() && payload.email.is_none() && payload.phone.is_none() {
        return Err(AppError::BadRequest(
            "Provide at least one field to update (full_name, email, or phone)".to_string(),
        ));
    }

    let full_name = match payload.full_name {
        Some(raw) => Some(validation::normalize_full_name(&raw)?),
        None => None,
    };
    let email = match payload.email {
        Some(raw) => Some(validation::normalize_email(&raw)?),
        None => None,
    };
    let phone = match payload.phone {
        Some(raw) => Some(validation::normalize_phone(&raw)?),
        None => None,
    };

    let result = sqlx::query_as::<_, PublicUserRow>(
        r#"
        UPDATE users
        SET
            full_name = COALESCE($1, full_name),
            email = COALESCE($2, email),
            phone = COALESCE($3, phone),
            updated_at = NOW()
        WHERE id = $4 AND role = 'delivery'
        RETURNING
            id, full_name, email, phone, role,
            auth_provider, avatar_url, email_verified, profile_completed,
            (password_hash IS NOT NULL) AS has_password,
            is_active, created_at, updated_at
        "#,
    )
    .bind(&full_name)
    .bind(&email)
    .bind(&phone)
    .bind(id)
    .fetch_optional(&state.db)
    .await;

    let row = match result {
        Ok(Some(row)) => row,
        Ok(None) => return Err(AppError::NotFound("Delivery partner not found".to_string())),
        Err(sqlx::Error::Database(db_err)) if db_err.code().as_deref() == Some("23505") => {
            let constraint = db_err.constraint().unwrap_or_default();
            let message = if constraint.contains("phone") {
                "An account with this phone number already exists"
            } else {
                "An account with this email already exists"
            };
            return Err(AppError::Conflict(message.to_string()));
        }
        Err(e) => return Err(AppError::Database(e)),
    };

    let user = UserResponse::try_from(row).map_err(AppError::Internal)?;
    Ok(Json(user))
}

/// PATCH /api/v1/admin/delivery-partners/{id}/status
pub async fn update_partner_status(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateDeliveryPartnerStatusRequest>,
) -> Result<Json<UserResponse>, AppError> {
    let row = sqlx::query_as::<_, PublicUserRow>(
        r#"
        UPDATE users
        SET is_active = $1, updated_at = NOW()
        WHERE id = $2 AND role = 'delivery'
        RETURNING
            id, full_name, email, phone, role,
            auth_provider, avatar_url, email_verified, profile_completed,
            (password_hash IS NOT NULL) AS has_password,
            is_active, created_at, updated_at
        "#,
    )
    .bind(payload.is_active)
    .bind(id)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::NotFound("Delivery partner not found".to_string()))?;

    let user = UserResponse::try_from(row).map_err(AppError::Internal)?;
    Ok(Json(user))
}

/// POST /api/v1/admin/delivery-partners/{id}/reset-password
pub async fn reset_partner_password(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<ResetDeliveryPartnerPasswordRequest>,
) -> Result<Json<MessageResponse>, AppError> {
    validation::validate_password(&payload.new_password)?;
    let new_hash = password::hash_password(payload.new_password).await?;

    let updated = sqlx::query(
        r#"
        UPDATE users
        SET password_hash = $1, updated_at = NOW()
        WHERE id = $2 AND role = 'delivery'
        "#,
    )
    .bind(&new_hash)
    .bind(id)
    .execute(&state.db)
    .await?;

    if updated.rows_affected() == 0 {
        return Err(AppError::NotFound("Delivery partner not found".to_string()));
    }

    Ok(Json(MessageResponse {
        message: "Delivery partner password updated successfully.".to_string(),
    }))
}

/// POST /api/v1/admin/delivery-partners/{id}/avatar
pub async fn upload_partner_avatar(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    mut multipart: Multipart,
) -> Result<Json<UserResponse>, AppError> {
    let old_avatar: Option<Option<String>> =
        sqlx::query_scalar("SELECT avatar_url FROM users WHERE id = $1 AND role = 'delivery'")
            .bind(id)
            .fetch_optional(&state.db)
            .await?;

    let Some(old_avatar) = old_avatar else {
        return Err(AppError::NotFound("Delivery partner not found".to_string()));
    };

    let raw_bytes = read_multipart_image(
        &mut multipart,
        &["image", "avatar", "file"],
        state.media.config().max_upload_bytes,
    )
    .await?;

    let stored = state
        .media
        .process_and_store(MediaFolder::DeliveryPartners, raw_bytes)
        .await?;

    let res = sqlx::query_as::<_, PublicUserRow>(
        r#"
        UPDATE users
        SET avatar_url = $1, updated_at = NOW()
        WHERE id = $2 AND role = 'delivery'
        RETURNING
            id, full_name, email, phone, role,
            auth_provider, avatar_url, email_verified, profile_completed,
            (password_hash IS NOT NULL) AS has_password,
            is_active, created_at, updated_at
        "#,
    )
    .bind(&stored.url)
    .bind(id)
    .fetch_one(&state.db)
    .await;

    match res {
        Ok(row) => {
            if let Some(old_url) = old_avatar {
                state.media.delete_url(&old_url).await;
            }
            let user = UserResponse::try_from(row).map_err(AppError::Internal)?;
            Ok(Json(user))
        }
        Err(err) => {
            state.media.delete_url(&stored.url).await;
            Err(AppError::Database(err))
        }
    }
}

async fn fetch_partner_row(state: &AppState, id: Uuid) -> Result<UserResponse, AppError> {
    let row = sqlx::query_as::<_, PublicUserRow>(
        r#"
        SELECT
            id, full_name, email, phone, role,
            auth_provider, avatar_url, email_verified, profile_completed,
            (password_hash IS NOT NULL) AS has_password,
            is_active, created_at, updated_at
        FROM users
        WHERE id = $1 AND role = 'delivery'
        "#,
    )
    .bind(id)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::NotFound("Delivery partner not found".to_string()))?;

    UserResponse::try_from(row).map_err(AppError::Internal)
}
