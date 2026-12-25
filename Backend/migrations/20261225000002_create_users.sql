-- Users table with RBAC roles ('user', 'admin', 'delivery').
-- Signup always assigns 'user' as the default role.

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY,
    full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin', 'delivery')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS so Supabase Data API (anon/authenticated) cannot access user records
-- or password hashes without explicit policies. The Rust backend connects via DB_URI.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

-- Note: UNIQUE constraints on email and phone already create B-tree indexes.
CREATE INDEX IF NOT EXISTS idx_users_role_active
    ON users (role)
    WHERE is_active = TRUE;
