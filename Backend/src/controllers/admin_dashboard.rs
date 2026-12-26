use axum::{extract::State, Json};

use crate::{
    error::AppError,
    models::order::{DashboardStats, RecentOrderSummary},
    state::AppState,
};

/// GET /api/v1/admin/dashboard
/// Uses pure SQL aggregations (no in-memory scanning of all orders).
///
/// Revenue accounting rules:
/// - `total_orders`: count of all orders in the system.
/// - `total_products`, `total_foam_materials`, `total_fabrics`: count of non-soft-deleted rows.
/// - `total_amount_collected`: sum of completed payments for orders that are NOT cancelled and NOT refunded.
/// - `total_amount_pending`: sum of outstanding balance (`total_minor - completed_paid`) for orders
///   that are NOT cancelled and whose `payment_status` is neither `'completed'` nor `'refunded'`.
pub async fn get_dashboard_stats(
    State(state): State<AppState>,
) -> Result<Json<DashboardStats>, AppError> {
    let counts_fut = sqlx::query_as::<_, (i64, i64, i64, i64, i64, i64)>(
        r#"
        SELECT
            (SELECT COUNT(*)::bigint FROM orders) AS total_orders,
            (SELECT COUNT(*)::bigint FROM products WHERE is_deleted = FALSE) AS total_products,
            (SELECT COUNT(*)::bigint FROM foam_materials WHERE is_deleted = FALSE) AS total_foam_materials,
            (SELECT COUNT(*)::bigint FROM fabrics WHERE is_deleted = FALSE) AS total_fabrics,
            (
                SELECT COALESCE(SUM(p.amount_minor), 0)::bigint
                FROM payments p
                INNER JOIN orders o ON o.id = p.order_id
                WHERE p.status = 'completed'
                  AND o.delivery_status <> 'cancelled'
                  AND o.payment_status <> 'refunded'
            ) AS total_amount_collected,
            (
                SELECT COALESCE(SUM(GREATEST(o.total_minor - COALESCE(paid.sum_paid, 0), 0)), 0)::bigint
                FROM orders o
                LEFT JOIN (
                    SELECT order_id, SUM(amount_minor)::bigint AS sum_paid
                    FROM payments
                    WHERE status = 'completed'
                    GROUP BY order_id
                ) paid ON paid.order_id = o.id
                WHERE o.delivery_status <> 'cancelled'
                  AND o.payment_status NOT IN ('completed', 'refunded')
            ) AS total_amount_pending
        "#,
    )
    .fetch_one(&state.db);

    let recent_fut = sqlx::query_as::<_, RecentOrderSummary>(
        r#"
        SELECT
            o.id,
            o.order_number,
            u.full_name AS customer_name,
            o.created_at AS date,
            o.total_minor AS total_amount_minor,
            o.currency,
            o.payment_status,
            o.delivery_status
        FROM orders o
        INNER JOIN users u ON u.id = o.user_id
        ORDER BY o.created_at DESC
        LIMIT 10
        "#,
    )
    .fetch_all(&state.db);

    let (counts, recent_orders) = tokio::try_join!(counts_fut, recent_fut)?;

    Ok(Json(DashboardStats {
        total_orders: counts.0,
        total_products: counts.1,
        total_foam_materials: counts.2,
        total_fabrics: counts.3,
        total_amount_collected: counts.4,
        total_amount_pending: counts.5,
        currency: "INR",
        accounting_note: "Cancelled and refunded orders are excluded from total_amount_collected and total_amount_pending.",
        recent_orders,
    }))
}
