use axum::{
    extract::{Path, State},
    http::StatusCode,
    Extension, Json,
};
use uuid::Uuid;

use crate::{
    controllers::admin_orders::{hydrate_order_detail, record_cash_payment},
    error::AppError,
    models::{
        order::{
            CollectCashRequest, CustomerOrderTracking, DeliveryAttempt, DeliveryAttemptRequest,
            Order, OrderDetail, OrderStatusHistory, PublicDeliveryPartnerInfo,
            UpdateOrderStatusRequest,
        },
        user::{AuthUser, UserRole},
    },
    state::AppState,
    utils::order_status::{can_delivery_partner_transition, is_valid_delivery_status},
};

const VALID_ATTEMPT_STATUSES: &[&str] = &[
    "attempted",
    "delivered",
    "failed",
    "customer_unavailable",
    "rescheduled",
];

async fn verify_active_assignment(
    state: &AppState,
    order_id: Uuid,
    auth_user: &AuthUser,
) -> Result<(), AppError> {
    if auth_user.role == UserRole::Admin {
        return Ok(());
    }
    let assigned: Option<Uuid> = sqlx::query_scalar(
        r#"
        SELECT id
        FROM delivery_assignments
        WHERE order_id = $1 AND delivery_partner_id = $2 AND assignment_status = 'active'
        "#,
    )
    .bind(order_id)
    .bind(auth_user.id)
    .fetch_optional(&state.db)
    .await?;

    if assigned.is_none() {
        return Err(AppError::Forbidden(
            "You do not have access to this order".to_string(),
        ));
    }
    Ok(())
}

/// GET /api/v1/delivery/orders
/// Delivery partners see ONLY their actively assigned orders; admins see all actively assigned orders.
pub async fn list_assigned_orders(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
) -> Result<Json<Vec<Order>>, AppError> {
    let orders = if auth_user.role == UserRole::Admin {
        sqlx::query_as::<_, Order>(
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
            WHERE da.assignment_status = 'active'
            ORDER BY da.assigned_at DESC
            "#,
        )
        .fetch_all(&state.db)
        .await?
    } else {
        sqlx::query_as::<_, Order>(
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
        .bind(auth_user.id)
        .fetch_all(&state.db)
        .await?
    };

    Ok(Json(orders))
}

/// GET /api/v1/delivery/orders/{id}
pub async fn get_assigned_order(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
    Path(id): Path<Uuid>,
) -> Result<Json<OrderDetail>, AppError> {
    verify_active_assignment(&state, id, &auth_user).await?;
    Ok(Json(hydrate_order_detail(&state, id).await?))
}

/// PATCH /api/v1/delivery/orders/{id}/status
pub async fn update_assigned_order_status(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateOrderStatusRequest>,
) -> Result<Json<OrderDetail>, AppError> {
    let target = payload.status.trim().to_ascii_lowercase();
    if !is_valid_delivery_status(&target) {
        return Err(AppError::BadRequest(format!(
            "Invalid delivery status '{target}'"
        )));
    }

    let mut tx = state.db.begin().await?;
    let current: Option<String> =
        sqlx::query_scalar("SELECT delivery_status FROM orders WHERE id = $1 FOR UPDATE")
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?;
    let Some(current) = current else {
        tx.rollback().await.ok();
        return Err(AppError::NotFound("Order not found".to_string()));
    };

    // Re-check assignment INSIDE the transaction after locking `orders FOR UPDATE`.
    if auth_user.role != UserRole::Admin {
        let assigned: Option<Uuid> = sqlx::query_scalar(
            r#"
            SELECT id FROM delivery_assignments
            WHERE order_id = $1 AND delivery_partner_id = $2 AND assignment_status = 'active'
            LIMIT 1
            "#,
        )
        .bind(id)
        .bind(auth_user.id)
        .fetch_optional(&mut *tx)
        .await?;
        if assigned.is_none() {
            tx.rollback().await.ok();
            return Err(AppError::Forbidden(
                "This order is not actively assigned to you".to_string(),
            ));
        }
    }

    if !can_delivery_partner_transition(&current, &target) {
        tx.rollback().await.ok();
        return Err(AppError::Forbidden(format!(
            "Delivery partner cannot transition order from '{current}' to '{target}'"
        )));
    }

    sqlx::query("UPDATE orders SET delivery_status = $1, updated_at = NOW() WHERE id = $2")
        .bind(&target)
        .bind(id)
        .execute(&mut *tx)
        .await?;

    sqlx::query(
        r#"
        INSERT INTO order_status_history (id, order_id, previous_status, new_status, changed_by, note)
        VALUES ($1, $2, $3, $4, $5, $6)
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(id)
    .bind(&current)
    .bind(&target)
    .bind(auth_user.id)
    .bind(payload.note.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .execute(&mut *tx)
    .await?;

    if target == "delivered" {
        sqlx::query(
            r#"
            UPDATE delivery_assignments
            SET assignment_status = 'completed', unassigned_at = NOW()
            WHERE order_id = $1 AND assignment_status = 'active'
            "#,
        )
        .bind(id)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    Ok(Json(hydrate_order_detail(&state, id).await?))
}

/// POST /api/v1/delivery/orders/{id}/delivery-attempt
pub async fn record_delivery_attempt(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
    Path(id): Path<Uuid>,
    Json(payload): Json<DeliveryAttemptRequest>,
) -> Result<(StatusCode, Json<DeliveryAttempt>), AppError> {
    let status = payload.status.trim().to_ascii_lowercase();
    if !VALID_ATTEMPT_STATUSES.contains(&status.as_str()) {
        return Err(AppError::BadRequest(format!(
            "Invalid attempt status '{status}'"
        )));
    }

    let mut tx = state.db.begin().await?;
    let order_status: Option<String> =
        sqlx::query_scalar("SELECT delivery_status FROM orders WHERE id = $1 FOR UPDATE")
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?;
    let Some(order_status) = order_status else {
        tx.rollback().await.ok();
        return Err(AppError::NotFound("Order not found".to_string()));
    };
    if matches!(order_status.as_str(), "delivered" | "cancelled") {
        tx.rollback().await.ok();
        return Err(AppError::BadRequest(format!(
            "Cannot record delivery attempts on a '{order_status}' order"
        )));
    }

    if auth_user.role != UserRole::Admin {
        let assigned: Option<Uuid> = sqlx::query_scalar(
            r#"
            SELECT id FROM delivery_assignments
            WHERE order_id = $1 AND delivery_partner_id = $2 AND assignment_status = 'active'
            LIMIT 1
            "#,
        )
        .bind(id)
        .bind(auth_user.id)
        .fetch_optional(&mut *tx)
        .await?;
        if assigned.is_none() {
            tx.rollback().await.ok();
            return Err(AppError::Forbidden(
                "This order is not actively assigned to you".to_string(),
            ));
        }
    }

    let next_attempt: i32 = sqlx::query_scalar(
        "SELECT COALESCE(MAX(attempt_number), 0) + 1 FROM delivery_attempts WHERE order_id = $1",
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;

    let attempt = sqlx::query_as::<_, DeliveryAttempt>(
        r#"
        INSERT INTO delivery_attempts (id, order_id, delivery_partner_id, attempt_number, status, note)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id, order_id, delivery_partner_id, attempt_number, status, note, created_at
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(id)
    .bind(auth_user.id)
    .bind(next_attempt)
    .bind(&status)
    .bind(payload.note.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .fetch_one(&mut *tx)
    .await?;

    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(attempt)))
}

/// POST /api/v1/delivery/orders/{id}/collect-cash
/// Allows assigned delivery partner to record cash collected on a cash-on-delivery order.
pub async fn collect_cash_as_partner(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
    Path(id): Path<Uuid>,
    Json(payload): Json<CollectCashRequest>,
) -> Result<Json<OrderDetail>, AppError> {
    verify_active_assignment(&state, id, &auth_user).await?;
    record_cash_payment(
        &state,
        id,
        auth_user.id,
        payload.amount_minor,
        payload.note.as_deref(),
    )
    .await?;
    Ok(Json(hydrate_order_detail(&state, id).await?))
}

/// GET /api/v1/orders/{id}/tracking
/// Customer-facing order tracking exposing safe public delivery partner info.
/// Accessible to the owning customer, admins, or the actively assigned delivery partner.
pub async fn get_customer_order_tracking(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
    Path(id): Path<Uuid>,
) -> Result<Json<CustomerOrderTracking>, AppError> {
    let order = sqlx::query_as::<_, Order>(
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
        FROM orders o
        INNER JOIN users u ON u.id = o.user_id
        WHERE o.id = $1
        "#,
    )
    .bind(id)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::NotFound("Order not found".to_string()))?;

    let is_owner = order.user_id == auth_user.id;
    if !is_owner && auth_user.role != UserRole::Admin {
        verify_active_assignment(&state, id, &auth_user).await?;
    }

    let partner_row: Option<(Uuid, String, Option<String>, Option<String>)> = sqlx::query_as(
        r#"
        SELECT u.id, u.full_name, u.phone, u.avatar_url
        FROM delivery_assignments da
        INNER JOIN users u ON u.id = da.delivery_partner_id
        WHERE da.order_id = $1 AND da.assignment_status = 'active'
        LIMIT 1
        "#,
    )
    .bind(id)
    .fetch_optional(&state.db)
    .await?;

    let assigned_delivery_partner =
        partner_row.map(
            |(pid, full_name, phone, avatar_url)| PublicDeliveryPartnerInfo {
                id: pid,
                full_name,
                phone,
                avatar_url,
            },
        );

    let status_history = sqlx::query_as::<_, OrderStatusHistory>(
        r#"
        SELECT id, order_id, previous_status, new_status, changed_by, note, created_at
        FROM order_status_history
        WHERE order_id = $1
        ORDER BY created_at ASC
        "#,
    )
    .bind(id)
    .fetch_all(&state.db)
    .await?;

    Ok(Json(CustomerOrderTracking {
        order_id: order.id,
        order_number: order.order_number,
        delivery_status: order.delivery_status,
        payment_status: order.payment_status,
        payment_method: order.payment_method,
        total_minor: order.total_minor,
        currency: order.currency,
        assigned_delivery_partner,
        status_history,
        updated_at: order.updated_at,
    }))
}
