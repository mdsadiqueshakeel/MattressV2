-- Admin Products Management tables (monetary values stored in integer paise).

CREATE TABLE IF NOT EXISTS products (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL CHECK (char_length(trim(name)) >= 2),
    slug TEXT NOT NULL UNIQUE CHECK (char_length(trim(slug)) >= 2),
    category TEXT NOT NULL CHECK (char_length(trim(category)) >= 1),
    short_description TEXT,
    description TEXT,
    actual_price_minor BIGINT NOT NULL CHECK (actual_price_minor >= 0),
    discounted_price_minor BIGINT CHECK (
        discounted_price_minor IS NULL
        OR (discounted_price_minor >= 0 AND discounted_price_minor <= actual_price_minor)
    ),
    currency TEXT NOT NULL DEFAULT 'INR' CHECK (char_length(currency) = 3),
    specifications JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_listing
    ON products (is_deleted, is_active, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_products_category
    ON products (category)
    WHERE is_deleted = FALSE;

CREATE TABLE IF NOT EXISTS product_images (
    id UUID PRIMARY KEY,
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    image_url TEXT NOT NULL,
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    display_order INTEGER NOT NULL DEFAULT 0 CHECK (display_order >= 0),
    width INTEGER CHECK (width IS NULL OR width > 0),
    height INTEGER CHECK (height IS NULL OR height > 0),
    size_bytes BIGINT CHECK (size_bytes IS NULL OR size_bytes > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_product_images_product_order
    ON product_images (product_id, display_order ASC, created_at ASC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_product_images_one_primary
    ON product_images (product_id)
    WHERE is_primary = TRUE;

-- Enable RLS for Supabase Data API safety; backend enforces RBAC explicitly.
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_images ENABLE ROW LEVEL SECURITY;
