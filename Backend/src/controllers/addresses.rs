use std::{
    collections::HashMap,
    sync::OnceLock,
    time::{Duration, Instant},
};

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Extension, Json,
};
use serde::Deserialize;
use tokio::sync::RwLock;
use uuid::Uuid;

use crate::{
    error::AppError,
    models::{
        address::{Address, CreateAddressRequest, GeocodedLocation, UpdateAddressRequest},
        user::{AuthUser, MessageResponse},
    },
    state::AppState,
    utils::validation,
};

const NOMINATIM_USER_AGENT: &str = "DIY-Mattress-App/1.0 (diymattress1@gmail.com)";
const PHOTON_SEARCH_URL: &str = "https://photon.komoot.io/api/";
const PHOTON_REVERSE_URL: &str = "https://photon.komoot.io/reverse";
const NOMINATIM_REVERSE_URL: &str = "https://nominatim.openstreetmap.org/reverse";
const NOMINATIM_SEARCH_URL: &str = "https://nominatim.openstreetmap.org/search";

const GEO_CACHE_TTL: Duration = Duration::from_secs(15 * 60);
const GEO_CACHE_MAX_ENTRIES: usize = 500;

#[derive(Clone)]
struct CacheEntry<T> {
    data: T,
    cached_at: Instant,
}

fn reverse_cache() -> &'static RwLock<HashMap<String, CacheEntry<GeocodedLocation>>> {
    static CACHE: OnceLock<RwLock<HashMap<String, CacheEntry<GeocodedLocation>>>> = OnceLock::new();
    CACHE.get_or_init(|| RwLock::new(HashMap::new()))
}

fn search_cache() -> &'static RwLock<HashMap<String, CacheEntry<Vec<GeocodedLocation>>>> {
    static CACHE: OnceLock<RwLock<HashMap<String, CacheEntry<Vec<GeocodedLocation>>>>> =
        OnceLock::new();
    CACHE.get_or_init(|| RwLock::new(HashMap::new()))
}

async fn get_cached<T: Clone>(
    cache: &RwLock<HashMap<String, CacheEntry<T>>>,
    key: &str,
) -> Option<T> {
    let guard = cache.read().await;
    let entry = guard.get(key)?;
    if entry.cached_at.elapsed() < GEO_CACHE_TTL {
        Some(entry.data.clone())
    } else {
        None
    }
}

async fn put_cached<T: Clone>(
    cache: &RwLock<HashMap<String, CacheEntry<T>>>,
    key: String,
    data: T,
) {
    let mut guard = cache.write().await;
    if guard.len() >= GEO_CACHE_MAX_ENTRIES {
        guard.retain(|_, v| v.cached_at.elapsed() < GEO_CACHE_TTL);
        if guard.len() >= GEO_CACHE_MAX_ENTRIES {
            guard.clear();
        }
    }
    guard.insert(
        key,
        CacheEntry {
            data,
            cached_at: Instant::now(),
        },
    );
}

#[derive(Debug, Deserialize)]
pub struct ReverseGeocodeQuery {
    pub lat: f64,
    pub lng: f64,
}

#[derive(Debug, Deserialize)]
pub struct SearchAddressQuery {
    pub q: String,
    pub countrycodes: Option<String>,
    pub lat: Option<f64>,
    pub lng: Option<f64>,
}

#[derive(Debug, Deserialize)]
struct PhotonResponse {
    #[serde(default)]
    features: Vec<PhotonFeature>,
}

#[derive(Debug, Deserialize)]
struct PhotonFeature {
    geometry: PhotonGeometry,
    properties: PhotonProperties,
}

#[derive(Debug, Deserialize)]
struct PhotonGeometry {
    coordinates: [f64; 2], // [lon, lat]
}

#[derive(Debug, Deserialize)]
struct PhotonProperties {
    name: Option<String>,
    housenumber: Option<String>,
    street: Option<String>,
    locality: Option<String>,
    district: Option<String>,
    city: Option<String>,
    county: Option<String>,
    state: Option<String>,
    postcode: Option<String>,
    country: Option<String>,
    countrycode: Option<String>,
}

impl PhotonFeature {
    fn into_location(self) -> GeocodedLocation {
        let [longitude, latitude] = self.geometry.coordinates;
        let p = self.properties;

        let mut area_parts: Vec<&str> = Vec::new();
        for candidate in [
            p.name.as_deref(),
            p.housenumber.as_deref(),
            p.street.as_deref(),
            p.locality.as_deref(),
            p.district.as_deref(),
        ]
        .into_iter()
        .flatten()
        {
            let trimmed = candidate.trim();
            if !trimmed.is_empty() && !area_parts.contains(&trimmed) {
                area_parts.push(trimmed);
            }
        }
        let area_locality = area_parts.join(", ");

        let city = p
            .city
            .as_deref()
            .or(p.county.as_deref())
            .or(p.district.as_deref())
            .map(str::trim)
            .unwrap_or_default()
            .to_string();

        let state = p
            .state
            .as_deref()
            .map(str::trim)
            .unwrap_or_default()
            .to_string();
        let pincode = p
            .postcode
            .as_deref()
            .map(str::trim)
            .unwrap_or_default()
            .to_string();
        let country = p
            .country
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("India")
            .to_string();

        let mut formatted_parts: Vec<&str> = Vec::new();
        for candidate in [
            if area_locality.is_empty() {
                None
            } else {
                Some(area_locality.as_str())
            },
            if city.is_empty() {
                None
            } else {
                Some(city.as_str())
            },
            if state.is_empty() {
                None
            } else {
                Some(state.as_str())
            },
            if pincode.is_empty() {
                None
            } else {
                Some(pincode.as_str())
            },
            if country.is_empty() {
                None
            } else {
                Some(country.as_str())
            },
        ]
        .into_iter()
        .flatten()
        {
            if !formatted_parts.contains(&candidate) {
                formatted_parts.push(candidate);
            }
        }

        let formatted_address = formatted_parts.join(", ");

        GeocodedLocation {
            formatted_address,
            area_locality,
            city,
            state,
            pincode,
            country,
            latitude,
            longitude,
        }
    }
}

#[derive(Debug, Deserialize)]
struct NominatimAddress {
    house_number: Option<String>,
    building: Option<String>,
    road: Option<String>,
    residential: Option<String>,
    neighbourhood: Option<String>,
    suburb: Option<String>,
    quarter: Option<String>,
    city_district: Option<String>,
    city: Option<String>,
    town: Option<String>,
    village: Option<String>,
    municipality: Option<String>,
    county: Option<String>,
    state_district: Option<String>,
    state: Option<String>,
    postcode: Option<String>,
    country: Option<String>,
}

#[derive(Debug, Deserialize)]
struct NominatimResult {
    lat: String,
    lon: String,
    display_name: Option<String>,
    address: Option<NominatimAddress>,
}

impl NominatimResult {
    fn into_location(
        self,
        fallback_lat: Option<f64>,
        fallback_lng: Option<f64>,
    ) -> Option<GeocodedLocation> {
        let latitude = self.lat.parse::<f64>().ok().or(fallback_lat)?;
        let longitude = self.lon.parse::<f64>().ok().or(fallback_lng)?;
        let addr = self.address;

        let area_locality = addr
            .as_ref()
            .map(|a| {
                let parts = [
                    a.building.as_deref(),
                    a.house_number.as_deref(),
                    a.road.as_deref(),
                    a.neighbourhood.as_deref().or(a.residential.as_deref()),
                    a.suburb.as_deref().or(a.quarter.as_deref()),
                ];
                let mut collected: Vec<&str> = Vec::new();
                for part in parts.into_iter().flatten() {
                    let trimmed = part.trim();
                    if !trimmed.is_empty() && !collected.contains(&trimmed) {
                        collected.push(trimmed);
                    }
                }
                collected.join(", ")
            })
            .unwrap_or_default();

        let city = addr
            .as_ref()
            .and_then(|a| {
                a.city
                    .as_deref()
                    .or(a.town.as_deref())
                    .or(a.village.as_deref())
                    .or(a.municipality.as_deref())
                    .or(a.city_district.as_deref())
                    .or(a.state_district.as_deref())
                    .or(a.county.as_deref())
            })
            .map(str::trim)
            .unwrap_or_default()
            .to_string();

        let state = addr
            .as_ref()
            .and_then(|a| a.state.as_deref())
            .map(str::trim)
            .unwrap_or_default()
            .to_string();

        let pincode = addr
            .as_ref()
            .and_then(|a| a.postcode.as_deref())
            .map(str::trim)
            .unwrap_or_default()
            .to_string();

        let country = addr
            .as_ref()
            .and_then(|a| a.country.as_deref())
            .map(str::trim)
            .filter(|c| !c.is_empty())
            .unwrap_or("India")
            .to_string();

        let formatted_address = self
            .display_name
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| {
                [
                    area_locality.as_str(),
                    city.as_str(),
                    state.as_str(),
                    pincode.as_str(),
                ]
                .into_iter()
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
                .join(", ")
            });

        Some(GeocodedLocation {
            formatted_address,
            area_locality,
            city,
            state,
            pincode,
            country,
            latitude,
            longitude,
        })
    }
}

/// GET /api/v1/addresses
/// Lists all delivery addresses belonging to the authenticated user (default first).
pub async fn list_addresses(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
) -> Result<Json<Vec<Address>>, AppError> {
    let items = sqlx::query_as::<_, Address>(
        r#"
        SELECT
            id, user_id, label, recipient_name, recipient_phone,
            house_no, floor, landmark, area_locality, city, state,
            pincode, country, formatted_address, latitude, longitude,
            is_default, created_at, updated_at
        FROM addresses
        WHERE user_id = $1
        ORDER BY is_default DESC, updated_at DESC
        "#,
    )
    .bind(auth_user.id)
    .fetch_all(&state.db)
    .await?;

    Ok(Json(items))
}

/// GET /api/v1/addresses/{id}
pub async fn get_address(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
    Path(id): Path<Uuid>,
) -> Result<Json<Address>, AppError> {
    let address = sqlx::query_as::<_, Address>(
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
    .bind(id)
    .bind(auth_user.id)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::NotFound("Address not found".to_string()))?;

    Ok(Json(address))
}

/// POST /api/v1/addresses
/// Creates a new map-pinned delivery address for the authenticated user.
/// Automatically becomes default if it is the user's first address or `is_default: true`.
pub async fn create_address(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
    Json(payload): Json<CreateAddressRequest>,
) -> Result<(StatusCode, Json<Address>), AppError> {
    let label = normalize_label(payload.label.as_deref().unwrap_or("Home"))?;
    let recipient_name = validation::normalize_full_name(&payload.recipient_name)?;
    let recipient_phone = validation::normalize_phone(&payload.recipient_phone)?;
    let house_no = require_text("house_no", &payload.house_no, 160)?;
    let floor = clean_optional_text(payload.floor, 100)?;
    let landmark = clean_optional_text(payload.landmark, 160)?;
    let area_locality = clean_optional_text(payload.area_locality, 250)?;
    let city = require_text("city", &payload.city, 120)?;
    let state_name = require_text("state", &payload.state, 120)?;
    let pincode = require_pincode(&payload.pincode)?;
    let country = clean_optional_text(payload.country, 80)?
        .unwrap_or_else(|| "India".to_string());
    let formatted_address = require_text("formatted_address", &payload.formatted_address, 500)?;
    validate_coordinates(payload.latitude, payload.longitude)?;

    let mut tx = state.db.begin().await?;
    // Serialize first-address default selection per user to prevent unique index race (`23505`).
    sqlx::query("SELECT id FROM users WHERE id = $1 FOR UPDATE")
        .bind(auth_user.id)
        .fetch_optional(&mut *tx)
        .await?;

    let existing_count: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM addresses WHERE user_id = $1")
            .bind(auth_user.id)
            .fetch_one(&mut *tx)
            .await?;

    let should_be_default = existing_count == 0 || payload.is_default.unwrap_or(false);

    if should_be_default {
        sqlx::query(
            "UPDATE addresses SET is_default = FALSE WHERE user_id = $1 AND is_default = TRUE",
        )
        .bind(auth_user.id)
        .execute(&mut *tx)
        .await?;
    }

    let created = sqlx::query_as::<_, Address>(
        r#"
        INSERT INTO addresses (
            id, user_id, label, recipient_name, recipient_phone,
            house_no, floor, landmark, area_locality, city, state,
            pincode, country, formatted_address, latitude, longitude, is_default
        )
        VALUES (
            $1, $2, $3, $4, $5,
            $6, $7, $8, $9, $10, $11,
            $12, $13, $14, $15, $16, $17
        )
        RETURNING
            id, user_id, label, recipient_name, recipient_phone,
            house_no, floor, landmark, area_locality, city, state,
            pincode, country, formatted_address, latitude, longitude,
            is_default, created_at, updated_at
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(auth_user.id)
    .bind(&label)
    .bind(&recipient_name)
    .bind(&recipient_phone)
    .bind(&house_no)
    .bind(&floor)
    .bind(&landmark)
    .bind(&area_locality)
    .bind(&city)
    .bind(&state_name)
    .bind(&pincode)
    .bind(&country)
    .bind(&formatted_address)
    .bind(payload.latitude)
    .bind(payload.longitude)
    .bind(should_be_default)
    .fetch_one(&mut *tx)
    .await?;

    tx.commit().await?;

    Ok((StatusCode::CREATED, Json(created)))
}

/// PATCH /api/v1/addresses/{id}
pub async fn update_address(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateAddressRequest>,
) -> Result<Json<Address>, AppError> {
    let label = match payload.label.as_deref() {
        Some(raw) => Some(normalize_label(raw)?),
        None => None,
    };
    let recipient_name = match payload.recipient_name.as_deref() {
        Some(raw) => Some(validation::normalize_full_name(raw)?),
        None => None,
    };
    let recipient_phone = match payload.recipient_phone.as_deref() {
        Some(raw) => Some(validation::normalize_phone(raw)?),
        None => None,
    };
    let house_no = match payload.house_no.as_deref() {
        Some(raw) => Some(require_text("house_no", raw, 160)?),
        None => None,
    };
    let (set_floor, floor) = match payload.floor {
        Some(raw) => (true, clean_optional_text(Some(raw), 100)?),
        None => (false, None),
    };
    let (set_landmark, landmark) = match payload.landmark {
        Some(raw) => (true, clean_optional_text(Some(raw), 160)?),
        None => (false, None),
    };
    let (set_area, area_locality) = match payload.area_locality {
        Some(raw) => (true, clean_optional_text(Some(raw), 250)?),
        None => (false, None),
    };
    let city = match payload.city.as_deref() {
        Some(raw) => Some(require_text("city", raw, 120)?),
        None => None,
    };
    let state_name = match payload.state.as_deref() {
        Some(raw) => Some(require_text("state", raw, 120)?),
        None => None,
    };
    let pincode = match payload.pincode.as_deref() {
        Some(raw) => Some(require_pincode(raw)?),
        None => None,
    };
    let country = match payload.country.as_deref() {
        Some(raw) => Some(require_text("country", raw, 80)?),
        None => None,
    };
    let formatted_address = match payload.formatted_address.as_deref() {
        Some(raw) => Some(require_text("formatted_address", raw, 500)?),
        None => None,
    };

    if payload.latitude.is_some() != payload.longitude.is_some() {
        return Err(AppError::BadRequest(
            "Both latitude and longitude must be provided together".to_string(),
        ));
    }
    if let (Some(lat), Some(lng)) = (payload.latitude, payload.longitude) {
        validate_coordinates(lat, lng)?;
    }

    let mut tx = state.db.begin().await?;

    let exists: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM addresses WHERE id = $1 AND user_id = $2")
            .bind(id)
            .bind(auth_user.id)
            .fetch_optional(&mut *tx)
            .await?;

    if exists.is_none() {
        tx.rollback().await.ok();
        return Err(AppError::NotFound("Address not found".to_string()));
    }

    if payload.is_default == Some(true) {
        sqlx::query(
            "UPDATE addresses SET is_default = FALSE WHERE user_id = $1 AND is_default = TRUE",
        )
        .bind(auth_user.id)
        .execute(&mut *tx)
        .await?;
    }

    let updated = sqlx::query_as::<_, Address>(
        r#"
        UPDATE addresses
        SET
            label = COALESCE($1, label),
            recipient_name = COALESCE($2, recipient_name),
            recipient_phone = COALESCE($3, recipient_phone),
            house_no = COALESCE($4, house_no),
            floor = CASE WHEN $5 THEN $6 ELSE floor END,
            landmark = CASE WHEN $7 THEN $8 ELSE landmark END,
            area_locality = CASE WHEN $9 THEN $10 ELSE area_locality END,
            city = COALESCE($11, city),
            state = COALESCE($12, state),
            pincode = COALESCE($13, pincode),
            country = COALESCE($14, country),
            formatted_address = COALESCE($15, formatted_address),
            latitude = COALESCE($16, latitude),
            longitude = COALESCE($17, longitude),
            is_default = COALESCE($18, is_default),
            updated_at = NOW()
        WHERE id = $19 AND user_id = $20
        RETURNING
            id, user_id, label, recipient_name, recipient_phone,
            house_no, floor, landmark, area_locality, city, state,
            pincode, country, formatted_address, latitude, longitude,
            is_default, created_at, updated_at
        "#,
    )
    .bind(&label)
    .bind(&recipient_name)
    .bind(&recipient_phone)
    .bind(&house_no)
    .bind(set_floor)
    .bind(&floor)
    .bind(set_landmark)
    .bind(&landmark)
    .bind(set_area)
    .bind(&area_locality)
    .bind(&city)
    .bind(&state_name)
    .bind(&pincode)
    .bind(&country)
    .bind(&formatted_address)
    .bind(payload.latitude)
    .bind(payload.longitude)
    .bind(payload.is_default)
    .bind(id)
    .bind(auth_user.id)
    .fetch_one(&mut *tx)
    .await?;

    tx.commit().await?;

    Ok(Json(updated))
}

/// PATCH /api/v1/addresses/{id}/default
pub async fn set_default_address(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
    Path(id): Path<Uuid>,
) -> Result<Json<Address>, AppError> {
    let mut tx = state.db.begin().await?;

    let exists: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM addresses WHERE id = $1 AND user_id = $2")
            .bind(id)
            .bind(auth_user.id)
            .fetch_optional(&mut *tx)
            .await?;

    if exists.is_none() {
        tx.rollback().await.ok();
        return Err(AppError::NotFound("Address not found".to_string()));
    }

    sqlx::query("UPDATE addresses SET is_default = FALSE WHERE user_id = $1 AND is_default = TRUE")
        .bind(auth_user.id)
        .execute(&mut *tx)
        .await?;

    let updated = sqlx::query_as::<_, Address>(
        r#"
        UPDATE addresses
        SET is_default = TRUE, updated_at = NOW()
        WHERE id = $1 AND user_id = $2
        RETURNING
            id, user_id, label, recipient_name, recipient_phone,
            house_no, floor, landmark, area_locality, city, state,
            pincode, country, formatted_address, latitude, longitude,
            is_default, created_at, updated_at
        "#,
    )
    .bind(id)
    .bind(auth_user.id)
    .fetch_one(&mut *tx)
    .await?;

    tx.commit().await?;

    Ok(Json(updated))
}

/// DELETE /api/v1/addresses/{id}
/// If the deleted address was the user's default, promotes their most recently updated
/// remaining address to default automatically.
pub async fn delete_address(
    State(state): State<AppState>,
    Extension(auth_user): Extension<AuthUser>,
    Path(id): Path<Uuid>,
) -> Result<Json<MessageResponse>, AppError> {
    let mut tx = state.db.begin().await?;

    let was_default: Option<bool> = sqlx::query_scalar(
        "DELETE FROM addresses WHERE id = $1 AND user_id = $2 RETURNING is_default",
    )
    .bind(id)
    .bind(auth_user.id)
    .fetch_optional(&mut *tx)
    .await?;

    let Some(was_default) = was_default else {
        tx.rollback().await.ok();
        return Err(AppError::NotFound("Address not found".to_string()));
    };

    if was_default {
        sqlx::query(
            r#"
            UPDATE addresses
            SET is_default = TRUE, updated_at = NOW()
            WHERE id = (
                SELECT id FROM addresses
                WHERE user_id = $1
                ORDER BY updated_at DESC
                LIMIT 1
            )
            "#,
        )
        .bind(auth_user.id)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;

    Ok(Json(MessageResponse {
        message: "Address deleted successfully.".to_string(),
    }))
}

/// GET /api/v1/addresses/reverse-geocode?lat=...&lng=...
/// Uses Photon (OpenStreetMap) with 15-minute in-memory caching and automatic
/// Nominatim fallback so pinned coordinates fill area, city, state, and pincode.
pub async fn reverse_geocode(
    State(state): State<AppState>,
    Query(query): Query<ReverseGeocodeQuery>,
) -> Result<Json<GeocodedLocation>, AppError> {
    validate_coordinates(query.lat, query.lng)?;

    // Round to 4 decimals (~11 m) for high cache hit ratio on nearby pin nudges.
    let cache_key = format!("{:.4},{:.4}", query.lat, query.lng);
    if let Some(cached) = get_cached(reverse_cache(), &cache_key).await {
        return Ok(Json(cached));
    }

    let mut photon_loc = fetch_photon_reverse(&state, query.lat, query.lng).await;

    // Fallback to Nominatim if Photon returned nothing or missed city/pincode.
    let needs_fallback = match &photon_loc {
        None => true,
        Some(loc) => loc.city.is_empty() || loc.state.is_empty() || loc.pincode.is_empty(),
    };

    if needs_fallback {
        if let Some(nom_loc) = fetch_nominatim_reverse(&state, query.lat, query.lng).await {
            photon_loc = Some(match photon_loc {
                None => nom_loc,
                Some(mut p) => {
                    if p.area_locality.is_empty() {
                        p.area_locality = nom_loc.area_locality;
                    }
                    if p.city.is_empty() {
                        p.city = nom_loc.city;
                    }
                    if p.state.is_empty() {
                        p.state = nom_loc.state;
                    }
                    if p.pincode.is_empty() {
                        p.pincode = nom_loc.pincode;
                    }
                    if p.formatted_address.is_empty() {
                        p.formatted_address = nom_loc.formatted_address;
                    }
                    p
                }
            });
        }
    }

    let location = photon_loc.ok_or_else(|| {
        AppError::ServiceUnavailable(
            "Unable to resolve address for this map location right now.".to_string(),
        )
    })?;

    put_cached(reverse_cache(), cache_key, location.clone()).await;
    Ok(Json(location))
}

/// GET /api/v1/addresses/search?q=...&lat=...&lng=...&countrycodes=in
/// Fast free autocomplete using Photon (OpenStreetMap) with proximity biasing,
/// 15-minute caching, and automatic Nominatim fallback.
pub async fn search_places(
    State(state): State<AppState>,
    Query(query): Query<SearchAddressQuery>,
) -> Result<Json<Vec<GeocodedLocation>>, AppError> {
    let q = query.q.trim();
    if q.chars().count() < 3 {
        return Err(AppError::BadRequest(
            "Search query must be at least 3 characters".to_string(),
        ));
    }

    let countrycodes = query
        .countrycodes
        .as_deref()
        .map(|s| s.trim().to_ascii_lowercase())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "in".to_string());

    let bias_coords = match (query.lat, query.lng) {
        (Some(lat), Some(lng)) if validate_coordinates(lat, lng).is_ok() => Some((lat, lng)),
        _ => None,
    };

    let cache_key = format!(
        "{}|{}|{}",
        q.to_ascii_lowercase(),
        countrycodes,
        bias_coords
            .map(|(lat, lng)| format!("{lat:.2},{lng:.2}"))
            .unwrap_or_default()
    );

    if let Some(cached) = get_cached(search_cache(), &cache_key).await {
        return Ok(Json(cached));
    }

    let mut results = fetch_photon_search(&state, q, &countrycodes, bias_coords).await;

    if results.is_empty() {
        results = fetch_nominatim_search(&state, q, &countrycodes).await;
    }

    put_cached(search_cache(), cache_key, results.clone()).await;
    Ok(Json(results))
}

async fn fetch_photon_reverse(state: &AppState, lat: f64, lng: f64) -> Option<GeocodedLocation> {
    let res = state
        .http_client
        .get(PHOTON_REVERSE_URL)
        .header("User-Agent", NOMINATIM_USER_AGENT)
        .query(&[("lat", &lat.to_string()), ("lon", &lng.to_string())])
        .send()
        .await
        .ok()?;

    if !res.status().is_success() {
        return None;
    }

    let payload: PhotonResponse = res.json().await.ok()?;
    let mut loc = payload.features.into_iter().next()?.into_location();
    // Preserve exact user-pinned coordinates.
    loc.latitude = lat;
    loc.longitude = lng;
    Some(loc)
}

async fn fetch_photon_search(
    state: &AppState,
    q: &str,
    countrycode: &str,
    bias_coords: Option<(f64, f64)>,
) -> Vec<GeocodedLocation> {
    let mut req = state
        .http_client
        .get(PHOTON_SEARCH_URL)
        .header("User-Agent", NOMINATIM_USER_AGENT)
        .query(&[("q", q), ("limit", "10"), ("lang", "en")]);

    if let Some((lat, lng)) = bias_coords {
        req = req.query(&[("lat", lat.to_string()), ("lon", lng.to_string())]);
    }

    let Ok(res) = req.send().await else {
        return Vec::new();
    };
    if !res.status().is_success() {
        return Vec::new();
    }

    let Ok(payload) = res.json::<PhotonResponse>().await else {
        return Vec::new();
    };

    let allowed_codes: Vec<&str> = countrycode
        .split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .collect();

    payload
        .features
        .into_iter()
        .filter(|feat| {
            if allowed_codes.is_empty() {
                return true;
            }
            match feat.properties.countrycode.as_deref() {
                Some(code) => allowed_codes.iter().any(|c| c.eq_ignore_ascii_case(code)),
                None => true,
            }
        })
        .map(PhotonFeature::into_location)
        .take(5)
        .collect()
}

async fn fetch_nominatim_reverse(state: &AppState, lat: f64, lng: f64) -> Option<GeocodedLocation> {
    let res = state
        .http_client
        .get(NOMINATIM_REVERSE_URL)
        .header("User-Agent", NOMINATIM_USER_AGENT)
        .header("Accept-Language", "en")
        .query(&[
            ("format", "jsonv2"),
            ("addressdetails", "1"),
            ("lat", &lat.to_string()),
            ("lon", &lng.to_string()),
        ])
        .send()
        .await
        .ok()?;

    if !res.status().is_success() {
        return None;
    }

    let raw: NominatimResult = res.json().await.ok()?;
    raw.into_location(Some(lat), Some(lng))
}

async fn fetch_nominatim_search(
    state: &AppState,
    q: &str,
    countrycodes: &str,
) -> Vec<GeocodedLocation> {
    let Ok(res) = state
        .http_client
        .get(NOMINATIM_SEARCH_URL)
        .header("User-Agent", NOMINATIM_USER_AGENT)
        .header("Accept-Language", "en")
        .query(&[
            ("format", "jsonv2"),
            ("addressdetails", "1"),
            ("limit", "5"),
            ("countrycodes", countrycodes),
            ("q", q),
        ])
        .send()
        .await
    else {
        return Vec::new();
    };

    if !res.status().is_success() {
        return Vec::new();
    }

    let Ok(raw_list) = res.json::<Vec<NominatimResult>>().await else {
        return Vec::new();
    };

    raw_list
        .into_iter()
        .filter_map(|item| item.into_location(None, None))
        .collect()
}

fn normalize_label(raw: &str) -> Result<String, AppError> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "home" => Ok("Home".to_string()),
        "work" | "office" => Ok("Work".to_string()),
        "other" => Ok("Other".to_string()),
        _ => Err(AppError::BadRequest(
            "label must be 'Home', 'Work', or 'Other'".to_string(),
        )),
    }
}

fn require_text(field: &str, raw: &str, max_len: usize) -> Result<String, AppError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(AppError::BadRequest(format!("{field} is required")));
    }
    if trimmed.chars().count() > max_len {
        return Err(AppError::BadRequest(format!(
            "{field} must not exceed {max_len} characters"
        )));
    }
    Ok(trimmed.to_string())
}

fn clean_optional_text(raw: Option<String>, max_len: usize) -> Result<Option<String>, AppError> {
    match raw {
        Some(value) => {
            let trimmed = value.trim();
            if trimmed.is_empty() {
                Ok(None)
            } else if trimmed.chars().count() > max_len {
                Err(AppError::BadRequest(format!(
                    "field must not exceed {max_len} characters"
                )))
            } else {
                Ok(Some(trimmed.to_string()))
            }
        }
        None => Ok(None),
    }
}

fn require_pincode(raw: &str) -> Result<String, AppError> {
    let trimmed = raw.trim();
    let len = trimmed.chars().count();
    if !(3..=12).contains(&len) {
        return Err(AppError::BadRequest(
            "pincode must be between 3 and 12 characters".to_string(),
        ));
    }
    Ok(trimmed.to_string())
}

fn validate_coordinates(lat: f64, lng: f64) -> Result<(), AppError> {
    if !lat.is_finite() || !(-90.0..=90.0).contains(&lat) {
        return Err(AppError::BadRequest(
            "latitude must be a valid number between -90 and 90".to_string(),
        ));
    }
    if !lng.is_finite() || !(-180.0..=180.0).contains(&lng) {
        return Err(AppError::BadRequest(
            "longitude must be a valid number between -180 and 180".to_string(),
        ));
    }
    Ok(())
}
