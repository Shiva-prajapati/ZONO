-- ==============================================================================
-- ZONO v7.0 Migration (Additive & Idempotent)
-- Per-User Conversation Clear, Per-User Call History Management & 24h Photo Moments
-- ==============================================================================

-- 1. PER-USER CONVERSATION CLEARED CUTOFF (Never deletes shared messages for partner)
ALTER TABLE public.conversation_members
    ADD COLUMN IF NOT EXISTS cleared_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_conv_members_user_cleared
    ON public.conversation_members(user_id, conversation_id, cleared_at);

-- 2. PER-USER CALL HISTORY VISIBILITY (Private clear/delete per user account)
CREATE TABLE IF NOT EXISTS public.user_call_visibility (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    cleared_before TIMESTAMPTZ,
    hidden_call_ids TEXT[] NOT NULL DEFAULT '{}',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.user_call_visibility ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
    DROP POLICY IF EXISTS "Users manage own call visibility" ON public.user_call_visibility;
EXCEPTION WHEN OTHERS THEN NULL; END $$;

CREATE POLICY "Users manage own call visibility"
ON public.user_call_visibility FOR ALL TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

-- 3. 24-HOUR PHOTO-ONLY STATUS MOMENTS (Backend-enforced privacy + TTL)
CREATE TABLE IF NOT EXISTS public.status_moments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    storage_path TEXT NOT NULL,
    mime_type VARCHAR(32) NOT NULL DEFAULT 'image/webp',
    caption TEXT,
    audience VARCHAR(24) NOT NULL DEFAULT 'contacts' CHECK (audience IN ('contacts', 'selected', 'partner')),
    selected_viewer_ids UUID[] NOT NULL DEFAULT '{}',
    reaction_user_ids UUID[] NOT NULL DEFAULT '{}',
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_status_moments_active
    ON public.status_moments(expires_at DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_status_moments_user
    ON public.status_moments(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.status_moment_views (
    moment_id UUID NOT NULL REFERENCES public.status_moments(id) ON DELETE CASCADE,
    viewer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (moment_id, viewer_id)
);

ALTER TABLE public.status_moments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.status_moment_views ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
    DROP POLICY IF EXISTS "Owners manage own status moments" ON public.status_moments;
    DROP POLICY IF EXISTS "Authorized viewers read active status moments" ON public.status_moments;
    DROP POLICY IF EXISTS "Moment views visibility" ON public.status_moment_views;
EXCEPTION WHEN OTHERS THEN NULL; END $$;

CREATE POLICY "Owners manage own status moments"
ON public.status_moments FOR ALL TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

CREATE POLICY "Authorized viewers read active status moments"
ON public.status_moments FOR SELECT TO authenticated
USING (
    expires_at > NOW()
    AND (
        user_id = auth.uid()
        OR NOT EXISTS (
            SELECT 1 FROM public.user_blocks b
            WHERE (b.blocker_id = auth.uid() AND b.blocked_id = status_moments.user_id)
               OR (b.blocker_id = status_moments.user_id AND b.blocked_id = auth.uid())
        )
    )
    AND (
        user_id = auth.uid()
        OR (
            audience = 'partner'
            AND EXISTS (
                SELECT 1 FROM public.couple_spaces cs
                WHERE cs.status = 'active'
                  AND ((cs.user1_id = status_moments.user_id AND cs.user2_id = auth.uid())
                    OR (cs.user2_id = status_moments.user_id AND cs.user1_id = auth.uid()))
            )
        )
        OR (
            audience = 'selected'
            AND auth.uid() = ANY(selected_viewer_ids)
        )
        OR (
            audience = 'contacts'
            AND EXISTS (
                SELECT 1 FROM public.conversations c
                WHERE (c.user1_id = status_moments.user_id AND c.user2_id = auth.uid())
                   OR (c.user2_id = status_moments.user_id AND c.user1_id = auth.uid())
            )
        )
    )
);

CREATE POLICY "Moment views visibility"
ON public.status_moment_views FOR ALL TO authenticated
USING (
    viewer_id = auth.uid()
    OR EXISTS (
        SELECT 1 FROM public.status_moments sm
        WHERE sm.id = status_moment_views.moment_id AND sm.user_id = auth.uid()
    )
)
WITH CHECK (viewer_id = auth.uid());
