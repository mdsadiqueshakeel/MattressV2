-- Password reset tokens (stores SHA-256 hashes only, never raw tokens).

CREATE TABLE IF NOT EXISTS password_resets (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_password_resets_user_active
    ON password_resets (user_id)
    WHERE used_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_password_resets_expires_at
    ON password_resets (expires_at);

-- Enable RLS so Supabase Data API cannot expose reset token hashes.
ALTER TABLE password_resets ENABLE ROW LEVEL SECURITY;
