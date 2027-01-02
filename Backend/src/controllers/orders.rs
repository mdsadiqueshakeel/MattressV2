use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Extension, Json,
};
use chrono::{DateTime, Utc};
use serde_json::json;
use sqlx::FromRow;
use uuid::Uuid;

use crate::{
    controllers::admin_orders::hydrate_order_detail,
    error::AppError,
    models::{
        address::Address,
        cart::{CancelOrderRequest, CustomerOrderSummary, PlaceOrderRequest},
        order::{Order, OrderItem, OrderStatusHistory, PaymentRecord, PublicDeliveryPartnerInfo},
        user::AuthUser,
    },
    state::AppState,
    utils::{
        order_status::is_valid_payment_method,
        pagination::{PaginatedResponse, PaginationParams},
    },
};

#[derive(Debug, FromRow)]
struct LockedCartItemRow {
    product_id: Uuid,
    selected_size: String,
    quantity: i32,
    product_name: String,
    slug: String,
    category: String,
    actual_price_minor: i64,
    discounted_price_minor: Option<i64>,
    selling_price_minor: i64,
    currency: String,
    is_active: bool,
    is_deleted: bool,
    stock_quantity: i32,
    image_url: Option<String>,
}

#[derive(Debug, FromRow)]
struct CustomerOrderListRow {
    id: Uuid,
    order_number: String,
    subtotal_minor: i64,
    discount_minor: i64,
    total_minor: i64,
    currency: String,
    payment_status: String,
    payment_method: String,
    delivery_status: String,
    item_count: i64,
    unique_items: i64,
    preview_item_name: Option<String>,
    preview_image_url: Option<String>,
    preview_size: Option<String>,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
    total_count: i64,
}

#[derive(Debug, serde::Serialize)]
pub struct CustomerOrderDetail {
    #[serde(flatten)]
    pub order: Order,
    pub items: Vec<OrderItem>,
    pub payments: Vec<PaymentRecord>,
    pub total_collected_minor: i64,
    pub outstanding_minor: i64,
    pub assigned_delivery_partner: Option<PublicDeliveryPartnerInfo>,
    pub status_history: Vec<OrderStatusHistory>,
}

fn generate_order_number() -> String {
    let date_part = Utc::now().format("%Y%m%d");
    let suffix = &Uuid::new_v4().simple().to_string()[..10].to_ascii_uppercase();
    format!("DIY-{date_part}-{suffix}")
}

/// POST /api/v1/orders
/// Atomically converts the authenticated user's cart into an order:
/// 1. Validates delivery address ownership and snapshots it immutably.
/// 2. Locks cart products (`FOR UPDATE`) in deterministic order to prevent overselling.
/// 3. Computes authoritative totals in integer paise on the server.
/// 4. Creates `orders`, `order_items`, and initial `order_status_history`.
/// 5. Decrements `products.stock_quantity`, clears `cart_items`, and invalidates catalog cache.
pub async fn place_order(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
    Json(payload): Json<PlaceOrderRequest>,
) -> Result<(StatusCode, Json<CustomerOrderDetail>), AppError> {
    let payment_method = payload.payment_method.trim().to_ascii_lowercase();
    if !is_valid_payment_method(&payment_method) {
        return Err(AppError::BadRequest(
            "payment_method must be 'cash' or 'online'".to_string(),
        ));
    }
    // Prevent unpaid inventory-hold DoS until a payment gateway & webhook are wired.
    if payment_method == "online"
        && std::env::var("ONLINE_PAYMENTS_ENABLED").as_deref() != Ok("true")
    {
        return Err(AppError::BadRequest(
            "Online payments are currently unavailable. Please choose Cash on Delivery."
                .to_string(),
        ));
    }

    let note = payload
        .note
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());
    if let Some(n) = note {
        if n.chars().count() > 300 {
            return Err(AppError::BadRequest(
                "Order note cannot exceed 300 characters".to_string(),
            ));
        }
    }

    let mut tx = state.db.begin().await?;

    // 1. Validate address ownership & build immutable snapshot.
    let address_row = sqlx::query_as::<_, Address>(
        r#"
        SELECT
            id, user_id, label, recipient_name, recipient_phone,
            house_no, floor, landmark, area_locality, city, state,
            pincode, country, formatted_address, latitude, longitude,
            is_default, created_at, updated_at
        FROM addresses
        WHERE id = $1 AND user_id = $2
        "#,
    )
    .bind(payload.address_id)
    .bind(auth_user.id)
    .fetch_optional(&mut *tx)
    .await?;

    let Some(address) = address_row else {
        tx.rollback().await.ok();
        return Err(AppError::BadRequest(
            "Selected delivery address was not found".to_string(),
        ));
    };

    let address_snapshot = json!({
        "address_id": address.id,
        "label": address.label,
        "recipient_name": address.recipient_name,
        "recipient_phone": address.recipient_phone,
        "house_no": address.house_no,
        "floor": address.floor,
        "landmark": address.landmark,
        "area_locality": address.area_locality,
        "city": address.city,
        "state": address.state,
        "pincode": address.pincode,
        "country": address.country,
        "formatted_address": address.formatted_address,
        "latitude": address.latitude,
        "longitude": address.longitude,
    });

    // 2. Lock cart items + products in deterministic order (`ORDER BY p.id`) to prevent deadlocks.
    let cart_id: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM carts WHERE user_id = $1 FOR UPDATE")
            .bind(auth_user.id)
            .fetch_optional(&mut *tx)
            .await?;

    let Some(cart_id) = cart_id else {
        tx.rollback().await.ok();
        return Err(AppError::BadRequest("Your cart is empty".to_string()));
    };

    let items = sqlx::query_as::<_, LockedCartItemRow>(
        r#"
        SELECT
            ci.product_id,
            ci.selected_size,
            ci.quantity,
            p.name AS product_name,
            p.slug,
            p.category,
            p.actual_price_minor,
            p.discounted_price_minor,
            COALESCE(p.discounted_price_minor, p.actual_price_minor) AS selling_price_minor,
            p.currency,
            p.is_active,
            p.is_deleted,
            p.stock_quantity,
            img.image_url
        FROM cart_items ci
        INNER JOIN products p ON p.id = ci.product_id
        LEFT JOIN LATERAL (
            SELECT pi.image_url
            FROM product_images pi
            WHERE pi.product_id = p.id
            ORDER BY pi.is_primary DESC, pi.display_order ASC, pi.created_at ASC
            LIMIT 1
        ) img ON TRUE
        WHERE ci.cart_id = $1
        ORDER BY p.id ASC
        FOR UPDATE OF p, ci
        "#,
    )
    .bind(cart_id)
    .fetch_all(&mut *tx)
    .await?;

    let designs = sqlx::query_as::<_, (serde_json::Value,i32)>(
        "SELECT studio_snapshot,quantity FROM cart_items WHERE cart_id=$1 AND product_id IS NULL ORDER BY id FOR UPDATE")
        .bind(cart_id).fetch_all(&mut *tx).await?;
    if items.is_empty() && designs.is_empty() {
        tx.rollback().await.ok();
        return Err(AppError::BadRequest("Your cart is empty".to_string()));
    }

    // 3. Validate stock & compute authoritative server-side totals.
    let mut subtotal_minor: i64 = 0;
    let mut discount_minor: i64 = 0;
    let mut currency = "INR".to_string();

    let mut required = std::collections::HashMap::new();
    for (idx, item) in items.iter().enumerate() {
        if !item.is_active || item.is_deleted {
            tx.rollback().await.ok();
            return Err(AppError::BadRequest(format!(
                "'{}' is no longer available. Please remove it from your cart.",
                item.product_name
            )));
        }
        if idx == 0 {
            currency = item.currency.clone();
        } else if item.currency != currency {
            tx.rollback().await.ok();
            return Err(AppError::Conflict(
                "Mixed currencies are not supported.".into(),
            ));
        }
        let units = required.entry(item.product_id).or_insert(0i64);
        *units = units
            .checked_add(i64::from(item.quantity))
            .ok_or_else(|| AppError::BadRequest("Invalid cart quantity.".into()))?;
        if i64::from(item.stock_quantity) < *units {
            tx.rollback().await.ok();
            return Err(AppError::Conflict(format!(
                "Insufficient stock for '{}'. Only {} left.",
                item.product_name, item.stock_quantity
            )));
        }
        let qty = item.quantity as i64;
        let line_actual = item
            .actual_price_minor
            .checked_mul(qty)
            .ok_or_else(|| AppError::BadRequest("Order total too large.".into()))?;
        let line_selling = item
            .selling_price_minor
            .checked_mul(qty)
            .ok_or_else(|| AppError::BadRequest("Order total too large.".into()))?;
        subtotal_minor = subtotal_minor
            .checked_add(line_actual)
            .ok_or_else(|| AppError::BadRequest("Order total too large.".into()))?;
        discount_minor = discount_minor
            .checked_add((line_actual - line_selling).max(0))
            .ok_or_else(|| AppError::BadRequest("Order discount too large.".into()))?;
    }

    let mut verified = Vec::new();
    if !designs.is_empty() {
        currency = designs[0].0["currency"]
            .as_str()
            .unwrap_or_default()
            .to_owned();
        if items.iter().any(|item| item.currency != currency)
            || designs.iter().any(|d| d.0["currency"] != currency)
        {
            return Err(AppError::Conflict(
                "Mixed currencies are not supported.".into(),
            ));
        }
        // Keep the approved policy and referenced material data stable until commit.
        sqlx::query("LOCK TABLE studio_policy, foam_materials, foam_thickness_options, foam_density_ranges, foam_density_prices, foam_thickness_prices, fabrics, fabric_colors IN SHARE MODE")
            .execute(&mut *tx).await?;
        let catalog = crate::services::studio::load(&mut tx).await?;
        for (snapshot, qty) in designs {
            let price = catalog.verify(&snapshot)?;
            let line = price * i64::from(qty);
            subtotal_minor = subtotal_minor
                .checked_add(line)
                .ok_or_else(|| AppError::BadRequest("Order total too large.".into()))?;
            verified.push((snapshot, qty, price, line));
        }
    }
    let total_minor = (subtotal_minor - discount_minor).max(0);
    let order_id = Uuid::new_v4();
    let order_number = generate_order_number();

    // 4. Insert order header.
    sqlx::query(
        r#"
        INSERT INTO orders (
            id, order_number, user_id, delivery_address_snapshot,
            subtotal_minor, discount_minor, total_minor, currency,
            payment_status, payment_method, delivery_status
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', $9, 'ordered')
        "#,
    )
    .bind(order_id)
    .bind(&order_number)
    .bind(auth_user.id)
    .bind(&address_snapshot)
    .bind(subtotal_minor)
    .bind(discount_minor)
    .bind(total_minor)
    .bind(&currency)
    .bind(&payment_method)
    .execute(&mut *tx)
    .await?;

    // 5. Insert order items & atomically decrement stock.
    for item in &items {
        let qty = item.quantity as i64;
        let unit_discount = (item.actual_price_minor - item.selling_price_minor).max(0);
        let line_discount = unit_discount * qty;
        let final_amount = item.selling_price_minor * qty;

        let config_snapshot = json!({
            "selected_size": if item.selected_size.is_empty() { None } else { Some(item.selected_size.as_str()) },
            "slug": item.slug,
            "category": item.category,
            "image_url": item.image_url,
            "actual_price_minor": item.actual_price_minor,
            "discounted_price_minor": item.discounted_price_minor,
        });

        sqlx::query(
            r#"
            INSERT INTO order_items (
                id, order_id, product_id, item_type, product_name_snapshot,
                quantity, unit_price_minor, discount_minor, final_amount_minor,
                configuration_snapshot
            )
            VALUES ($1, $2, $3, 'product', $4, $5, $6, $7, $8, $9)
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(order_id)
        .bind(item.product_id)
        .bind(&item.product_name)
        .bind(item.quantity)
        .bind(item.actual_price_minor)
        .bind(line_discount)
        .bind(final_amount)
        .bind(&config_snapshot)
        .execute(&mut *tx)
        .await?;

        sqlx::query(
            "UPDATE products SET stock_quantity = stock_quantity - $1, updated_at = NOW() WHERE id = $2",
        )
        .bind(item.quantity)
        .bind(item.product_id)
        .execute(&mut *tx)
        .await?;
    }

    for (snapshot, qty, price, line) in verified {
        sqlx::query("INSERT INTO order_items (id,order_id,item_type,product_name_snapshot,quantity,unit_price_minor,final_amount_minor,configuration_snapshot)
            VALUES ($1,$2,'custom_mattress','Custom mattress',$3,$4,$5,$6)")
            .bind(Uuid::new_v4()).bind(order_id).bind(qty).bind(price).bind(line).bind(snapshot).execute(&mut *tx).await?;
    }

    // 6. Record initial status timeline event.
    let history_note = match (payment_method.as_str(), note) {
        ("cash", Some(n)) => format!("Order placed (Cash on Delivery). Note: {n}"),
        ("online", Some(n)) => format!("Order placed (Online payment pending). Note: {n}"),
        ("cash", None) => "Order placed by customer (Cash on Delivery)".to_string(),
        _ => "Order placed by customer (Online payment pending)".to_string(),
    };

    sqlx::query(
        r#"
        INSERT INTO order_status_history (id, order_id, previous_status, new_status, changed_by, note)
        VALUES ($1, $2, NULL, 'ordered', $3, $4)
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(order_id)
    .bind(auth_user.id)
    .bind(&history_note)
    .execute(&mut *tx)
    .await?;

    // 7. Clear customer's cart.
    sqlx::query("DELETE FROM cart_items WHERE cart_id = $1")
        .bind(cart_id)
        .execute(&mut *tx)
        .await?;

    tx.commit().await?;

    // Live stock quantities changed — invalidate public catalog cache immediately.
    state.catalog_cache.invalidate_all().await;

    let detail = fetch_customer_order_detail(&state, order_id, auth_user.id).await?;
    Ok((StatusCode::CREATED, Json(detail)))
}

/// GET /api/v1/orders
/// Lists authenticated user's own orders, newest first, with preview item metadata.
pub async fn list_my_orders(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
    Query(params): Query<PaginationParams>,
) -> Result<Json<PaginatedResponse<CustomerOrderSummary>>, AppError> {
    let (page, per_page, offset) = (PaginationParams {
        page: params.page,
        per_page: params.per_page.or(Some(10)),
    })
    .normalized();

    let rows = sqlx::query_as::<_, CustomerOrderListRow>(
        r#"
        SELECT
            o.id,
            o.order_number,
            o.subtotal_minor,
            o.discount_minor,
            o.total_minor,
            o.currency,
            o.payment_status,
            o.payment_method,
            o.delivery_status,
            COALESCE(agg.item_count, 0)::bigint AS item_count,
            COALESCE(agg.unique_items, 0)::bigint AS unique_items,
            preview.product_name_snapshot AS preview_item_name,
            preview.image_url AS preview_image_url,
            preview.selected_size AS preview_size,
            o.created_at,
            o.updated_at,
            COUNT(*) OVER() AS total_count
        FROM orders o
        LEFT JOIN LATERAL (
            SELECT SUM(oi.quantity) AS item_count, COUNT(*) AS unique_items
            FROM order_items oi
            WHERE oi.order_id = o.id
        ) agg ON TRUE
        LEFT JOIN LATERAL (
            SELECT
                oi.product_name_snapshot,
                oi.configuration_snapshot->>'image_url' AS image_url,
                oi.configuration_snapshot->>'selected_size' AS selected_size
            FROM order_items oi
            WHERE oi.order_id = o.id
            ORDER BY oi.created_at ASC
            LIMIT 1
        ) preview ON TRUE
        WHERE o.user_id = $1
        ORDER BY o.created_at DESC
        LIMIT $2 OFFSET $3
        "#,
    )
    .bind(auth_user.id)
    .bind(per_page)
    .bind(offset)
    .fetch_all(&state.db)
    .await?;

    let total = if let Some(first) = rows.first() {
        first.total_count
    } else if offset > 0 {
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM orders WHERE user_id = $1")
            .bind(auth_user.id)
            .fetch_one(&state.db)
            .await?
    } else {
        0
    };

    let items = rows
        .into_iter()
        .map(|r| CustomerOrderSummary {
            id: r.id,
            order_number: r.order_number,
            subtotal_minor: r.subtotal_minor,
            discount_minor: r.discount_minor,
            total_minor: r.total_minor,
            currency: r.currency,
            payment_status: r.payment_status,
            payment_method: r.payment_method,
            delivery_status: r.delivery_status,
            item_count: r.item_count,
            unique_items: r.unique_items,
            preview_item_name: r.preview_item_name,
            preview_image_url: r.preview_image_url,
            preview_size: r.preview_size,
            created_at: r.created_at,
            updated_at: r.updated_at,
        })
        .collect();

    Ok(Json(PaginatedResponse::new(items, page, per_page, total)))
}

/// GET /api/v1/orders/{id}
pub async fn get_my_order(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
    Path(id): Path<Uuid>,
) -> Result<Json<CustomerOrderDetail>, AppError> {
    let detail = fetch_customer_order_detail(&state, id, auth_user.id).await?;
    Ok(Json(detail))
}

/// POST /api/v1/orders/{id}/cancel
/// Allows the owning customer to cancel an order while it is still `ordered` or `confirmed`.
/// Atomically restores product stock quantities and invalidates catalog cache.
pub async fn cancel_my_order(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
    Path(id): Path<Uuid>,
    payload: Option<Json<CancelOrderRequest>>,
) -> Result<Json<CustomerOrderDetail>, AppError> {
    let reason = payload
        .and_then(|Json(p)| p.note)
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let mut tx = state.db.begin().await?;

    let row: Option<(Uuid, String, String)> = sqlx::query_as(
        "SELECT user_id, delivery_status, payment_status FROM orders WHERE id = $1 FOR UPDATE",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?;

    let Some((owner_id, current_status, payment_status)) = row else {
        tx.rollback().await.ok();
        return Err(AppError::NotFound("Order not found".to_string()));
    };

    if owner_id != auth_user.id {
        tx.rollback().await.ok();
        return Err(AppError::Forbidden(
            "You do not have access to this order".to_string(),
        ));
    }

    if matches!(payment_status.as_str(), "completed" | "refunded") {
        tx.rollback().await.ok();
        return Err(AppError::BadRequest(
            "Paid orders cannot be cancelled online. Please contact support for a refund."
                .to_string(),
        ));
    }

    if !matches!(current_status.as_str(), "ordered" | "confirmed") {
        tx.rollback().await.ok();
        return Err(AppError::BadRequest(format!(
            "Orders in '{current_status}' status can no longer be cancelled online"
        )));
    }

    sqlx::query(
        "UPDATE orders SET delivery_status = 'cancelled', updated_at = NOW() WHERE id = $1",
    )
    .bind(id)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        r#"
        UPDATE delivery_assignments
        SET assignment_status = 'cancelled', unassigned_at = NOW()
        WHERE order_id = $1 AND assignment_status = 'active'
        "#,
    )
    .bind(id)
    .execute(&mut *tx)
    .await?;

    // Restore stock for product items.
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

    let note = match reason {
        Some(r) => format!("Cancelled by customer: {r}"),
        None => "Cancelled by customer".to_string(),
    };

    sqlx::query(
        r#"
        INSERT INTO order_status_history (id, order_id, previous_status, new_status, changed_by, note)
        VALUES ($1, $2, $3, 'cancelled', $4, $5)
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(id)
    .bind(&current_status)
    .bind(auth_user.id)
    .bind(&note)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;
    state.catalog_cache.invalidate_all().await;

    let detail = fetch_customer_order_detail(&state, id, auth_user.id).await?;
    Ok(Json(detail))
}

async fn fetch_customer_order_detail(
    state: &AppState,
    order_id: Uuid,
    user_id: Uuid,
) -> Result<CustomerOrderDetail, AppError> {
    let hydrated = hydrate_order_detail(state, order_id).await?;
    if hydrated.order.user_id != user_id {
        return Err(AppError::NotFound("Order not found".to_string()));
    }

    let assigned_delivery_partner =
        hydrated
            .current_assignment
            .map(|a| PublicDeliveryPartnerInfo {
                id: a.delivery_partner_id,
                full_name: a.partner_name,
                phone: a.partner_phone,
                avatar_url: a.partner_avatar_url,
            });

    Ok(CustomerOrderDetail {
        order: hydrated.order,
        items: hydrated.items,
        payments: hydrated.payments,
        total_collected_minor: hydrated.total_collected_minor,
        outstanding_minor: hydrated.outstanding_minor,
        assigned_delivery_partner,
        status_history: hydrated.status_history,
    })
}
