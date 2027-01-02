//! End-to-end PostgreSQL integration tests for all 6 admin modules, RBAC,
//! image uploads, delivery partner workflows, customer tracking, and dashboard stats.
//!
//! Safety: ONLY runs when `TEST_DB_URI` is explicitly set to a dedicated test database.
//! Never runs destructive operations against `DB_URI`.

use std::io::Cursor;
use std::sync::Arc;

use axum::{
    body::Body,
    http::{header, Request, StatusCode},
    Router,
};
use http_body_util::BodyExt;
use image::{DynamicImage, ImageFormat, Rgb, RgbImage};
use mattress_backend::{
    config::{AppConfig, MediaConfig},
    db,
    models::user::UserRole,
    routes,
    services::media::{is_webp_signature, LocalMediaStorage, MediaService},
    state::AppState,
    utils::{jwt, password},
};
use serde_json::{json, Value};
use tower::ServiceExt;
use uuid::Uuid;

struct TestHarness {
    app: Router,
    pool: sqlx::PgPool,
    jwt_secret: String,
    upload_dir: std::path::PathBuf,
}

async fn setup_harness() -> Option<TestHarness> {
    let test_db_uri = std::env::var("TEST_DB_URI").ok()?;
    if test_db_uri.trim().is_empty() {
        return None;
    }

    let pool = db::init_pool(&test_db_uri, 5)
        .await
        .expect("connect to TEST_DB_URI");
    db::run_migrations(&pool)
        .await
        .expect("run migrations on TEST_DB_URI");

    let upload_dir = std::env::temp_dir().join(format!("mattress-it-uploads-{}", Uuid::new_v4()));
    let storage = Arc::new(LocalMediaStorage::new(
        upload_dir.clone(),
        "/media".to_string(),
    ));
    storage.ensure_directories().await.unwrap();

    let media_cfg = MediaConfig {
        upload_dir: upload_dir.clone(),
        base_url: "/media".to_string(),
        ..MediaConfig::default()
    };
    let jwt_secret = "integration-test-jwt-secret-key-at-least-32-chars!!".to_string();

    let config = AppConfig {
        host: "127.0.0.1".to_string(),
        port: 0,
        db_uri: test_db_uri,
        db_max_connections: 5,
        run_migrations: false,
        allowed_origins: vec!["http://localhost:5173".to_string()],
        jwt_secret: jwt_secret.clone(),
        jwt_expires_in_hours: 1,
        oauth_frontend_url: "http://localhost:5173".to_string(),
        google_oauth: None,
        smtp: None,
        media: media_cfg.clone(),
    };

    let state = AppState {
        db: pool.clone(),
        config,
        http_client: reqwest::Client::new(),
        media: Arc::new(MediaService::new(media_cfg, storage)),
        catalog_cache: Arc::new(mattress_backend::services::cache::CatalogCache::default()),
    };

    let app = routes::build_router(state);
    Some(TestHarness {
        app,
        pool,
        jwt_secret,
        upload_dir,
    })
}

async fn seed_user(pool: &sqlx::PgPool, role: UserRole, active: bool) -> (Uuid, String) {
    let id = Uuid::new_v4();
    let email = format!("it-{}-{id}@test.local", role.as_str());
    let phone = format!(
        "9{}",
        id.simple().to_string()[..9]
            .chars()
            .map(|c| if c.is_ascii_digit() { c } else { '5' })
            .collect::<String>()
    );
    let hash = password::hash_password("TestPass123!".to_string())
        .await
        .unwrap();

    sqlx::query(
        r#"
        INSERT INTO users (
            id, full_name, email, phone, password_hash, role,
            auth_provider, email_verified, profile_completed, is_active
        )
        VALUES ($1, $2, $3, $4, $5, $6, 'local', TRUE, TRUE, $7)
        "#,
    )
    .bind(id)
    .bind(format!("IT {} User", role.as_str()))
    .bind(&email)
    .bind(&phone)
    .bind(&hash)
    .bind(role.as_str())
    .bind(active)
    .execute(pool)
    .await
    .unwrap();

    (id, email)
}

async fn token_for(pool: &sqlx::PgPool, secret: &str, id: Uuid, email: &str, role: UserRole) -> String {
    let hash: Option<Option<String>> = sqlx::query_scalar("SELECT password_hash FROM users WHERE id = $1").bind(id).fetch_optional(pool).await.unwrap();
    jwt::issue_token(id, email, role, hash.flatten().as_deref(), secret, 1).unwrap().0
}

fn multipart_body(
    field_name: &str,
    filename: &str,
    content_type: &str,
    bytes: &[u8],
) -> (String, Vec<u8>) {
    let boundary = format!("----MattressBoundary{}", Uuid::new_v4().simple());
    let mut body = Vec::new();
    body.extend_from_slice(format!("--{boundary}\r\n").as_bytes());
    body.extend_from_slice(
        format!(
            "Content-Disposition: form-data; name=\"{field_name}\"; filename=\"{filename}\"\r\nContent-Type: {content_type}\r\n\r\n"
        )
        .as_bytes(),
    );
    body.extend_from_slice(bytes);
    body.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());
    (format!("multipart/form-data; boundary={boundary}"), body)
}

fn tiny_jpeg() -> Vec<u8> {
    let mut img = RgbImage::new(200, 150);
    for (x, y, px) in img.enumerate_pixels_mut() {
        *px = Rgb([(x % 255) as u8, (y % 255) as u8, 120]);
    }
    let mut buf = Vec::new();
    DynamicImage::ImageRgb8(img)
        .write_to(&mut Cursor::new(&mut buf), ImageFormat::Jpeg)
        .unwrap();
    buf
}

async fn json_request(
    app: &Router,
    method: &str,
    uri: &str,
    token: Option<&str>,
    body: Option<Value>,
) -> (StatusCode, Value) {
    let mut builder = Request::builder().method(method).uri(uri);
    if let Some(t) = token {
        builder = builder.header(header::AUTHORIZATION, format!("Bearer {t}"));
    }
    let req_body = match body {
        Some(v) => {
            builder = builder.header(header::CONTENT_TYPE, "application/json");
            Body::from(v.to_string())
        }
        None => Body::empty(),
    };
    let res = app
        .clone()
        .oneshot(builder.body(req_body).unwrap())
        .await
        .unwrap();
    let status = res.status();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    let json = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    (status, json)
}

async fn upload_request(
    app: &Router,
    uri: &str,
    token: &str,
    field: &str,
    filename: &str,
    ctype: &str,
    bytes: &[u8],
) -> (StatusCode, Value) {
    let (mp_header, body) = multipart_body(field, filename, ctype, bytes);
    let req = Request::builder()
        .method("POST")
        .uri(uri)
        .header(header::AUTHORIZATION, format!("Bearer {token}"))
        .header(header::CONTENT_TYPE, mp_header)
        .body(Body::from(body))
        .unwrap();
    let res = app.clone().oneshot(req).await.unwrap();
    let status = res.status();
    let resp_bytes = res.into_body().collect().await.unwrap().to_bytes();
    let json = serde_json::from_slice(&resp_bytes).unwrap_or(Value::Null);
    (status, json)
}

#[tokio::test]
async fn full_admin_and_delivery_workflow_against_postgres() {
    let Some(h) = setup_harness().await else {
        eprintln!("SKIPPED: set TEST_DB_URI to run PostgreSQL integration tests");
        return;
    };

    let (admin_id, admin_email) = seed_user(&h.pool, UserRole::Admin, true).await;
    let (cust_id, cust_email) = seed_user(&h.pool, UserRole::User, true).await;
    let (inactive_id, inactive_email) = seed_user(&h.pool, UserRole::Admin, false).await;

    let admin_tok = token_for(&h.pool, &h.jwt_secret, admin_id, &admin_email, UserRole::Admin).await;
    let cust_tok = token_for(&h.pool, &h.jwt_secret, cust_id, &cust_email, UserRole::User).await;
    let inactive_tok = token_for(&h.pool, &h.jwt_secret, inactive_id, &inactive_email, UserRole::Admin).await;

    // 1. RBAC checks
    let (st, _) = json_request(
        &h.app,
        "GET",
        "/api/v1/admin/dashboard",
        Some(&cust_tok),
        None,
    )
    .await;
    assert_eq!(st, StatusCode::FORBIDDEN);
    let (st, _) = json_request(
        &h.app,
        "GET",
        "/api/v1/admin/dashboard",
        Some(&inactive_tok),
        None,
    )
    .await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);

    // Public signup cannot escalate role.
    let signup_email = format!("signup-{}@test.local", Uuid::new_v4());
    let (st, signup_json) = json_request(
        &h.app,
        "POST",
        "/api/v1/auth/signup",
        None,
        Some(json!({
            "full_name": "Regular Customer",
            "email": signup_email,
            "phone": format!("9{}", &Uuid::new_v4().simple().to_string()[..9].chars().map(|c| if c.is_ascii_digit() { c } else { '7' }).collect::<String>()),
            "password": "Password123!",
            "role": "admin"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    assert_eq!(signup_json["user"]["role"], "user");

    // 2. Products CRUD + image cap (max 4) + WebP verification
    let slug = format!("it-cloud-ortho-{}", Uuid::new_v4().simple());
    let (st, _) = json_request(
        &h.app,
        "POST",
        "/api/v1/admin/products",
        Some(&admin_tok),
        Some(json!({
            "name": "Bad Price",
            "category": "mattress",
            "actual_price_minor": 10000,
            "discounted_price_minor": 20000
        })),
    )
    .await;
    assert_eq!(st, StatusCode::BAD_REQUEST);

    let (st, prod) = json_request(
        &h.app,
        "POST",
        "/api/v1/admin/products",
        Some(&admin_tok),
        Some(json!({
            "name": "IT Cloud Ortho",
            "slug": slug,
            "category": "ortho",
            "actual_price_minor": 1500000,
            "discounted_price_minor": 1200000,
            "stock_quantity": 10
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    let product_id = prod["id"].as_str().unwrap().to_string();
    assert_eq!(prod["selling_price_minor"], 1200000);

    let jpeg = tiny_jpeg();
    for i in 0..4 {
        let (st, img) = upload_request(
            &h.app,
            &format!("/api/v1/admin/products/{product_id}/images"),
            &admin_tok,
            "image",
            &format!("img-{i}.jpg"),
            "image/jpeg",
            &jpeg,
        )
        .await;
        assert_eq!(st, StatusCode::CREATED);
        let url = img["image_url"].as_str().unwrap();
        assert!(url.ends_with(".webp"));
        let disk = h.upload_dir.join(url.trim_start_matches("/media/"));
        let bytes = tokio::fs::read(&disk).await.unwrap();
        assert!(is_webp_signature(&bytes));
        assert!(bytes.len() < 10_000_000);
    }
    let (st, _) = upload_request(
        &h.app,
        &format!("/api/v1/admin/products/{product_id}/images"),
        &admin_tok,
        "image",
        "img-5.jpg",
        "image/jpeg",
        &jpeg,
    )
    .await;
    assert_eq!(st, StatusCode::BAD_REQUEST);

    // 3. Foam CRUD + overlapping range rejection + images
    let (st, _) = json_request(
        &h.app,
        "POST",
        "/api/v1/admin/foam",
        Some(&admin_tok),
        Some(json!({
            "name": "Overlap Foam",
            "category": "MEMORY",
            "pricing_strategy": "density_range",
            "density_ranges": [
                { "range_name": "Soft", "min_density": 60, "max_density": 85, "price_per_mm_minor": 100 },
                { "range_name": "Medium", "min_density": 80, "max_density": 100, "price_per_mm_minor": 150 }
            ]
        })),
    )
    .await;
    assert_eq!(st, StatusCode::BAD_REQUEST);

    let (st, foam) = json_request(
        &h.app,
        "POST",
        "/api/v1/admin/foam",
        Some(&admin_tok),
        Some(json!({
            "name": "IT Rebond Foam",
            "category": "REBOND",
            "pricing_strategy": "density_range",
            "available_thickness_mm": [25, 50, 75],
            "density_ranges": [
                { "range_name": "Soft", "min_density": 60, "max_density": 80, "price_per_mm_minor": 100 },
                { "range_name": "Medium", "min_density": 80, "max_density": 100, "price_per_mm_minor": 150 }
            ]
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    let foam_id = foam["id"].as_str().unwrap().to_string();

    let (st, _) = upload_request(
        &h.app,
        &format!("/api/v1/admin/foam/{foam_id}/images"),
        &admin_tok,
        "texture",
        "foam.jpg",
        "image/jpeg",
        &jpeg,
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);

    // 4. Fabric CRUD + color variants + independent texture upload
    let (st, fabric) = json_request(
        &h.app,
        "POST",
        "/api/v1/admin/fabrics",
        Some(&admin_tok),
        Some(json!({
            "name": "IT Jacquard",
            "brand": "DIY Loom",
            "price_per_meter_minor": 45000,
            "roll_width_ft": 6.5
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    let fabric_id = fabric["id"].as_str().unwrap().to_string();

    let (st, color) = json_request(
        &h.app,
        "POST",
        &format!("/api/v1/admin/fabrics/{fabric_id}/colors"),
        Some(&admin_tok),
        Some(json!({
            "color_name": "Crimson",
            "hex_color": "#990022"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    let color_id = color["id"].as_str().unwrap().to_string();

    let (st, color_tex) = upload_request(
        &h.app,
        &format!("/api/v1/admin/fabrics/{fabric_id}/colors/{color_id}/texture"),
        &admin_tok,
        "texture",
        "crimson.jpg",
        "image/jpeg",
        &jpeg,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert!(color_tex["texture_image_url"]
        .as_str()
        .unwrap()
        .ends_with(".webp"));

    // 5. Delivery partner creation & RBAC
    let dp1_email = format!("dp1-{}@test.local", Uuid::new_v4().simple());
    let dp2_email = format!("dp2-{}@test.local", Uuid::new_v4().simple());
    let (st, dp1) = json_request(
        &h.app,
        "POST",
        "/api/v1/admin/delivery-partners",
        Some(&admin_tok),
        Some(json!({
            "full_name": "Partner One",
            "email": dp1_email,
            "phone": format!("8{}", &Uuid::new_v4().simple().to_string()[..9].chars().map(|c| if c.is_ascii_digit() { c } else { '1' }).collect::<String>()),
            "password": "PartnerPassword1!"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    assert!(dp1.get("password_hash").is_none());
    let dp1_id = Uuid::parse_str(dp1["id"].as_str().unwrap()).unwrap();
    let dp1_tok = token_for(&h.pool, &h.jwt_secret, dp1_id, &dp1_email, UserRole::Delivery).await;

    let (st, dp2) = json_request(
        &h.app,
        "POST",
        "/api/v1/admin/delivery-partners",
        Some(&admin_tok),
        Some(json!({
            "full_name": "Partner Two",
            "email": dp2_email,
            "phone": format!("8{}", &Uuid::new_v4().simple().to_string()[..9].chars().map(|c| if c.is_ascii_digit() { c } else { '2' }).collect::<String>()),
            "password": "PartnerPassword2!"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    let dp2_id = Uuid::parse_str(dp2["id"].as_str().unwrap()).unwrap();
    let dp2_tok = token_for(&h.pool, &h.jwt_secret, dp2_id, &dp2_email, UserRole::Delivery).await;

    // Delivery partner cannot hit admin routes.
    let (st, _) = json_request(&h.app, "GET", "/api/v1/admin/orders", Some(&dp1_tok), None).await;
    assert_eq!(st, StatusCode::FORBIDDEN);

    // 6. Seed cash order & run full lifecycle
    let order_id = Uuid::new_v4();
    let order_no = format!(
        "ORD-IT-{}",
        order_id.simple().to_string()[..8].to_uppercase()
    );
    sqlx::query(
        r#"
        INSERT INTO orders (
            id, order_number, user_id, delivery_address_snapshot,
            subtotal_minor, discount_minor, total_minor, currency,
            payment_status, payment_method, delivery_status
        )
        VALUES ($1, $2, $3, '{"city":"Bengaluru"}'::jsonb, 1200000, 0, 1200000, 'INR', 'pending', 'cash', 'ordered')
        "#,
    )
    .bind(order_id)
    .bind(&order_no)
    .bind(cust_id)
    .execute(&h.pool)
    .await
    .unwrap();

    // Invalid jump ordered -> delivered rejected.
    let (st, _) = json_request(
        &h.app,
        "PATCH",
        &format!("/api/v1/admin/orders/{order_id}/status"),
        Some(&admin_tok),
        Some(json!({ "status": "delivered" })),
    )
    .await;
    assert_eq!(st, StatusCode::BAD_REQUEST);

    for next in ["confirmed", "processing", "ready_for_dispatch"] {
        let (st, _) = json_request(
            &h.app,
            "PATCH",
            &format!("/api/v1/admin/orders/{order_id}/status"),
            Some(&admin_tok),
            Some(json!({ "status": next })),
        )
        .await;
        assert_eq!(st, StatusCode::OK);
    }

    // Assign partner 1.
    let (st, _) = json_request(
        &h.app,
        "POST",
        &format!("/api/v1/admin/orders/{order_id}/assign-delivery"),
        Some(&admin_tok),
        Some(json!({ "delivery_partner_id": dp1_id })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);

    // Partner 2 cannot view Partner 1's order.
    let (st, _) = json_request(
        &h.app,
        "GET",
        &format!("/api/v1/delivery/orders/{order_id}"),
        Some(&dp2_tok),
        None,
    )
    .await;
    assert_eq!(st, StatusCode::FORBIDDEN);

    // Partner 1 advances to out_for_delivery, records attempt, customer tracks, marks delivered.
    let (st, _) = json_request(
        &h.app,
        "PATCH",
        &format!("/api/v1/delivery/orders/{order_id}/status"),
        Some(&dp1_tok),
        Some(json!({ "status": "out_for_delivery" })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);

    let (st, _) = json_request(
        &h.app,
        "POST",
        &format!("/api/v1/delivery/orders/{order_id}/delivery-attempt"),
        Some(&dp1_tok),
        Some(json!({ "status": "delivered", "note": "Handed to customer" })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);

    let (st, tracking) = json_request(
        &h.app,
        "GET",
        &format!("/api/v1/orders/{order_id}/tracking"),
        Some(&cust_tok),
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(tracking["delivery_status"], "out_for_delivery");
    assert_eq!(
        tracking["assigned_delivery_partner"]["full_name"],
        "Partner One"
    );

    let (st, _) = json_request(
        &h.app,
        "PATCH",
        &format!("/api/v1/delivery/orders/{order_id}/status"),
        Some(&dp1_tok),
        Some(json!({ "status": "delivered" })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);

    // Cash collection safety: reject over-collection, partial -> pending, final -> completed, duplicate -> 409.
    let (st, _) = json_request(
        &h.app,
        "POST",
        &format!("/api/v1/admin/orders/{order_id}/collect-cash"),
        Some(&admin_tok),
        Some(json!({ "amount_minor": 1300000 })),
    )
    .await;
    assert_eq!(st, StatusCode::BAD_REQUEST);

    let (st, partial) = json_request(
        &h.app,
        "POST",
        &format!("/api/v1/admin/orders/{order_id}/collect-cash"),
        Some(&admin_tok),
        Some(json!({ "amount_minor": 500000 })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(partial["payment_status"], "pending");

    let (st, done) = json_request(
        &h.app,
        "POST",
        &format!("/api/v1/admin/orders/{order_id}/collect-cash"),
        Some(&admin_tok),
        Some(json!({ "amount_minor": 700000 })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(done["payment_status"], "completed");

    let (st, _) = json_request(
        &h.app,
        "POST",
        &format!("/api/v1/admin/orders/{order_id}/collect-cash"),
        Some(&admin_tok),
        Some(json!({ "amount_minor": 100 })),
    )
    .await;
    assert_eq!(st, StatusCode::CONFLICT);

    // Dashboard reflects real SQL stats.
    let (st, dash) = json_request(
        &h.app,
        "GET",
        "/api/v1/admin/dashboard",
        Some(&admin_tok),
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert!(dash["total_orders"].as_i64().unwrap() >= 1);
    assert!(dash["total_products"].as_i64().unwrap() >= 1);
    assert!(dash["total_foam_materials"].as_i64().unwrap() >= 1);
    assert!(dash["total_fabrics"].as_i64().unwrap() >= 1);
    assert!(dash["total_amount_collected"].as_i64().unwrap() >= 1200000);

    // Clean up test records & temp dir.
    let _ = sqlx::query("DELETE FROM orders WHERE id = $1")
        .bind(order_id)
        .execute(&h.pool)
        .await;
    let _ = sqlx::query("DELETE FROM products WHERE id = $1")
        .bind(Uuid::parse_str(&product_id).unwrap())
        .execute(&h.pool)
        .await;
    let _ = sqlx::query("DELETE FROM foam_materials WHERE id = $1")
        .bind(Uuid::parse_str(&foam_id).unwrap())
        .execute(&h.pool)
        .await;
    let _ = sqlx::query("DELETE FROM fabrics WHERE id = $1")
        .bind(Uuid::parse_str(&fabric_id).unwrap())
        .execute(&h.pool)
        .await;
    let _ = sqlx::query("DELETE FROM users WHERE id = ANY($1)")
        .bind(vec![admin_id, cust_id, inactive_id, dp1_id, dp2_id])
        .execute(&h.pool)
        .await;
    let _ = sqlx::query("DELETE FROM users WHERE email = $1")
        .bind(&signup_email)
        .execute(&h.pool)
        .await;
    let _ = std::fs::remove_dir_all(&h.upload_dir);
}

#[path = "studio/journey.rs"]
mod studio_journey;
