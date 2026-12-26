-- Admin Fabric Management tables (monetary values stored in integer paise).

CREATE TABLE IF NOT EXISTS fabrics (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL CHECK (char_length(trim(name)) >= 2),
    brand TEXT,
    description TEXT,
    price_per_meter_minor BIGINT NOT NULL CHECK (price_per_meter_minor >= 0),
    roll_width_ft NUMERIC(8, 2) NOT NULL CHECK (roll_width_ft > 0),
    currency TEXT NOT NULL DEFAULT 'INR' CHECK (char_length(currency) = 3),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fabrics_listing
    ON fabrics (is_deleted, is_active, created_at DESC);

-- Up to 4 general images per fabric (separate from per-color textures).
CREATE TABLE IF NOT EXISTS fabric_images (
    id UUID PRIMARY KEY,
    fabric_id UUID NOT NULL REFERENCES fabrics(id) ON DELETE CASCADE,
    image_url TEXT NOT NULL,
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    display_order INTEGER NOT NULL DEFAULT 0 CHECK (display_order >= 0),
    width INTEGER CHECK (width IS NULL OR width > 0),
    height INTEGER CHECK (height IS NULL OR height > 0),
    size_bytes BIGINT CHECK (size_bytes IS NULL OR size_bytes > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fabric_images_fabric_order
    ON fabric_images (fabric_id, display_order ASC, created_at ASC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_fabric_images_one_primary
    ON fabric_images (fabric_id)
    WHERE is_primary = TRUE;

-- Color variants with independent texture image URLs.
CREATE TABLE IF NOT EXISTS fabric_colors (
    id UUID PRIMARY KEY,
    fabric_id UUID NOT NULL REFERENCES fabrics(id) ON DELETE CASCADE,
    color_name TEXT NOT NULL CHECK (char_length(trim(color_name)) >= 1),
    hex_color TEXT NOT NULL CHECK (hex_color ~ '^#[0-9A-Fa-f]{6}$'),
    texture_image_url TEXT,
    display_order INTEGER NOT NULL DEFAULT 0 CHECK (display_order >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fabric_colors_fabric_order
    ON fabric_colors (fabric_id, display_order ASC, created_at ASC);

ALTER TABLE fabrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE fabric_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE fabric_colors ENABLE ROW LEVEL SECURITY;
