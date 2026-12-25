-- Add Google OAuth 2.0 support & server-side CSRF/PKCE state storage.
-- Existing local accounts keep profile_completed = TRUE.
-- New OAuth accounts start with phone = NULL, password_hash = NULL,
-- role = 'user', and profile_completed = FALSE until phone completion.

ALTER TABLE users
    ALTER COLUMN phone DROP NOT NULL,
    ALTER COLUMN password_hash DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS auth_provider TEXT NOT NULL DEFAULT 'local',
    ADD COLUMN IF NOT EXISTS oauth_subject TEXT,
    ADD COLUMN IF NOT EXISTS avatar_url TEXT,
    ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS profile_completed BOOLEAN NOT NULL DEFAULT TRUE;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'users_auth_provider_check'
    ) THEN
        ALTER TABLE users
            ADD CONSTRAINT users_auth_provider_check
            CHECK (auth_provider IN ('local', 'google'));
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_oauth_provider_subject
    ON users (auth_provider, oauth_subject)
    WHERE oauth_subject IS NOT NULL;

-- Short-lived, single-use OAuth state & PKCE verifier store.
CREATE TABLE IF NOT EXISTS oauth_states (
    state TEXT PRIMARY KEY,
    provider TEXT NOT NULL CHECK (provider IN ('google')),
    pkce_verifier TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_oauth_states_expires_at
    ON oauth_states (expires_at);

ALTER TABLE oauth_states ENABLE ROW LEVEL SECURITY;
