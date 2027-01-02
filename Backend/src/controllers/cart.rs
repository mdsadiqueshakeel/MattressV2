use axum::{
    extract::{Path, State},
    http::StatusCode,
    Extension, Json,
};
use chrono::{DateTime, Utc};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::{
    error::AppError,
    models::{
        cart::{
            AddCartItemRequest, CartItemView, CartResponse, MergeCartRequest,
            UpdateCartItemRequest, MAX_CART_ITEM_QUANTITY, MAX_MERGE_ITEMS,
        },
        user::AuthUser,
    },
    services::studio,
    state::AppState,
};

#[derive(Debug, FromRow)]
struct CartItemRow {
    id: Uuid,
    product_id: Uuid,
    name: String,
    slug: String,
    category: String,
    image_url: Option<String>,
    selected_size: String,
    quantity: i32,
    actual_price_minor: i64,
    discounted_price_minor: Option<i64>,
    selling_price_minor: i64,
    currency: String,
    stock_quantity: i32,
    is_active: bool,
    is_deleted: bool,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
}

fn normalize_size(raw: Option<&str>) -> Result<String, AppError> {
    let trimmed = raw.unwrap_or("").trim();
    if trimmed.chars().count() > 80 {
        return Err(AppError::BadRequest(
            "selected_size cannot exceed 80 characters".to_string(),
        ));
    }
    Ok(trimmed.to_string())
}

async fn ensure_cart(pool: &PgPool, user_id: Uuid) -> Result<Uuid, AppError> {
    let cart_id: Uuid = sqlx::query_scalar(
        r#"
        INSERT INTO carts (id, user_id)
        VALUES ($1, $2)
        ON CONFLICT (user_id) DO UPDATE SET updated_at = NOW()
        RETURNING id
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(user_id)
    .fetch_one(pool)
    .await?;
    Ok(cart_id)
}

async fn ensure_cart_tx(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    user_id: Uuid,
) -> Result<Uuid, AppError> {
    let cart_id: Uuid = sqlx::query_scalar(
        r#"
        INSERT INTO carts (id, user_id)
        VALUES ($1, $2)
        ON CONFLICT (user_id) DO UPDATE SET updated_at = NOW()
        RETURNING id
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(user_id)
    .fetch_one(&mut **tx)
    .await?;
    Ok(cart_id)
}

/// Fetches the authenticated user's cart with live product prices, stock, and primary images
/// in a single SQL query.
pub async fn fetch_cart(
    pool: &PgPool,
    user_id: Uuid,
    warnings: Vec<String>,
) -> Result<CartResponse, AppError> {
    let rows = sqlx::query_as::<_, CartItemRow>(
        r#"
        SELECT
            ci.id,
            ci.product_id,
            p.name,
            p.slug,
            p.category,
            img.image_url,
            ci.selected_size,
            ci.quantity,
            p.actual_price_minor,
            p.discounted_price_minor,
            COALESCE(p.discounted_price_minor, p.actual_price_minor) AS selling_price_minor,
            p.currency,
            p.stock_quantity,
            p.is_active,
            p.is_deleted,
            ci.created_at,
            ci.updated_at
        FROM carts c
        INNER JOIN cart_items ci ON ci.cart_id = c.id
        INNER JOIN products p ON p.id = ci.product_id
        LEFT JOIN LATERAL (
            SELECT pi.image_url
            FROM product_images pi
            WHERE pi.product_id = p.id
            ORDER BY pi.is_primary DESC, pi.display_order ASC, pi.created_at ASC
            LIMIT 1
        ) img ON TRUE
        WHERE c.user_id = $1
        ORDER BY ci.created_at ASC
        "#,
    )
    .bind(user_id)
    .fetch_all(pool)
    .await?;

    let mut items = Vec::with_capacity(rows.len());
    let mut item_count: i64 = 0;
    let mut subtotal_minor: i64 = 0;
    let mut discount_minor: i64 = 0;
    let mut has_issues = false;
    let mut currency = "INR".to_string();

    for row in rows {
        let is_available = row.is_active && !row.is_deleted;
        let stock_issue = if !is_available {
            Some("This product is no longer available.".to_string())
        } else if row.stock_quantity <= 0 {
            Some("Currently out of stock.".to_string())
        } else if row.quantity > row.stock_quantity {
            Some(format!("Only {} left in stock.", row.stock_quantity))
        } else {
            None
        };

        if stock_issue.is_some() {
            has_issues = true;
        }

        let qty = row.quantity as i64;
        let line_actual = row.actual_price_minor * qty;
        let line_selling = row.selling_price_minor * qty;
        let line_discount = (line_actual - line_selling).max(0);

        if is_available && row.stock_quantity > 0 {
            item_count += qty;
            subtotal_minor += line_actual;
            discount_minor += line_discount;
            currency = row.currency.clone();
        } else {
            item_count += qty;
        }

        items.push(CartItemView {
            id: row.id,
            product_id: Some(row.product_id),
            studio_snapshot: None,
            name: row.name,
            slug: row.slug,
            category: row.category,
            image_url: row.image_url,
            selected_size: row.selected_size,
            quantity: row.quantity,
            unit_actual_price_minor: row.actual_price_minor,
            unit_discounted_price_minor: row.discounted_price_minor,
            unit_selling_price_minor: row.selling_price_minor,
            line_actual_minor: line_actual,
            line_discount_minor: line_discount,
            line_selling_minor: line_selling,
            currency: row.currency,
            stock_quantity: row.stock_quantity,
            is_active: row.is_active && !row.is_deleted,
            is_available,
            stock_issue,
            created_at: row.created_at,
            updated_at: row.updated_at,
        });
    }

    let custom = sqlx::query_as::<_, (Uuid,serde_json::Value,i32,DateTime<Utc>,DateTime<Utc>)>(
        "SELECT ci.id,studio_snapshot,quantity,ci.created_at,ci.updated_at FROM cart_items ci JOIN carts c ON c.id=ci.cart_id WHERE c.user_id=$1 AND ci.product_id IS NULL ORDER BY ci.created_at")
        .bind(user_id).fetch_all(pool).await?;
    if !custom.is_empty() {
        let catalog = studio::load(&mut *pool.acquire().await?).await?;
        for (id, snapshot, quantity, created_at, updated_at) in custom {
            let mut stock_issue = catalog.verify(&snapshot).err().map(|_| {
                "Materials or price changed. Remove this item and review your design.".to_string()
            });
            let price = snapshot["price_minor"].as_i64().unwrap_or_default();
            let unit = snapshot["currency"].as_str().unwrap_or("INR").to_string();
            if items.is_empty() {
                currency = unit.clone();
            }
            if currency!=unit {
                stock_issue=Some("Items with different currencies must be ordered separately.".into());
            }
            let available = stock_issue.is_none();
            let line = price * i64::from(quantity);
            item_count += i64::from(quantity);
            if available {
                subtotal_minor += line;
            }
            has_issues |= !available;
            items.push(CartItemView {
                id,
                product_id: None,
                name: "Custom mattress".into(),
                slug: String::new(),
                category: "Studio".into(),
                image_url: None,
                selected_size: snapshot["selected_size"]
                    .as_str()
                    .unwrap_or_default()
                    .into(),
                studio_snapshot: Some(snapshot),
                quantity,
                unit_actual_price_minor: price,
                unit_discounted_price_minor: None,
                unit_selling_price_minor: price,
                line_actual_minor: line,
                line_discount_minor: 0,
                line_selling_minor: line,
                currency: unit,
                stock_quantity: MAX_CART_ITEM_QUANTITY,
                is_active: available,
                is_available: available,
                stock_issue,
                created_at,
                updated_at,
            });
        }
    }
    let total_minor = (subtotal_minor - discount_minor).max(0);
    let unique_items = items.len();

    Ok(CartResponse {
        items,
        item_count,
        unique_items,
        subtotal_minor,
        discount_minor,
        total_minor,
        currency,
        has_issues,
        warnings,
    })
}

/// Require a fresh match against the entire quote (including specs and version).
pub async fn add_studio(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
    Json(snapshot): Json<serde_json::Value>,
) -> Result<Json<CartResponse>, AppError> {
    let mut tx = state.db.begin().await?;
    let cart = ensure_cart_tx(&mut tx, user.id).await?;
    let catalog = studio::load(&mut tx).await?;
    catalog.verify(&snapshot)?;
    let count: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM cart_items WHERE cart_id=$1 AND product_id IS NULL",
    )
    .bind(cart)
    .fetch_one(&mut *tx)
    .await?;
    if count >= MAX_MERGE_ITEMS as i64 {
        return Err(AppError::Conflict("Too many designs in cart.".into()));
    }
    sqlx::query("INSERT INTO cart_items (id,cart_id,quantity,studio_snapshot) VALUES ($1,$2,1,$3)")
        .bind(Uuid::new_v4())
        .bind(cart)
        .bind(snapshot)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(fetch_cart(&state.db, user.id, vec![]).await?))
}

/// GET /api/v1/cart
pub async fn get_cart(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
) -> Result<Json<CartResponse>, AppError> {
    let cart = fetch_cart(&state.db, auth_user.id, Vec::new()).await?;
    Ok(Json(cart))
}

/// POST /api/v1/cart/items
/// Adds a product (with optional `selected_size`) to the authenticated user's cart.
/// If the same product + size is already in the cart, increments quantity up to stock limit.
pub async fn add_item(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
    Json(payload): Json<AddCartItemRequest>,
) -> Result<(StatusCode, Json<CartResponse>), AppError> {
    let selected_size = normalize_size(payload.selected_size.as_deref())?;
    let add_qty = payload.quantity.unwrap_or(1);
    if add_qty <= 0 || add_qty > MAX_CART_ITEM_QUANTITY {
        return Err(AppError::BadRequest(format!(
            "quantity must be between 1 and {MAX_CART_ITEM_QUANTITY}"
        )));
    }

    let mut tx = state.db.begin().await?;

    let product: Option<(String, bool, bool, i32)> = sqlx::query_as(
        "SELECT name, is_active, is_deleted, stock_quantity FROM products WHERE id = $1",
    )
    .bind(payload.product_id)
    .fetch_optional(&mut *tx)
    .await?;

    let Some((product_name, is_active, is_deleted, stock_quantity)) = product else {
        tx.rollback().await.ok();
        return Err(AppError::NotFound("Product not found".to_string()));
    };

    if !is_active || is_deleted {
        tx.rollback().await.ok();
        return Err(AppError::BadRequest(format!(
            "'{product_name}' is no longer available"
        )));
    }
    if stock_quantity <= 0 {
        tx.rollback().await.ok();
        return Err(AppError::BadRequest(format!(
            "'{product_name}' is currently out of stock"
        )));
    }

    let cart_id = ensure_cart_tx(&mut tx, auth_user.id).await?;
    sqlx::query("SELECT id FROM carts WHERE id = $1 FOR UPDATE")
        .bind(cart_id)
        .fetch_one(&mut *tx)
        .await?;

    let existing_qty: Option<i32> = sqlx::query_scalar(
        "SELECT quantity FROM cart_items WHERE cart_id = $1 AND product_id = $2 AND selected_size = $3",
    )
    .bind(cart_id)
    .bind(payload.product_id)
    .bind(&selected_size)
    .fetch_optional(&mut *tx)
    .await?;

    let max_allowed = stock_quantity.min(MAX_CART_ITEM_QUANTITY);
    let target_qty = existing_qty.unwrap_or(0) + add_qty;
    if target_qty > max_allowed {
        tx.rollback().await.ok();
        return Err(AppError::BadRequest(format!(
            "Only {max_allowed} unit(s) of '{product_name}' can be added to your cart"
        )));
    }

    sqlx::query(
        r#"
        INSERT INTO cart_items (id, cart_id, product_id, selected_size, quantity)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (cart_id, product_id, selected_size)
        DO UPDATE SET quantity = EXCLUDED.quantity, updated_at = NOW()
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(cart_id)
    .bind(payload.product_id)
    .bind(&selected_size)
    .bind(target_qty)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;

    let cart = fetch_cart(&state.db, auth_user.id, Vec::new()).await?;
    Ok((StatusCode::CREATED, Json(cart)))
}

/// PATCH /api/v1/cart/items/{item_id}
/// Sets quantity for a cart item (quantity = 0 removes the item).
pub async fn update_item(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
    Path(item_id): Path<Uuid>,
    Json(payload): Json<UpdateCartItemRequest>,
) -> Result<Json<CartResponse>, AppError> {
    if payload.quantity < 0 || payload.quantity > MAX_CART_ITEM_QUANTITY {
        return Err(AppError::BadRequest(format!(
            "quantity must be between 0 and {MAX_CART_ITEM_QUANTITY}"
        )));
    }

    let mut tx = state.db.begin().await?;

    let row: Option<(Uuid, String, bool, bool, i32)> = sqlx::query_as(
        r#"
        SELECT ci.id, coalesce(p.name,'Custom mattress'), coalesce(p.is_active,true),
               coalesce(p.is_deleted,false), coalesce(p.stock_quantity,$3)
        FROM cart_items ci
        INNER JOIN carts c ON c.id = ci.cart_id
        LEFT JOIN products p ON p.id = ci.product_id
        WHERE ci.id = $1 AND c.user_id = $2 FOR UPDATE OF ci
        "#,
    )
    .bind(item_id)
    .bind(auth_user.id)
    .bind(MAX_CART_ITEM_QUANTITY)
    .fetch_optional(&mut *tx)
    .await?;

    let Some((_, product_name, is_active, is_deleted, stock_quantity)) = row else {
        tx.rollback().await.ok();
        return Err(AppError::NotFound("Cart item not found".to_string()));
    };

    if payload.quantity == 0 {
        sqlx::query("DELETE FROM cart_items WHERE id = $1")
            .bind(item_id)
            .execute(&mut *tx)
            .await?;
    } else {
        if !is_active || is_deleted {
            tx.rollback().await.ok();
            return Err(AppError::BadRequest(format!(
                "'{product_name}' is no longer available"
            )));
        }
        let max_allowed = stock_quantity.min(MAX_CART_ITEM_QUANTITY);
        if max_allowed <= 0 {
            tx.rollback().await.ok();
            return Err(AppError::BadRequest(format!(
                "'{product_name}' is currently out of stock"
            )));
        }
        if payload.quantity > max_allowed {
            tx.rollback().await.ok();
            return Err(AppError::BadRequest(format!(
                "Only {max_allowed} unit(s) of '{product_name}' available"
            )));
        }

        sqlx::query("UPDATE cart_items SET quantity = $1, updated_at = NOW() WHERE id = $2")
            .bind(payload.quantity)
            .bind(item_id)
            .execute(&mut *tx)
            .await?;
    }

    tx.commit().await?;

    let cart = fetch_cart(&state.db, auth_user.id, Vec::new()).await?;
    Ok(Json(cart))
}

/// DELETE /api/v1/cart/items/{item_id}
pub async fn remove_item(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
    Path(item_id): Path<Uuid>,
) -> Result<Json<CartResponse>, AppError> {
    let deleted = sqlx::query(
        r#"
        DELETE FROM cart_items ci
        USING carts c
        WHERE ci.cart_id = c.id AND ci.id = $1 AND c.user_id = $2
        "#,
    )
    .bind(item_id)
    .bind(auth_user.id)
    .execute(&state.db)
    .await?;

    if deleted.rows_affected() == 0 {
        return Err(AppError::NotFound("Cart item not found".to_string()));
    }

    let cart = fetch_cart(&state.db, auth_user.id, Vec::new()).await?;
    Ok(Json(cart))
}

/// DELETE /api/v1/cart
pub async fn clear_cart(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
) -> Result<Json<CartResponse>, AppError> {
    let cart_id = ensure_cart(&state.db, auth_user.id).await?;
    sqlx::query("DELETE FROM cart_items WHERE cart_id = $1")
        .bind(cart_id)
        .execute(&state.db)
        .await?;

    let cart = fetch_cart(&state.db, auth_user.id, Vec::new()).await?;
    Ok(Json(cart))
}

/// POST /api/v1/cart/merge
/// Flipkart/Myntra-style login merge: merges guest localStorage cart items into the user's DB cart.
/// Sums quantities for matching product+size, clamps to available stock, and skips invalid items
/// gracefully with descriptive warnings.
pub async fn merge_guest_cart(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
    Json(payload): Json<MergeCartRequest>,
) -> Result<Json<CartResponse>, AppError> {
    if payload.items.len() > MAX_MERGE_ITEMS {
        return Err(AppError::BadRequest(format!(
            "Cannot merge more than {MAX_MERGE_ITEMS} items at once"
        )));
    }

    if payload.items.is_empty() {
        let cart = fetch_cart(&state.db, auth_user.id, Vec::new()).await?;
        return Ok(Json(cart));
    }

    let mut tx = state.db.begin().await?;
    let cart_id = ensure_cart_tx(&mut tx, auth_user.id).await?;
    sqlx::query("SELECT id FROM carts WHERE id = $1 FOR UPDATE")
        .bind(cart_id)
        .fetch_one(&mut *tx)
        .await?;
    let mut warnings: Vec<String> = Vec::new();

    for entry in payload.items {
        if entry.quantity <= 0 {
            continue;
        }
        let selected_size = match normalize_size(entry.selected_size.as_deref()) {
            Ok(s) => s,
            Err(_) => continue,
        };

        let product: Option<(String, bool, bool, i32)> = sqlx::query_as(
            "SELECT name, is_active, is_deleted, stock_quantity FROM products WHERE id = $1",
        )
        .bind(entry.product_id)
        .fetch_optional(&mut *tx)
        .await?;

        let Some((product_name, is_active, is_deleted, stock_quantity)) = product else {
            warnings
                .push("One saved item is no longer in our catalog and was skipped.".to_string());
            continue;
        };

        if !is_active || is_deleted || stock_quantity <= 0 {
            warnings.push(format!(
                "'{product_name}' is currently unavailable and was skipped."
            ));
            continue;
        }

        let max_allowed = stock_quantity.min(MAX_CART_ITEM_QUANTITY);

        let existing_qty: Option<i32> = sqlx::query_scalar(
            "SELECT quantity FROM cart_items WHERE cart_id = $1 AND product_id = $2 AND selected_size = $3",
        )
        .bind(cart_id)
        .bind(entry.product_id)
        .bind(&selected_size)
        .fetch_optional(&mut *tx)
        .await?;

        let desired = existing_qty.unwrap_or(0).saturating_add(entry.quantity);
        let final_qty = desired.min(max_allowed);
        if final_qty < desired {
            warnings.push(format!(
                "Quantity for '{product_name}' was adjusted to {final_qty} (available limit)."
            ));
        }

        sqlx::query(
            r#"
            INSERT INTO cart_items (id, cart_id, product_id, selected_size, quantity)
            VALUES ($1, $2, $3, $4, $5)
            ON CONFLICT (cart_id, product_id, selected_size)
            DO UPDATE SET quantity = EXCLUDED.quantity, updated_at = NOW()
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(cart_id)
        .bind(entry.product_id)
        .bind(&selected_size)
        .bind(final_qty)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;

    let cart = fetch_cart(&state.db, auth_user.id, warnings).await?;
    Ok(Json(cart))
}
