# DIY Mattress Admin Database Schema

All new migrations live in `Backend/migrations/` (`20261226000002`–`20261226000005`). Existing migrations were left untouched.

All tables use UUID primary keys, `TIMESTAMPTZ` timestamps, integer minor units (**paise**) for currency, foreign key constraints, and `ENABLE ROW LEVEL SECURITY` (matching Supabase security conventions; authorization is explicitly enforced in the Rust API layer).

---

## Migration Overview

| Migration | Tables Added |
| --- | --- |
| `20261226000002_create_products.sql` | `products`, `product_images` |
| `20261226000003_create_foam_materials.sql` | `foam_materials`, `foam_thickness_options`, `foam_density_ranges`, `foam_density_prices`, `foam_thickness_prices`, `foam_images` |
| `20261226000004_create_fabrics.sql` | `fabrics`, `fabric_images`, `fabric_colors` |
| `20261226000005_create_orders_and_delivery.sql` | `orders`, `order_items`, `order_status_history`, `payments`, `delivery_assignments`, `delivery_attempts` |

---

## Entity Relationships

```mermaid
erDiagram
    products ||--o{ product_images : has
    products ||--o{ order_items : "referenced by (SET NULL)"
    foam_materials ||--o{ foam_thickness_options : offers
    foam_materials ||--o{ foam_density_ranges : prices_by_range
    foam_materials ||--o{ foam_density_prices : prices_by_density
    foam_materials ||--o{ foam_thickness_prices : prices_by_thickness
    foam_materials ||--o{ foam_images : has
    fabrics ||--o{ fabric_images : has
    fabrics ||--o{ fabric_colors : offers
    users ||--o{ orders : places
    users ||--o{ delivery_assignments : "assigned as partner"
    orders ||--o{ order_items : contains
    orders ||--o{ order_status_history : tracks
    orders ||--o{ payments : records
    orders ||--o{ delivery_assignments : assigns
    orders ||--o{ delivery_attempts : logs
```

---

## Normalized Foam Pricing Model

Instead of packing all pricing rules into a single JSONB blob, `foam_materials.pricing_strategy` selects one of three normalized child tables:

1. **`density_range`** → `foam_density_ranges` (`range_name`, `min_density`, `max_density`, `price_per_mm_minor`, `display_order`). Application validates non-overlapping `[min_density, max_density)` intervals; DB enforces `0 <= min_density < max_density` and `price_per_mm_minor >= 0`.
2. **`per_density`** → `foam_density_prices` (`density`, `price_per_mm_minor`), unique per `(foam_id, density)`.
3. **`fixed_thickness`** → `foam_thickness_prices` (`thickness_mm`, `fixed_price_minor`), unique per `(foam_id, thickness_mm)`.

`foam_thickness_options` stores available thickness values independently of pricing strategy.

---

## Key Constraints & Partial Unique Indexes

- **Single primary image per entity**:
  - `idx_product_images_one_primary` on `product_images(product_id) WHERE is_primary = TRUE`
  - `idx_foam_images_one_primary` on `foam_images(foam_id) WHERE is_primary = TRUE`
  - `idx_fabric_images_one_primary` on `fabric_images(fabric_id) WHERE is_primary = TRUE`
- **Price integrity**:
  - `products`: `discounted_price_minor IS NULL OR (discounted_price_minor >= 0 AND discounted_price_minor <= actual_price_minor)`
  - `orders`: `total_minor = subtotal_minor - discount_minor`
- **Hex color format**:
  - `fabric_colors.hex_color ~ '^#[0-9A-Fa-f]{6}$'`
- **Single active delivery assignment per order**:
  - `idx_delivery_assignments_one_active` on `delivery_assignments(order_id) WHERE assignment_status = 'active'`
- **Soft deletion & historical preservation**:
  - `products`, `foam_materials`, `fabrics` use `is_deleted` + `is_active`.
  - `order_items.product_id` uses `ON DELETE SET NULL` and stores immutable snapshots (`product_name_snapshot`, `unit_price_minor`, `discount_minor`, `final_amount_minor`, `configuration_snapshot`).
  - `orders.delivery_address_snapshot` stores an immutable JSONB snapshot of the shipping address at order time.
- **Unique delivery attempt numbering**:
  - `UNIQUE (order_id, attempt_number)` on `delivery_attempts`.
