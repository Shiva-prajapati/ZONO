-- ==============================================================================
-- ZONO v8.0 Additive Migration (Safe & Idempotent)
-- Us Space (Invite-only Scoped Pairing), Our Timeline, Next Call / Next Date,
-- and Reminder Deduplication. Existing accounts, chats, media, and settings stay
-- completely untouched.
-- ==============================================================================

-- 1. US SPACES (SCOPED PER CONVERSATION, INVITE-ONLY CONSENT)
CREATE TABLE IF NOT EXISTS public.us_spaces (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
    user1_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    user2_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    status VARCHAR(24) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'accepted', 'expired', 'revoked', 'disconnected')),
    epoch INT NOT NULL DEFAULT 1,
    created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    disconnected_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    disconnected_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT check_us_space_users_diff CHECK (user1_id <> user2_id)
);

-- At most one active/pending space per conversation at a time
CREATE UNIQUE INDEX IF NOT EXISTS idx_us_spaces_unique_open_conv
    ON public.us_spaces(conversation_id)
    WHERE status IN ('pending', 'accepted');

CREATE INDEX IF NOT EXISTS idx_us_spaces_conv_status
    ON public.us_spaces(conversation_id, status, updated_at DESC);

ALTER TABLE public.us_spaces ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
    DROP POLICY IF EXISTS "Participants view own us spaces" ON public.us_spaces;
EXCEPTION WHEN OTHERS THEN NULL; END $$;

CREATE POLICY "Participants view own us spaces"
ON public.us_spaces FOR SELECT TO authenticated
USING (
    (user1_id = auth.uid() OR user2_id = auth.uid())
    AND status <> 'disconnected'
);

DO $$ BEGIN
    DROP POLICY IF EXISTS "Participants update own non-disconnected us spaces" ON public.us_spaces;
EXCEPTION WHEN OTHERS THEN NULL; END $$;

CREATE POLICY "Participants update own non-disconnected us spaces"
ON public.us_spaces FOR UPDATE TO authenticated
USING (
    (user1_id = auth.uid() OR user2_id = auth.uid())
    AND status IN ('pending', 'accepted')
)
WITH CHECK (user1_id = auth.uid() OR user2_id = auth.uid());

-- 2. US SPACE SINGLE-USE EXPIRING INVITES
CREATE TABLE IF NOT EXISTS public.us_space_invites (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    space_id UUID NOT NULL REFERENCES public.us_spaces(id) ON DELETE CASCADE,
    conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    token_hash TEXT UNIQUE NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'accepted', 'declined', 'expired', 'revoked')),
    expires_at TIMESTAMPTZ NOT NULL,
    responded_at TIMESTAMPTZ,
    responded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT check_us_invite_users_diff CHECK (sender_id <> recipient_id)
);

CREATE INDEX IF NOT EXISTS idx_us_invites_conv_status
    ON public.us_space_invites(conversation_id, status, expires_at DESC);

ALTER TABLE public.us_space_invites ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
    DROP POLICY IF EXISTS "Invite participants manage invites" ON public.us_space_invites;
EXCEPTION WHEN OTHERS THEN NULL; END $$;

CREATE POLICY "Invite participants manage invites"
ON public.us_space_invites FOR SELECT TO authenticated
USING (sender_id = auth.uid() OR recipient_id = auth.uid());

-- 3. OUR TIMELINE (SHARED SAVED MESSAGES, PHOTOS & VOICE NOTES)
CREATE TABLE IF NOT EXISTS public.us_timeline_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    space_id UUID NOT NULL REFERENCES public.us_spaces(id) ON DELETE CASCADE,
    conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
    source_message_id UUID NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
    source_attachment_id UUID REFERENCES public.message_attachments(id) ON DELETE SET NULL,
    item_type VARCHAR(16) NOT NULL CHECK (item_type IN ('text', 'photo', 'voice')),
    saved_by_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    shared_note TEXT NOT NULL DEFAULT '',
    media_bucket VARCHAR(64),
    media_path TEXT,
    media_mime VARCHAR(120),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_us_timeline_space_message UNIQUE (space_id, source_message_id)
);

CREATE INDEX IF NOT EXISTS idx_us_timeline_space_created
    ON public.us_timeline_items(space_id, created_at DESC);

ALTER TABLE public.us_timeline_items ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
    DROP POLICY IF EXISTS "Accepted Us Space participants access timeline" ON public.us_timeline_items;
EXCEPTION WHEN OTHERS THEN NULL; END $$;

CREATE POLICY "Accepted Us Space participants access timeline"
ON public.us_timeline_items FOR ALL TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.us_spaces s
        WHERE s.id = us_timeline_items.space_id
          AND s.status = 'accepted'
          AND (s.user1_id = auth.uid() OR s.user2_id = auth.uid())
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.us_spaces s
        WHERE s.id = us_timeline_items.space_id
          AND s.status = 'accepted'
          AND (s.user1_id = auth.uid() OR s.user2_id = auth.uid())
    )
);

-- 4. NEXT CALL / NEXT DATE PLANS (UTC-STORED)
CREATE TABLE IF NOT EXISTS public.us_call_plans (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    space_id UUID NOT NULL REFERENCES public.us_spaces(id) ON DELETE CASCADE,
    conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
    plan_type VARCHAR(16) NOT NULL CHECK (plan_type IN ('voice', 'video', 'date')),
    status VARCHAR(24) NOT NULL DEFAULT 'proposed'
        CHECK (status IN ('proposed', 'countered', 'confirmed', 'declined', 'cancelled', 'completed')),
    proposed_by_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    last_updated_by_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    scheduled_for_utc TIMESTAMPTZ NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    reminder_version INT NOT NULL DEFAULT 1,
    cancelled_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    cancelled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_us_plans_space_sched
    ON public.us_call_plans(space_id, scheduled_for_utc ASC);

ALTER TABLE public.us_call_plans ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
    DROP POLICY IF EXISTS "Accepted Us Space participants access plans" ON public.us_call_plans;
EXCEPTION WHEN OTHERS THEN NULL; END $$;

CREATE POLICY "Accepted Us Space participants access plans"
ON public.us_call_plans FOR ALL TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.us_spaces s
        WHERE s.id = us_call_plans.space_id
          AND s.status = 'accepted'
          AND (s.user1_id = auth.uid() OR s.user2_id = auth.uid())
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.us_spaces s
        WHERE s.id = us_call_plans.space_id
          AND s.status = 'accepted'
          AND (s.user1_id = auth.uid() OR s.user2_id = auth.uid())
    )
);

-- 5. REMINDER DEDUPLICATION & CANCELLATION LEDGER
CREATE TABLE IF NOT EXISTS public.us_plan_reminders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    plan_id UUID NOT NULL REFERENCES public.us_call_plans(id) ON DELETE CASCADE,
    space_id UUID NOT NULL REFERENCES public.us_spaces(id) ON DELETE CASCADE,
    conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
    recipient_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    reminder_version INT NOT NULL,
    remind_at_utc TIMESTAMPTZ NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'scheduled'
        CHECK (status IN ('scheduled', 'sent', 'cancelled', 'superseded')),
    dedup_key TEXT UNIQUE NOT NULL,
    sent_at TIMESTAMPTZ,
    cancelled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_us_reminders_due
    ON public.us_plan_reminders(status, remind_at_utc ASC);

ALTER TABLE public.us_plan_reminders ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
    DROP POLICY IF EXISTS "Recipients view own reminders" ON public.us_plan_reminders;
EXCEPTION WHEN OTHERS THEN NULL; END $$;

CREATE POLICY "Recipients view own reminders"
ON public.us_plan_reminders FOR SELECT TO authenticated
USING (recipient_user_id = auth.uid());
