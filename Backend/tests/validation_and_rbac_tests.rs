use std::sync::Arc;

use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use http_body_util::BodyExt;
use mattress_backend::{
    config::{AppConfig, MediaConfig},
    models::user::UserRole,
    routes,
    services::media::{LocalMediaStorage, MediaService},
    state::AppState,
    utils::{
        jwt,
        order_status::{
            can_admin_transition, can_delivery_partner_transition, normalize_hex_color,
            normalize_slug, validate_non_overlapping_ranges,
        },
        pagination::{PaginatedResponse, PaginationParams},
    },
};
use serde_json::Value;
use sqlx::postgres::PgPoolOptions;
use tower::ServiceExt;
use uuid::Uuid;

fn test_app_state(upload_dir: std::path::PathBuf) -> AppState {
    // Lazy pool never opens a network socket for unauthenticated / static-route tests.
    let db = PgPoolOptions::new()
        .connect_lazy("postgresql://test:test@127.0.0.1:5432/nonexistent")
        .expect("lazy pool creation should not connect");

    let media_cfg = MediaConfig {
        upload_dir: upload_dir.clone(),
        base_url: "/media".to_string(),
        ..MediaConfig::default()
    };
    let storage = Arc::new(LocalMediaStorage::new(upload_dir, "/media".to_string()));
    let media = Arc::new(MediaService::new(media_cfg.clone(), storage));

    let config = AppConfig {
        host: "127.0.0.1".to_string(),
        port: 0,
        db_uri: "postgresql://test:test@127.0.0.1:5432/nonexistent".to_string(),
        db_max_connections: 1,
        run_migrations: false,
        allowed_origins: vec!["http://localhost:5173".to_string()],
        jwt_secret: "test-secret-key-must-be-at-least-32-bytes-long!!".to_string(),
        jwt_expires_in_hours: 1,
        oauth_frontend_url: "http://localhost:5173".to_string(),
        google_oauth: None,
        smtp: None,
        media: media_cfg,
    };

    AppState {
        db,
        config,
        http_client: reqwest::Client::new(),
        media,
        catalog_cache: Arc::new(mattress_backend::services::cache::CatalogCache::default()),
    }
}

#[test]
fn order_status_state_machine_enforces_valid_transitions() {
    assert!(can_admin_transition("ordered", "confirmed"));
    assert!(can_admin_transition("confirmed", "processing"));
    assert!(can_admin_transition("processing", "ready_for_dispatch"));
    assert!(can_admin_transition(
        "ready_for_dispatch",
        "out_for_delivery"
    ));
    assert!(can_admin_transition("out_for_delivery", "delivered"));
    assert!(can_admin_transition("out_for_delivery", "failed_delivery"));
    assert!(can_admin_transition("failed_delivery", "out_for_delivery"));
    assert!(can_admin_transition("ordered", "cancelled"));

    // Invalid skips and terminal exits.
    assert!(!can_admin_transition("ordered", "delivered"));
    assert!(!can_admin_transition("delivered", "cancelled"));
    assert!(!can_admin_transition("cancelled", "confirmed"));

    // Delivery partner allowed subset only.
    assert!(can_delivery_partner_transition(
        "ready_for_dispatch",
        "out_for_delivery"
    ));
    assert!(can_delivery_partner_transition(
        "out_for_delivery",
        "delivered"
    ));
    assert!(can_delivery_partner_transition(
        "out_for_delivery",
        "failed_delivery"
    ));
    assert!(!can_delivery_partner_transition("ordered", "confirmed"));
    assert!(!can_delivery_partner_transition("confirmed", "cancelled"));
    assert!(!can_delivery_partner_transition(
        "delivered",
        "out_for_delivery"
    ));
}

#[test]
fn density_range_overlap_and_negative_validation() {
    // Adjacent ranges [60,80), [80,100), [100,120) are valid.
    let valid = vec![
        ("Soft".to_string(), 60.0, 80.0, 1200),
        ("Medium".to_string(), 80.0, 100.0, 1500),
        ("Firm".to_string(), 100.0, 120.0, 1900),
    ];
    assert!(validate_non_overlapping_ranges(&valid).is_ok());

    // Overlapping ranges rejected.
    let overlap = vec![
        ("Soft".to_string(), 60.0, 85.0, 1200),
        ("Medium".to_string(), 80.0, 100.0, 1500),
    ];
    assert!(validate_non_overlapping_ranges(&overlap).is_err());

    // Inverted bounds and negative prices rejected.
    let inverted = vec![("Bad".to_string(), 100.0, 80.0, 1200)];
    assert!(validate_non_overlapping_ranges(&inverted).is_err());
    let negative = vec![("Neg".to_string(), 60.0, 80.0, -50)];
    assert!(validate_non_overlapping_ranges(&negative).is_err());
}

#[test]
fn slug_hex_color_and_pagination_helpers() {
    assert_eq!(
        normalize_slug("Cloud Ortho Pro!").unwrap(),
        "cloud-ortho-pro"
    );
    assert!(normalize_slug("a").is_err());

    assert_eq!(normalize_hex_color("#9900aa").unwrap(), "#9900AA");
    assert!(normalize_hex_color("9900AA").is_err());
    assert!(normalize_hex_color("#9900GG").is_err());

    let (page, per_page, offset) = (PaginationParams {
        page: Some(0),
        per_page: Some(500),
    })
    .normalized();
    assert_eq!((page, per_page, offset), (1, 100, 0));

    let resp = PaginatedResponse::new(vec![1, 2], 1, 2, 5);
    assert_eq!(resp.total_pages, 3);

    // Overflow protection for extreme page values.
    let (big_page, big_per_page, big_offset) = (PaginationParams {
        page: Some(i64::MAX),
        per_page: Some(100),
    })
    .normalized();
    assert_eq!(big_page, 10_000);
    assert_eq!(big_per_page, 100);
    assert_eq!(big_offset, 999_900);
}

#[tokio::test]
async fn router_returns_401_for_unauthenticated_admin_and_delivery_routes() {
    let dir = std::env::temp_dir().join(format!("mattress-router-test-{}", Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    let app = routes::build_router(test_app_state(dir.clone()));

    let random_id = Uuid::new_v4();
    let protected_routes = [
        ("GET", "/api/v1/admin/dashboard".to_string()),
        ("GET", "/api/v1/admin/products".to_string()),
        ("POST", "/api/v1/admin/products".to_string()),
        ("GET", "/api/v1/admin/foam".to_string()),
        ("GET", "/api/v1/admin/fabrics".to_string()),
        ("GET", "/api/v1/admin/delivery-partners".to_string()),
        ("GET", "/api/v1/admin/orders".to_string()),
        ("GET", "/api/v1/delivery/orders".to_string()),
        ("GET", format!("/api/v1/orders/{random_id}/tracking")),
    ];

    for (method, path) in protected_routes {
        let req = Request::builder()
            .method(method)
            .uri(&path)
            .body(Body::empty())
            .unwrap();
        let res = app.clone().oneshot(req).await.unwrap();
        assert_eq!(
            res.status(),
            StatusCode::UNAUTHORIZED,
            "route {method} {path}"
        );

        let body = res.into_body().collect().await.unwrap().to_bytes();
        let json: Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(json["code"], "UNAUTHORIZED");
    }

    // Scoped oauth_onboarding token must be rejected with 403.
    let state = test_app_state(dir.clone());
    let (onboarding_token, _) = jwt::issue_onboarding_token(
        Uuid::new_v4(),
        "new@example.com",
        UserRole::User,
        &state.config.jwt_secret,
    )
    .unwrap();

    let req = Request::builder()
        .method("GET")
        .uri("/api/v1/admin/dashboard")
        .header("Authorization", format!("Bearer {onboarding_token}"))
        .body(Body::empty())
        .unwrap();
    let res = app.clone().oneshot(req).await.unwrap();
    assert_eq!(res.status(), StatusCode::FORBIDDEN);

    // Health liveness endpoint stays public and includes security headers.
    let req = Request::builder()
        .method("GET")
        .uri("/health")
        .body(Body::empty())
        .unwrap();
    let res = app.oneshot(req).await.unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    assert_eq!(res.headers()["x-content-type-options"], "nosniff");
    assert_eq!(res.headers()["x-frame-options"], "DENY");
    assert_eq!(res.headers()["referrer-policy"], "strict-origin-when-cross-origin");

    // Newly issued JWTs include issuer, audience, jti, and password fingerprint.
    let (access, _) = jwt::issue_token(
        Uuid::new_v4(),
        "user@example.com",
        UserRole::User,
        Some("hash-v1"),
        &state.config.jwt_secret,
        1,
    )
    .unwrap();
    let claims = jwt::verify_token(&access, &state.config.jwt_secret).unwrap();
    assert_eq!(claims.iss, jwt::JWT_ISSUER);
    assert_eq!(claims.aud, jwt::JWT_AUDIENCE);
    assert!(!claims.jti.is_empty());
    assert_eq!(claims.phf, jwt::password_fingerprint(Some("hash-v1")));
    assert_ne!(claims.phf, jwt::password_fingerprint(Some("hash-v2")));

    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn static_media_serves_files_and_blocks_traversal() {
    let dir = std::env::temp_dir().join(format!("mattress-media-route-test-{}", Uuid::new_v4()));
    let products_dir = dir.join("products");
    std::fs::create_dir_all(&products_dir).unwrap();
    let secret_outside = dir
        .parent()
        .unwrap()
        .join(format!("secret-{}.txt", Uuid::new_v4()));
    std::fs::write(&secret_outside, b"top-secret").unwrap();
    std::fs::write(products_dir.join("sample.webp"), b"RIFF0000WEBP").unwrap();

    let app = routes::build_router(test_app_state(dir.clone()));

    let ok_req = Request::builder()
        .uri("/media/products/sample.webp")
        .body(Body::empty())
        .unwrap();
    let ok_res = app.clone().oneshot(ok_req).await.unwrap();
    assert_eq!(ok_res.status(), StatusCode::OK);
    assert_eq!(ok_res.headers()["x-content-type-options"], "nosniff");
    assert!(ok_res.headers().contains_key("cache-control"));

    let trav_req = Request::builder()
        .uri(format!(
            "/media/../{}",
            secret_outside.file_name().unwrap().to_string_lossy()
        ))
        .body(Body::empty())
        .unwrap();
    let trav_res = app.oneshot(trav_req).await.unwrap();
    assert_ne!(trav_res.status(), StatusCode::OK);

    let _ = std::fs::remove_file(&secret_outside);
    let _ = std::fs::remove_dir_all(&dir);
}
