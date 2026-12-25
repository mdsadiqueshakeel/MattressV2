# DIY Mattress (MattressV2)

E-commerce mattress platform with upcoming **3D customization**, built with a lightweight **Rust** backend (**Axum + SQLx + PostgreSQL**) and a **React + Vite** frontend with lazy-loaded routes and full RBAC.

## Tech Stack

- **Backend (`Backend/`):** Rust, `axum` 0.8, `tokio`, `sqlx` 0.8 (PostgreSQL + `rustls`), `tower-http`, `argon2` (Argon2id), `jsonwebtoken` (HS256 JWT), `reqwest` (Google OAuth 2.0 + PKCE, Photon/Nominatim geocoding), `lettre` (Gmail SMTP STARTTLS/SMTPS)
- **Database:** PostgreSQL (Supabase-compatible, **Row Level Security enabled on all `public` tables**)
- **Frontend (`Frontend/`):** React, Vite, React Router (`React.lazy()` code splitting), zero-dependency **PWA** (`manifest.webmanifest` + safe `sw.js`), Leaflet + OpenStreetMap (free map pin picker, zero API key required)

## Project Structure

```text
Mattress_V2/
├── .gitignore
├── README.md
├── Backend/
│   ├── Cargo.toml
│   ├── .env.example
│   ├── README.md
│   ├── migrations/
│   │   ├── 20261225000001_init_schema.sql        # Mattresses, sizes, 3D layers, saved configs
│   │   ├── 20261225000002_create_users.sql       # Users table with RBAC roles & RLS
│   │   ├── 20261225000003_add_oauth_support.sql  # Google OAuth columns & oauth_states
│   │   ├── 20261225000004_password_resets.sql    # Single-use hashed password reset tokens (RLS)
│   │   └── 20261226000001_create_addresses.sql   # Map-pinned delivery addresses (RLS)
│   └── src/
│       ├── main.rs                               # Startup, DB connect, migrations, shutdown
│       ├── config.rs                             # Typed env config (DB, JWT, OAuth, SMTP)
│       ├── db.rs                                 # PgPool (30s timeout + 3-attempt startup retry)
│       ├── error.rs                              # Unified JSON error responses
│       ├── state.rs                              # Shared AppState (PgPool, config, HTTP client)
│       ├── models/                               # User, address, mattress, customizer models
│       ├── utils/                                # Argon2id, JWT, email (lettre), validation
│       ├── middleware/                           # require_auth & require_roles RBAC guards
│       ├── controllers/                          # auth, oauth, password_reset, profile, addresses, mattresses, customizer
│       └── routes/                               # /health, /api/v1/{auth,addresses,mattresses,customizer,admin,delivery}
└── Frontend/
    ├── index.html
    ├── package.json
    ├── vite.config.js                            # Dev proxy: /api, /health -> 127.0.0.1:8080
    ├── .env.example
    └── src/
        ├── App.jsx                               # Lazy-loaded routes + RBAC guards + aliases
        ├── main.jsx
        ├── index.css
        ├── context/AuthContext.jsx               # Token role decode + /auth/me verification
        ├── components/
        │   ├── Layout.jsx                        # Role-aware navbar + role badge + logout
        │   ├── ProtectedRoute.jsx                # Auth & role guard (403 view)
        │   ├── RoleGate.jsx                      # Conditional UI rendering by role
        │   └── AddressMapPicker.jsx              # Leaflet center pin + GPS + Photon autocomplete
        ├── lib/auth.js                           # JWT decode, session & authFetch helpers
        └── pages/
            ├── HomePage.jsx                      # /
            ├── ProductPage.jsx                   # /products, /product
            ├── ProductDetailPage.jsx             # /product/:id
            ├── CustomizerPage.jsx                # /customizer (lazy-loaded)
            ├── CheckoutPage.jsx                  # /checkout, /cart
            ├── OrderDetailPage.jsx               # /order/:id (protected)
            ├── ProfilePage.jsx                   # /profile (Update Profile + 2-step Change Password)
            ├── AddressesPage.jsx                 # /addresses (protected, map-pinned CRUD)
            ├── AuthPage.jsx                      # /auth, /login, /signup
            ├── OAuthCallbackPage.jsx             # /auth/callback, /auth/google/redirect
            ├── CompleteProfilePage.jsx           # /auth/complete-profile
            ├── ForgotPasswordPage.jsx            # /auth/forgot-password, /forgot-password
            ├── ResetPasswordPage.jsx             # /auth/reset-password, /reset-password/:token
            ├── AdminDashboardPage.jsx            # /admin (admin only)
            ├── AdminCatalogPage.jsx              # /admin/catalog, /products, /fabric, /foam
            ├── AdminOrdersPage.jsx               # /admin/orders, /admin/orders/:id
            └── DeliveryPartnerPage.jsx           # /delivery, /delivery/manage, /delivery/manage/:id
```

## Authentication, Security & RBAC

- **Roles:** `user` (default on signup), `admin`, `delivery`.
- **Unified Login (`/login` / `/auth`):** accepts **only** `email` and `password` (no role dropdown). The backend fetches the authoritative `role` from PostgreSQL, signs it into the HS256 JWT, and the frontend redirects automatically (`user` → `/`, `admin` → `/admin`, `delivery` → `/delivery`).
- **Google OAuth 2.0 + PKCE:** `GET /api/v1/auth/oauth/google` with single-use CSRF `state` stored in `oauth_states`. New Google accounts default to `role: "user"` and must complete phone onboarding via a short-lived scoped `oauth_onboarding` token (`/auth/complete-profile`) before receiving full access.
- **Forgot / Reset Password (`user` role only):**
  - Sends a branded responsive HTML + plain-text email from `diymattress1@gmail.com` via Gmail SMTP (`lettre`, `587` STARTTLS / `465` SMTPS).
  - Reset links expire in **5 minutes** (configurable), are single-use, and only SHA-256 token hashes are stored in `password_resets`.
  - **Blocked (`403 Forbidden`)** for `admin` and `delivery` accounts on both endpoints.
- **Profile & 2-Step Change Password:**
  - `PATCH /api/v1/auth/profile` updates only the authenticated user's own `full_name`, `phone`, and `avatar_url`.
  - `POST /api/v1/auth/verify-password` → `POST /api/v1/auth/change-password` enforces current-password verification before unlocking the new password form (`user` role only; `403` for `admin`/`delivery`).
- **Frontend RBAC:** `AuthContext` reads the JWT role for instant UI rendering, verifies it with `GET /api/v1/auth/me` on mount, syncs across tabs, and enforces routes with `<ProtectedRoute>` and `<RoleGate>`. All real authorization is enforced server-side in Rust middleware.

## Delivery Addresses (Swiggy / Toing Style)

- Interactive **Leaflet + OpenStreetMap** map picker with a fixed center pin, tap-to-recenter, **Use GPS**, and **live debounced autocomplete**.
- Backend proxies **Photon by Komoot** (`https://photon.komoot.io`) as primary free geocoder with **OpenStreetMap Nominatim** automatic fallback and a **15-minute bounded in-memory cache** (zero API keys required).
- Users pin their location and type only **House / Flat / Building Name**, **Floor / Block / Wing**, **Landmark**, and **Label** (`Home` / `Work` / `Other`).
- Enforces **at most one default address per user** via a Postgres partial unique index, and auto-promotes the next most recent address when deleting the default.

## Local Setup

### 1. Backend Environment

Copy `Backend/.env.example` to `Backend/.env` and fill in your values (never commit `.env`):

```env
HOST=127.0.0.1
PORT=8080
RUST_LOG=mattress_backend=debug,tower_http=info,sqlx=warn
PROD_FRONTEND_URL=https://diymattress.in
DEV_FRONTEND_URL=http://localhost:5173
DB_URI=postgresql://USER:PASSWORD@HOST:5432/postgres
DB_MAX_CONNECTIONS=10
RUN_MIGRATIONS=true
JWT_SECRET=<at-least-32-character-random-secret>
JWT_EXPIRES_IN_HOURS=24

# Optional: Google OAuth 2.0
GOOGLE_CLIENT_ID=<your-google-client-id>.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=<your-google-client-secret>
GOOGLE_REDIRECT_URI=http://127.0.0.1:8080/api/v1/auth/oauth/google/callback
OAUTH_FRONTEND_URL=http://localhost:5173

# Optional: Gmail SMTP (16-letter App Password, no spaces)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USERNAME=diymattress1@gmail.com
SMTP_APP_PASSWORD=<16-lowercase-letter-google-app-password>
SMTP_FROM_EMAIL=diymattress1@gmail.com
SMTP_FROM_NAME="DIY Mattress"
PASSWORD_RESET_EXPIRES_MINUTES=5
```

### 2. Run Backend

```bash
cd Backend
cargo run
```

*(On Windows with multiple toolchains: `cargo +stable-x86_64-pc-windows-msvc run`.)*

On startup, the backend connects to PostgreSQL (30s acquire timeout + 3-attempt retry), runs all pending migrations from `Backend/migrations/`, and serves the API at `http://127.0.0.1:8080`.

### 3. Run Frontend

```bash
cd Frontend
npm install
npm run dev
```

*(If PowerShell blocks `npm.ps1` on Windows, use `npm.cmd install` and `npm.cmd run dev`.)*

Open `http://localhost:5173`. Vite proxies `/api` and `/health` to `http://127.0.0.1:8080`.

## API Overview

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Liveness check |
| `GET` | `/health/db` | Public | Live PostgreSQL check + latency |
| `POST` | `/api/v1/auth/signup` | Public | Register local account (default role: `user`) |
| `POST` | `/api/v1/auth/login` | Public | Email + password login; returns JWT + DB role |
| `POST` | `/api/v1/auth/forgot-password` | Public (`user` only) | Send 5-min reset link via `diymattress1@gmail.com` (`403` for `admin`/`delivery`) |
| `POST` | `/api/v1/auth/reset-password` | Public (`user` only) | Consume reset token & update password (`403` for `admin`/`delivery`) |
| `GET` | `/api/v1/auth/oauth/google` | Public | Start Google OAuth 2.0 + PKCE login |
| `GET` | `/api/v1/auth/oauth/google/callback` | Public | Handle Google callback & redirect to frontend |
| `POST` | `/api/v1/auth/oauth/complete-profile` | Onboarding JWT | Save phone number & issue full-access JWT |
| `GET` | `/api/v1/auth/me` | Authenticated | Current user + fresh DB role + `has_password` |
| `PATCH` | `/api/v1/auth/profile` | Authenticated | Update own `full_name`, `phone`, or `avatar_url` |
| `POST` | `/api/v1/auth/verify-password` | Authenticated (`user` only) | Verify current password (Step 1; `403` for `admin`/`delivery`) |
| `POST` | `/api/v1/auth/change-password` | Authenticated (`user` only) | Change password (`403` for `admin`/`delivery`) |
| `GET` | `/api/v1/addresses` | Authenticated | List own delivery addresses (default first) |
| `POST` | `/api/v1/addresses` | Authenticated | Create map-pinned delivery address |
| `GET` | `/api/v1/addresses/{id}` | Authenticated | Fetch single owned address |
| `PATCH` | `/api/v1/addresses/{id}` | Authenticated | Update owned address |
| `PATCH` | `/api/v1/addresses/{id}/default` | Authenticated | Set owned address as default |
| `DELETE` | `/api/v1/addresses/{id}` | Authenticated | Delete owned address (auto-promotes next default) |
| `GET` | `/api/v1/addresses/reverse-geocode` | Authenticated | Reverse geocode `lat`/`lng` (Photon + Nominatim + cache) |
| `GET` | `/api/v1/addresses/search` | Authenticated | Proximity-biased autocomplete (Photon + Nominatim + cache) |
| `GET` | `/api/v1/admin/me` | `admin` | RBAC-protected admin check |
| `GET` | `/api/v1/delivery/me` | `delivery`, `admin` | RBAC-protected delivery partner check |
| `GET` | `/api/v1/mattresses` | Public | List active mattresses |
| `GET` | `/api/v1/mattresses/{slug}` | Public | Mattress details + sizes |
| `GET` | `/api/v1/customizer/options` | Public | List 3D layer options (`?layer_type=...`) |
| `POST` | `/api/v1/customizer/configs` | Public | Save a 3D custom mattress build (server-side pricing) |
| `GET` | `/api/v1/customizer/configs/{id}` | Public | Fetch a saved 3D build by UUID |

## Notes

- See [Backend/README.md](Backend/README.md) for backend-specific details.
- Never commit `.env` files, database URIs, `JWT_SECRET`, SMTP App Passwords, or OAuth secrets. `.gitignore` excludes them by default.
