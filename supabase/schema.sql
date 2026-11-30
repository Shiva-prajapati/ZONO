-- ==============================================================================
-- ZONO Premium Private Messaging Platform - PostgreSQL Schema & RLS Policies
-- Complete Production Database Migration with Instagram-Like Search & Trigrams
-- ==============================================================================

-- 1. Enable Required Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- 2. PROFILES TABLE (Linked to auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    phone VARCHAR(32) UNIQUE NOT NULL,
    username VARCHAR(32) UNIQUE NOT NULL,
    display_name VARCHAR(64) NOT NULL,
    gender VARCHAR(30) DEFAULT 'Prefer not to say',
    avatar_url TEXT,
    bio TEXT DEFAULT '',
    recovery_email VARCHAR(255),
    is_online BOOLEAN DEFAULT false,
    last_seen_at TIMESTAMPTZ DEFAULT NOW(),
    discoverable BOOLEAN DEFAULT true,
    show_online_status BOOLEAN DEFAULT true,
    show_read_receipts BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- B-Tree & Trigram Indexes for Lightning-Fast Search
CREATE INDEX IF NOT EXISTS idx_profiles_username_lower ON public.profiles(LOWER(username));
CREATE INDEX IF NOT EXISTS idx_profiles_display_name_lower ON public.profiles(LOWER(display_name));
CREATE INDEX IF NOT EXISTS idx_profiles_username_trgm ON public.profiles USING gin (username gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_profiles_display_name_trgm ON public.profiles USING gin (display_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_profiles_phone ON public.profiles(phone);
CREATE INDEX IF NOT EXISTS idx_profiles_discoverable ON public.profiles(discoverable);

-- 3. CONVERSATIONS TABLE (One-to-One Private Chat Rooms)
CREATE TABLE IF NOT EXISTS public.conversations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user1_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    user2_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    last_message_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_conversation_participants UNIQUE (user1_id, user2_id),
    CONSTRAINT check_different_participants CHECK (user1_id <> user2_id)
);

CREATE INDEX IF NOT EXISTS idx_conv_user1 ON public.conversations(user1_id);
CREATE INDEX IF NOT EXISTS idx_conv_user2 ON public.conversations(user2_id);
CREATE INDEX IF NOT EXISTS idx_conv_last_msg ON public.conversations(last_message_at DESC);

-- 4. CONVERSATION MEMBERS (Per-user chat preferences & unread counters)
CREATE TABLE IF NOT EXISTS public.conversation_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    joined_at TIMESTAMPTZ DEFAULT NOW(),
    last_read_at TIMESTAMPTZ DEFAULT NOW(),
    is_favorite BOOLEAN DEFAULT false,
    is_muted BOOLEAN DEFAULT false,
    CONSTRAINT unique_conversation_member UNIQUE (conversation_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_conv_members_user ON public.conversation_members(user_id);
CREATE INDEX IF NOT EXISTS idx_conv_members_conv ON public.conversation_members(conversation_id);

-- 5. MESSAGES TABLE
CREATE TABLE IF NOT EXISTS public.messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    reply_to_id UUID REFERENCES public.messages(id) ON DELETE SET NULL,
    status VARCHAR(20) DEFAULT 'sent' CHECK (status IN ('sent', 'delivered', 'read')),
    is_deleted BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_conv_created ON public.messages(conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_messages_sender ON public.messages(sender_id);

-- 6. MESSAGE ATTACHMENTS (Photos & Media)
CREATE TABLE IF NOT EXISTS public.message_attachments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    message_id UUID NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
    file_url TEXT NOT NULL,
    file_type VARCHAR(32) NOT NULL,
    file_name TEXT NOT NULL,
    file_size BIGINT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_attachments_msg ON public.message_attachments(message_id);

-- 7. OUR MOMENTS (Private Shared Photo Gallery)
CREATE TABLE IF NOT EXISTS public.moments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    conversation_id UUID REFERENCES public.conversations(id) ON DELETE SET NULL,
    image_url TEXT NOT NULL,
    caption TEXT,
    is_favorite BOOLEAN DEFAULT false,
    taken_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_moments_user ON public.moments(user_id);
CREATE INDEX IF NOT EXISTS idx_moments_conv ON public.moments(conversation_id);
CREATE INDEX IF NOT EXISTS idx_moments_created ON public.moments(created_at DESC);

-- 8. USER BLOCKS
CREATE TABLE IF NOT EXISTS public.user_blocks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    blocker_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    blocked_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_user_block UNIQUE (blocker_id, blocked_id),
    CONSTRAINT check_different_block_users CHECK (blocker_id <> blocked_id)
);

CREATE INDEX IF NOT EXISTS idx_blocks_blocker ON public.user_blocks(blocker_id);
CREATE INDEX IF NOT EXISTS idx_blocks_blocked ON public.user_blocks(blocked_id);

-- 9. USER REPORTS
CREATE TABLE IF NOT EXISTS public.user_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    reporter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    reported_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    reason VARCHAR(100) NOT NULL,
    details TEXT,
    status VARCHAR(20) DEFAULT 'pending',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 10. USER SETTINGS
CREATE TABLE IF NOT EXISTS public.user_settings (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    notifications_enabled BOOLEAN DEFAULT true,
    preview_notifications BOOLEAN DEFAULT false,
    sound_enabled BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 11. DEVICE SESSIONS
CREATE TABLE IF NOT EXISTS public.device_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    device_name VARCHAR(120) NOT NULL,
    browser VARCHAR(100),
    ip_address VARCHAR(45),
    is_current BOOLEAN DEFAULT false,
    last_active_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_device_sessions_user ON public.device_sessions(user_id);

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ==============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_sessions ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if any to avoid errors on rerun
DO $$
BEGIN
    DROP POLICY IF EXISTS "Profiles are viewable if discoverable or connected" ON public.profiles;
    DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
    DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
    DROP POLICY IF EXISTS "Users can view their own conversations" ON public.conversations;
    DROP POLICY IF EXISTS "Users can create conversations they belong to" ON public.conversations;
    DROP POLICY IF EXISTS "Users can update their conversations" ON public.conversations;
    DROP POLICY IF EXISTS "Users can view conversation members of their chats" ON public.conversation_members;
    DROP POLICY IF EXISTS "Users can manage their own conversation membership" ON public.conversation_members;
    DROP POLICY IF EXISTS "Users can view messages in their conversations" ON public.messages;
    DROP POLICY IF EXISTS "Users can send messages to their conversations" ON public.messages;
    DROP POLICY IF EXISTS "Users can update own messages" ON public.messages;
    DROP POLICY IF EXISTS "Users can view attachments in their conversations" ON public.message_attachments;
    DROP POLICY IF EXISTS "Users can insert attachments for their messages" ON public.message_attachments;
    DROP POLICY IF EXISTS "Users can view moments of self or chat partner" ON public.moments;
    DROP POLICY IF EXISTS "Users can create their own moments" ON public.moments;
    DROP POLICY IF EXISTS "Users can update/delete their own moments" ON public.moments;
    DROP POLICY IF EXISTS "Users can manage their own blocks" ON public.user_blocks;
    DROP POLICY IF EXISTS "Users can insert reports" ON public.user_reports;
    DROP POLICY IF EXISTS "Users can manage their own settings" ON public.user_settings;
    DROP POLICY IF EXISTS "Users can view and manage their own sessions" ON public.device_sessions;
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;

-- PROFILES POLICIES
CREATE POLICY "Profiles are viewable if discoverable or connected" 
ON public.profiles FOR SELECT 
TO authenticated 
USING (
    discoverable = true 
    OR id = auth.uid()
    OR EXISTS (
        SELECT 1 FROM public.conversations 
        WHERE (user1_id = auth.uid() AND user2_id = profiles.id)
           OR (user2_id = auth.uid() AND user1_id = profiles.id)
    )
);

CREATE POLICY "Users can insert their own profile" 
ON public.profiles FOR INSERT 
TO authenticated 
WITH CHECK (id = auth.uid());

CREATE POLICY "Users can update own profile" 
ON public.profiles FOR UPDATE 
TO authenticated 
USING (id = auth.uid())
WITH CHECK (id = auth.uid());

-- CONVERSATIONS POLICIES
CREATE POLICY "Users can view their own conversations" 
ON public.conversations FOR SELECT 
TO authenticated 
USING (user1_id = auth.uid() OR user2_id = auth.uid());

CREATE POLICY "Users can create conversations they belong to" 
ON public.conversations FOR INSERT 
TO authenticated 
WITH CHECK (user1_id = auth.uid() OR user2_id = auth.uid());

CREATE POLICY "Users can update their conversations" 
ON public.conversations FOR UPDATE 
TO authenticated 
USING (user1_id = auth.uid() OR user2_id = auth.uid());

-- CONVERSATION MEMBERS POLICIES
CREATE POLICY "Users can view conversation members of their chats" 
ON public.conversation_members FOR SELECT 
TO authenticated 
USING (
    user_id = auth.uid() 
    OR conversation_id IN (
        SELECT id FROM public.conversations 
        WHERE user1_id = auth.uid() OR user2_id = auth.uid()
    )
);

CREATE POLICY "Users can manage their own conversation membership" 
ON public.conversation_members FOR ALL 
TO authenticated 
USING (user_id = auth.uid());

-- MESSAGES POLICIES
CREATE POLICY "Users can view messages in their conversations" 
ON public.messages FOR SELECT 
TO authenticated 
USING (
    conversation_id IN (
        SELECT id FROM public.conversations 
        WHERE user1_id = auth.uid() OR user2_id = auth.uid()
    )
    AND NOT EXISTS (
        SELECT 1 FROM public.user_blocks 
        WHERE (blocker_id = auth.uid() AND blocked_id = messages.sender_id)
    )
);

CREATE POLICY "Users can send messages to their conversations" 
ON public.messages FOR INSERT 
TO authenticated 
WITH CHECK (
    sender_id = auth.uid()
    AND conversation_id IN (
        SELECT id FROM public.conversations 
        WHERE user1_id = auth.uid() OR user2_id = auth.uid()
    )
    AND NOT EXISTS (
        SELECT 1 FROM public.user_blocks 
        WHERE (blocker_id = auth.uid() AND blocked_id = sender_id)
           OR (blocker_id = sender_id AND blocked_id = auth.uid())
    )
);

CREATE POLICY "Users can update own messages" 
ON public.messages FOR UPDATE 
TO authenticated 
USING (
    sender_id = auth.uid() 
    OR conversation_id IN (
        SELECT id FROM public.conversations 
        WHERE user1_id = auth.uid() OR user2_id = auth.uid()
    )
);

-- MESSAGE ATTACHMENTS POLICIES
CREATE POLICY "Users can view attachments in their conversations" 
ON public.message_attachments FOR SELECT 
TO authenticated 
USING (
    message_id IN (
        SELECT id FROM public.messages 
        WHERE conversation_id IN (
            SELECT id FROM public.conversations 
            WHERE user1_id = auth.uid() OR user2_id = auth.uid()
        )
    )
);

CREATE POLICY "Users can insert attachments for their messages" 
ON public.message_attachments FOR INSERT 
TO authenticated 
WITH CHECK (
    message_id IN (
        SELECT id FROM public.messages WHERE sender_id = auth.uid()
    )
);

-- MOMENTS POLICIES
CREATE POLICY "Users can view moments of self or chat partner" 
ON public.moments FOR SELECT 
TO authenticated 
USING (
    user_id = auth.uid()
    OR conversation_id IN (
        SELECT id FROM public.conversations 
        WHERE user1_id = auth.uid() OR user2_id = auth.uid()
    )
);

CREATE POLICY "Users can create their own moments" 
ON public.moments FOR INSERT 
TO authenticated 
WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can update/delete their own moments" 
ON public.moments FOR ALL 
TO authenticated 
USING (user_id = auth.uid());

-- USER BLOCKS POLICIES
CREATE POLICY "Users can manage their own blocks" 
ON public.user_blocks FOR ALL 
TO authenticated 
USING (blocker_id = auth.uid())
WITH CHECK (blocker_id = auth.uid());

-- USER REPORTS POLICIES
CREATE POLICY "Users can insert reports" 
ON public.user_reports FOR INSERT 
TO authenticated 
WITH CHECK (reporter_id = auth.uid());

-- USER SETTINGS POLICIES
CREATE POLICY "Users can manage their own settings" 
ON public.user_settings FOR ALL 
TO authenticated 
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

-- DEVICE SESSIONS POLICIES
CREATE POLICY "Users can view and manage their own sessions" 
ON public.device_sessions FOR ALL 
TO authenticated 
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

-- ==============================================================================
-- 12. INSTANT INSTAGRAM-LIKE SEARCH RPC FUNCTION
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.search_users(
    search_query TEXT,
    current_user_id UUID,
    result_limit INT DEFAULT 20
)
RETURNS TABLE (
    id UUID,
    username VARCHAR,
    display_name VARCHAR,
    avatar_url TEXT,
    bio TEXT,
    is_online BOOLEAN,
    last_seen_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
    SELECT 
        p.id,
        p.username,
        p.display_name,
        p.avatar_url,
        p.bio,
        CASE WHEN p.show_online_status THEN p.is_online ELSE false END as is_online,
        p.last_seen_at
    FROM public.profiles p
    WHERE p.discoverable = true
      AND p.id <> current_user_id
      AND NOT EXISTS (
          SELECT 1 FROM public.user_blocks b 
          WHERE (b.blocker_id = current_user_id AND b.blocked_id = p.id)
             OR (b.blocker_id = p.id AND b.blocked_id = current_user_id)
      )
      AND (
          p.username ILIKE '%' || TRIM(search_query) || '%'
          OR p.display_name ILIKE '%' || TRIM(search_query) || '%'
      )
    ORDER BY 
        CASE 
            WHEN LOWER(p.username) = LOWER(TRIM(search_query)) THEN 1
            WHEN LOWER(p.display_name) = LOWER(TRIM(search_query)) THEN 2
            WHEN LOWER(p.username) LIKE LOWER(TRIM(search_query)) || '%' THEN 3
            WHEN LOWER(p.display_name) LIKE LOWER(TRIM(search_query)) || '%' THEN 4
            ELSE 5
        END,
        p.username ASC
    LIMIT result_limit;
$$;

-- ==============================================================================
-- 13. AUTOMATIC PROFILE CREATION TRIGGER ON AUTH.USERS SIGNUP
-- ==============================================================================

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
        id,
        phone,
        username,
        display_name,
        gender,
        avatar_url,
        recovery_email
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

    INSERT INTO public.user_settings (user_id)
    VALUES (NEW.id)
    ON CONFLICT (user_id) DO NOTHING;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ==============================================================================
-- 14. SYNC EXISTING AUTH.USERS INTO PROFILES TABLE
-- ==============================================================================
INSERT INTO public.profiles (
    id,
    phone,
    username,
    display_name,
    gender,
    avatar_url,
    recovery_email,
    discoverable,
    is_online
)
SELECT 
    id,
    COALESCE(NULLIF(raw_user_meta_data->>'phone', ''), '+91' || substring(id::text, 1, 10)),
    COALESCE(NULLIF(raw_user_meta_data->>'username', ''), 'user_' || substring(id::text, 1, 8)),
    COALESCE(NULLIF(raw_user_meta_data->>'display_name', ''), 'User'),
    COALESCE(raw_user_meta_data->>'gender', 'Prefer not to say'),
    raw_user_meta_data->>'avatar_url',
    raw_user_meta_data->>'recovery_email',
    true,
    false
FROM auth.users
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.user_settings (user_id)
SELECT id FROM auth.users
ON CONFLICT (user_id) DO NOTHING;

-- Enable Realtime publication
DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;
