-- Admin Foam Management tables with normalized pricing strategies.

CREATE TABLE IF NOT EXISTS foam_materials (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL CHECK (char_length(trim(name)) >= 2),
    category TEXT NOT NULL CHECK (char_length(trim(category)) >= 1),
    description TEXT,
    base_sheet_length_ft NUMERIC(8, 2) NOT NULL DEFAULT 6.00 CHECK (base_sheet_length_ft > 0),
    base_sheet_width_ft NUMERIC(8, 2) NOT NULL DEFAULT 3.00 CHECK (base_sheet_width_ft > 0),
    pricing_strategy TEXT NOT NULL CHECK (pricing_strategy IN ('density_range', 'per_density', 'fixed_thickness')),
    texture_image_url TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_foam_materials_listing
    ON foam_materials (is_deleted, is_active, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_foam_materials_category
    ON foam_materials (category)
    WHERE is_deleted = FALSE;

-- Available thickness values (in mm) for a foam material.
CREATE TABLE IF NOT EXISTS foam_thickness_options (
    id UUID PRIMARY KEY,
    foam_id UUID NOT NULL REFERENCES foam_materials(id) ON DELETE CASCADE,
    thickness_mm INTEGER NOT NULL CHECK (thickness_mm > 0),
    UNIQUE (foam_id, thickness_mm)
);

-- Strategy A: Density range pricing (e.g. Soft 60-80, Medium 80-100, Firm 100-120).
CREATE TABLE IF NOT EXISTS foam_density_ranges (
    id UUID PRIMARY KEY,
    foam_id UUID NOT NULL REFERENCES foam_materials(id) ON DELETE CASCADE,
    range_name TEXT NOT NULL CHECK (char_length(trim(range_name)) >= 1),
    min_density NUMERIC(8, 2) NOT NULL CHECK (min_density >= 0),
    max_density NUMERIC(8, 2) NOT NULL CHECK (max_density > min_density),
    price_per_mm_minor BIGINT NOT NULL CHECK (price_per_mm_minor >= 0),
    display_order INTEGER NOT NULL DEFAULT 0 CHECK (display_order >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_foam_density_ranges_foam
    ON foam_density_ranges (foam_id, min_density ASC);

-- Strategy B: Exact per-density pricing.
CREATE TABLE IF NOT EXISTS foam_density_prices (
    id UUID PRIMARY KEY,
    foam_id UUID NOT NULL REFERENCES foam_materials(id) ON DELETE CASCADE,
    density NUMERIC(8, 2) NOT NULL CHECK (density > 0),
    price_per_mm_minor BIGINT NOT NULL CHECK (price_per_mm_minor >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (foam_id, density)
);

-- Strategy C: Fixed price by thickness.
CREATE TABLE IF NOT EXISTS foam_thickness_prices (
    id UUID PRIMARY KEY,
    foam_id UUID NOT NULL REFERENCES foam_materials(id) ON DELETE CASCADE,
    thickness_mm INTEGER NOT NULL CHECK (thickness_mm > 0),
    fixed_price_minor BIGINT NOT NULL CHECK (fixed_price_minor >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (foam_id, thickness_mm)
);

-- Up to 4 images per foam material (including primary texture image).
CREATE TABLE IF NOT EXISTS foam_images (
    id UUID PRIMARY KEY,
    foam_id UUID NOT NULL REFERENCES foam_materials(id) ON DELETE CASCADE,
    image_url TEXT NOT NULL,
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    display_order INTEGER NOT NULL DEFAULT 0 CHECK (display_order >= 0),
    width INTEGER CHECK (width IS NULL OR width > 0),
    height INTEGER CHECK (height IS NULL OR height > 0),
    size_bytes BIGINT CHECK (size_bytes IS NULL OR size_bytes > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_foam_images_foam_order
    ON foam_images (foam_id, display_order ASC, created_at ASC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_foam_images_one_primary
    ON foam_images (foam_id)
    WHERE is_primary = TRUE;

ALTER TABLE foam_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE foam_thickness_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE foam_density_ranges ENABLE ROW LEVEL SECURITY;
ALTER TABLE foam_density_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE foam_thickness_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE foam_images ENABLE ROW LEVEL SECURITY;
