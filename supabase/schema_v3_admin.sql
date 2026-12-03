-- ============================================================================
-- ZONO ADMIN & MODERATION SCHEMA (V3)
-- Strictly private tables: RLS enabled with ZERO anon/authenticated policies.
-- Accessible ONLY via server-side SUPABASE_SERVICE_ROLE_KEY.
-- ============================================================================

-- 1. ADMIN AUDIT LOGS (security events & account lifecycle actions only)
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    admin_id UUID,
    action VARCHAR(64) NOT NULL,
    target_user_id UUID,
    target_label VARCHAR(160),
    details JSONB DEFAULT '{}'::jsonb,
    ip_address VARCHAR(100),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created_at
    ON public.admin_audit_logs(created_at DESC);

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

-- 2. DELETED ACCOUNTS HISTORY (non-sensitive account deletion audit records)
CREATE TABLE IF NOT EXISTS public.deleted_accounts_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    original_user_id UUID NOT NULL,
    username VARCHAR(64) NOT NULL,
    display_name VARCHAR(120),
    phone VARCHAR(32),
    deleted_by UUID,
    reason VARCHAR(240),
    deleted_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_deleted_accounts_deleted_at
    ON public.deleted_accounts_history(deleted_at DESC);

ALTER TABLE public.deleted_accounts_history ENABLE ROW LEVEL SECURITY;

-- 3. ADMIN PREFERENCES (independent admin theme, auto-lock, display settings)
CREATE TABLE IF NOT EXISTS public.admin_settings (
    admin_id UUID PRIMARY KEY,
    theme VARCHAR(16) DEFAULT 'dark' CHECK (theme IN ('light', 'dark', 'system')),
    auto_lock_minutes INTEGER DEFAULT 15,
    compact_sidebar BOOLEAN DEFAULT false,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.admin_settings ENABLE ROW LEVEL SECURITY;

-- 4. ACCOUNT SUSPENSION FLAGS (optional mirror of auth app_metadata suspension)
CREATE TABLE IF NOT EXISTS public.user_account_flags (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    is_suspended BOOLEAN DEFAULT false,
    suspended_at TIMESTAMPTZ,
    suspended_by UUID,
    suspended_reason VARCHAR(240),
    last_force_logout_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.user_account_flags ENABLE ROW LEVEL SECURITY;
