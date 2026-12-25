-- Initial schema for DIY Mattress e-commerce & 3D customizer

CREATE TABLE IF NOT EXISTS mattresses (
    id UUID PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    tagline TEXT,
    description TEXT,
    firmness_score SMALLINT NOT NULL CHECK (firmness_score BETWEEN 1 AND 10),
    height_cm NUMERIC(5, 2) NOT NULL CHECK (height_cm > 0),
    base_price_minor BIGINT NOT NULL CHECK (base_price_minor >= 0),
    currency TEXT NOT NULL DEFAULT 'INR' CHECK (char_length(currency) = 3),
    model_3d_url TEXT,
    thumbnail_url TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mattress_sizes (
    id UUID PRIMARY KEY,
    mattress_id UUID NOT NULL REFERENCES mattresses(id) ON DELETE CASCADE,
    code TEXT NOT NULL,             -- e.g. 'single', 'queen', 'king', 'custom'
    label TEXT NOT NULL,            -- e.g. 'Queen (78x60 in)'
    length_cm NUMERIC(6, 2) NOT NULL CHECK (length_cm > 0),
    width_cm NUMERIC(6, 2) NOT NULL CHECK (width_cm > 0),
    price_delta_minor BIGINT NOT NULL DEFAULT 0,
    sku TEXT NOT NULL UNIQUE,
    stock_qty INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (mattress_id, code)
);

-- Available layers/materials for the 3D mattress customizer
CREATE TABLE IF NOT EXISTS customizer_options (
    id UUID PRIMARY KEY,
    layer_type TEXT NOT NULL CHECK (layer_type IN ('cover', 'comfort', 'transition', 'support_core', 'base')),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT,
    thickness_cm NUMERIC(5, 2) NOT NULL CHECK (thickness_cm >= 0),
    firmness_score SMALLINT CHECK (firmness_score BETWEEN 1 AND 10),
    price_minor BIGINT NOT NULL CHECK (price_minor >= 0),
    currency TEXT NOT NULL DEFAULT 'INR' CHECK (char_length(currency) = 3),
    -- 3D rendering metadata (color hex, roughness, normalMap, textureUrl, meshKey, etc.)
    material_3d JSONB NOT NULL DEFAULT '{}'::jsonb,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customizer_options_layer_type
    ON customizer_options (layer_type, sort_order)
    WHERE is_active = TRUE;

-- Persisted 3D mattress configurations (shareable links & cart foundation)
CREATE TABLE IF NOT EXISTS saved_configurations (
    id UUID PRIMARY KEY,
    name TEXT,
    length_cm NUMERIC(6, 2) NOT NULL CHECK (length_cm BETWEEN 150 AND 240),
    width_cm NUMERIC(6, 2) NOT NULL CHECK (width_cm BETWEEN 70 AND 220),
    selected_layer_ids JSONB NOT NULL,      -- ordered array of customizer_options UUIDs
    layers_snapshot JSONB NOT NULL,         -- denormalized snapshot at save time
    total_thickness_cm NUMERIC(5, 2) NOT NULL CHECK (total_thickness_cm > 0),
    computed_price_minor BIGINT NOT NULL CHECK (computed_price_minor >= 0),
    currency TEXT NOT NULL DEFAULT 'INR' CHECK (char_length(currency) = 3),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mattresses_active_created
    ON mattresses (created_at ASC)
    WHERE is_active = TRUE;

-- Enable Row Level Security on all public tables so Supabase Data API
-- (anon/authenticated roles) cannot access them without explicit policies.
-- The Rust backend connects with the database owner role via DB_URI.
ALTER TABLE mattresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE mattress_sizes ENABLE ROW LEVEL SECURITY;
ALTER TABLE customizer_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE saved_configurations ENABLE ROW LEVEL SECURITY;
