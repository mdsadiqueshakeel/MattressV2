use axum::{
    extract::{Path, Query, State},
    Extension, Json,
};
use chrono::{DateTime, NaiveDate, Utc};
use sqlx::{Postgres, QueryBuilder};
use uuid::Uuid;

use crate::{
    error::AppError,
    models::{
        order::{
            AssignDeliveryRequest, CollectCashRequest, DeliveryAssignment, DeliveryAttempt, Order,
            OrderDetail, OrderItem, OrderListQuery, OrderStatusHistory, PaymentRecord,
            UpdateOrderStatusRequest,
        },
        user::AuthUser,
    },
    state::AppState,
    utils::{
        order_status::{
            can_admin_transition, is_valid_delivery_status, is_valid_payment_method,
            is_valid_payment_status,
        },
        pagination::{PaginatedResponse, PaginationParams},
    },
};

fn parse_date_bound(raw: &str, end_of_day: bool) -> Result<DateTime<Utc>, AppError> {
    if let Ok(dt) = DateTime::parse_from_rfc3339(raw) {
        return Ok(dt.with_timezone(&Utc));
    }
    let date = NaiveDate::parse_from_str(raw, "%Y-%m-%d").map_err(|_| {
        AppError::BadRequest(format!(
            "Invalid date '{raw}' (expected YYYY-MM-DD or RFC3339)"
        ))
    })?;
    let naive = if end_of_day {
        date.and_hms_opt(23, 59, 59)
    } else {
        date.and_hms_opt(0, 0, 0)
    }
    .ok_or_else(|| AppError::BadRequest(format!("Invalid date '{raw}'")))?;
    Ok(naive.and_utc())
}

/// GET /api/v1/admin/orders
pub async fn list_orders(
    State(state): State<AppState>,
    Query(query): Query<OrderListQuery>,
) -> Result<Json<PaginatedResponse<Order>>, AppError> {
    let (page, per_page, offset) = (PaginationParams {
        page: query.page,
        per_page: query.per_page,
    })
    .normalized();

    if let Some(ref ps) = query.payment_status {
        if !is_valid_payment_status(ps) {
            return Err(AppError::BadRequest(
                "Invalid payment_status filter".to_string(),
            ));
        }
    }
    if let Some(ref ds) = query.delivery_status {
        if !is_valid_delivery_status(ds) {
            return Err(AppError::BadRequest(
                "Invalid delivery_status filter".to_string(),
            ));
        }
    }
    if let Some(ref pm) = query.payment_method {
        if !is_valid_payment_method(pm) {
            return Err(AppError::BadRequest(
                "Invalid payment_method filter".to_string(),
            ));
        }
    }

    let from_dt = match query.from_date.as_deref().filter(|s| !s.trim().is_empty()) {
        Some(raw) => Some(parse_date_bound(raw.trim(), false)?),
        None => None,
    };
    let to_dt = match query.to_date.as_deref().filter(|s| !s.trim().is_empty()) {
        Some(raw) => Some(parse_date_bound(raw.trim(), true)?),
        None => None,
    };
    let search = query
        .search
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| format!("%{s}%"));

    let mut count_qb: QueryBuilder<Postgres> =
        QueryBuilder::new("SELECT COUNT(*) FROM orders o WHERE 1=1");
    if let Some(ref s) = search {
        count_qb.push(" AND o.order_number ILIKE ").push_bind(s);
    }
    if let Some(ref ps) = query.payment_status {
        count_qb.push(" AND o.payment_status = ").push_bind(ps);
    }
    if let Some(ref ds) = query.delivery_status {
        count_qb.push(" AND o.delivery_status = ").push_bind(ds);
    }
    if let Some(ref pm) = query.payment_method {
        count_qb.push(" AND o.payment_method = ").push_bind(pm);
    }
    if let Some(dt) = from_dt {
        count_qb.push(" AND o.created_at >= ").push_bind(dt);
    }
    if let Some(dt) = to_dt {
        count_qb.push(" AND o.created_at <= ").push_bind(dt);
    }

    let mut qb: QueryBuilder<Postgres> = QueryBuilder::new(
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
        WHERE 1=1
        "#,
    );
    if let Some(ref s) = search {
        qb.push(" AND o.order_number ILIKE ").push_bind(s);
    }
    if let Some(ref ps) = query.payment_status {
        qb.push(" AND o.payment_status = ").push_bind(ps);
    }
    if let Some(ref ds) = query.delivery_status {
        qb.push(" AND o.delivery_status = ").push_bind(ds);
    }
    if let Some(ref pm) = query.payment_method {
        qb.push(" AND o.payment_method = ").push_bind(pm);
    }
    if let Some(dt) = from_dt {
        qb.push(" AND o.created_at >= ").push_bind(dt);
    }
    if let Some(dt) = to_dt {
        qb.push(" AND o.created_at <= ").push_bind(dt);
    }
    qb.push(" ORDER BY o.created_at DESC LIMIT ")
        .push_bind(per_page)
        .push(" OFFSET ")
        .push_bind(offset);

    let (total, items) = tokio::try_join!(
        count_qb.build_query_scalar::<i64>().fetch_one(&state.db),
        qb.build_query_as::<Order>().fetch_all(&state.db),
    )?;
    Ok(Json(PaginatedResponse::new(items, page, per_page, total)))
}

/// GET /api/v1/admin/orders/{id}
pub async fn get_order(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<OrderDetail>, AppError> {
    let detail = hydrate_order_detail(&state, id).await?;
    Ok(Json(detail))
}

/// GET /api/v1/admin/orders/{id}/history
pub async fn get_order_history(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<Vec<OrderStatusHistory>>, AppError> {
    let exists: Option<Uuid> = sqlx::query_scalar("SELECT id FROM orders WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?;
    if exists.is_none() {
        return Err(AppError::NotFound("Order not found".to_string()));
    }

    let history = sqlx::query_as::<_, OrderStatusHistory>(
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
    Ok(Json(history))
}

/// PATCH /api/v1/admin/orders/{id}/status
pub async fn update_order_status(
    State(state): State<AppState>,
    Extension(admin): Extension<AuthUser>,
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

    if current == target {
        tx.rollback().await.ok();
        return Err(AppError::BadRequest(format!(
            "Order is already in status '{target}'"
        )));
    }
    if !can_admin_transition(&current, &target) {
        tx.rollback().await.ok();
        return Err(AppError::BadRequest(format!(
            "Invalid status transition from '{current}' to '{target}'"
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
    .bind(admin.id)
    .bind(payload.note.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .execute(&mut *tx)
    .await?;

    // Sync active delivery assignment terminal status when delivered or cancelled.
    if target == "delivered" || target == "cancelled" {
        let assign_status = if target == "delivered" {
            "completed"
        } else {
            "cancelled"
        };
        sqlx::query(
            r#"
            UPDATE delivery_assignments
            SET assignment_status = $1, unassigned_at = NOW()
            WHERE order_id = $2 AND assignment_status = 'active'
            "#,
        )
        .bind(assign_status)
        .bind(id)
        .execute(&mut *tx)
        .await?;
    }

    // Restore product stock when an admin cancels an order.
    if target == "cancelled" {
        let order_items: Vec<(Option<Uuid>, i32)> = sqlx::query_as(
            r#"
            SELECT product_id, quantity
            FROM order_items
            WHERE order_id = $1 AND item_type = 'product' AND product_id IS NOT NULL
            "#,
        )
        .bind(id)
        .fetch_all(&mut *tx)
        .await?;

        for (product_id, qty) in order_items {
            if let Some(pid) = product_id {
                sqlx::query(
                    "UPDATE products SET stock_quantity = stock_quantity + $1, updated_at = NOW() WHERE id = $2",
                )
                .bind(qty)
                .bind(pid)
                .execute(&mut *tx)
                .await?;
            }
        }
    }

    tx.commit().await?;
    if target == "cancelled" {
        state.catalog_cache.invalidate_all().await;
    }
    Ok(Json(hydrate_order_detail(&state, id).await?))
}

/// POST /api/v1/admin/orders/{id}/assign-delivery
/// Assigns or reassigns an active delivery partner, keeping full assignment history.
pub async fn assign_delivery_partner(
    State(state): State<AppState>,
    Extension(admin): Extension<AuthUser>,
    Path(id): Path<Uuid>,
    Json(payload): Json<AssignDeliveryRequest>,
) -> Result<Json<OrderDetail>, AppError> {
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
            "Cannot assign a delivery partner to a '{order_status}' order"
        )));
    }

    let partner_check: Option<(String, bool)> =
        sqlx::query_as("SELECT role, is_active FROM users WHERE id = $1")
            .bind(payload.delivery_partner_id)
            .fetch_optional(&mut *tx)
            .await?;
    match partner_check {
        Some((role, true)) if role == "delivery" => {}
        Some((role, false)) if role == "delivery" => {
            tx.rollback().await.ok();
            return Err(AppError::BadRequest(
                "Cannot assign an inactive delivery partner".to_string(),
            ));
        }
        _ => {
            tx.rollback().await.ok();
            return Err(AppError::NotFound(
                "Active delivery partner not found".to_string(),
            ));
        }
    }

    // Mark any existing active assignment as reassigned before inserting the new active one.
    sqlx::query(
        r#"
        UPDATE delivery_assignments
        SET assignment_status = 'reassigned', unassigned_at = NOW()
        WHERE order_id = $1 AND assignment_status = 'active'
        "#,
    )
    .bind(id)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        r#"
        INSERT INTO delivery_assignments (
            id, order_id, delivery_partner_id, assigned_by, assignment_status
        )
        VALUES ($1, $2, $3, $4, 'active')
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(id)
    .bind(payload.delivery_partner_id)
    .bind(admin.id)
    .execute(&mut *tx)
    .await?;

    if let Some(note) = payload
        .note
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        sqlx::query(
            r#"
            INSERT INTO order_status_history (id, order_id, previous_status, new_status, changed_by, note)
            VALUES ($1, $2, $3, $4, $5, $6)
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(id)
        .bind(&order_status)
        .bind(&order_status)
        .bind(admin.id)
        .bind(note)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    Ok(Json(hydrate_order_detail(&state, id).await?))
}

/// POST /api/v1/admin/orders/{id}/collect-cash
/// Safely records cash collection against the order's outstanding balance.
/// Strictly rejects online orders (must be verified by gateway reconciliation).
pub async fn collect_cash(
    State(state): State<AppState>,
    Extension(admin): Extension<AuthUser>,
    Path(id): Path<Uuid>,
    Json(payload): Json<CollectCashRequest>,
) -> Result<Json<OrderDetail>, AppError> {
    if payload.amount_minor <= 0 {
        return Err(AppError::BadRequest(
            "amount_minor must be greater than 0".to_string(),
        ));
    }

    record_cash_payment(
        &state,
        id,
        admin.id,
        payload.amount_minor,
        payload.note.as_deref(),
    )
    .await?;

    Ok(Json(hydrate_order_detail(&state, id).await?))
}

/// Shared transactional cash-collection logic used by both Admin and authorized Delivery Partner flows.
pub async fn record_cash_payment(
    state: &AppState,
    order_id: Uuid,
    collector_id: Uuid,
    amount_minor: i64,
    note: Option<&str>,
) -> Result<(), AppError> {
    if amount_minor <= 0 {
        return Err(AppError::BadRequest(
            "amount_minor must be greater than 0".to_string(),
        ));
    }

    let mut tx = state.db.begin().await?;

    let order_row: Option<(i64, String, String, String, String)> = sqlx::query_as(
        r#"
        SELECT total_minor, currency, payment_method, payment_status, delivery_status
        FROM orders
        WHERE id = $1
        FOR UPDATE
        "#,
    )
    .bind(order_id)
    .fetch_optional(&mut *tx)
    .await?;

    let Some((total_minor, currency, payment_method, payment_status, delivery_status)) = order_row
    else {
        tx.rollback().await.ok();
        return Err(AppError::NotFound("Order not found".to_string()));
    };

    if payment_method != "cash" {
        tx.rollback().await.ok();
        return Err(AppError::BadRequest(
            "Manual cash collection is only allowed for cash orders. Online payments require gateway verification.".to_string(),
        ));
    }
    if delivery_status == "cancelled" {
        tx.rollback().await.ok();
        return Err(AppError::BadRequest(
            "Cannot collect cash for a cancelled order".to_string(),
        ));
    }
    if payment_status == "completed" {
        tx.rollback().await.ok();
        return Err(AppError::Conflict(
            "Payment for this order is already completed".to_string(),
        ));
    }
    if payment_status == "refunded" {
        tx.rollback().await.ok();
        return Err(AppError::BadRequest(
            "Cannot collect cash for a refunded order".to_string(),
        ));
    }

    let already_collected: i64 = sqlx::query_scalar(
        r#"
        SELECT COALESCE(SUM(amount_minor), 0)::bigint
        FROM payments
        WHERE order_id = $1 AND status = 'completed'
        "#,
    )
    .bind(order_id)
    .fetch_one(&mut *tx)
    .await?;

    let outstanding = total_minor - already_collected;
    if amount_minor > outstanding {
        tx.rollback().await.ok();
        return Err(AppError::BadRequest(format!(
            "Collected amount ({amount_minor}) exceeds outstanding balance ({outstanding})"
        )));
    }

    sqlx::query(
        r#"
        INSERT INTO payments (
            id, order_id, payment_method, amount_minor, currency,
            status, collected_by, collected_at, note
        )
        VALUES ($1, $2, 'cash', $3, $4, 'completed', $5, NOW(), $6)
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(order_id)
    .bind(amount_minor)
    .bind(&currency)
    .bind(collector_id)
    .bind(note.map(str::trim).filter(|s| !s.is_empty()))
    .execute(&mut *tx)
    .await?;

    let new_total_collected = already_collected + amount_minor;
    if new_total_collected >= total_minor {
        sqlx::query(
            "UPDATE orders SET payment_status = 'completed', updated_at = NOW() WHERE id = $1",
        )
        .bind(order_id)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    Ok(())
}

/// Hydrates full order details including items, payments, assignments, status history, and attempts.
pub async fn hydrate_order_detail(
    state: &AppState,
    order_id: Uuid,
) -> Result<OrderDetail, AppError> {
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
    .bind(order_id)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::NotFound("Order not found".to_string()))?;

    let (items, payments, assignment_history, status_history, delivery_attempts) =
        tokio::try_join!(
            sqlx::query_as::<_, OrderItem>(
                r#"
                SELECT id, order_id, product_id, item_type, product_name_snapshot,
                       quantity, unit_price_minor, discount_minor, final_amount_minor,
                       configuration_snapshot, created_at
                FROM order_items
                WHERE order_id = $1
                ORDER BY created_at ASC
                "#,
            )
            .bind(order_id)
            .fetch_all(&state.db),
            sqlx::query_as::<_, PaymentRecord>(
                r#"
                SELECT id, order_id, payment_method, amount_minor, currency,
                       status, provider_reference, collected_by, collected_at, note, created_at
                FROM payments
                WHERE order_id = $1
                ORDER BY created_at ASC
                "#,
            )
            .bind(order_id)
            .fetch_all(&state.db),
            sqlx::query_as::<_, DeliveryAssignment>(
                r#"
                SELECT
                    da.id, da.order_id, da.delivery_partner_id,
                    u.full_name AS partner_name,
                    u.email AS partner_email,
                    u.phone AS partner_phone,
                    u.avatar_url AS partner_avatar_url,
                    da.assigned_by, da.assigned_at, da.assignment_status, da.unassigned_at
                FROM delivery_assignments da
                INNER JOIN users u ON u.id = da.delivery_partner_id
                WHERE da.order_id = $1
                ORDER BY da.assigned_at DESC
                "#,
            )
            .bind(order_id)
            .fetch_all(&state.db),
            sqlx::query_as::<_, OrderStatusHistory>(
                r#"
                SELECT id, order_id, previous_status, new_status, changed_by, note, created_at
                FROM order_status_history
                WHERE order_id = $1
                ORDER BY created_at ASC
                "#,
            )
            .bind(order_id)
            .fetch_all(&state.db),
            sqlx::query_as::<_, DeliveryAttempt>(
                r#"
                SELECT id, order_id, delivery_partner_id, attempt_number, status, note, created_at
                FROM delivery_attempts
                WHERE order_id = $1
                ORDER BY attempt_number ASC
                "#,
            )
            .bind(order_id)
            .fetch_all(&state.db),
        )?;

    let total_collected_minor: i64 = payments
        .iter()
        .filter(|p| p.status == "completed")
        .map(|p| p.amount_minor)
        .sum();
    let outstanding_minor = (order.total_minor - total_collected_minor).max(0);

    let current_assignment = assignment_history
        .iter()
        .find(|a| a.assignment_status == "active")
        .cloned();

    Ok(OrderDetail {
        order,
        items,
        payments,
        total_collected_minor,
        outstanding_minor,
        current_assignment,
        assignment_history,
        status_history,
        delivery_attempts,
    })
}
