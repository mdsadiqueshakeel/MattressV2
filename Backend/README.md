# DIY Mattress Backend (Rust + Axum + SQLx + PostgreSQL)

Lightweight, async Rust API backend for the DIY Mattress e-commerce platform and 3D mattress customizer.

## Stack

- **Web framework:** `axum` 0.8 + `tokio`
- **Database:** PostgreSQL (via `sqlx` 0.8, async pooling, `rustls` TLS)
- **Auth & RBAC:** Argon2id password hashing (`argon2`), JWT Bearer tokens (`jsonwebtoken`), database-backed roles (`user`, `admin`, `delivery`)
- **Middleware:** `tower-http` (CORS, request tracing, gzip compression) + JWT/RBAC route guards
- **Config & Logging:** `dotenvy`, `tracing`, `tracing-subscriber`

## Structure

```text
Backend/
├── Cargo.toml
├── .env                                    # Local secrets (gitignored)
├── .env.example                            # Env var template
├── migrations/
│   ├── 20261225000001_init_schema.sql      # Core catalog & 3D customizer tables
│   ├── 20261225000002_create_users.sql     # Users table with RBAC roles & RLS
│   └── 20261225000003_add_oauth_support.sql # Google OAuth columns & oauth_states table
└── src/
    ├── main.rs                             # Boot, DB connect, migrations, graceful shutdown
    ├── config.rs                           # Typed env config (DB_URI, JWT_SECRET, CORS, etc.)
    ├── db.rs                               # PgPool initialization & migration runner
    ├── error.rs                            # Unified JSON error responses
    ├── state.rs                            # Shared AppState (PgPool + AppConfig)
    ├── models/
    │   ├── user.rs                         # UserRole, AuthUser, signup/login/response DTOs
    │   ├── mattress.rs                     # Mattress & MattressSize models
    │   └── customizer.rs                   # 3D layer options & saved configs
    ├── utils/
    │   ├── password.rs                     # Argon2id hash & verify (spawn_blocking)
    │   ├── jwt.rs                          # HS256 JWT issue & verify (access & onboarding tokens)
    │   └── validation.rs                   # Shared email, phone, name, password validation
    ├── middleware/
    │   └── auth.rs                         # require_auth & require_roles RBAC guards
    ├── controllers/
    │   ├── auth.rs                         # signup, login, me
    │   ├── oauth.rs                        # Google OAuth 2.0 + PKCE & profile completion
    │   ├── mattresses.rs                   # Catalog controllers
    │   └── customizer.rs                   # 3D customizer controllers
    └── routes/
        ├── mod.rs                          # Router & middleware wiring
        ├── health.rs                       # /health and /health/db probes
        ├── auth.rs                         # /api/v1/auth/*
        ├── mattresses.rs                   # /api/v1/mattresses/*
        ├── customizer.rs                   # /api/v1/customizer/*
        ├── admin.rs                        # /api/v1/admin/* (admin only)
        └── delivery.rs                     # /api/v1/delivery/* (delivery + admin)
```

## Required Environment Variables

Add `JWT_SECRET` (at least 32 characters) to your `Backend/.env` alongside `DB_URI` and `PROD_FRONTEND_URL`. You can generate one in PowerShell:

```powershell
[Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
```

See `.env.example` for all supported variables, including optional Google OAuth settings (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `OAUTH_FRONTEND_URL`).

## Running Locally

From `Backend/` (where `.env` lives):

```powershell
cd Backend
cargo run
```

## API Endpoints

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Liveness check |
| `GET` | `/health/db` | Public | PostgreSQL connectivity check + latency |
| `POST` | `/api/v1/auth/signup` | Public | Register with `full_name`, `email`, `phone`, `password` (role always defaults to `user`) |
| `POST` | `/api/v1/auth/login` | Public | Login with `email` and `password`; fetches role (`user`/`admin`/`delivery`) from DB and returns JWT + user |
| `GET` | `/api/v1/auth/oauth/google` | Public | Starts Google OAuth 2.0 Authorization Code + PKCE flow |
| `GET` | `/api/v1/auth/oauth/google/callback` | Public | Handles Google callback, links/creates account (default `user`), redirects to frontend |
| `POST` | `/api/v1/auth/oauth/complete-profile` | Onboarding JWT | Saves phone number for new Google OAuth accounts and issues full-access JWT |
| `GET` | `/api/v1/auth/me` | Authenticated | Return current user + fresh DB role |
| `GET` | `/api/v1/admin/me` | `admin` | RBAC-protected admin check |
| `GET` | `/api/v1/delivery/me` | `delivery`, `admin` | RBAC-protected delivery partner check |
| `GET` | `/api/v1/mattresses` | Public | List active mattresses |
| `GET` | `/api/v1/mattresses/{slug}` | Public | Get mattress details + available sizes |
| `GET` | `/api/v1/customizer/options` | Public | List 3D layer options (`?layer_type=...`) |
| `POST` | `/api/v1/customizer/configs` | Public | Validate & save a 3D custom mattress build |
| `GET` | `/api/v1/customizer/configs/{id}` | Public | Retrieve a saved 3D configuration by UUID |
