use axum::{
    body::Bytes,
    extract::{Path, Query, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::{types::Json as SqlxJson, FromRow, Postgres, QueryBuilder};
use uuid::Uuid;

use crate::{
    error::AppError,
    models::product::{Product, ProductDetail, ProductImage},
    services::cache::compute_etag,
    state::AppState,
    utils::pagination::{PaginatedResponse, PaginationParams},
};

const CATALOG_CACHE_CONTROL: &str = "public, max-age=30, stale-while-revalidate=120";
const MAX_CACHEABLE_SEARCH_LEN: usize = 100;

#[derive(Debug, Deserialize)]
pub struct PublicProductQuery {
    pub page: Option<i64>,
    pub per_page: Option<i64>,
    pub search: Option<String>,
    pub category: Option<String>,
    pub sort: Option<String>,
    pub in_stock: Option<bool>,
    pub featured: Option<bool>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct CategoryCount {
    pub category: String,
    pub count: i64,
}

#[derive(Debug, FromRow)]
struct ProductListRow {
    id: Uuid,
    name: String,
    slug: String,
    category: String,
    short_description: Option<String>,
    description: Option<String>,
    actual_price_minor: i64,
    discounted_price_minor: Option<i64>,
    selling_price_minor: i64,
    currency: String,
    specifications: Value,
    is_active: bool,
    is_featured: bool,
    is_deleted: bool,
    stock_quantity: i32,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
    total_count: i64,
    images: SqlxJson<Vec<ProductImage>>,
}

#[derive(Debug, FromRow)]
struct ProductDetailRow {
    id: Uuid,
    name: String,
    slug: String,
    category: String,
    short_description: Option<String>,
    description: Option<String>,
    actual_price_minor: i64,
    discounted_price_minor: Option<i64>,
    selling_price_minor: i64,
    currency: String,
    specifications: Value,
    is_active: bool,
    is_featured: bool,
    is_deleted: bool,
    stock_quantity: i32,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
    images: SqlxJson<Vec<ProductImage>>,
}

impl ProductListRow {
    fn into_parts(self) -> (i64, ProductDetail) {
        let total = self.total_count;
        let detail = ProductDetail {
            product: Product {
                id: self.id,
                name: self.name,
                slug: self.slug,
                category: self.category,
                short_description: self.short_description,
                description: self.description,
                actual_price_minor: self.actual_price_minor,
                discounted_price_minor: self.discounted_price_minor,
                selling_price_minor: self.selling_price_minor,
                currency: self.currency,
                specifications: self.specifications,
                is_active: self.is_active,
                is_featured: self.is_featured,
                is_deleted: self.is_deleted,
                stock_quantity: self.stock_quantity,
                created_at: self.created_at,
                updated_at: self.updated_at,
            },
            images: self.images.0,
        };
        (total, detail)
    }
}

impl ProductDetailRow {
    fn into_detail(self) -> ProductDetail {
        ProductDetail {
            product: Product {
                id: self.id,
                name: self.name,
                slug: self.slug,
                category: self.category,
                short_description: self.short_description,
                description: self.description,
                actual_price_minor: self.actual_price_minor,
                discounted_price_minor: self.discounted_price_minor,
                selling_price_minor: self.selling_price_minor,
                currency: self.currency,
                specifications: self.specifications,
                is_active: self.is_active,
                is_featured: self.is_featured,
                is_deleted: self.is_deleted,
                stock_quantity: self.stock_quantity,
                created_at: self.created_at,
                updated_at: self.updated_at,
            },
            images: self.images.0,
        }
    }
}

/// GET /api/v1/products
/// Public storefront listing — single SQL query (`COUNT(*) OVER()` + `jsonb_agg` images)
/// backed by an in-memory TTL cache, `ETag`, and `Cache-Control` headers.
pub async fn list_products(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<PublicProductQuery>,
) -> Result<Response, AppError> {
    let (page, per_page, offset) = (PaginationParams {
        page: query.page,
        per_page: query.per_page.or(Some(12)),
    })
    .normalized();

    let raw_search = query
        .search
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());

    let category = query
        .category
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    let sort_key = match query.sort.as_deref().map(str::trim) {
        Some("price_asc") => "price_asc",
        Some("price_desc") => "price_desc",
        Some("name_asc") => "name_asc",
        _ => "newest",
    };

    let in_stock_only = query.in_stock.unwrap_or(false);
    let featured_filter = query.featured;
    let cacheable = raw_search.is_none_or(|s| s.chars().count() <= MAX_CACHEABLE_SEARCH_LEN);
    let cache_key = if cacheable {
        Some(format!(
            "products:list:p={page}:n={per_page}:s={}:c={}:sort={sort_key}:stock={in_stock_only}:feat={}",
            raw_search.unwrap_or("").to_lowercase(),
            category.as_deref().unwrap_or("").to_lowercase(),
            featured_filter.map_or("all", |b| if b { "true" } else { "false" }),
        ))
    } else {
        None
    };

    let expected_gen = if let Some(ref key) = cache_key {
        let (gen, hit) = state.catalog_cache.get(key).await;
        if let Some(entry) = hit {
            return Ok(build_cached_response(&headers, entry.body, &entry.etag, "HIT"));
        }
        Some(gen)
    } else {
        None
    };

    let search = raw_search.map(|s| format!("%{s}%"));

    // Single round-trip: total matching rows + paginated products + ordered images JSON.
    let mut qb: QueryBuilder<Postgres> = QueryBuilder::new(
        r#"
        SELECT
            p.id, p.name, p.slug, p.category, p.short_description, p.description,
            p.actual_price_minor, p.discounted_price_minor,
            COALESCE(p.discounted_price_minor, p.actual_price_minor) AS selling_price_minor,
            p.currency, p.specifications, p.is_active, p.is_featured, p.is_deleted, p.stock_quantity,
            p.created_at, p.updated_at,
            COUNT(*) OVER() AS total_count,
            COALESCE(
                (
                    SELECT jsonb_agg(
                        jsonb_build_object(
                            'id', img.id,
                            'product_id', img.product_id,
                            'image_url', img.image_url,
                            'is_primary', img.is_primary,
                            'display_order', img.display_order,
                            'width', img.width,
                            'height', img.height,
                            'size_bytes', img.size_bytes,
                            'created_at', img.created_at
                        )
                        ORDER BY img.is_primary DESC, img.display_order ASC, img.created_at ASC
                    )
                    FROM product_images img
                    WHERE img.product_id = p.id
                ),
                '[]'::jsonb
            ) AS images
        FROM products p
        WHERE p.is_deleted = FALSE AND p.is_active = TRUE
        "#,
    );
    apply_public_filters(&mut qb, &category, &search, in_stock_only, featured_filter);

    match sort_key {
        "price_asc" => {
            qb.push(" ORDER BY COALESCE(p.discounted_price_minor, p.actual_price_minor) ASC, p.created_at DESC");
        }
        "price_desc" => {
            qb.push(" ORDER BY COALESCE(p.discounted_price_minor, p.actual_price_minor) DESC, p.created_at DESC");
        }
        "name_asc" => {
            qb.push(" ORDER BY LOWER(p.name) ASC, p.created_at DESC");
        }
        _ => {
            qb.push(" ORDER BY p.created_at DESC");
        }
    }

    qb.push(" LIMIT ")
        .push_bind(per_page)
        .push(" OFFSET ")
        .push_bind(offset);

    let rows: Vec<ProductListRow> = qb.build_query_as().fetch_all(&state.db).await?;

    let (total, items) = if rows.is_empty() {
        // Only run a fallback count when requesting beyond the last page.
        let fallback_total = if offset > 0 {
            let mut count_qb: QueryBuilder<Postgres> = QueryBuilder::new(
                "SELECT COUNT(*) FROM products p WHERE p.is_deleted = FALSE AND p.is_active = TRUE",
            );
            apply_public_filters(&mut count_qb, &category, &search, in_stock_only, featured_filter);
            count_qb.build_query_scalar::<i64>().fetch_one(&state.db).await?
        } else {
            0
        };
        (fallback_total, Vec::new())
    } else {
        let mut total = 0;
        let mut items = Vec::with_capacity(rows.len());
        for (idx, row) in rows.into_iter().enumerate() {
            let (row_total, detail) = row.into_parts();
            if idx == 0 {
                total = row_total;
            }
            items.push(detail);
        }
        (total, items)
    };

    let payload = PaginatedResponse::new(items, page, per_page, total);
    let body = Bytes::from(
        serde_json::to_vec(&payload)
            .map_err(|err| AppError::Internal(format!("failed to serialize products: {err}")))?,
    );

    let etag = match (cache_key, expected_gen) {
        (Some(key), Some(gen)) => {
            state
                .catalog_cache
                .insert_if_current(key, gen, body.clone())
                .await
        }
        _ => compute_etag(&body),
    };

    Ok(build_cached_response(&headers, body, &etag, "MISS"))
}

/// GET /api/v1/products/categories
/// Returns active product categories with live item counts, cached in memory.
pub async fn list_categories(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Response, AppError> {
    const CACHE_KEY: &str = "products:categories";
    let (expected_gen, hit) = state.catalog_cache.get(CACHE_KEY).await;
    if let Some(entry) = hit {
        return Ok(build_cached_response(&headers, entry.body, &entry.etag, "HIT"));
    }

    let categories = sqlx::query_as::<_, CategoryCount>(
        r#"
        SELECT category, COUNT(*)::bigint AS count
        FROM products
        WHERE is_deleted = FALSE AND is_active = TRUE
        GROUP BY category
        ORDER BY count DESC, category ASC
        "#,
    )
    .fetch_all(&state.db)
    .await?;

    let body = Bytes::from(
        serde_json::to_vec(&categories)
            .map_err(|err| AppError::Internal(format!("failed to serialize categories: {err}")))?,
    );
    let etag = state
        .catalog_cache
        .insert_if_current(CACHE_KEY.to_string(), expected_gen, body.clone())
        .await;

    Ok(build_cached_response(&headers, body, &etag, "MISS"))
}

/// GET /api/v1/products/{id_or_slug}
/// Fetches a single active, non-deleted product with images in one SQL query, cached in memory.
pub async fn get_product(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id_or_slug): Path<String>,
) -> Result<Response, AppError> {
    let identifier = id_or_slug.trim();
    if identifier.is_empty() {
        return Err(AppError::BadRequest(
            "Product identifier is required".to_string(),
        ));
    }

    let cacheable = identifier.chars().count() <= 200;
    let cache_key = if cacheable {
        Some(format!("products:detail:{}", identifier.to_lowercase()))
    } else {
        None
    };

    let expected_gen = if let Some(ref key) = cache_key {
        let (gen, hit) = state.catalog_cache.get(key).await;
        if let Some(entry) = hit {
            return Ok(build_cached_response(&headers, entry.body, &entry.etag, "HIT"));
        }
        Some(gen)
    } else {
        None
    };

    let row = if let Ok(uuid) = Uuid::parse_str(identifier) {
        sqlx::query_as::<_, ProductDetailRow>(
            r#"
            SELECT
                p.id, p.name, p.slug, p.category, p.short_description, p.description,
                p.actual_price_minor, p.discounted_price_minor,
                COALESCE(p.discounted_price_minor, p.actual_price_minor) AS selling_price_minor,
                p.currency, p.specifications, p.is_active, p.is_featured, p.is_deleted, p.stock_quantity,
                p.created_at, p.updated_at,
                COALESCE(
                    (
                        SELECT jsonb_agg(
                            jsonb_build_object(
                                'id', img.id,
                                'product_id', img.product_id,
                                'image_url', img.image_url,
                                'is_primary', img.is_primary,
                                'display_order', img.display_order,
                                'width', img.width,
                                'height', img.height,
                                'size_bytes', img.size_bytes,
                                'created_at', img.created_at
                            )
                            ORDER BY img.is_primary DESC, img.display_order ASC, img.created_at ASC
                        )
                        FROM product_images img
                        WHERE img.product_id = p.id
                    ),
                    '[]'::jsonb
                ) AS images
            FROM products p
            WHERE p.id = $1 AND p.is_deleted = FALSE AND p.is_active = TRUE
            "#,
        )
        .bind(uuid)
        .fetch_optional(&state.db)
        .await?
    } else {
        sqlx::query_as::<_, ProductDetailRow>(
            r#"
            SELECT
                p.id, p.name, p.slug, p.category, p.short_description, p.description,
                p.actual_price_minor, p.discounted_price_minor,
                COALESCE(p.discounted_price_minor, p.actual_price_minor) AS selling_price_minor,
                p.currency, p.specifications, p.is_active, p.is_featured, p.is_deleted, p.stock_quantity,
                p.created_at, p.updated_at,
                COALESCE(
                    (
                        SELECT jsonb_agg(
                            jsonb_build_object(
                                'id', img.id,
                                'product_id', img.product_id,
                                'image_url', img.image_url,
                                'is_primary', img.is_primary,
                                'display_order', img.display_order,
                                'width', img.width,
                                'height', img.height,
                                'size_bytes', img.size_bytes,
                                'created_at', img.created_at
                            )
                            ORDER BY img.is_primary DESC, img.display_order ASC, img.created_at ASC
                        )
                        FROM product_images img
                        WHERE img.product_id = p.id
                    ),
                    '[]'::jsonb
                ) AS images
            FROM products p
            WHERE LOWER(p.slug) = LOWER($1) AND p.is_deleted = FALSE AND p.is_active = TRUE
            "#,
        )
        .bind(identifier)
        .fetch_optional(&state.db)
        .await?
    };

    let detail = row
        .ok_or_else(|| AppError::NotFound("Product not found".to_string()))?
        .into_detail();

    let body = Bytes::from(
        serde_json::to_vec(&detail)
            .map_err(|err| AppError::Internal(format!("failed to serialize product: {err}")))?,
    );

    let etag = match (cache_key, expected_gen) {
        (Some(key), Some(gen)) => {
            state
                .catalog_cache
                .insert_if_current(key, gen, body.clone())
                .await
        }
        _ => compute_etag(&body),
    };

    Ok(build_cached_response(&headers, body, &etag, "MISS"))
}

fn apply_public_filters<'a>(
    qb: &mut QueryBuilder<'a, Postgres>,
    category: &'a Option<String>,
    search: &'a Option<String>,
    in_stock_only: bool,
    featured_filter: Option<bool>,
) {
    if in_stock_only {
        qb.push(" AND p.stock_quantity > 0");
    }
    if let Some(is_featured) = featured_filter {
        qb.push(" AND p.is_featured = ").push_bind(is_featured);
    }
    if let Some(ref cat) = category {
        qb.push(" AND LOWER(p.category) = LOWER(")
            .push_bind(cat.as_str())
            .push(")");
    }
    if let Some(ref s) = search {
        qb.push(" AND (p.name ILIKE ")
            .push_bind(s.as_str())
            .push(" OR p.slug ILIKE ")
            .push_bind(s.as_str())
            .push(" OR p.category ILIKE ")
            .push_bind(s.as_str())
            .push(" OR COALESCE(p.short_description, '') ILIKE ")
            .push_bind(s.as_str())
            .push(")");
    }
}

fn build_cached_response(
    request_headers: &HeaderMap,
    body: Bytes,
    etag: &str,
    cache_status: &'static str,
) -> Response {
    let etag_matches = request_headers
        .get(header::IF_NONE_MATCH)
        .and_then(|val| val.to_str().ok())
        .is_some_and(|val| val.split(',').any(|tag| tag.trim() == etag || tag.trim() == "*"));

    let mut resp_headers = HeaderMap::new();
    resp_headers.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static(CATALOG_CACHE_CONTROL),
    );
    resp_headers.insert(header::VARY, HeaderValue::from_static("accept-encoding"));
    resp_headers.insert("x-cache", HeaderValue::from_static(cache_status));
    if let Ok(etag_val) = HeaderValue::from_str(etag) {
        resp_headers.insert(header::ETAG, etag_val);
    }

    if etag_matches {
        return (StatusCode::NOT_MODIFIED, resp_headers).into_response();
    }

    resp_headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/json"),
    );
    (StatusCode::OK, resp_headers, body).into_response()
}
