-- ==============================================================================
-- ZONO v6.0 Migration (Additive & Idempotent)
-- Our Universe, Partner Invitations, 6-Digit Chat Lock, 6 Couple Features
-- ==============================================================================

-- 1. EXTEND COUPLE SPACES FOR EXPLICIT RELATIONSHIP LIFECYCLE
ALTER TABLE public.couple_spaces
    ADD COLUMN IF NOT EXISTS status VARCHAR(24) DEFAULT 'active',
    ADD COLUMN IF NOT EXISTS active_epoch BIGINT DEFAULT 1,
    ADD COLUMN IF NOT EXISTS ended_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_couple_spaces_active_status
    ON public.couple_spaces(user1_id, user2_id, status);

-- 2. PARTNER INVITATIONS (CONSENT-REQUIRED PARTNER LINKING)
CREATE TABLE IF NOT EXISTS public.universe_invitations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    status VARCHAR(24) NOT NULL DEFAULT 'pending',
    mode VARCHAR(24) NOT NULL DEFAULT 'add',
    couple_id UUID REFERENCES public.couple_spaces(id) ON DELETE SET NULL,
    responded_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT check_invite_users_diff CHECK (sender_id <> recipient_id)
);

CREATE INDEX IF NOT EXISTS idx_universe_invites_sender ON public.universe_invitations(sender_id, status);
CREATE INDEX IF NOT EXISTS idx_universe_invites_recipient ON public.universe_invitations(recipient_id, status);

ALTER TABLE public.universe_invitations ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
    DROP POLICY IF EXISTS "Users manage own universe invitations" ON public.universe_invitations;
EXCEPTION WHEN OTHERS THEN NULL; END $$;

CREATE POLICY "Users manage own universe invitations"
ON public.universe_invitations FOR ALL TO authenticated
USING (sender_id = auth.uid() OR recipient_id = auth.uid())
WITH CHECK (sender_id = auth.uid() OR recipient_id = auth.uid());

-- 3. PERSONAL PER-USER 6-DIGIT CHAT LOCK & VAULT PIN (STRICT OWNER-ONLY ACCESS)
CREATE TABLE IF NOT EXISTS public.universe_chat_locks (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    conversation_id UUID REFERENCES public.conversations(id) ON DELETE SET NULL,
    pin_hash TEXT NOT NULL,
    pin_salt TEXT NOT NULL,
    pin_version BIGINT NOT NULL DEFAULT 1,
    failed_attempts INT NOT NULL DEFAULT 0,
    locked_until TIMESTAMPTZ,
    auto_lock_seconds INT NOT NULL DEFAULT 120,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.universe_chat_locks ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.secret_vault_pins (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    pin_hash TEXT NOT NULL,
    pin_salt TEXT NOT NULL,
    pin_version BIGINT NOT NULL DEFAULT 1,
    failed_attempts INT NOT NULL DEFAULT 0,
    locked_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.secret_vault_pins ENABLE ROW LEVEL SECURITY;

-- 4. SHARED MEMORIES, TIME CAPSULES, DAILY CONNECTION, FEEL YOU, SECRET VAULT
CREATE TABLE IF NOT EXISTS public.universe_memories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    couple_id UUID NOT NULL REFERENCES public.couple_spaces(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title VARCHAR(140) NOT NULL,
    description TEXT,
    memory_date DATE NOT NULL DEFAULT CURRENT_DATE,
    media_bucket VARCHAR(64) NOT NULL DEFAULT 'moments',
    media_path TEXT NOT NULL,
    media_type VARCHAR(16) NOT NULL DEFAULT 'image',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.time_capsules (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    couple_id UUID NOT NULL REFERENCES public.couple_spaces(id) ON DELETE CASCADE,
    creator_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title VARCHAR(140) NOT NULL,
    message TEXT NOT NULL,
    media_path TEXT,
    media_type VARCHAR(16),
    media_name VARCHAR(255),
    unlock_at TIMESTAMPTZ NOT NULL,
    opened_at TIMESTAMPTZ,
    notified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.daily_answers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    couple_id UUID NOT NULL REFERENCES public.couple_spaces(id) ON DELETE CASCADE,
    question_date DATE NOT NULL,
    question_id VARCHAR(64) NOT NULL,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    answer TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_daily_user_answer UNIQUE (couple_id, question_date, user_id)
);

CREATE TABLE IF NOT EXISTS public.universe_moods (
    couple_id UUID NOT NULL REFERENCES public.couple_spaces(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    mood VARCHAR(32) NOT NULL,
    note VARCHAR(160),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (couple_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.secret_vault_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    couple_id UUID NOT NULL REFERENCES public.couple_spaces(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    item_type VARCHAR(24) NOT NULL DEFAULT 'note',
    title VARCHAR(140) NOT NULL,
    content TEXT,
    media_path TEXT,
    media_type VARCHAR(16),
    media_name VARCHAR(255),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_universe_memories_couple ON public.universe_memories(couple_id, memory_date DESC);
CREATE INDEX IF NOT EXISTS idx_time_capsules_couple ON public.time_capsules(couple_id, unlock_at ASC);
CREATE INDEX IF NOT EXISTS idx_daily_answers_couple ON public.daily_answers(couple_id, question_date DESC);
CREATE INDEX IF NOT EXISTS idx_secret_vault_items_couple ON public.secret_vault_items(couple_id, created_at DESC);

ALTER TABLE public.universe_memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.time_capsules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.universe_moods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.secret_vault_items ENABLE ROW LEVEL SECURITY;

-- Note: Sensitive time capsule / vault / chat lock tables intentionally omit broad direct client RLS
-- so all reads & mutations flow strictly through Next.js API routes enforcing unlock dates,
-- mutual daily answers, and verified 6-digit scrypt PIN tokens.
