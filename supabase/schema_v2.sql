-- ==============================================================================
-- ZONO v2.0 Upgrade Migration (Additive & Idempotent)
-- Themes, WhatsApp Delivery/Read Receipts, Presence, Web Push, Advanced Chat & Couple Space
-- ==============================================================================

-- 1. PROFILES ADDITIONS
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS show_last_seen BOOLEAN DEFAULT true,
    ADD COLUMN IF NOT EXISTS activity_status VARCHAR(32) DEFAULT 'idle';

-- 2. USER SETTINGS ADDITIONS (Default Theme: Romantic Light)
ALTER TABLE public.user_settings
    ADD COLUMN IF NOT EXISTS theme VARCHAR(16) DEFAULT 'light',
    ADD COLUMN IF NOT EXISTS vibration_enabled BOOLEAN DEFAULT true,
    ADD COLUMN IF NOT EXISTS chat_wallpaper VARCHAR(40) DEFAULT 'romantic-default';

UPDATE public.user_settings SET theme = 'light' WHERE theme IS NULL;

-- 3. CONVERSATION MEMBERS ADDITIONS
ALTER TABLE public.conversation_members
    ADD COLUMN IF NOT EXISTS wallpaper VARCHAR(40),
    ADD COLUMN IF NOT EXISTS partner_nickname VARCHAR(64);

-- 4. MESSAGES ADDITIONS (Delivery/Read timestamps, Edit, Pin, Star, Reactions, Delete-For-Me, Client Idempotency)
ALTER TABLE public.messages
    ADD COLUMN IF NOT EXISTS client_id VARCHAR(80),
    ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN DEFAULT false,
    ADD COLUMN IF NOT EXISTS deleted_for_user_ids UUID[] DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS starred_by UUID[] DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS reactions JSONB DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_messages_client_id ON public.messages(client_id);
CREATE INDEX IF NOT EXISTS idx_messages_pinned ON public.messages(conversation_id, is_pinned) WHERE is_pinned = true;

-- 5. MESSAGE ATTACHMENTS ADDITIONS
ALTER TABLE public.message_attachments
    ADD COLUMN IF NOT EXISTS duration_seconds INT DEFAULT 0;

-- 6. WEB PUSH SUBSCRIPTIONS
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    endpoint TEXT UNIQUE NOT NULL,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    device_name VARCHAR(120),
    user_agent TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_push_subs_user ON public.push_subscriptions(user_id);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    DROP POLICY IF EXISTS "Users can manage own push subscriptions" ON public.push_subscriptions;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

CREATE POLICY "Users can manage own push subscriptions"
ON public.push_subscriptions FOR ALL
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

-- 7. COUPLE SPACES
CREATE TABLE IF NOT EXISTS public.couple_spaces (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user1_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    user2_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    conversation_id UUID REFERENCES public.conversations(id) ON DELETE SET NULL,
    couple_title VARCHAR(80) DEFAULT 'Our Little World',
    anniversary_date DATE,
    nickname_for_user1 VARCHAR(64),
    nickname_for_user2 VARCHAR(64),
    welcome_note TEXT,
    theme_accent VARCHAR(32) DEFAULT 'rose',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_couple_pair UNIQUE (user1_id, user2_id),
    CONSTRAINT check_couple_diff CHECK (user1_id <> user2_id)
);

CREATE INDEX IF NOT EXISTS idx_couple_user1 ON public.couple_spaces(user1_id);
CREATE INDEX IF NOT EXISTS idx_couple_user2 ON public.couple_spaces(user2_id);

ALTER TABLE public.couple_spaces ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    DROP POLICY IF EXISTS "Couple members manage own couple space" ON public.couple_spaces;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

CREATE POLICY "Couple members manage own couple space"
ON public.couple_spaces FOR ALL
TO authenticated
USING (user1_id = auth.uid() OR user2_id = auth.uid())
WITH CHECK (user1_id = auth.uid() OR user2_id = auth.uid());

-- 8. LOVE NOTES
CREATE TABLE IF NOT EXISTS public.love_notes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    couple_id UUID NOT NULL REFERENCES public.couple_spaces(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title VARCHAR(100),
    content TEXT NOT NULL,
    mood VARCHAR(32) DEFAULT 'romantic',
    is_pinned BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_love_notes_couple ON public.love_notes(couple_id, created_at DESC);

ALTER TABLE public.love_notes ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    DROP POLICY IF EXISTS "Couple members manage love notes" ON public.love_notes;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

CREATE POLICY "Couple members manage love notes"
ON public.love_notes FOR ALL
TO authenticated
USING (
    couple_id IN (
        SELECT id FROM public.couple_spaces
        WHERE user1_id = auth.uid() OR user2_id = auth.uid()
    )
)
WITH CHECK (
    author_id = auth.uid()
    AND couple_id IN (
        SELECT id FROM public.couple_spaces
        WHERE user1_id = auth.uid() OR user2_id = auth.uid()
    )
);

-- 9. SPECIAL DATES & REMINDERS
CREATE TABLE IF NOT EXISTS public.special_dates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    couple_id UUID NOT NULL REFERENCES public.couple_spaces(id) ON DELETE CASCADE,
    created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title VARCHAR(100) NOT NULL,
    event_date DATE NOT NULL,
    category VARCHAR(32) DEFAULT 'milestone',
    is_yearly BOOLEAN DEFAULT true,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_special_dates_couple ON public.special_dates(couple_id, event_date ASC);

ALTER TABLE public.special_dates ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    DROP POLICY IF EXISTS "Couple members manage special dates" ON public.special_dates;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

CREATE POLICY "Couple members manage special dates"
ON public.special_dates FOR ALL
TO authenticated
USING (
    couple_id IN (
        SELECT id FROM public.couple_spaces
        WHERE user1_id = auth.uid() OR user2_id = auth.uid()
    )
)
WITH CHECK (
    created_by = auth.uid()
    AND couple_id IN (
        SELECT id FROM public.couple_spaces
        WHERE user1_id = auth.uid() OR user2_id = auth.uid()
    )
);

-- 10. UPDATE NEW USER TRIGGER DEFAULT THEME
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    normalized_phone TEXT;
    assigned_username TEXT;
    assigned_display_name TEXT;
    assigned_gender TEXT;
    assigned_avatar TEXT;
    assigned_recovery TEXT;
BEGIN
    normalized_phone := COALESCE(NEW.phone, NEW.raw_user_meta_data->>'phone');
    assigned_username := COALESCE(NEW.raw_user_meta_data->>'username', 'user_' || substring(NEW.id::text, 1, 8));
    assigned_display_name := COALESCE(NEW.raw_user_meta_data->>'display_name', assigned_username);
    assigned_gender := COALESCE(NEW.raw_user_meta_data->>'gender', 'Prefer not to say');
    assigned_avatar := NEW.raw_user_meta_data->>'avatar_url';
    assigned_recovery := NEW.raw_user_meta_data->>'recovery_email';

    INSERT INTO public.profiles (
        id, phone, username, display_name, gender, avatar_url, recovery_email
    )
    VALUES (
        NEW.id,
        COALESCE(normalized_phone, '+910000000000'),
        assigned_username,
        assigned_display_name,
        assigned_gender,
        assigned_avatar,
        assigned_recovery
    )
    ON CONFLICT (id) DO UPDATE SET
        phone = EXCLUDED.phone,
        username = EXCLUDED.username,
        display_name = EXCLUDED.display_name,
        gender = EXCLUDED.gender,
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url),
        recovery_email = COALESCE(EXCLUDED.recovery_email, public.profiles.recovery_email),
        updated_at = NOW();

    INSERT INTO public.user_settings (user_id, theme)
    VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'theme', 'light'))
    ON CONFLICT (user_id) DO NOTHING;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 11. REALTIME PUBLICATION FOR NEW TABLES
DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.couple_spaces;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.love_notes;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.special_dates;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.moments;
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;
