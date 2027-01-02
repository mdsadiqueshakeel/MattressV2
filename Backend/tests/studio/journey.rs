use super::*;

// Requires a fresh, disposable TEST_DB_URI. Never run implicitly against an existing catalog.
#[tokio::test]
#[ignore = "requires empty TEST_DB_URI and STUDIO_PURCHASES_ENABLED=true"]
async fn studio_checkout() {
    let h = setup_harness().await.expect("dedicated test DB");
    let pool = &h.pool;
    let empty:bool=sqlx::query_scalar("SELECT NOT EXISTS(SELECT FROM users) AND NOT EXISTS(SELECT FROM studio_policy) AND NOT EXISTS(SELECT FROM foam_materials) AND NOT EXISTS(SELECT FROM fabrics)").fetch_one(pool).await.unwrap();
    assert!(empty, "Use a fresh test database");
    assert_eq!(std::env::var("STUDIO_PURCHASES_ENABLED").unwrap(), "true");
    sqlx::raw_sql(include_str!("../fixtures/studio.sql"))
        .execute(pool)
        .await
        .unwrap();
    let (id, email) = seed_user(pool, UserRole::User, true).await;
    let auth = token_for(&h.pool, &h.jwt_secret, id, &email, UserRole::User).await;
    let token = Some(auth.as_str());
    let app = &h.app;
    let (status, c) = json_request(app, "GET", "/api/v1/customizer/materials", None, None).await;
    assert_eq!(status, StatusCode::OK, "{c}");
    assert!(c["policy"]["pricing"].is_null() && c["foams"][0]["options"][0]["rate"].is_null());
    assert_eq!(
        json_request(app, "GET", "/api/v1/admin/studio", token, None)
            .await
            .0,
        StatusCode::FORBIDDEN
    );
    let layers: Vec<_> = (1..=3)
        .map(|i| {
            json!({
              "foam":format!("00000000-0000-4000-8000-00000000000{i}"),
              "option":format!("10000000-0000-4000-8000-00000000000{i}"),
              "mm":if i==3{100}else{50}
            })
        })
        .collect();
    let design = json!({"length_mm":1981,"width_mm":1524,"layers":layers,"covers":c["policy"]["covers"][0],"finish":"Diamond quilt"});
    let quote = "/api/v1/customizer/quote";
    let (status, s) = json_request(app, "POST", quote, None, Some(design.clone())).await;
    assert_eq!(status, StatusCode::OK, "{s}");
    assert_eq!(s["height_mm"], 200);
    assert_eq!(s["price_minor"], 943926);
    assert_eq!(s["bom"]["panels"][1]["cut_length_mm"], 7030);
    for key in ["length_mm", "width_mm", "layers", "covers", "finish"] {
        let mut bad = design.clone();
        bad[key] = match key {
            "layers" => json!([layers[1], layers[0], layers[2]]),
            "covers" => json!([id, id, id]),
            "finish" => json!("unknown"),
            _ => json!(1),
        };
        assert_eq!(
            json_request(app, "POST", quote, None, Some(bad)).await.0,
            StatusCode::BAD_REQUEST
        );
    }
    let endpoint = "/api/v1/cart/studio";
    let mut forged = s.clone();
    forged["price_minor"] = json!(1);
    assert_eq!(
        json_request(app, "POST", endpoint, token, Some(forged))
            .await
            .0,
        StatusCode::CONFLICT
    );
    let (status, cart) = json_request(app, "POST", endpoint, token, Some(s.clone())).await;
    assert_eq!(status, StatusCode::OK, "{cart}");
    assert_eq!(cart["total_minor"], s["price_minor"]);
    let item = cart["items"][0]["id"].as_str().unwrap();
    let (status, cart) = json_request(
        app,
        "PATCH",
        &format!("/api/v1/cart/items/{item}"),
        token,
        Some(json!({"quantity":2})),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{cart}");
    assert_eq!(cart["total_minor"], 1887852);
    let address = Uuid::new_v4();
    sqlx::query("INSERT INTO addresses(id,user_id,recipient_name,recipient_phone,house_no,city,state,pincode,formatted_address,latitude,longitude)
        VALUES ($1,$2,'Test User','9876543210','1','Test','Test','123456','Test',10,20)").bind(address).bind(id).execute(pool).await.unwrap();
    let order = json!({"address_id":address,"payment_method":"cash"});
    sqlx::query("UPDATE fabrics SET is_active=false")
        .execute(pool)
        .await
        .unwrap();
    assert_eq!(
        json_request(app, "GET", "/api/v1/cart", token, None)
            .await
            .1["has_issues"],
        true
    );
    assert_eq!(
        json_request(app, "POST", "/api/v1/orders", token, Some(order.clone()))
            .await
            .0,
        StatusCode::BAD_REQUEST
    );
    sqlx::query("UPDATE fabrics SET is_active=true, price_per_meter_minor=22000")
        .execute(pool)
        .await
        .unwrap();
    assert_eq!(
        json_request(app, "POST", "/api/v1/orders", token, Some(order.clone()))
            .await
            .0,
        StatusCode::CONFLICT
    );
    sqlx::query("UPDATE fabrics SET price_per_meter_minor=20000")
        .execute(pool)
        .await
        .unwrap();
    let (status, placed) = json_request(app, "POST", "/api/v1/orders", token, Some(order)).await;
    assert_eq!(status, StatusCode::CREATED, "{placed}");
    assert_eq!(placed["total_minor"], 1887852);
    sqlx::query("UPDATE foam_materials SET is_active=false")
        .execute(pool)
        .await
        .unwrap();
    let url = format!("/api/v1/orders/{}", placed["id"].as_str().unwrap());
    let (_, detail) = json_request(app, "GET", &url, token, None).await;
    assert_eq!(detail["items"][0]["configuration_snapshot"], s);
    assert_eq!(
        json_request(app, "GET", "/api/v1/cart", token, None)
            .await
            .1["item_count"],
        0
    );
    sqlx::query("UPDATE foam_materials SET is_active=true")
        .execute(pool)
        .await
        .unwrap();
    let mut rules: Value = sqlx::query_scalar("SELECT rules FROM studio_policy")
        .fetch_one(pool)
        .await
        .unwrap();
    for (i, method) in ["volume", "weight", "whole_grid"].iter().enumerate() {
        let b = &mut rules["foams"][layers[i]["foam"].as_str().unwrap()]["billing"];
        b["method"] = json!(method);
        b["rate_minor"] = json!(1000);
    }
    let cloth = &mut rules["fabrics"]["20000000-0000-4000-8000-000000000001"]["billing"];
    cloth["square_metre_rate_minor"] = json!(5000);
    cloth["repeat_mm"] = json!(50);
    cloth["round_mm"] = json!(100);
    cloth["orientation"] = json!("crosswise");
    sqlx::query("UPDATE studio_policy SET rules=$1")
        .bind(&rules)
        .execute(pool)
        .await
        .unwrap();
    let (_, new) = json_request(app, "POST", quote, None, Some(design)).await;
    let bom = &new["bom"];
    assert_eq!(bom["layers"][0]["micro_units"], 150953, "{new}");
    assert_eq!(bom["layers"][1]["micro_units"], 9811893);
    assert_eq!(bom["layers"][2]["micro_units"], 4000000);
    assert_eq!(bom["panels"][0]["consumption_mm"], 1600);

    // Unpublished policies block custom orders only.
    let (admin, email) = seed_user(pool, UserRole::Admin, true).await;
    let admin_token = token_for(&h.pool, &h.jwt_secret, admin, &email, UserRole::Admin).await;
    let settings = json!({"version":"test-only","rules":rules,"enabled":false});
    let (status, result) = json_request(
        app,
        "POST",
        "/api/v1/admin/studio",
        Some(&admin_token),
        Some(settings.clone()),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{result}");
    assert_eq!(
        json_request(
            app,
            "POST",
            "/api/v1/admin/studio",
            Some(&admin_token),
            Some(settings)
        )
        .await
        .0,
        StatusCode::CONFLICT
    );
    assert_eq!(
        json_request(app, "POST", endpoint, token, Some(new))
            .await
            .0,
        StatusCode::CONFLICT
    );
    let product = Uuid::new_v4();
    sqlx::query("INSERT INTO products (id,name,slug,category,actual_price_minor,stock_quantity) VALUES ($1,'Stock mattress','standard','stock',120000,2)")
        .bind(product).execute(pool).await.unwrap();
    assert_eq!(
        json_request(
            app,
            "POST",
            "/api/v1/cart/items",
            token,
            Some(json!({"product_id":product}))
        )
        .await
        .0,
        StatusCode::CREATED
    );
    let (status, order) = json_request(
        app,
        "POST",
        "/api/v1/orders",
        token,
        Some(json!({"address_id":address,"payment_method":"cash"})),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{order}");
    assert_eq!(order["total_minor"], 120000);
    std::fs::remove_dir_all(h.upload_dir).unwrap();
}
