'use client';

import { Conversation, Message, Profile, Moment } from '@/types/database';
import { supabase } from '@/lib/supabase';
import { RealtimeChannel } from '@supabase/supabase-js';

class ChatService {
  private activeChannels: Map<string, RealtimeChannel> = new Map();

  // --- Search Real Users (Fast Instagram-like Search with AbortSignal) ---
  public async searchUsers(query: string, currentUserId: string, signal?: AbortSignal): Promise<Profile[]> {
    const clean = query.trim();
    if (!clean) return [];

    try {
      // 1. Fetch from high-speed search endpoint
      const params = new URLSearchParams({
        q: clean,
        currentUserId: currentUserId || '',
      });

      const res = await fetch(`/api/users/search?${params.toString()}`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        signal,
      });

      if (res.ok) {
        const json = await res.json();
        if (json.users && Array.isArray(json.users)) {
          return json.users;
        }
      }

      // 2. Client-side fallback to Supabase query
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('discoverable', true)
        .neq('id', currentUserId)
        .or(`username.ilike.%${clean.toLowerCase()}%,display_name.ilike.%${clean.toLowerCase()}%`)
        .limit(20);

      if (error) {
        return [];
      }
      return data || [];
    } catch (err: any) {
      if (err.name === 'AbortError') {
        // Request was aborted by new keystroke, normal behavior
        return [];
      }
      console.warn('User search error:', err);
      return [];
    }
  }

  // --- Get Profile by ID ---
  public async getProfileById(userId: string): Promise<Profile | null> {
    try {
      // 1. Try server endpoint
      const res = await fetch(`/api/users/${userId}`);
      if (res.ok) {
        const json = await res.json();
        if (json.profile) return json.profile;
      }

      // 2. Direct Supabase query
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (error || !data) return null;
      return data;
    } catch {
      return null;
    }
  }

  // --- Conversations ---
  public async getConversations(userId: string): Promise<Conversation[]> {
    try {
      // 1. Try server endpoint
      const res = await fetch(`/api/conversations?userId=${userId}`);
      if (res.ok) {
        const json = await res.json();
        if (json.conversations && Array.isArray(json.conversations)) {
          // Attach other_user profiles
          const convs = json.conversations;
          const otherUserIds = convs.map((c: any) =>
            c.user1_id === userId ? c.user2_id : c.user1_id
          );
          const profiles = await Promise.all(
            otherUserIds.map((id: string) => this.getProfileById(id))
          );
          const profilesMap = new Map();
          profiles.forEach((p) => {
            if (p) profilesMap.set(p.id, p);
          });

          return convs.map((c: any) => {
            const otherId = c.user1_id === userId ? c.user2_id : c.user1_id;
            return {
              ...c,
              other_user: profilesMap.get(otherId),
            };
          });
        }
      }

      // 2. Direct Supabase query fallback
      const { data: convData, error } = await supabase
        .from('conversations')
        .select(`
          *,
          messages:messages(id, content, sender_id, created_at, status, is_deleted)
        `)
        .or(`user1_id.eq.${userId},user2_id.eq.${userId}`)
        .order('last_message_at', { ascending: false });

      if (error || !convData) {
        return [];
      }

      const otherUserIds = convData.map((c: any) =>
        c.user1_id === userId ? c.user2_id : c.user1_id
      );

      let profilesMap: Map<string, Profile> = new Map();
      if (otherUserIds.length > 0) {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('*')
          .in('id', otherUserIds);

        if (profiles) {
          profiles.forEach((p) => profilesMap.set(p.id, p));
        }
      }

      return convData.map((c: any) => {
        const otherUserId = c.user1_id === userId ? c.user2_id : c.user1_id;
        const otherUser = profilesMap.get(otherUserId);
        const validMessages = (c.messages || []).filter((m: any) => !m.is_deleted);
        const lastMsg = validMessages.length > 0 ? validMessages[validMessages.length - 1] : undefined;
        const unreadCount = validMessages.filter(
          (m: any) => m.sender_id !== userId && m.status !== 'read'
        ).length;

        return {
          id: c.id,
          user1_id: c.user1_id,
          user2_id: c.user2_id,
          last_message_at: c.last_message_at,
          created_at: c.created_at,
          updated_at: c.updated_at,
          other_user: otherUser,
          last_message: lastMsg,
          unread_count: unreadCount,
        };
      });
    } catch (err) {
      console.warn('Error fetching conversations:', err);
      return [];
    }
  }

  public async getConversationById(conversationId: string, currentUserId: string): Promise<Conversation | null> {
    try {
      // 1. Try server endpoint
      const res = await fetch(`/api/conversations?conversationId=${conversationId}`);
      if (res.ok) {
        const json = await res.json();
        if (json.conversation) {
          const conv = json.conversation;
          const otherUserId = conv.user1_id === currentUserId ? conv.user2_id : conv.user1_id;
          const otherUser = await this.getProfileById(otherUserId);
          return {
            ...conv,
            other_user: otherUser || undefined,
          };
        }
      }

      // 2. Direct Supabase query fallback
      const { data: conv, error } = await supabase
        .from('conversations')
        .select('*')
        .eq('id', conversationId)
        .maybeSingle();

      if (error || !conv) return null;

      const otherUserId = conv.user1_id === currentUserId ? conv.user2_id : conv.user1_id;
      const otherUser = await this.getProfileById(otherUserId);

      return {
        ...conv,
        other_user: otherUser || undefined,
      };
    } catch {
      return null;
    }
  }

  public async getOrCreateConversation(user1Id: string, user2Id: string): Promise<Conversation> {
    try {
      // 1. Try server endpoint (guaranteed to handle creation & prevent duplicates)
      const res = await fetch('/api/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user1Id, user2Id }),
      });

      if (res.ok) {
        const json = await res.json();
        if (json.conversation) {
          const otherId = json.conversation.user1_id === user1Id ? json.conversation.user2_id : json.conversation.user1_id;
          const otherUser = await this.getProfileById(otherId);
          return {
            ...json.conversation,
            other_user: otherUser || undefined,
          };
        }
      }

      // 2. Direct Supabase query fallback
      const { data: existing } = await supabase
        .from('conversations')
        .select('*')
        .or(
          `and(user1_id.eq.${user1Id},user2_id.eq.${user2Id}),and(user1_id.eq.${user2Id},user2_id.eq.${user1Id})`
        )
        .maybeSingle();

      if (existing) {
        const otherUser = await this.getProfileById(user2Id);
        return { ...existing, other_user: otherUser || undefined };
      }

      const { data: created, error } = await supabase
        .from('conversations')
        .insert({
          user1_id: user1Id,
          user2_id: user2Id,
          last_message_at: new Date().toISOString(),
        })
        .select()
        .single();

      if (error) {
        throw error;
      }

      await supabase.from('conversation_members').insert([
        { conversation_id: created.id, user_id: user1Id },
        { conversation_id: created.id, user_id: user2Id },
      ]);

      const otherUser = await this.getProfileById(user2Id);
      return { ...created, other_user: otherUser || undefined };
    } catch (err) {
      console.error('Failed to create or get conversation:', err);
      throw err;
    }
  }

  // --- Real Messages from Database ---
  public async getMessages(conversationId: string): Promise<Message[]> {
    try {
      // 1. Try server endpoint
      const res = await fetch(`/api/messages?conversationId=${conversationId}`);
      if (res.ok) {
        const json = await res.json();
        if (json.messages && Array.isArray(json.messages)) {
          return json.messages;
        }
      }

      // 2. Direct Supabase query fallback
      const { data, error } = await supabase
        .from('messages')
        .select(`
          *,
          attachments:message_attachments(*)
        `)
        .eq('conversation_id', conversationId)
        .eq('is_deleted', false)
        .order('created_at', { ascending: true });

      if (error) {
        return [];
      }
      return data || [];
    } catch (err) {
      console.warn('Network error loading messages:', err);
      return [];
    }
  }

  public async sendMessage(
    conversationId: string,
    senderId: string,
    content: string,
    attachments?: { url: string; name: string; type: 'image' | 'video' | 'audio' | 'document' }[],
    replyToId?: string
  ): Promise<Message | null> {
    try {
      // 1. Try server endpoint
      const res = await fetch('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId,
          senderId,
          content,
          attachments,
          replyToId,
        }),
      });

      if (res.ok) {
        const json = await res.json();
        if (json.message) {
          return json.message;
        }
      }

      // 2. Direct Supabase query fallback
      const { data: msgData, error: msgError } = await supabase
        .from('messages')
        .insert({
          conversation_id: conversationId,
          sender_id: senderId,
          content,
          reply_to_id: replyToId || null,
          status: 'sent',
        })
        .select()
        .single();

      if (msgError || !msgData) {
        console.error('Failed to send message:', msgError);
        return null;
      }

      let insertedAttachments: any[] = [];
      if (attachments && attachments.length > 0) {
        const attachmentInserts = attachments.map((att) => ({
          message_id: msgData.id,
          file_url: att.url,
          file_name: att.name,
          file_type: att.type,
          file_size: 0,
        }));

        const { data: attData } = await supabase
          .from('message_attachments')
          .insert(attachmentInserts)
          .select();

        insertedAttachments = attData || [];
      }

      await supabase
        .from('conversations')
        .update({ last_message_at: new Date().toISOString() })
        .eq('id', conversationId);

      return {
        ...msgData,
        attachments: insertedAttachments,
      };
    } catch (err) {
      console.error('Error sending message:', err);
      return null;
    }
  }

  public async deleteMessage(messageId: string): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('messages')
        .update({ is_deleted: true })
        .eq('id', messageId);

      return !error;
    } catch {
      return false;
    }
  }

  public async markConversationAsRead(conversationId: string, currentUserId: string): Promise<void> {
    try {
      await supabase
        .from('messages')
        .update({ status: 'read' })
        .eq('conversation_id', conversationId)
        .neq('sender_id', currentUserId)
        .neq('status', 'read');
    } catch (err) {
      console.warn('Mark read error:', err);
    }
  }

  // --- Realtime Subscriptions (Supabase Realtime over WebSockets) ---
  public subscribeToConversation(
    conversationId: string,
    onNewMessage: (msg: Message) => void,
    onTypingStatus?: (data: { userId: string; isTyping: boolean }) => void
  ) {
    const channelName = `room_${conversationId}`;
    
    // Cleanup any existing channel for this room
    if (this.activeChannels.has(channelName)) {
      this.activeChannels.get(channelName)?.unsubscribe();
      this.activeChannels.delete(channelName);
    }

    const channel = supabase.channel(channelName, {
      config: {
        broadcast: { ack: true, self: false },
        presence: { key: conversationId },
      },
    });

    // 1. Instant WebSocket Broadcast (sub-50ms message delivery)
    channel.on('broadcast', { event: 'new_message' }, (payload) => {
      if (payload.payload) {
        onNewMessage(payload.payload as Message);
      }
    });

    // 2. PostgreSQL CDC changes on messages table
    channel.on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      async (payload) => {
        // Fetch full message with attachments
        const { data } = await supabase
          .from('messages')
          .select('*, attachments:message_attachments(*)')
          .eq('id', payload.new.id)
          .single();

        if (data) {
          onNewMessage(data);
        } else {
          onNewMessage(payload.new as Message);
        }
      }
    );

    // 3. Broadcast for live typing indicators
    if (onTypingStatus) {
      channel.on('broadcast', { event: 'typing' }, (payload) => {
        onTypingStatus(payload.payload);
      });
    }

    channel.subscribe();
    this.activeChannels.set(channelName, channel);

    return () => {
      channel.unsubscribe();
      this.activeChannels.delete(channelName);
    };
  }

  public broadcastNewMessage(conversationId: string, message: Message) {
    const channelName = `room_${conversationId}`;
    const channel = this.activeChannels.get(channelName);
    if (channel) {
      channel.send({
        type: 'broadcast',
        event: 'new_message',
        payload: message,
      });
    }
  }

  public sendTypingStatus(conversationId: string, userId: string, isTyping: boolean) {
    const channelName = `room_${conversationId}`;
    const channel = this.activeChannels.get(channelName);
    if (channel) {
      channel.send({
        type: 'broadcast',
        event: 'typing',
        payload: { userId, isTyping },
      });
    }
  }

  // Subscribe to user-specific real-time events (conversations created, profile updates)
  public subscribeToUserEvents(
    userId: string,
    onEvent: (event: string, payload: any) => void
  ) {
    const channelName = `user_${userId}`;
    if (this.activeChannels.has(channelName)) {
      this.activeChannels.get(channelName)?.unsubscribe();
      this.activeChannels.delete(channelName);
    }

    const channel = supabase.channel(channelName, {
      config: {
        broadcast: { ack: true, self: false },
      },
    });

    channel.on('broadcast', { event: 'conversation_created' }, (payload) => {
      onEvent('conversation_created', payload.payload);
    });

    channel.on('broadcast', { event: 'profile_updated' }, (payload) => {
      onEvent('profile_updated', payload.payload);
    });

    channel.subscribe();
    this.activeChannels.set(channelName, channel);

    return () => {
      channel.unsubscribe();
      this.activeChannels.delete(channelName);
    };
  }

  // --- Moments (Real Database) ---
  public async getMoments(): Promise<Moment[]> {
    try {
      const { data, error } = await supabase
        .from('moments')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        console.warn('Error fetching moments:', error);
        return [];
      }
      return data || [];
    } catch {
      return [];
    }
  }

  public async addMoment(userId: string, imageUrl: string, caption?: string): Promise<Moment | null> {
    try {
      const { data, error } = await supabase
        .from('moments')
        .insert({
          user_id: userId,
          image_url: imageUrl,
          caption: caption || null,
          is_favorite: false,
          taken_at: new Date().toISOString(),
        })
        .select()
        .single();

      if (error) throw error;
      return data;
    } catch (err) {
      console.error('Failed to add moment:', err);
      return null;
    }
  }

  public async toggleMomentFavorite(momentId: string, currentStatus: boolean): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('moments')
        .update({ is_favorite: !currentStatus })
        .eq('id', momentId);

      return !error ? !currentStatus : currentStatus;
    } catch {
      return currentStatus;
    }
  }

  public async deleteMoment(momentId: string, userId: string): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('moments')
        .delete()
        .eq('id', momentId)
        .eq('user_id', userId);

      return !error;
    } catch {
      return false;
    }
  }
}

export const chatService = new ChatService();
