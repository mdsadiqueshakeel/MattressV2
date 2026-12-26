# DIY Mattress Admin Backend — Automated Test Report

**Date:** 2026-12-26  
**Toolchain:** `rustc 1.101.0` (`x86_64-pc-windows-msvc`), `cargo 1.101.0`

## Summary

| Suite | Executed | Passed | Failed | Skipped (No Test DB) |
| --- | --- | --- | --- | --- |
| `tests/media_tests.rs` | 8 | 8 | 0 | 0 |
| `tests/validation_and_rbac_tests.rs` | 5 | 5 | 0 | 0 |
| `tests/admin_integration_tests.rs` (PostgreSQL E2E) | 0 (skipped internally) | 0 | 0 | 1 |
| `cargo clippy --all-targets -- -D warnings` | Pass | — | 0 | — |
| `cargo fmt --check` | Pass | — | 0 | — |

> **Honest Test Accounting:** `admin_integration_tests.rs` compiles cleanly and prints `SKIPPED: set TEST_DB_URI to run PostgreSQL integration tests` when `TEST_DB_URI` is unset (Cargo counts an early-returning test function as `ok`, so it is explicitly reported as **Skipped** above rather than Passed). No destructive tests were run against the development/production `DB_URI`.

---

## Commands Executed

1. `cargo check --all-targets` — exited `0` (2m 28s; downloaded and compiled `image 0.25.10`, `webp 0.3.1`, `libwebp-sys 0.9.6`, `multer 3.1.0`, `tower-http 0.6.11` with `fs`, `sqlx 0.8.6`).
2. `cargo test -- --nocapture` (initial run) — 7 passed, 1 failed (`rejects_empty_corrupt_and_unsupported_inputs`).
3. Fixed GIF fixture in `tests/media_tests.rs` (embedded minimal valid GIF89a header bytes).
4. `cargo test -- --nocapture` (re-run) — `media_tests`: **8 passed, 0 failed**; `validation_and_rbac_tests`: **5 passed, 0 failed**; `admin_integration_tests`: **skipped (no `TEST_DB_URI`)**.
5. `cargo clippy --all-targets -- -D warnings` (initial run) — 0 errors/warnings in `src/`, 5 style lints in test files.
6. Fixed all 5 Clippy lints in `tests/media_tests.rs` and `tests/admin_integration_tests.rs`.
7. `cargo clippy --all-targets -- -D warnings` — exited `0` (1.69s, **0 warnings, 0 errors**).
8. `cargo test --test media_tests --test validation_and_rbac_tests -- --nocapture` — **13 passed, 0 failed**.
9. `cargo fmt; cargo fmt --check` — exited `0`.

---

## Detailed Test Results

### `tests/media_tests.rs` (8/8 Passed)
- `jpeg_converts_to_valid_webp_under_10mb` — `ok`
- `png_with_alpha_converts_to_valid_webp` — `ok`
- `webp_is_reoptimized_and_valid` — `ok`
- `large_image_is_resized_preserving_aspect_ratio` — `ok`
- `rejects_empty_corrupt_and_unsupported_inputs` — `ok` (tests empty bytes, fake `.jpg` text, genuine `GIF89a` magic header)
- `rejects_inputs_exceeding_max_upload_limit` — `ok` (`413 Payload Too Large`)
- `rejects_decompression_bomb_dimensions` — `ok` (`422 Unprocessable Entity`)
- `local_storage_generates_unique_files_blocks_traversal_and_cleans_up` — `ok` (unique UUID filenames, `../` and `sub/` rejected, no leftover `.tmp-*` files, WebP signature verified on disk, delete cleans up file)

### `tests/validation_and_rbac_tests.rs` (5/5 Passed)
- `order_status_state_machine_enforces_valid_transitions` — `ok`
- `density_range_overlap_and_negative_validation` — `ok`
- `slug_hex_color_and_pagination_helpers` — `ok`
- `router_returns_401_for_unauthenticated_admin_and_delivery_routes` — `ok` (checks `/admin/dashboard`, `/admin/products` GET/POST, `/admin/foam`, `/admin/fabrics`, `/admin/delivery-partners`, `/admin/orders`, `/delivery/orders`, `/orders/{id}/tracking`, scoped `oauth_onboarding` token → `403`, `/health` → `200`)
- `static_media_serves_files_and_blocks_traversal` — `ok` (`/media/products/sample.webp` → `200`, `/media/../secret-*.txt` blocked)

### `tests/admin_integration_tests.rs` (Skipped — External Test DB Required)
- **Why skipped:** Neither local `psql`/`docker` nor a `TEST_DB_URI` environment variable is available in this environment. Only `DB_URI` exists in `Backend/.env`, and per safety policy, destructive integration tests must never run against a dev/production database.
- **What it covers when executed against a dedicated `TEST_DB_URI`:** RBAC (admin vs user vs delivery vs inactive vs signup escalation), Products CRUD + 4-image cap + WebP magic-byte check, Foam CRUD + overlapping density range rejection + image upload, Fabric CRUD + color variants + independent texture upload, Delivery partner creation + hidden `password_hash`, Order lifecycle (`ordered` → `confirmed` → `processing` → `ready_for_dispatch` → assign → partner isolation → `out_for_delivery` → attempt → customer tracking → `delivered`), Cash collection safety (over-collection, partial, completion, duplicate `409`), Dashboard SQL aggregation, and full cleanup.

## Issues Discovered & Fixed During Testing

1. **GIF fixture in `tests/media_tests.rs`** — `image` crate intentionally omits the `gif` feature, so the test helper failed to encode a synthetic GIF. Replaced with raw `GIF89a` bytes, directly testing magic-byte rejection of unsupported GIF uploads.
2. **Clippy lints in test files** — Resolved 2 `field_reassign_with_default` lints in `tests/media_tests.rs`, 2 `useless_borrows_in_formatting` lints, and 1 `needless_borrows_for_generic_args` lint in `tests/admin_integration_tests.rs`.
3. **Formatting** — Ran `cargo fmt` across the crate so `cargo fmt --check` passes cleanly.

## How to Run the Skipped PostgreSQL E2E Suite

Provision a dedicated empty PostgreSQL database (never your dev/prod database), then run:

```powershell
cd E:\MattressV2\Backend
$env:TEST_DB_URI = "postgresql://USER:PASSWORD@HOST:5432/mattress_test"
cargo test --test admin_integration_tests -- --nocapture
```
