# DIY Mattress Admin & Delivery API Documentation

All error responses follow the unified JSON format:

```json
{
  "error": "Human-readable error message",
  "code": "ERROR_CODE"
}
```

Standard error codes: `BAD_REQUEST` (400), `UNAUTHORIZED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `PAYLOAD_TOO_LARGE` (413), `UNSUPPORTED_MEDIA_TYPE` (415), `UNPROCESSABLE_ENTITY` (422), `DATABASE_ERROR` (500), `INTERNAL_ERROR` (500), `SERVICE_UNAVAILABLE` (503).

All monetary values are integer minor units (**paise** for `INR`, where `₹1.00 = 100`).

---

## Pagination Format

List endpoints accept `?page=1&per_page=20` (`page >= 1`, `per_page` clamped to `1..=100`) and return:

```json
{
  "items": [],
  "page": 1,
  "per_page": 20,
  "total": 42,
  "total_pages": 3
}
```

---

## Authentication & RBAC

Pass `Authorization: Bearer <access_token>` on all protected routes.

| Route Prefix | Allowed Roles | Guard |
| --- | --- | --- |
| `/api/v1/admin/*` | `admin` | `require_auth` → `require_roles(&[Admin])` |
| `/api/v1/delivery/*` | `delivery`, `admin` | `require_auth` → `require_roles(&[Delivery, Admin])` |
| `/api/v1/orders/{id}/tracking` | Order owner (`user`), `admin`, or actively assigned `delivery` partner | `require_auth` + handler ownership check |

Scoped `oauth_onboarding` JWTs and deactivated accounts (`is_active = FALSE`) are rejected on all protected routes.

---

## 1. Admin Dashboard

### `GET /api/v1/admin/dashboard`
Auth: `admin`

Pure SQL aggregation across catalog, orders, and payments.

- **Accounting rules**:
  - `total_orders`: count of all orders.
  - `total_products`, `total_foam_materials`, `total_fabrics`: count of rows where `is_deleted = FALSE`.
  - `total_amount_collected`: sum of `payments.amount_minor` (`status = 'completed'`) excluding `cancelled` and `refunded` orders.
  - `total_amount_pending`: sum of `GREATEST(total_minor - completed_paid, 0)` excluding `cancelled`, `completed`, and `refunded` orders.

Response `200`:
```json
{
  "total_orders": 12,
  "total_products": 8,
  "total_foam_materials": 5,
  "total_fabrics": 4,
  "total_amount_collected": 1200000,
  "total_amount_pending": 500000,
  "currency": "INR",
  "accounting_note": "Cancelled and refunded orders are excluded from total_amount_collected and total_amount_pending.",
  "recent_orders": [
    {
      "id": "uuid",
      "order_number": "ORD-...",
      "customer_name": "Jane Doe",
      "date": "2026-12-26T06:00:00Z",
      "total_amount_minor": 1200000,
      "currency": "INR",
      "payment_status": "completed",
      "delivery_status": "delivered"
    }
  ]
}
```

---

## 2. Products Management (`/api/v1/admin/products`)

All routes require `admin`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/v1/admin/products` | Paginated list. Query params: `page`, `per_page`, `search` (name/slug), `category`, `is_active`, `include_deleted` |
| `POST` | `/api/v1/admin/products` | Create product (`201`) |
| `GET` | `/api/v1/admin/products/{id}` | Product details + images |
| `PATCH` | `/api/v1/admin/products/{id}` | Partial update (use `clear_discount: true` to unset discount) |
| `DELETE` | `/api/v1/admin/products/{id}` | Soft-delete (`is_deleted = TRUE, is_active = FALSE`) |
| `POST` | `/api/v1/admin/products/{id}/images` | Multipart upload (`image` or `file`). Max 4 images. Query params: `is_primary`, `display_order`, `replace_image_id` |
| `PATCH` | `/api/v1/admin/products/{id}/images/{image_id}` | Update `is_primary` and/or `display_order` |
| `DELETE` | `/api/v1/admin/products/{id}/images/{image_id}` | Delete image (auto-promotes next image if deleted was primary) |

Create body:
```json
{
  "name": "Cloud Ortho Pro",
  "slug": "cloud-ortho-pro",
  "category": "ortho",
  "short_description": "Balanced spine support",
  "description": "Multi-layer orthopedic mattress...",
  "actual_price_minor": 1500000,
  "discounted_price_minor": 1200000,
  "currency": "INR",
  "specifications": { "warranty_years": 10 },
  "is_active": true,
  "stock_quantity": 25
}
```

Rules: `discounted_price_minor <= actual_price_minor`; selling price returned as `selling_price_minor = COALESCE(discounted_price_minor, actual_price_minor)`.

---

## 3. Foam Management (`/api/v1/admin/foam`)

All routes require `admin`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/v1/admin/foam` | Paginated list. Query params: `page`, `per_page`, `search`, `category`, `pricing_strategy`, `is_active`, `include_deleted` |
| `POST` | `/api/v1/admin/foam` | Create foam material + thickness options + normalized pricing rows (`201`) |
| `GET` | `/api/v1/admin/foam/{id}` | Full foam detail (options, pricing tables, images) |
| `PATCH` | `/api/v1/admin/foam/{id}` | Transactional update (supplying `available_thickness_mm`, `density_ranges`, `density_prices`, or `thickness_prices` replaces that child set) |
| `DELETE` | `/api/v1/admin/foam/{id}` | Soft-delete |
| `POST` | `/api/v1/admin/foam/{id}/images` | Multipart upload (`image`, `texture`, or `file`). Max 4 total including primary texture. Query params: `is_primary`, `display_order`, `replace_image_id` |
| `DELETE` | `/api/v1/admin/foam/{id}/images/{image_id}` | Delete image (syncs `texture_image_url`) |

Pricing strategies: `density_range`, `per_density`, `fixed_thickness`.

Create body example:
```json
{
  "name": "High Resilience Rebond",
  "category": "REBOND",
  "description": "High-density support layer",
  "base_sheet_length_ft": 6,
  "base_sheet_width_ft": 3,
  "pricing_strategy": "density_range",
  "available_thickness_mm": [25, 50, 75, 100],
  "density_ranges": [
    { "range_name": "Soft", "min_density": 60, "max_density": 80, "price_per_mm_minor": 100 },
    { "range_name": "Medium", "min_density": 80, "max_density": 100, "price_per_mm_minor": 150 },
    { "range_name": "Firm", "min_density": 100, "max_density": 120, "price_per_mm_minor": 190 }
  ],
  "is_active": true
}
```

Rules: No negative values; overlapping density ranges `[min, max)` are rejected (adjacent ranges like `60–80` and `80–100` are valid).

---

## 4. Fabric Management (`/api/v1/admin/fabrics`)

All routes require `admin`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/v1/admin/fabrics` | Paginated list. Query params: `page`, `per_page`, `search`, `is_active`, `include_deleted` |
| `POST` | `/api/v1/admin/fabrics` | Create fabric (`201`) |
| `GET` | `/api/v1/admin/fabrics/{id}` | Fabric details + general images + color variants |
| `PATCH` | `/api/v1/admin/fabrics/{id}` | Update fabric fields |
| `DELETE` | `/api/v1/admin/fabrics/{id}` | Soft-delete |
| `POST` | `/api/v1/admin/fabrics/{id}/images` | Upload general image (`image` or `file`). Max 4 (separate from color textures). Query params: `is_primary`, `display_order`, `replace_image_id` |
| `DELETE` | `/api/v1/admin/fabrics/{id}/images/{image_id}` | Delete general image |
| `POST` | `/api/v1/admin/fabrics/{id}/colors` | Add color variant (`color_name`, `hex_color` `#RRGGBB`, optional `display_order`) (`201`) |
| `PATCH` | `/api/v1/admin/fabrics/{id}/colors/{color_id}` | Update color variant |
| `DELETE` | `/api/v1/admin/fabrics/{id}/colors/{color_id}` | Delete color variant + its texture file |
| `POST` | `/api/v1/admin/fabrics/{id}/colors/{color_id}/texture` | Upload/replace independent color texture (`texture`, `image`, or `file`) |

---

## 5. Delivery Partner Management (`/api/v1/admin/delivery-partners`)

Uses existing `users` table (`role = 'delivery'`) and Argon2id hashing. Never returns `password_hash`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/v1/admin/delivery-partners` | Paginated list. Query params: `page`, `per_page`, `search` (name/email/phone), `is_active` |
| `POST` | `/api/v1/admin/delivery-partners` | Create delivery partner (`full_name`, `email`, `phone`, `password`) (`201`) |
| `GET` | `/api/v1/admin/delivery-partners/{id}` | Partner profile + active `assigned_orders` |
| `PATCH` | `/api/v1/admin/delivery-partners/{id}` | Update `full_name`, `email`, `phone` |
| `PATCH` | `/api/v1/admin/delivery-partners/{id}/status` | `{ "is_active": true/false }` |
| `POST` | `/api/v1/admin/delivery-partners/{id}/reset-password` | `{ "new_password": "..." }` |
| `POST` | `/api/v1/admin/delivery-partners/{id}/avatar` | Multipart profile image upload (`image`, `avatar`, or `file`) → saved in `users.avatar_url` |

---

## 6. Orders Management (`/api/v1/admin/orders`)

All routes require `admin`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/v1/admin/orders` | Paginated list. Filters: `search` (`order_number`), `payment_status`, `delivery_status`, `payment_method`, `from_date`, `to_date` (`YYYY-MM-DD` or RFC3339) |
| `GET` | `/api/v1/admin/orders/{id}` | Full order detail (`items`, `payments`, `total_collected_minor`, `outstanding_minor`, `current_assignment`, `assignment_history`, `status_history`, `delivery_attempts`) |
| `PATCH` | `/api/v1/admin/orders/{id}/status` | `{ "status": "...", "note": "..." }` — validates state machine transitions |
| `POST` | `/api/v1/admin/orders/{id}/assign-delivery` | `{ "delivery_partner_id": "uuid", "note": "..." }` — marks previous active assignment `reassigned` |
| `POST` | `/api/v1/admin/orders/{id}/collect-cash` | `{ "amount_minor": 500000, "note": "..." }` — cash orders only; rejects over-collection & duplicates |
| `GET` | `/api/v1/admin/orders/{id}/history` | Order status transition history |

Valid admin status transitions:
- `ordered` → `confirmed`, `cancelled`
- `confirmed` → `processing`, `ready_for_dispatch`, `cancelled`
- `processing` → `ready_for_dispatch`, `cancelled`
- `ready_for_dispatch` → `out_for_delivery`, `cancelled`
- `out_for_delivery` → `delivered`, `failed_delivery`
- `failed_delivery` → `ready_for_dispatch`, `out_for_delivery`, `cancelled`

---

## 7. Delivery Partner Portal (`/api/v1/delivery`)

All routes require `delivery` or `admin`. Delivery partners are strictly scoped to orders where they have an `active` assignment.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/v1/delivery/me` | RBAC check |
| `GET` | `/api/v1/delivery/orders` | Assigned orders (admins see all active assignments) |
| `GET` | `/api/v1/delivery/orders/{id}` | Assigned order detail |
| `PATCH` | `/api/v1/delivery/orders/{id}/status` | Allowed subset only: `ready_for_dispatch → out_for_delivery`, `out_for_delivery → delivered|failed_delivery`, `failed_delivery → out_for_delivery` |
| `POST` | `/api/v1/delivery/orders/{id}/delivery-attempt` | `{ "status": "attempted|delivered|failed|customer_unavailable|rescheduled", "note": "..." }` |
| `POST` | `/api/v1/delivery/orders/{id}/collect-cash` | Record cash collection on assigned cash order |

---

## 8. Customer Order Tracking

### `GET /api/v1/orders/{id}/tracking`
Auth: owning customer (`user`), `admin`, or actively assigned `delivery` partner.

Returns `order_id`, `order_number`, `delivery_status`, `payment_status`, `payment_method`, `total_minor`, `currency`, `assigned_delivery_partner` (safe public fields only: `id`, `full_name`, `phone`, `avatar_url`), `status_history`, and `updated_at`.

---

## Frontend Integration Readiness

- **Ready immediately**: Dashboard, Products CRUD + images, Foam CRUD + pricing + images, Fabrics CRUD + colors + textures + images, Delivery Partner CRUD + avatar, Order Management, Delivery Portal, Customer Tracking.
- **Depends on future Checkout/Payment work**: Customer-facing order creation (`POST /api/v1/orders`), online payment gateway webhooks/reconciliation, and storefront public catalog reads for the new `products`/`foam_materials`/`fabrics` tables.
