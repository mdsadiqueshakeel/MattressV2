# DIY Mattress (MattressV2)

E-commerce mattress platform with upcoming **3D customization**, built with a lightweight **Rust** backend (**Axum + SQLx + PostgreSQL**) and a **React + Vite** frontend.

## Tech Stack

- **Backend (`Backend/`):** Rust, `axum` 0.8, `tokio`, `sqlx` 0.8 (PostgreSQL + `rustls`), `tower-http`, `argon2` (Argon2id), `jsonwebtoken` (HS256 JWT), `reqwest` (Google OAuth 2.0 + PKCE)
- **Database:** PostgreSQL (Supabase-compatible, Row Level Security enabled on all `public` tables)
- **Frontend (`Frontend/`):** React, Vite, React Router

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
│   │   ├── 20261225000001_init_schema.sql      # Mattresses, sizes, 3D layers, saved configs
│   │   ├── 20261225000002_create_users.sql     # Users table with RBAC roles & RLS
│   │   └── 20261225000003_add_oauth_support.sql # Google OAuth columns & oauth_states
│   └── src/
│       ├── main.rs                             # Startup, DB connect, migrations, shutdown
│       ├── config.rs                           # Typed env config
│       ├── db.rs                               # PgPool & migration runner
│       ├── error.rs                            # Unified JSON error responses
│       ├── state.rs                            # Shared AppState (PgPool, config, HTTP client)
│       ├── models/                             # User, mattress, and customizer models
│       ├── utils/                              # Argon2id password hashing, JWT, validation
│       ├── middleware/                         # JWT auth & RBAC role guards
│       ├── controllers/                        # Auth, Google OAuth, mattresses, customizer
│       └── routes/                             # /health, /api/v1/{auth,mattresses,customizer,admin,delivery}
└── Frontend/
    ├── index.html
    ├── package.json
    ├── vite.config.js                          # Dev proxy: /api, /health -> localhost:8080
    ├── .env.example
    └── src/
        ├── App.jsx
        ├── main.jsx
        ├── index.css
        ├── components/Layout.jsx
        ├── lib/auth.js                         # Session, onboarding, role redirect helpers
        └── pages/
            ├── HomePage.jsx                    # /
            ├── AuthPage.jsx                    # /auth (email/password + Google OAuth)
            ├── OAuthCallbackPage.jsx           # /auth/callback
            ├── CompleteProfilePage.jsx         # /auth/complete-profile
            ├── ProductPage.jsx                 # /products
            ├── AdminDashboardPage.jsx          # /admin
            └── DeliveryPartnerPage.jsx         # /delivery
```

## Authentication & RBAC

- **Roles:** `user` (default on signup), `admin`, `delivery`
- **Signup (`POST /api/v1/auth/signup`):** requires `full_name`, `email`, `phone`, and `password`. Always assigns `role: "user"` (ignores any client-sent role).
- **Login (`POST /api/v1/auth/login`):** requires **only** `email` and `password`. The backend verifies the Argon2id hash, fetches the authoritative `role` from PostgreSQL, returns a JWT, and the frontend redirects automatically (`user` → `/`, `admin` → `/admin`, `delivery` → `/delivery`).
- **Google OAuth 2.0 (`GET /api/v1/auth/oauth/google`):** uses Authorization Code + **PKCE (S256)** with single-use server-side CSRF `state` stored in `oauth_states`.
  - Existing accounts with the same verified email are linked while preserving their database role.
  - New Google accounts default to `role: "user"` and are redirected to `/auth/complete-profile` with a short-lived scoped `oauth_onboarding` token until they submit a phone number (`POST /api/v1/auth/oauth/complete-profile`).
  - `require_auth` rejects `oauth_onboarding` tokens and incomplete profiles (`403 Forbidden`).
- **Authorization Middleware:** `require_auth` fetches the user's fresh `role` and `is_active` status from PostgreSQL on every protected request; `require_roles` guards role-specific route groups (`/api/v1/admin/*`, `/api/v1/delivery/*`).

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

# Optional: enables Google OAuth 2.0
GOOGLE_CLIENT_ID=<your-google-client-id>.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=<your-google-client-secret>
GOOGLE_REDIRECT_URI=http://127.0.0.1:8080/api/v1/auth/oauth/google/callback
OAUTH_FRONTEND_URL=http://localhost:5173
```

### 2. Google OAuth Console Setup (Optional)

1. In [Google Cloud Console](https://console.cloud.google.com/), configure the **OAuth consent screen** (`External`) with scopes `openid`, `email`, and `profile`. Add test users while in Testing mode.
2. Create an **OAuth client ID** of type **Web application**:
   - **Authorized JavaScript origins:** `http://localhost:5173` (and `https://diymattress.in` in production)
   - **Authorized redirect URIs:** `http://127.0.0.1:8080/api/v1/auth/oauth/google/callback` (and your HTTPS API callback URL in production)
3. Copy the Client ID and Client Secret into `Backend/.env`.

### 3. Run the Backend

```bash
cd Backend
cargo run
```

*(On Windows if multiple toolchains are installed: `cargo +stable-x86_64-pc-windows-msvc run`.)*

On startup, the backend connects to PostgreSQL, runs pending migrations from `Backend/migrations/`, and serves the API at `http://127.0.0.1:8080`.

### 4. Run the Frontend

```bash
cd Frontend
npm install
npm run dev
```

*(If PowerShell blocks `npm.ps1` on Windows, use `npm.cmd install` and `npm.cmd run dev`.)*

Open `http://localhost:5173`. Vite proxies `/api` and `/health` requests to `http://localhost:8080`.

## API Overview

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Liveness check |
| `GET` | `/health/db` | Public | Live PostgreSQL check + latency |
| `POST` | `/api/v1/auth/signup` | Public | Create local account (default role: `user`) |
| `POST` | `/api/v1/auth/login` | Public | Email + password login; returns JWT + DB role |
| `GET` | `/api/v1/auth/oauth/google` | Public | Start Google OAuth 2.0 + PKCE login |
| `GET` | `/api/v1/auth/oauth/google/callback` | Public | Handle Google callback & redirect to frontend |
| `POST` | `/api/v1/auth/oauth/complete-profile` | Onboarding JWT | Save phone number & issue full-access JWT |
| `GET` | `/api/v1/auth/me` | Authenticated | Current user + fresh DB role |
| `GET` | `/api/v1/admin/me` | `admin` | RBAC-protected admin check |
| `GET` | `/api/v1/delivery/me` | `delivery`, `admin` | RBAC-protected delivery partner check |
| `GET` | `/api/v1/mattresses` | Public | List active mattresses |
| `GET` | `/api/v1/mattresses/{slug}` | Public | Mattress details + sizes |
| `GET` | `/api/v1/customizer/options` | Public | List 3D layer options (`?layer_type=...`) |
| `POST` | `/api/v1/customizer/configs` | Public | Save a 3D custom mattress build (server-side pricing) |
| `GET` | `/api/v1/customizer/configs/{id}` | Public | Fetch a saved 3D build by UUID |

## Notes

- See [Backend/README.md](Backend/README.md) for backend-specific details.
- Never commit `.env` files, database URIs, `JWT_SECRET`, or OAuth secrets. `.gitignore` excludes them by default.
