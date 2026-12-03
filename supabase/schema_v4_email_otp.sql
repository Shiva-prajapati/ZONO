-- ============================================================================
-- ZONO EMAIL VERIFICATION, OTP & PASSWORD RECOVERY SCHEMA (V4)
-- Safely preserves existing immutable user IDs, chats, and accounts.
-- Drops manual unique-username UX requirement while preserving internal IDs.
-- ============================================================================

-- 1. ADD VERIFIED EMAIL METADATA COLUMNS TO PROFILES
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS email VARCHAR(255),
    ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT false,
    ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_email_unique
    ON public.profiles (lower(email))
    WHERE email IS NOT NULL AND email_verified = true;

-- Backfill existing recovery emails safely as unverified until user confirms via OTP
UPDATE public.profiles
SET email = lower(trim(recovery_email))
WHERE email IS NULL
  AND recovery_email IS NOT NULL
  AND trim(recovery_email) <> '';

-- 2. SECURE PERSISTENT EMAIL OTP CHALLENGES (RLS enabled, server-only)
CREATE TABLE IF NOT EXISTS public.email_otp_challenges (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    purpose VARCHAR(32) NOT NULL CHECK (purpose IN ('register', 'forgot_password', 'email_change')),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(32),
    otp_hash TEXT NOT NULL,
    attempts INTEGER DEFAULT 0,
    max_attempts INTEGER DEFAULT 5,
    resend_count INTEGER DEFAULT 0,
    expires_at TIMESTAMPTZ NOT NULL,
    resend_available_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    superseded BOOLEAN DEFAULT false,
    pending_payload JSONB,
    reset_token_hash TEXT,
    reset_token_expires_at TIMESTAMPTZ,
    reset_consumed_at TIMESTAMPTZ,
    ip_address VARCHAR(100),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_otp_lookup
    ON public.email_otp_challenges(email, purpose, created_at DESC);

ALTER TABLE public.email_otp_challenges ENABLE ROW LEVEL SECURITY;

-- 3. BREVO TRANSACTIONAL DELIVERY LOGS (never stores OTPs or passwords)
CREATE TABLE IF NOT EXISTS public.email_delivery_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    purpose VARCHAR(32) NOT NULL,
    recipient_email VARCHAR(255) NOT NULL,
    message_id VARCHAR(255),
    status VARCHAR(32) NOT NULL,
    error_message TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_delivery_logs_created_at
    ON public.email_delivery_logs(created_at DESC);

ALTER TABLE public.email_delivery_logs ENABLE ROW LEVEL SECURITY;

-- 4. UPDATE SEARCH FUNCTION TO PRIORITIZE FULL NAME WITHOUT REQUIRING USERNAME
CREATE OR REPLACE FUNCTION public.search_users(
    search_query TEXT,
    current_user_id UUID,
    result_limit INT DEFAULT 20
)
RETURNS TABLE (
    id UUID,
    username VARCHAR(32),
    display_name VARCHAR(100),
    avatar_url TEXT,
    bio TEXT,
    is_online BOOLEAN,
    show_online_status BOOLEAN,
    show_last_seen BOOLEAN,
    last_seen_at TIMESTAMPTZ
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        p.id,
        p.username,
        p.display_name,
        p.avatar_url,
        p.bio,
        p.is_online,
        p.show_online_status,
        p.show_last_seen,
        p.last_seen_at
    FROM public.profiles p
    WHERE p.discoverable = true
      AND p.id <> current_user_id
      AND (
          p.display_name ILIKE '%' || search_query || '%'
          OR p.username ILIKE '%' || search_query || '%'
      )
      AND NOT EXISTS (
          SELECT 1 FROM public.user_blocks b
          WHERE (b.blocker_id = current_user_id AND b.blocked_id = p.id)
             OR (b.blocker_id = p.id AND b.blocked_id = current_user_id)
      )
    ORDER BY
        CASE WHEN lower(p.display_name) = lower(search_query) THEN 0
             WHEN lower(p.display_name) LIKE lower(search_query) || '%' THEN 1
             ELSE 2
        END,
        p.is_online DESC,
        p.display_name ASC
    LIMIT result_limit;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
