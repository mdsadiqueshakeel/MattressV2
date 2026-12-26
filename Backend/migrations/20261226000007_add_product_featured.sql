-- Add featured flag on products with partial index for fast Home page lookups.

ALTER TABLE products
    ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_products_featured_active
    ON products (created_at DESC)
    WHERE is_featured = TRUE AND is_active = TRUE AND is_deleted = FALSE;
