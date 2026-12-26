# DIY Mattress — Seed Data Documentation

Realistic initial inventory dataset for the DIY Mattress Admin Panel and storefront, seeded via the idempotent Rust CLI binary [seed_inventory.rs](src/bin/seed_inventory.rs).

> **Note:** All prices are realistic initial **demo/catalog INR values** (stored in integer paise), not verified supplier quotations.

---

## Summary & Image Policy

| Entity | Seeded Count | Images Seeded |
| --- | ---: | ---: |
| `products` | 10 | 0 (`product_images` empty) |
| `foam_materials` | 10 | 0 (`foam_images` empty, `texture_image_url = NULL`) |
| `foam_thickness_options` | 44 | — |
| `foam_density_ranges` | 13 | — |
| `foam_density_prices` | 10 | — |
| `foam_thickness_prices` | 13 | — |
| `fabrics` | 10 | 0 (`fabric_images` empty) |
| `fabric_colors` | 40 (4 per fabric) | 0 (`texture_image_url = NULL`) |

- **No images seeded:** No placeholder URLs, no dummy paths, no generated images, and no uploads were created. Both `AdminProductsPage`, `AdminFoamPage`, and `AdminFabricPage` already render clean icon/swatch placeholders when images are absent.
- **Database environment used:** The configured development PostgreSQL database from `Backend/.env` (`DB_URI`).

---

## 1. Products (10 Records)

| # | Name | Category | MRP (₹) | Selling (₹) | Stock |
| ---: | --- | --- | ---: | ---: | ---: |
| 1 | Dual Comfort Reversible Mattress | Mattress | ₹14,999 | ₹11,499 | 42 |
| 2 | CloudEase Memory Foam Mattress | Memory Foam Mattress | ₹21,999 | ₹16,999 | 30 |
| 3 | Premium Orthopedic Memory Foam Mattress | Orthopedic Mattress | ₹24,999 | ₹18,999 | 28 |
| 4 | Organic Pincore Latex Mattress | Latex Mattress | ₹32,999 | ₹26,499 | 18 |
| 5 | Natural Rubberized Coir Mattress | Coir Mattress | ₹13,999 | ₹10,999 | 35 |
| 6 | Plush Microfiber Cloud Pillow | Pillow | ₹1,199 | ₹799 | 120 |
| 7 | Contoured Orthopedic Memory Foam Pillow | Memory Foam Pillow | ₹2,499 | ₹1,699 | 85 |
| 8 | Traditional Hand-Tufted Cotton Gadda | Gadda / Floor Mattress | ₹3,999 | ₹2,999 | 50 |
| 9 | PureCare Breathable Baby Mattress | Baby Mattress | ₹4,999 | ₹3,899 | 40 |
| 10 | Reversible Memory Foam Mattress Topper | Mattress Topper | ₹6,999 | ₹5,299 | 45 |

Deterministic UUID range: `11000000-0000-4000-8000-000000000001` .. `...000010`.

Each product includes rich JSONB `specifications` (type, length/width/height in inches, Indian sizes `Single`/`Double`/`Queen`/`King` where applicable, foam type, density, firmness, material, sleeping position, recommended usage, warranty).

---

## 2. Foam Materials (10 Records, Base Sheet 6 × 3 ft)

| # | Name | Category Code | Pricing Strategy | Thicknesses (mm) |
| ---: | --- | --- | --- | --- |
| 1 | Regular PU Foam | `PU-REG` | `per_density` (18, 23, 28, 32) | 25, 38, 50, 75, 100 |
| 2 | High Density PU Foam | `PU-HD` | `density_range` (Medium 28–32, Firm 32–40, Extra Firm 40–50) | 50, 75, 100, 125, 150 |
| 3 | Rebonded Foam | `REBOND` | `density_range` (Soft 60–80, Medium 80–100, Firm 100–120, High Density 120–140) | 50, 75, 100, 125 |
| 4 | Memory Foam | `MEMORY` | `per_density` (40, 50, 60) | 25, 38, 50, 75 |
| 5 | HR Foam (High Resilience) | `HR` | `density_range` (Soft 32–38, Medium 38–45, Firm 45–55) | 25, 50, 75, 100, 125 |
| 6 | Soft PU Foam | `PU-SOFT` | `fixed_thickness` (25–100 mm) | 25, 50, 75, 100 |
| 7 | Medium Density Foam | `PU-MED` | `fixed_thickness` (25–125 mm) | 25, 50, 75, 100, 125 |
| 8 | Hard Density Foam | `PU-HARD` | `fixed_thickness` (25–100 mm) | 25, 50, 75, 100 |
| 9 | Latex Foam | `LATEX` | `density_range` (Plush 60–70, Medium 70–80, Firm 80–95) | 25, 50, 75, 100 |
| 10 | Super Soft Foam | `SS` | `per_density` (20, 25, 30) | 15, 25, 38, 50 |

Deterministic UUID range: `22000000-0000-4000-8000-000000000001` .. `...000010`.

---

## 3. Fabrics (10 Records, 40 Color Variants)

| # | Name | Brand | ₹ / Meter | Roll Width (ft) | Colors (4 each, valid HEX, `texture_image_url = NULL`) |
| ---: | --- | --- | ---: | ---: | --- |
| 1 | Knitted Mattress Fabric | LoomCraft India | ₹320 | 6.5 | Pure White `#F7F7F5`, Warm Cream `#F0E6D2`, Heather Grey `#9E9E9E`, Slate Navy `#2C3E50` |
| 2 | Quilted Mattress Fabric | SleepWeave | ₹480 | 7.0 | Ivory White `#FAF5E8`, Sand Beige `#D6C4A8`, Dove Grey `#B5B5B2`, Charcoal `#3A3A3A` |
| 3 | Jacquard Fabric | RoyalTick | ₹360 | 6.5 | Maroon `#800020`, Royal Blue `#1E3A8A`, Coffee Brown `#6F4E37`, Pearl Beige `#E5D8C5` |
| 4 | Knitted Polyester Fabric | FiberTex | ₹240 | 6.0 | Frost White `#F2F4F7`, Light Blue `#A8C7E0`, Ash Grey `#8E9499`, Steel Black `#232527` |
| 5 | Cotton Mattress Fabric | Kapas Home | ₹410 | 5.5 | Natural Ecru `#EFE8D8`, Sky Blue `#9BC4E2`, Sage Mist `#B5C2B2`, Terracotta `#B85D35` |
| 6 | Terry Fabric | SoftGuard | ₹350 | 6.5 | Milk White `#FCFCFA`, Powder Blue `#B6D0E2`, Pebble Grey `#9C9A96`, Dusty Blush `#D8B4A6` |
| 7 | Suede Fabric | ModaFurn | ₹540 | 5.0 | Camel Tan `#B88E65`, Espresso Brown `#4E3629`, Dark Grey `#4F5256`, Navy Blue `#1B2A4A` |
| 8 | Velvet Fabric | Velour Luxe | ₹680 | 4.8 | Wine Maroon `#6E1D2A`, Forest Green `#214234`, Midnight Black `#18181A`, Warm Taupe `#8B7D72` |
| 9 | Breathable 3D Mesh Fabric | AirCore Tech | ₹450 | 5.5 | Cloud Grey `#CFD3D6`, Graphite `#505458`, Cobalt `#2952A3`, Obsidian `#1E2022` |
| 10 | Premium Stretchable Fabric | AuraKnit | ₹620 | 7.2 | Snow White `#FAFAFA`, Oat Beige `#DDD2C0`, Mist Grey `#A8ACB0`, Deep Indigo `#24305E` |

Deterministic UUID ranges:
- Fabrics: `33000000-0000-4000-8000-000000000001` .. `...000010`
- Colors: `44000000-0000-4000-8000-000000000101` .. `...001004`

---

## Commands

```powershell
# Run seed (idempotent — safe to run repeatedly; preserves admin edits)
cd E:\MattressV2\Backend
cargo run --bin seed_inventory

# Verify counts & anomalies without inserting
cargo run --bin seed_inventory -- --verify-only

# Run seeder validation unit test
cargo test --bin seed_inventory
```

## Idempotency Policy

All inserts run inside a single PostgreSQL transaction using `ON CONFLICT DO NOTHING` (`slug` for products, deterministic `id` for foam/fabrics/colors). Existing child rows (foam thickness options & pricing) are only inserted when the parent foam row is newly created, so edits made in the Admin Panel are preserved on subsequent runs.

## Removing Only Seed Data (If Needed)

```sql
DELETE FROM products WHERE id::text LIKE '11000000-0000-4000-8000-0000000000%';
DELETE FROM foam_materials WHERE id::text LIKE '22000000-0000-4000-8000-0000000000%';
DELETE FROM fabrics WHERE id::text LIKE '33000000-0000-4000-8000-0000000000%';
```

*(Child rows cascade cleanly via `ON DELETE CASCADE`; `order_items.product_id` becomes `NULL` while preserving order snapshots.)*
