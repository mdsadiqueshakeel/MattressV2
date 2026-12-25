-- Delivery addresses table for Swiggy/Toing-style map-pinned addresses.
-- Strictly scoped to owning user_id; RLS enabled for Supabase safety.

CREATE TABLE IF NOT EXISTS addresses (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    label TEXT NOT NULL DEFAULT 'Home' CHECK (label IN ('Home', 'Work', 'Other')),
    recipient_name TEXT NOT NULL CHECK (char_length(trim(recipient_name)) >= 2),
    recipient_phone TEXT NOT NULL,
    -- User-typed final details after pinning map location:
    house_no TEXT NOT NULL CHECK (char_length(trim(house_no)) >= 1),
    floor TEXT,
    landmark TEXT,
    -- Auto-fetched from map pin (reverse geocoding):
    area_locality TEXT,
    city TEXT NOT NULL CHECK (char_length(trim(city)) >= 1),
    state TEXT NOT NULL CHECK (char_length(trim(state)) >= 1),
    pincode TEXT NOT NULL CHECK (char_length(trim(pincode)) >= 3),
    country TEXT NOT NULL DEFAULT 'India',
    formatted_address TEXT NOT NULL,
    latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Fast listing: owner's default address first, then most recently updated.
CREATE INDEX IF NOT EXISTS idx_addresses_user_listing
    ON addresses (user_id, is_default DESC, updated_at DESC);

-- Guarantee at most one default address per user at the database level.
CREATE UNIQUE INDEX IF NOT EXISTS idx_addresses_one_default_per_user
    ON addresses (user_id)
    WHERE is_default = TRUE;

ALTER TABLE addresses ENABLE ROW LEVEL SECURITY;
