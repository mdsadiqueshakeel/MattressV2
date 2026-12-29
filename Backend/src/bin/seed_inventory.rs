//! Idempotent CLI seeder for realistic DIY Mattress inventory data.
//!
//! Seeds (with deterministic UUIDs and zero images):
//! - 10 Products
//! - 10 Foam Materials (using all 3 pricing strategies)
//! - 10 Fabrics with 4 distinct colors each (40 fabric_colors total)
//!
//! Policy: Uses `ON CONFLICT DO NOTHING` inside a single PostgreSQL transaction
//! so re-running never creates duplicates or overwrites admin edits/orders.
//!
//! Run:
//!   cargo run --bin seed_inventory
//! Optional `--verify-only` flag prints verification counts without inserting.

use std::env;

use serde_json::{json, Value};
use sqlx::{PgPool, Postgres, Transaction};
use uuid::Uuid;

use mattress_backend::db;

struct SeedProduct {
    id: &'static str,
    name: &'static str,
    slug: &'static str,
    category: &'static str,
    short_description: &'static str,
    description: &'static str,
    actual_price_minor: i64,
    discounted_price_minor: Option<i64>,
    stock_quantity: i32,
    specs: fn() -> Value,
}

struct SeedRange {
    name: &'static str,
    min: f64,
    max: f64,
    price_per_mm_minor: i64,
}

struct SeedDensityPrice {
    density: f64,
    price_per_mm_minor: i64,
}

struct SeedThicknessPrice {
    thickness_mm: i32,
    fixed_price_minor: i64,
}

struct SeedFoam {
    id: &'static str,
    name: &'static str,
    category: &'static str,
    description: &'static str,
    pricing_strategy: &'static str,
    thicknesses_mm: &'static [i32],
    density_ranges: &'static [SeedRange],
    density_prices: &'static [SeedDensityPrice],
    thickness_prices: &'static [SeedThicknessPrice],
}

struct SeedColor {
    id: &'static str,
    name: &'static str,
    hex: &'static str,
    order: i32,
}

struct SeedFabric {
    id: &'static str,
    name: &'static str,
    brand: &'static str,
    description: &'static str,
    price_per_meter_minor: i64,
    roll_width_ft: f64,
    colors: &'static [SeedColor],
}

const SEED_PRODUCTS: &[SeedProduct] = &[
    SeedProduct {
        id: "11000000-0000-4000-8000-000000000001",
        name: "Dual Comfort Reversible Mattress",
        slug: "dual-comfort-reversible-mattress",
        category: "Mattress",
        short_description: "Two-sided HR foam mattress with medium-soft and medium-firm surfaces.",
        description: "Engineered for Indian households seeking flexible support in one mattress. Flip between the plush comfort side and the firmer spine-support side across seasons.",
        actual_price_minor: 1499900,
        discounted_price_minor: Some(1149900),
        stock_quantity: 42,
        specs: || {
            json!({
                "mattress_type": "Reversible HR Foam",
                "length_in": 78,
                "width_in": 60,
                "height_in": 6,
                "available_sizes": ["Single", "Double", "Queen", "King"],
                "foam_type": "High Resilience PU Foam",
                "foam_density_kg_m3": 36,
                "firmness": "Medium-Soft / Medium-Firm",
                "material": "HR Foam & Knitted Cover",
                "sleeping_position": "Back, Side & Combination",
                "recommended_usage": "Master & Guest Bedrooms",
                "warranty": "7 Years"
            })
        },
    },
    SeedProduct {
        id: "11000000-0000-4000-8000-000000000002",
        name: "CloudEase Memory Foam Mattress",
        slug: "cloudease-memory-foam-mattress",
        category: "Memory Foam Mattress",
        short_description: "Pressure-relieving gel memory foam mattress with zero motion transfer.",
        description: "Three-layer memory foam construction that contours gently to shoulders and hips while dissipating body heat through open-cell transition foam.",
        actual_price_minor: 2199900,
        discounted_price_minor: Some(1699900),
        stock_quantity: 30,
        specs: || {
            json!({
                "mattress_type": "All-Foam Memory",
                "length_in": 78,
                "width_in": 60,
                "height_in": 8,
                "available_sizes": ["Single", "Double", "Queen", "King"],
                "foam_type": "Gel-Infused Memory Foam + HR Base",
                "foam_density_kg_m3": 50,
                "firmness": "Medium (5.5/10)",
                "material": "Memory Foam & Breathable Stretch Knit",
                "sleeping_position": "Side & Back",
                "recommended_usage": "Couples & Pressure Relief",
                "warranty": "10 Years"
            })
        },
    },
    SeedProduct {
        id: "11000000-0000-4000-8000-000000000003",
        name: "Premium Orthopedic Memory Foam Mattress",
        slug: "premium-orthopedic-memory-foam-mattress",
        category: "Orthopedic Mattress",
        short_description: "Doctor-recommended rebonded + memory foam orthopedic support mattress.",
        description: "Built with a dense rebonded core topped by responsive orthopedic memory foam to keep the spine neutrally aligned and relieve lower-back stiffness.",
        actual_price_minor: 2499900,
        discounted_price_minor: Some(1899900),
        stock_quantity: 28,
        specs: || {
            json!({
                "mattress_type": "Orthopedic Hybrid Foam",
                "length_in": 78,
                "width_in": 72,
                "height_in": 8,
                "available_sizes": ["Single", "Double", "Queen", "King"],
                "foam_type": "Rebonded Core + Orthopedic Memory Foam",
                "foam_density_kg_m3": 100,
                "firmness": "Medium-Firm (7.5/10)",
                "material": "Rebonded Foam, Memory Foam & Quilted Jacquard",
                "sleeping_position": "Back & Stomach",
                "recommended_usage": "Back Pain Relief & Daily Support",
                "warranty": "10 Years"
            })
        },
    },
    SeedProduct {
        id: "11000000-0000-4000-8000-000000000004",
        name: "Organic Pincore Latex Mattress",
        slug: "organic-pincore-latex-mattress",
        category: "Latex Mattress",
        short_description: "Naturally cooling pincore latex mattress for buoyant, allergen-free sleep.",
        description: "Crafted from resilient natural latex layers featuring ventilated pincore perforations that promote continuous airflow through humid Indian summers.",
        actual_price_minor: 3299900,
        discounted_price_minor: Some(2649900),
        stock_quantity: 18,
        specs: || {
            json!({
                "mattress_type": "Natural Pincore Latex",
                "length_in": 78,
                "width_in": 60,
                "height_in": 8,
                "available_sizes": ["Single", "Double", "Queen", "King"],
                "foam_type": "Natural Latex",
                "foam_density_kg_m3": 80,
                "firmness": "Medium-Firm (7/10)",
                "material": "Pincore Latex & Organic Cotton Knit",
                "sleeping_position": "Back, Side & Combination",
                "recommended_usage": "Hot Sleepers & Eco-Conscious Homes",
                "warranty": "10 Years"
            })
        },
    },
    SeedProduct {
        id: "11000000-0000-4000-8000-000000000005",
        name: "Natural Rubberized Coir Mattress",
        slug: "natural-rubberized-coir-mattress",
        category: "Coir Mattress",
        short_description: "Firm, airy coconut coir mattress bonded with natural latex.",
        description: "A classic Indian favorite upgraded with high-density rubberized coir blocks and a soft quilted PU comfort top for firm posture support and natural breathability.",
        actual_price_minor: 1399900,
        discounted_price_minor: Some(1099900),
        stock_quantity: 35,
        specs: || {
            json!({
                "mattress_type": "Rubberized Coir",
                "length_in": 75,
                "width_in": 60,
                "height_in": 5,
                "available_sizes": ["Single", "Double", "Queen", "King"],
                "foam_type": "Coir Core + Soft PU Quilt",
                "foam_density_kg_m3": 90,
                "firmness": "Firm (8/10)",
                "material": "Rubberized Coconut Coir & Jacquard Cover",
                "sleeping_position": "Back & Stomach",
                "recommended_usage": "Warm Climates & Firm Support Lovers",
                "warranty": "5 Years"
            })
        },
    },
    SeedProduct {
        id: "11000000-0000-4000-8000-000000000006",
        name: "Plush Microfiber Cloud Pillow",
        slug: "plush-microfiber-cloud-pillow",
        category: "Pillow",
        short_description: "Hotel-grade fluffy microfiber pillow with breathable cotton shell.",
        description: "Hypoallergenic hollow siliconized microfiber fill encased in a crisp 250 TC cotton shell that rebounds smoothly night after night without clumping.",
        actual_price_minor: 119900,
        discounted_price_minor: Some(79900),
        stock_quantity: 120,
        specs: || {
            json!({
                "mattress_type": "Bed Pillow",
                "length_in": 27,
                "width_in": 17,
                "height_in": 6,
                "available_sizes": ["Standard (27x17 in)", "Large (28x18 in)"],
                "firmness": "Plush / Soft",
                "material": "Microfiber Fill & Cotton Shell",
                "sleeping_position": "Stomach & Back",
                "recommended_usage": "Everyday Hotel-Feel Comfort",
                "warranty": "1 Year"
            })
        },
    },
    SeedProduct {
        id: "11000000-0000-4000-8000-000000000007",
        name: "Contoured Orthopedic Memory Foam Pillow",
        slug: "contoured-orthopedic-memory-foam-pillow",
        category: "Memory Foam Pillow",
        short_description: "Ergonomic cervical contour pillow designed for neck alignment.",
        description: "Dual-height wave contour supports the natural curve of the cervical spine, reducing morning neck tension for both side and back sleepers.",
        actual_price_minor: 249900,
        discounted_price_minor: Some(169900),
        stock_quantity: 85,
        specs: || {
            json!({
                "mattress_type": "Cervical Contour Pillow",
                "length_in": 24,
                "width_in": 14,
                "height_in": 4.5,
                "available_sizes": ["Standard (24x14 in)"],
                "foam_type": "Molded Memory Foam",
                "foam_density_kg_m3": 50,
                "firmness": "Medium-Firm",
                "material": "Memory Foam & Zippered Knitted Cover",
                "sleeping_position": "Side & Back",
                "recommended_usage": "Neck & Cervical Support",
                "warranty": "3 Years"
            })
        },
    },
    SeedProduct {
        id: "11000000-0000-4000-8000-000000000008",
        name: "Traditional Hand-Tufted Cotton Gadda",
        slug: "traditional-hand-tufted-cotton-gadda",
        category: "Gadda / Floor Mattress",
        short_description: "Foldable pure cotton gadda ideal for floor seating and guest beds.",
        description: "Thick carded desi cotton filling tufted inside sturdy breathable cotton fabric. Easy to roll, store, and spread out for overnight guests or lounging.",
        actual_price_minor: 399900,
        discounted_price_minor: Some(299900),
        stock_quantity: 50,
        specs: || {
            json!({
                "mattress_type": "Foldable Floor Mattress (Gadda)",
                "length_in": 72,
                "width_in": 36,
                "height_in": 3.5,
                "available_sizes": ["Single", "Double"],
                "firmness": "Medium-Firm",
                "material": "Carded Cotton Fill & Pure Cotton Cover",
                "sleeping_position": "Back & Combination",
                "recommended_usage": "Floor Sleeping, Hostel & Guest Rooms",
                "warranty": "1 Year"
            })
        },
    },
    SeedProduct {
        id: "11000000-0000-4000-8000-000000000009",
        name: "PureCare Breathable Baby Mattress",
        slug: "purecare-breathable-baby-mattress",
        category: "Baby Mattress",
        short_description: "Safe, firm infant crib mattress with removable washable cotton cover.",
        description: "Designed for healthy infant spine development using odor-free high-density foam wrapped in a gentle, breathable, water-resistant zippered cover.",
        actual_price_minor: 499900,
        discounted_price_minor: Some(389900),
        stock_quantity: 40,
        specs: || {
            json!({
                "mattress_type": "Infant Crib Mattress",
                "length_in": 52,
                "width_in": 28,
                "height_in": 4,
                "available_sizes": ["Crib Standard (52x28 in)", "Junior (60x30 in)"],
                "foam_type": "Certi-Safe High Density PU Foam",
                "foam_density_kg_m3": 32,
                "firmness": "Firm (Safety Recommended)",
                "material": "HD PU Foam & Washable Cotton Terry Cover",
                "sleeping_position": "Back",
                "recommended_usage": "Infants & Toddlers (0–4 Years)",
                "warranty": "3 Years"
            })
        },
    },
    SeedProduct {
        id: "11000000-0000-4000-8000-000000000010",
        name: "Reversible Memory Foam Mattress Topper",
        slug: "reversible-memory-foam-mattress-topper",
        category: "Mattress Topper",
        short_description: "2-inch plush topper to upgrade an overly firm mattress instantly.",
        description: "Add instant hotel-style pressure relief to your existing mattress. Includes corner elastic straps and a zippered washable knitted cover.",
        actual_price_minor: 699900,
        discounted_price_minor: Some(529900),
        stock_quantity: 45,
        specs: || {
            json!({
                "mattress_type": "Mattress Topper",
                "length_in": 78,
                "width_in": 60,
                "height_in": 2,
                "available_sizes": ["Single", "Double", "Queen", "King"],
                "foam_type": "Cooling Memory Foam",
                "foam_density_kg_m3": 45,
                "firmness": "Plush / Soft",
                "material": "Memory Foam & Elastic-Strap Knitted Cover",
                "sleeping_position": "Side & Back",
                "recommended_usage": "Softening Firm Mattresses & Rental Beds",
                "warranty": "3 Years"
            })
        },
    },
];

// 10 realistic foam materials spanning all 3 pricing strategies (base sheet 6x3 ft).
// Note: prices are initial demo/catalog INR minor units (paise), not supplier quotes.
const SEED_FOAMS: &[SeedFoam] = &[
    SeedFoam {
        id: "22000000-0000-4000-8000-000000000001",
        name: "Regular PU Foam",
        category: "PU-REG",
        description: "Standard economical polyurethane foam suitable for utility mattresses, bolsters, and lightweight cushioning.",
        pricing_strategy: "per_density",
        thicknesses_mm: &[25, 38, 50, 75, 100],
        density_ranges: &[],
        density_prices: &[
            SeedDensityPrice { density: 18.0, price_per_mm_minor: 1400 },
            SeedDensityPrice { density: 23.0, price_per_mm_minor: 1800 },
            SeedDensityPrice { density: 28.0, price_per_mm_minor: 2200 },
            SeedDensityPrice { density: 32.0, price_per_mm_minor: 2600 },
        ],
        thickness_prices: &[],
    },
    SeedFoam {
        id: "22000000-0000-4000-8000-000000000002",
        name: "High Density PU Foam",
        category: "PU-HD",
        description: "Dense supportive polyurethane foam offering long service life and low sagging for primary mattress cores.",
        pricing_strategy: "density_range",
        thicknesses_mm: &[50, 75, 100, 125, 150],
        density_ranges: &[
            SeedRange { name: "Medium", min: 28.0, max: 32.0, price_per_mm_minor: 2400 },
            SeedRange { name: "Firm", min: 32.0, max: 40.0, price_per_mm_minor: 3100 },
            SeedRange { name: "Extra Firm", min: 40.0, max: 50.0, price_per_mm_minor: 3900 },
        ],
        density_prices: &[],
        thickness_prices: &[],
    },
    SeedFoam {
        id: "22000000-0000-4000-8000-000000000003",
        name: "Rebonded Foam",
        category: "REBOND",
        description: "Compressed high-density bonded foam ideal for orthopedic support bases and heavy-duty seating.",
        pricing_strategy: "density_range",
        thicknesses_mm: &[50, 75, 100, 125],
        density_ranges: &[
            SeedRange { name: "Soft", min: 60.0, max: 80.0, price_per_mm_minor: 2600 },
            SeedRange { name: "Medium", min: 80.0, max: 100.0, price_per_mm_minor: 3200 },
            SeedRange { name: "Firm", min: 100.0, max: 120.0, price_per_mm_minor: 3800 },
            SeedRange { name: "High Density", min: 120.0, max: 140.0, price_per_mm_minor: 4500 },
        ],
        density_prices: &[],
        thickness_prices: &[],
    },
    SeedFoam {
        id: "22000000-0000-4000-8000-000000000004",
        name: "Memory Foam",
        category: "MEMORY",
        description: "Slow-recovery viscoelastic foam providing body contouring, pressure relief, and motion isolation.",
        pricing_strategy: "per_density",
        thicknesses_mm: &[25, 38, 50, 75],
        density_ranges: &[],
        density_prices: &[
            SeedDensityPrice { density: 40.0, price_per_mm_minor: 5200 },
            SeedDensityPrice { density: 50.0, price_per_mm_minor: 6400 },
            SeedDensityPrice { density: 60.0, price_per_mm_minor: 7600 },
        ],
        thickness_prices: &[],
    },
    SeedFoam {
        id: "22000000-0000-4000-8000-000000000005",
        name: "HR Foam (High Resilience)",
        category: "HR",
        description: "Open-cell bouncy foam delivering responsive comfort, strong airflow, and rapid recovery.",
        pricing_strategy: "density_range",
        thicknesses_mm: &[25, 50, 75, 100, 125],
        density_ranges: &[
            SeedRange { name: "Soft", min: 32.0, max: 38.0, price_per_mm_minor: 3400 },
            SeedRange { name: "Medium", min: 38.0, max: 45.0, price_per_mm_minor: 4100 },
            SeedRange { name: "Firm", min: 45.0, max: 55.0, price_per_mm_minor: 4900 },
        ],
        density_prices: &[],
        thickness_prices: &[],
    },
    SeedFoam {
        id: "22000000-0000-4000-8000-000000000006",
        name: "Soft PU Foam",
        category: "PU-SOFT",
        description: "Cushiony top comfort sheet for quilting, pillow-top layers, and plush sofa backs.",
        pricing_strategy: "fixed_thickness",
        thicknesses_mm: &[25, 50, 75, 100],
        density_ranges: &[],
        density_prices: &[],
        thickness_prices: &[
            SeedThicknessPrice { thickness_mm: 25, fixed_price_minor: 55000 },
            SeedThicknessPrice { thickness_mm: 50, fixed_price_minor: 105000 },
            SeedThicknessPrice { thickness_mm: 75, fixed_price_minor: 152000 },
            SeedThicknessPrice { thickness_mm: 100, fixed_price_minor: 198000 },
        ],
    },
    SeedFoam {
        id: "22000000-0000-4000-8000-000000000007",
        name: "Medium Density Foam",
        category: "PU-MED",
        description: "Balanced everyday foam sheet suited for transition layers and guest room mattresses.",
        pricing_strategy: "fixed_thickness",
        thicknesses_mm: &[25, 50, 75, 100, 125],
        density_ranges: &[],
        density_prices: &[],
        thickness_prices: &[
            SeedThicknessPrice { thickness_mm: 25, fixed_price_minor: 68000 },
            SeedThicknessPrice { thickness_mm: 50, fixed_price_minor: 129000 },
            SeedThicknessPrice { thickness_mm: 75, fixed_price_minor: 189000 },
            SeedThicknessPrice { thickness_mm: 100, fixed_price_minor: 245000 },
            SeedThicknessPrice { thickness_mm: 125, fixed_price_minor: 299000 },
        ],
    },
    SeedFoam {
        id: "22000000-0000-4000-8000-000000000008",
        name: "Hard Density Foam",
        category: "PU-HARD",
        description: "Extra-firm foundation sheet engineered for high weight bearing and firm orthopedic builds.",
        pricing_strategy: "fixed_thickness",
        thicknesses_mm: &[25, 50, 75, 100],
        density_ranges: &[],
        density_prices: &[],
        thickness_prices: &[
            SeedThicknessPrice { thickness_mm: 25, fixed_price_minor: 82000 },
            SeedThicknessPrice { thickness_mm: 50, fixed_price_minor: 158000 },
            SeedThicknessPrice { thickness_mm: 75, fixed_price_minor: 232000 },
            SeedThicknessPrice { thickness_mm: 100, fixed_price_minor: 305000 },
        ],
    },
    SeedFoam {
        id: "22000000-0000-4000-8000-000000000009",
        name: "Latex Foam",
        category: "LATEX",
        description: "Breathable natural pincore latex offering elastic pushback, cooling airflow, and durability.",
        pricing_strategy: "density_range",
        thicknesses_mm: &[25, 50, 75, 100],
        density_ranges: &[
            SeedRange { name: "Plush", min: 60.0, max: 70.0, price_per_mm_minor: 8500 },
            SeedRange { name: "Medium", min: 70.0, max: 80.0, price_per_mm_minor: 9800 },
            SeedRange { name: "Firm", min: 80.0, max: 95.0, price_per_mm_minor: 11200 },
        ],
        density_prices: &[],
        thickness_prices: &[],
    },
    SeedFoam {
        id: "22000000-0000-4000-8000-000000000010",
        name: "Super Soft Foam",
        category: "SS",
        description: "Ultra-plush sink-in comfort foam designed for luxury toppers and soft quilted borders.",
        pricing_strategy: "per_density",
        thicknesses_mm: &[15, 25, 38, 50],
        density_ranges: &[],
        density_prices: &[
            SeedDensityPrice { density: 20.0, price_per_mm_minor: 2100 },
            SeedDensityPrice { density: 25.0, price_per_mm_minor: 2600 },
            SeedDensityPrice { density: 30.0, price_per_mm_minor: 3100 },
        ],
        thickness_prices: &[],
    },
];

// 10 realistic mattress fabrics, 4 distinct colors each (40 colors total, zero texture URLs).
const SEED_FABRICS: &[SeedFabric] = &[
    SeedFabric {
        id: "33000000-0000-4000-8000-000000000001",
        name: "Knitted Mattress Fabric",
        brand: "LoomCraft India",
        description: "Soft circular-knitted GSM ticking fabric that enhances airflow and stretches cleanly around pillow-tops.",
        price_per_meter_minor: 32000,
        roll_width_ft: 6.5,
        colors: &[
            SeedColor { id: "44000000-0000-4000-8000-000000000101", name: "Pure White", hex: "#F7F7F5", order: 0 },
            SeedColor { id: "44000000-0000-4000-8000-000000000102", name: "Warm Cream", hex: "#F0E6D2", order: 1 },
            SeedColor { id: "44000000-0000-4000-8000-000000000103", name: "Heather Grey", hex: "#9E9E9E", order: 2 },
            SeedColor { id: "44000000-0000-4000-8000-000000000104", name: "Slate Navy", hex: "#2C3E50", order: 3 },
        ],
    },
    SeedFabric {
        id: "33000000-0000-4000-8000-000000000002",
        name: "Quilted Mattress Fabric",
        brand: "SleepWeave",
        description: "Pre-quilted multi-layer ticking with soft foam backing for plush surface feel and clean seam finish.",
        price_per_meter_minor: 48000,
        roll_width_ft: 7.0,
        colors: &[
            SeedColor { id: "44000000-0000-4000-8000-000000000201", name: "Ivory White", hex: "#FAF5E8", order: 0 },
            SeedColor { id: "44000000-0000-4000-8000-000000000202", name: "Sand Beige", hex: "#D6C4A8", order: 1 },
            SeedColor { id: "44000000-0000-4000-8000-000000000203", name: "Dove Grey", hex: "#B5B5B2", order: 2 },
            SeedColor { id: "44000000-0000-4000-8000-000000000204", name: "Charcoal", hex: "#3A3A3A", order: 3 },
        ],
    },
    SeedFabric {
        id: "33000000-0000-4000-8000-000000000003",
        name: "Jacquard Fabric",
        brand: "RoyalTick",
        description: "Woven damask jacquard ticking known for tear resistance, crisp geometric motifs, and long durability.",
        price_per_meter_minor: 36000,
        roll_width_ft: 6.5,
        colors: &[
            SeedColor { id: "44000000-0000-4000-8000-000000000301", name: "Maroon", hex: "#800020", order: 0 },
            SeedColor { id: "44000000-0000-4000-8000-000000000302", name: "Royal Blue", hex: "#1E3A8A", order: 1 },
            SeedColor { id: "44000000-0000-4000-8000-000000000303", name: "Coffee Brown", hex: "#6F4E37", order: 2 },
            SeedColor { id: "44000000-0000-4000-8000-000000000304", name: "Pearl Beige", hex: "#E5D8C5", order: 3 },
        ],
    },
    SeedFabric {
        id: "33000000-0000-4000-8000-000000000004",
        name: "Knitted Polyester Fabric",
        brand: "FiberTex",
        description: "Lightweight pill-resistant polyester knit engineered for easy care, moisture wicking, and economical covers.",
        price_per_meter_minor: 24000,
        roll_width_ft: 6.0,
        colors: &[
            SeedColor { id: "44000000-0000-4000-8000-000000000401", name: "Frost White", hex: "#F2F4F7", order: 0 },
            SeedColor { id: "44000000-0000-4000-8000-000000000402", name: "Light Blue", hex: "#A8C7E0", order: 1 },
            SeedColor { id: "44000000-0000-4000-8000-000000000403", name: "Ash Grey", hex: "#8E9499", order: 2 },
            SeedColor { id: "44000000-0000-4000-8000-000000000404", name: "Steel Black", hex: "#232527", order: 3 },
        ],
    },
    SeedFabric {
        id: "33000000-0000-4000-8000-000000000005",
        name: "Cotton Mattress Fabric",
        brand: "Kapas Home",
        description: "Naturally breathable 100% cotton weave ideal for humid climates, gaddas, and sensitive skin.",
        price_per_meter_minor: 41000,
        roll_width_ft: 5.5,
        colors: &[
            SeedColor { id: "44000000-0000-4000-8000-000000000501", name: "Natural Ecru", hex: "#EFE8D8", order: 0 },
            SeedColor { id: "44000000-0000-4000-8000-000000000502", name: "Sky Blue", hex: "#9BC4E2", order: 1 },
            SeedColor { id: "44000000-0000-4000-8000-000000000503", name: "Sage Mist", hex: "#B5C2B2", order: 2 },
            SeedColor { id: "44000000-0000-4000-8000-000000000504", name: "Terracotta", hex: "#B85D35", order: 3 },
        ],
    },
    SeedFabric {
        id: "33000000-0000-4000-8000-000000000006",
        name: "Terry Fabric",
        brand: "SoftGuard",
        description: "Absorbent looped cotton terry ideal for removable mattress protectors and waterproof baby covers.",
        price_per_meter_minor: 35000,
        roll_width_ft: 6.5,
        colors: &[
            SeedColor { id: "44000000-0000-4000-8000-000000000601", name: "Milk White", hex: "#FCFCFA", order: 0 },
            SeedColor { id: "44000000-0000-4000-8000-000000000602", name: "Powder Blue", hex: "#B6D0E2", order: 1 },
            SeedColor { id: "44000000-0000-4000-8000-000000000603", name: "Pebble Grey", hex: "#9C9A96", order: 2 },
            SeedColor { id: "44000000-0000-4000-8000-000000000604", name: "Dusty Blush", hex: "#D8B4A6", order: 3 },
        ],
    },
    SeedFabric {
        id: "33000000-0000-4000-8000-000000000007",
        name: "Suede Fabric",
        brand: "ModaFurn",
        description: "Matte brushed microsuede suited for stylish side borders, divan bases, and upholstered bed frames.",
        price_per_meter_minor: 54000,
        roll_width_ft: 5.0,
        colors: &[
            SeedColor { id: "44000000-0000-4000-8000-000000000701", name: "Camel Tan", hex: "#B88E65", order: 0 },
            SeedColor { id: "44000000-0000-4000-8000-000000000702", name: "Espresso Brown", hex: "#4E3629", order: 1 },
            SeedColor { id: "44000000-0000-4000-8000-000000000703", name: "Dark Grey", hex: "#4F5256", order: 2 },
            SeedColor { id: "44000000-0000-4000-8000-000000000704", name: "Navy Blue", hex: "#1B2A4A", order: 3 },
        ],
    },
    SeedFabric {
        id: "33000000-0000-4000-8000-000000000008",
        name: "Velvet Fabric",
        brand: "Velour Luxe",
        description: "Dense plush velvet upholstery with rich sheen for luxury mattress borders, headboards, and cushions.",
        price_per_meter_minor: 68000,
        roll_width_ft: 4.8,
        colors: &[
            SeedColor { id: "44000000-0000-4000-8000-000000000801", name: "Wine Maroon", hex: "#6E1D2A", order: 0 },
            SeedColor { id: "44000000-0000-4000-8000-000000000802", name: "Forest Green", hex: "#214234", order: 1 },
            SeedColor { id: "44000000-0000-4000-8000-000000000803", name: "Midnight Black", hex: "#18181A", order: 2 },
            SeedColor { id: "44000000-0000-4000-8000-000000000804", name: "Warm Taupe", hex: "#8B7D72", order: 3 },
        ],
    },
    SeedFabric {
        id: "33000000-0000-4000-8000-000000000009",
        name: "Breathable 3D Mesh Fabric",
        brand: "AirCore Tech",
        description: "Spacer 3D air-mesh gusset fabric engineered for maximum side ventilation and heat dissipation.",
        price_per_meter_minor: 45000,
        roll_width_ft: 5.5,
        colors: &[
            SeedColor { id: "44000000-0000-4000-8000-000000000901", name: "Cloud Grey", hex: "#CFD3D6", order: 0 },
            SeedColor { id: "44000000-0000-4000-8000-000000000902", name: "Graphite", hex: "#505458", order: 1 },
            SeedColor { id: "44000000-0000-4000-8000-000000000903", name: "Cobalt", hex: "#2952A3", order: 2 },
            SeedColor { id: "44000000-0000-4000-8000-000000000904", name: "Obsidian", hex: "#1E2022", order: 3 },
        ],
    },
    SeedFabric {
        id: "33000000-0000-4000-8000-000000000010",
        name: "Premium Stretchable Fabric",
        brand: "AuraKnit",
        description: "High-GSM four-way stretch double-knit fabric delivering silky skin feel for flagship memory and latex beds.",
        price_per_meter_minor: 62000,
        roll_width_ft: 7.2,
        colors: &[
            SeedColor { id: "44000000-0000-4000-8000-000000001001", name: "Snow White", hex: "#FAFAFA", order: 0 },
            SeedColor { id: "44000000-0000-4000-8000-000000001002", name: "Oat Beige", hex: "#DDD2C0", order: 1 },
            SeedColor { id: "44000000-0000-4000-8000-000000001003", name: "Mist Grey", hex: "#A8ACB0", order: 2 },
            SeedColor { id: "44000000-0000-4000-8000-000000001004", name: "Deep Indigo", hex: "#24305E", order: 3 },
        ],
    },
];

async fn seed_all(tx: &mut Transaction<'_, Postgres>) -> Result<(), sqlx::Error> {
    // 1. Products (no images seeded)
    for p in SEED_PRODUCTS {
        let id = Uuid::parse_str(p.id).expect("valid seed product UUID");
        let specs = (p.specs)();
        sqlx::query(
            r#"
            INSERT INTO products (
                id, name, slug, category, short_description, description,
                actual_price_minor, discounted_price_minor, currency,
                specifications, is_active, is_deleted, stock_quantity
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'INR', $9, TRUE, FALSE, $10)
            ON CONFLICT (slug) DO NOTHING
            "#,
        )
        .bind(id)
        .bind(p.name)
        .bind(p.slug)
        .bind(p.category)
        .bind(p.short_description)
        .bind(p.description)
        .bind(p.actual_price_minor)
        .bind(p.discounted_price_minor)
        .bind(specs)
        .bind(p.stock_quantity)
        .execute(&mut **tx)
        .await?;
    }

    // 2. Foam materials + normalized pricing strategies (no images, texture_image_url = NULL)
    for f in SEED_FOAMS {
        let foam_id = Uuid::parse_str(f.id).expect("valid seed foam UUID");
        let inserted: Option<Uuid> = sqlx::query_scalar(
            r#"
            INSERT INTO foam_materials (
                id, name, category, description,
                base_sheet_length_ft, base_sheet_width_ft,
                pricing_strategy, texture_image_url, is_active, is_deleted
            )
            VALUES ($1, $2, $3, $4, 6.00, 3.00, $5, NULL, TRUE, FALSE)
            ON CONFLICT (id) DO NOTHING
            RETURNING id
            "#,
        )
        .bind(foam_id)
        .bind(f.name)
        .bind(f.category)
        .bind(f.description)
        .bind(f.pricing_strategy)
        .fetch_optional(&mut **tx)
        .await?;

        // Only populate child tables if newly inserted so admin edits are preserved on re-runs.
        if inserted.is_some() {
            for &mm in f.thicknesses_mm {
                sqlx::query(
                    r#"
                    INSERT INTO foam_thickness_options (id, foam_id, thickness_mm)
                    VALUES ($1, $2, $3)
                    ON CONFLICT (foam_id, thickness_mm) DO NOTHING
                    "#,
                )
                .bind(Uuid::new_v4())
                .bind(foam_id)
                .bind(mm)
                .execute(&mut **tx)
                .await?;
            }

            for (idx, r) in f.density_ranges.iter().enumerate() {
                sqlx::query(
                    r#"
                    INSERT INTO foam_density_ranges (
                        id, foam_id, range_name, min_density, max_density,
                        price_per_mm_minor, display_order
                    )
                    VALUES ($1, $2, $3, $4::float8::numeric, $5::float8::numeric, $6, $7)
                    "#,
                )
                .bind(Uuid::new_v4())
                .bind(foam_id)
                .bind(r.name)
                .bind(r.min)
                .bind(r.max)
                .bind(r.price_per_mm_minor)
                .bind(idx as i32)
                .execute(&mut **tx)
                .await?;
            }

            for d in f.density_prices {
                sqlx::query(
                    r#"
                    INSERT INTO foam_density_prices (id, foam_id, density, price_per_mm_minor)
                    VALUES ($1, $2, $3::float8::numeric, $4)
                    ON CONFLICT (foam_id, density) DO NOTHING
                    "#,
                )
                .bind(Uuid::new_v4())
                .bind(foam_id)
                .bind(d.density)
                .bind(d.price_per_mm_minor)
                .execute(&mut **tx)
                .await?;
            }

            for t in f.thickness_prices {
                sqlx::query(
                    r#"
                    INSERT INTO foam_thickness_prices (id, foam_id, thickness_mm, fixed_price_minor)
                    VALUES ($1, $2, $3, $4)
                    ON CONFLICT (foam_id, thickness_mm) DO NOTHING
                    "#,
                )
                .bind(Uuid::new_v4())
                .bind(foam_id)
                .bind(t.thickness_mm)
                .bind(t.fixed_price_minor)
                .execute(&mut **tx)
                .await?;
            }
        }
    }

    // 3. Fabrics & color variants (no general images, texture_image_url = NULL)
    for fab in SEED_FABRICS {
        let fab_id = Uuid::parse_str(fab.id).expect("valid seed fabric UUID");
        sqlx::query(
            r#"
            INSERT INTO fabrics (
                id, name, brand, description, price_per_meter_minor,
                roll_width_ft, currency, is_active, is_deleted
            )
            VALUES ($1, $2, $3, $4, $5, $6::float8::numeric, 'INR', TRUE, FALSE)
            ON CONFLICT (id) DO NOTHING
            "#,
        )
        .bind(fab_id)
        .bind(fab.name)
        .bind(fab.brand)
        .bind(fab.description)
        .bind(fab.price_per_meter_minor)
        .bind(fab.roll_width_ft)
        .execute(&mut **tx)
        .await?;

        for c in fab.colors {
            let color_id = Uuid::parse_str(c.id).expect("valid seed color UUID");
            sqlx::query(
                r#"
                INSERT INTO fabric_colors (
                    id, fabric_id, color_name, hex_color, texture_image_url, display_order
                )
                VALUES ($1, $2, $3, $4, NULL, $5)
                ON CONFLICT (id) DO NOTHING
                "#,
            )
            .bind(color_id)
            .bind(fab_id)
            .bind(c.name)
            .bind(c.hex)
            .bind(c.order)
            .execute(&mut **tx)
            .await?;
        }
    }

    Ok(())
}

async fn print_verification(pool: &PgPool) -> Result<(), sqlx::Error> {
    let counts: (i64, i64, i64, i64, i64, i64, i64) = sqlx::query_as(
        r#"
        SELECT
            (SELECT COUNT(*)::bigint FROM products WHERE is_deleted = FALSE),
            (SELECT COUNT(*)::bigint FROM product_images),
            (SELECT COUNT(*)::bigint FROM foam_materials WHERE is_deleted = FALSE),
            (SELECT COUNT(*)::bigint FROM foam_images),
            (SELECT COUNT(*)::bigint FROM fabrics WHERE is_deleted = FALSE),
            (SELECT COUNT(*)::bigint FROM fabric_images),
            (SELECT COUNT(*)::bigint FROM fabric_colors)
        "#,
    )
    .fetch_one(pool)
    .await?;

    let foam_pricing: (i64, i64, i64, i64) = sqlx::query_as(
        r#"
        SELECT
            (SELECT COUNT(*)::bigint FROM foam_thickness_options),
            (SELECT COUNT(*)::bigint FROM foam_density_ranges),
            (SELECT COUNT(*)::bigint FROM foam_density_prices),
            (SELECT COUNT(*)::bigint FROM foam_thickness_prices)
        "#,
    )
    .fetch_one(pool)
    .await?;

    let anomalies: (i64, i64, i64, i64, i64) = sqlx::query_as(
        r#"
        SELECT
            (SELECT COUNT(*)::bigint FROM products WHERE actual_price_minor < 0 OR discounted_price_minor > actual_price_minor OR stock_quantity < 0),
            (SELECT COUNT(*)::bigint FROM foam_materials WHERE texture_image_url IS NOT NULL),
            (SELECT COUNT(*)::bigint FROM fabric_colors WHERE texture_image_url IS NOT NULL),
            (SELECT COUNT(*)::bigint FROM foam_materials WHERE category IN (SELECT category FROM foam_materials GROUP BY category HAVING COUNT(*) > 1)),
            (SELECT COUNT(*)::bigint FROM products WHERE slug IN (SELECT slug FROM products GROUP BY slug HAVING COUNT(*) > 1))
        "#,
    )
    .fetch_one(pool)
    .await?;

    println!("=== SEED VERIFICATION ===");
    println!("Products (active/non-deleted): {}", counts.0);
    println!("Product images:                {}", counts.1);
    println!("Foam materials:                {}", counts.2);
    println!("Foam images:                   {}", counts.3);
    println!("Foam thickness options:        {}", foam_pricing.0);
    println!("Foam density ranges:           {}", foam_pricing.1);
    println!("Foam density prices:           {}", foam_pricing.2);
    println!("Foam thickness prices:         {}", foam_pricing.3);
    println!("Fabrics:                       {}", counts.4);
    println!("Fabric general images:         {}", counts.5);
    println!("Fabric colors:                 {}", counts.6);
    println!("--- Anomaly checks (all should be 0) ---");
    println!("Invalid product prices/stock:  {}", anomalies.0);
    println!("Foam texture_image_url set:    {}", anomalies.1);
    println!("Color texture_image_url set:   {}", anomalies.2);
    println!("Duplicate foam category codes: {}", anomalies.3);
    println!("Duplicate product slugs:       {}", anomalies.4);

    Ok(())
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    dotenvy::dotenv().ok();

    let verify_only = env::args().any(|arg| arg == "--verify-only");
    let db_uri = env::var("DB_URI")
        .or_else(|_| env::var("DATABASE_URL"))
        .map_err(|_| "DB_URI (or DATABASE_URL) environment variable is required")?;

    let pool = db::init_pool(&db_uri, 4).await?;
    db::run_migrations(&pool).await?;

    if !verify_only {
        let mut tx = pool.begin().await?;
        seed_all(&mut tx).await?;
        tx.commit().await?;
        println!("Seed transaction committed cleanly (idempotent ON CONFLICT DO NOTHING).");
    }

    print_verification(&pool).await?;
    pool.close().await;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;
    use mattress_backend::utils::order_status::{normalize_hex_color, validate_non_overlapping_ranges};

    #[test]
    fn seed_counts_and_uniqueness_are_exact() {
        assert_eq!(SEED_PRODUCTS.len(), 10);
        assert_eq!(SEED_FOAMS.len(), 10);
        assert_eq!(SEED_FABRICS.len(), 10);

        let mut ids = HashSet::new();
        let mut slugs = HashSet::new();
        for p in SEED_PRODUCTS {
            assert!(ids.insert(p.id), "duplicate product id {}", p.id);
            assert!(slugs.insert(p.slug), "duplicate slug {}", p.slug);
            assert!(p.actual_price_minor >= 0);
            if let Some(d) = p.discounted_price_minor {
                assert!(d >= 0 && d <= p.actual_price_minor);
            }
            assert!(p.stock_quantity >= 0);
            let specs = (p.specs)();
            assert!(specs.is_object());
        }

        let mut foam_codes = HashSet::new();
        let mut strategies = HashSet::new();
        for f in SEED_FOAMS {
            assert!(ids.insert(f.id), "duplicate foam id {}", f.id);
            assert!(foam_codes.insert(f.category), "duplicate foam code {}", f.category);
            strategies.insert(f.pricing_strategy);
            assert!(!f.thicknesses_mm.is_empty());

            let ranges: Vec<(String, f64, f64, i64)> = f
                .density_ranges
                .iter()
                .map(|r| (r.name.to_string(), r.min, r.max, r.price_per_mm_minor))
                .collect();
            validate_non_overlapping_ranges(&ranges).expect("valid non-overlapping ranges");

            for d in f.density_prices {
                assert!(d.density > 0.0 && d.price_per_mm_minor >= 0);
            }
            for t in f.thickness_prices {
                assert!(t.thickness_mm > 0 && t.fixed_price_minor >= 0);
            }
        }
        assert!(strategies.contains("density_range"));
        assert!(strategies.contains("per_density"));
        assert!(strategies.contains("fixed_thickness"));

        let mut total_colors = 0;
        for fab in SEED_FABRICS {
            assert!(ids.insert(fab.id), "duplicate fabric id {}", fab.id);
            assert!(fab.price_per_meter_minor >= 0 && fab.roll_width_ft > 0.0);
            assert!((3..=5).contains(&fab.colors.len()));
            for c in fab.colors {
                assert!(ids.insert(c.id), "duplicate color id {}", c.id);
                normalize_hex_color(c.hex).expect("valid hex color");
                total_colors += 1;
            }
        }
        assert_eq!(total_colors, 40);
    }
}


