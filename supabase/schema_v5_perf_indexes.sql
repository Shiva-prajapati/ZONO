-- ZONO Performance Indexes (v5)
-- Safe idempotent indexes for fast conversation list loading, paginated message history,
-- delta message sync, unread counts, and search queries.

CREATE INDEX IF NOT EXISTS idx_messages_conv_created_desc
  ON public.messages (conversation_id, created_at DESC)
  WHERE is_deleted = false;

CREATE INDEX IF NOT EXISTS idx_messages_conv_updated_asc
  ON public.messages (conversation_id, updated_at ASC);

CREATE INDEX IF NOT EXISTS idx_messages_unread_fast
  ON public.messages (conversation_id, sender_id, status)
  WHERE is_deleted = false AND status <> 'read';

CREATE INDEX IF NOT EXISTS idx_conversations_user1_last
  ON public.conversations (user1_id, last_message_at DESC);

CREATE INDEX IF NOT EXISTS idx_conversations_user2_last
  ON public.conversations (user2_id, last_message_at DESC);

CREATE INDEX IF NOT EXISTS idx_conversation_members_user_conv
  ON public.conversation_members (user_id, conversation_id);

CREATE INDEX IF NOT EXISTS idx_profiles_display_name_lower
  ON public.profiles (LOWER(display_name));
