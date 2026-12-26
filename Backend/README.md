# DIY Mattress Backend (Rust + Axum + SQLx + PostgreSQL)

Lightweight, async Rust API backend for the DIY Mattress e-commerce platform, 3D mattress customizer, Admin Panel, and Delivery Partner portal.

## Documentation Index

- [ADMIN_API_DOCUMENTATION.md](ADMIN_API_DOCUMENTATION.md) — Complete Admin, Delivery, and Order Tracking API contract (pagination, request/response JSON, RBAC, upload fields)
- [ADMIN_DATABASE_SCHEMA.md](ADMIN_DATABASE_SCHEMA.md) — Admin migrations, ER diagram, normalized foam pricing model, constraints & RLS
- [IMAGE_PROCESSING.md](IMAGE_PROCESSING.md) — Shared WebP conversion/compression engine, security limits, and storage abstraction
- [ADMIN_TEST_REPORT.md](ADMIN_TEST_REPORT.md) — Executed test commands, results, skipped DB tests & reasons

## Implementation Status

### What Is Done

- **Core server & database** — Axum 0.8 + Tokio async server with graceful shutdown (`Ctrl+C` / `SIGTERM`), gzip compression, HTTP tracing, CORS allowlist, unified JSON errors (`{ "error", "code" }`), PostgreSQL pool with `rustls` TLS (`Prefer` SSL fallback), 3-attempt startup retry, and embedded SQLx migrations (`RUN_MIGRATIONS`).
- **Health probes** — `/health` (liveness) and `/health/db` (readiness with `SELECT 1` latency).
- **Local auth & RBAC** — Signup (always `user` role), login, Argon2id hashing/verification (`spawn_blocking`), HS256 JWTs (`access` + scoped `oauth_onboarding`), DB-backed `require_auth`, and `require_roles` RBAC middleware.
- **Google OAuth 2.0 + PKCE** — Authorization Code + `S256` PKCE, single-use CSRF `state` in `oauth_states`, email verification check, account linking, and phone onboarding.
- **Password reset (SMTP email)** — Single-use SHA-256 hashed tokens in `password_resets`, HTML + plain-text email via `lettre` (STARTTLS/587 or SMTPS/465), customer (`user`) role only.
- **Profile & password management** — Profile updates (`full_name`, `phone`, `avatar_url`), two-step password change (`verify-password` + `change-password`), initial local password setup for OAuth-only users.
- **Delivery addresses & geocoding proxy** — User-scoped CRUD + Photon/Nominatim reverse geocoding & autocomplete with 15-min in-memory cache.
- **Public mattress catalog & 3D customizer** — Active mattress listings/details, customizer layer options, server-side priced saved configurations.
- **Shared WebP image processing & media service** — Magic-byte validated JPEG/PNG/WebP → lossy WebP (`libwebp`), aspect-ratio-preserving resize, EXIF strip, decompression bomb protection, strict `< 10 MB` output verification, atomic local writes under `uploads/` served at `/media`, swappable `MediaStorage` trait.
- **Admin Dashboard** — Pure SQL aggregation (`/api/v1/admin/dashboard`) excluding cancelled/refunded orders from revenue totals.
- **Admin Products Management** — Full CRUD, pagination/search/filter, soft delete, integer paise pricing (`discounted <= actual`), max 4 WebP images (replace/reorder/promote primary/delete).
- **Admin Foam Management** — Full CRUD, normalized pricing tables (`density_range`, `per_density`, `fixed_thickness`), thickness options, overlap & negative validation, max 4 WebP images including primary texture.
- **Admin Fabric Management** — Full CRUD, max 4 general WebP images, independent color variants (`#RRGGBB`) with separate WebP texture uploads.
- **Admin Delivery Partner Management** — Uses existing `users` table (`role = 'delivery'`), Argon2id hashing, search, status toggle, password reset, WebP avatar upload, active assigned orders view.
- **Admin Orders Management** — Paginated listing with filters, status state machine + audit history, delivery assignment/reassignment history, transactional cash collection (rejects online orders, over-collection, and duplicates).
- **Delivery Partner Portal** — Strictly scoped to actively assigned orders (`/api/v1/delivery/orders*`), restricted status transitions, delivery attempt logging, cash collection.
- **Customer Order Tracking** — `/api/v1/orders/{id}/tracking` exposing status history and safe public assigned delivery partner info.

### Not Yet Implemented

- Customer-facing checkout / order creation (`POST /api/v1/orders`) and cart/wishlist APIs
- Online payment gateway webhooks / reconciliation
- Seed migration for sample `mattresses`, `mattress_sizes`, `customizer_options`
- Storefront public read APIs for the new admin `products` / `foam_materials` / `fabrics` tables
- `user_id` ownership linking on `saved_configurations`
- Local signup email verification flow, refresh tokens / logout revocation, rate limiting middleware

## Project Structure

```text
Backend/
├── Cargo.toml / Cargo.lock
├── .env                                       # Local secrets (gitignored)
├── uploads/                                   # Local WebP media root (auto-created)
│   ├── products/
│   ├── foam/
│   ├── fabrics/
│   ├── fabric-colors/
│   └── delivery-partners/
├── migrations/
│   ├── 20261225000001_init_schema.sql
│   ├── 20261225000002_create_users.sql
│   ├── 20261225000003_add_oauth_support.sql
│   ├── 20261225000004_password_resets.sql
│   ├── 20261226000001_create_addresses.sql
│   ├── 20261226000002_create_products.sql
│   ├── 20261226000003_create_foam_materials.sql
│   ├── 20261226000004_create_fabrics.sql
│   └── 20261226000005_create_orders_and_delivery.sql
├── src/
│   ├── lib.rs                                 # Library crate for integration tests
│   ├── main.rs                                # Server bootstrap & media dir init
│   ├── config.rs                              # AppConfig + MediaConfig + SMTP + OAuth
│   ├── db.rs / error.rs / state.rs
│   ├── services/media.rs                      # Shared WebP processor & MediaStorage trait
│   ├── middleware/auth.rs                     # require_auth & require_roles
│   ├── models/                                # user, address, mattress, customizer, product, foam, fabric, order
│   ├── utils/                                 # password, jwt, email, validation, pagination, order_status
│   ├── controllers/                           # Existing + admin_* & delivery_portal
│   └── routes/                                # Existing + orders & expanded admin/delivery + /media ServeDir
└── tests/
    ├── media_tests.rs                         # Image conversion, compression, security & storage tests
    ├── validation_and_rbac_tests.rs           # State machine, overlap, router 401/403 & static traversal tests
    └── admin_integration_tests.rs             # Full PostgreSQL E2E workflow (gated on TEST_DB_URI)
```

## Key Environment Variables

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `DB_URI` | Yes | — | PostgreSQL URI (`DATABASE_URL` fallback). |
| `JWT_SECRET` | Yes | — | Minimum 32 characters. |
| `JWT_EXPIRES_IN_HOURS` | No | `24` | Must be `> 0`. |
| `HOST` / `PORT` | No | `0.0.0.0` / `8080` | Server bind address. |
| `RUN_MIGRATIONS` | No | `true` | `1`/`true`/`yes`. |
| `PROD_FRONTEND_URL` / `DEV_FRONTEND_URL` | No | `http://localhost:5173` (dev) | CORS allowlist. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_REDIRECT_URI` | Optional group | — | Set all three together to enable Google OAuth. |
| `SMTP_APP_PASSWORD` (+ `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_FROM_EMAIL`, `SMTP_FROM_NAME`, `PASSWORD_RESET_EXPIRES_MINUTES`) | No | Gmail 587, 5 min | Enables password reset email. |
| `MEDIA_UPLOAD_DIR` | No | `uploads` | Local root directory for uploaded WebP files. |
| `MEDIA_BASE_URL` | No | `/media` | Public URL prefix for stored media. |
| `MAX_UPLOAD_BYTES` | No | `20971520` (20 MiB) | Raw upload payload limit. |
| `TARGET_OUTPUT_IMAGE_BYTES` | No | `1048576` (1 MiB) | Preferred WebP compression target (strict cap is `< 10,000,000`). |
| `WEBP_INITIAL_QUALITY` | No | `82.0` | Initial lossy WebP quality (`10..=100`). |
| `IMAGE_RESIZE_MAX_DIM` | No | `2048` | Max width/height on initial optimization (`256..=8192`). |

## Running Locally

```powershell
cd E:\MattressV2\Backend
cargo run
```

Static media files are served from `uploads/` at `http://localhost:8080/media/...`.

## Running Tests

```powershell
# Unit, media WebP pipeline, and router RBAC/security tests (no DB required)
cd E:\MattressV2\Backend
cargo test

# Full PostgreSQL E2E integration tests (ONLY against a dedicated test database!)
$env:TEST_DB_URI = "postgresql://USER:PASS@HOST:5432/mattress_test"
cargo test --test admin_integration_tests -- --nocapture

# Linting & formatting
cargo clippy --all-targets -- -D warnings
cargo fmt --check
```

## API Overview

See [ADMIN_API_DOCUMENTATION.md](ADMIN_API_DOCUMENTATION.md) for complete request/response schemas and query parameters.

- **Health:** `GET /health`, `GET /health/db`
- **Auth & Profile:** `/api/v1/auth/*` (signup, login, forgot/reset-password, Google OAuth + complete-profile, me, profile, verify/change-password)
- **Addresses & Geocoding:** `/api/v1/addresses/*`
- **Public Catalog & Customizer:** `/api/v1/mattresses/*`, `/api/v1/customizer/*`
- **Admin (`admin` role):** `/api/v1/admin/me`, `/dashboard`, `/products*`, `/foam*`, `/fabrics*`, `/delivery-partners*`, `/orders*`
- **Delivery (`delivery`/`admin` role):** `/api/v1/delivery/me`, `/orders`, `/orders/{id}`, `/orders/{id}/status`, `/orders/{id}/delivery-attempt`, `/orders/{id}/collect-cash`
- **Customer Tracking:** `GET /api/v1/orders/{id}/tracking`
- **Static Media:** `GET /media/{folder}/{uuid}.webp`
