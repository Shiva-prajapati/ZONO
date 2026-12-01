'use client';

import { Conversation, Message, Profile, ChatWallpaperId } from '@/types/database';
import { supabase } from '@/lib/supabase';
import { authFetch, getAccessToken } from '@/lib/api-fetch';
import { RealtimeChannel } from '@supabase/supabase-js';

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting';

export interface PresenceEntry {
  userId: string;
  deviceId: string;
  activity: 'idle' | 'typing' | 'recording_audio';
  conversationId?: string | null;
  onlineAt: string;
}

class ChatService {
  private activeChannels: Map<string, RealtimeChannel> = new Map();
  private presenceChannel: RealtimeChannel | null = null;
  private deviceId: string = '';

  private getDeviceId(): string {
    if (this.deviceId) return this.deviceId;
    if (typeof window !== 'undefined') {
      let id = sessionStorage.getItem('zono_device_id');
      if (!id) {
        id = `dev_${Math.random().toString(36).slice(2, 10)}`;
        sessionStorage.setItem('zono_device_id', id);
      }
      this.deviceId = id;
      return id;
    }
    return 'dev_ssr';
  }

  // --- Search Real Users ---
  public async searchUsers(query: string, currentUserId: string, signal?: AbortSignal): Promise<Profile[]> {
    const clean = query.trim();
    if (!clean) return [];

    try {
      const params = new URLSearchParams({
        q: clean,
        currentUserId: currentUserId || '',
      });

      const res = await authFetch(`/api/users/search?${params.toString()}`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        signal,
      });

      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.users)) return json.users;
      }

      const { data, error } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_url, bio, is_online, show_online_status, last_seen_at')
        .eq('discoverable', true)
        .neq('id', currentUserId)
        .or(`username.ilike.%${clean.toLowerCase()}%,display_name.ilike.%${clean.toLowerCase()}%`)
        .limit(20);

      if (error) return [];
      return (data || []) as Profile[];
    } catch (err: any) {
      if (err.name === 'AbortError') return [];
      return [];
    }
  }

  // --- Get Profile by ID ---
  public async getProfileById(userId: string): Promise<Profile | null> {
    try {
      const res = await authFetch(`/api/users/${userId}`);
      if (res.ok) {
        const json = await res.json();
        if (json.profile) return json.profile;
      }

      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      return !error && data ? (data as Profile) : null;
    } catch {
      return null;
    }
  }

  // --- Conversations ---
  public async getConversations(userId: string): Promise<Conversation[]> {
    try {
      const res = await authFetch(`/api/conversations`);
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.conversations)) {
          const convs = json.conversations;
          const otherIds = Array.from(
            new Set(convs.map((c: any) => (c.user1_id === userId ? c.user2_id : c.user1_id)))
          );
          const profiles = await Promise.all(otherIds.map((id) => this.getProfileById(id as string)));
          const profilesMap = new Map<string, Profile>();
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
      return [];
    } catch {
      return [];
    }
  }

  public async getConversationById(conversationId: string, currentUserId: string): Promise<Conversation | null> {
    try {
      const res = await authFetch(`/api/conversations?conversationId=${encodeURIComponent(conversationId)}`);
      if (res.ok) {
        const json = await res.json();
        if (json.conversation) {
          const conv = json.conversation;
          const otherUserId = conv.user1_id === currentUserId ? conv.user2_id : conv.user1_id;
          const otherUser = await this.getProfileById(otherUserId);
          return { ...conv, other_user: otherUser || undefined };
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  public async getOrCreateConversation(user1Id: string, user2Id: string): Promise<Conversation> {
    const res = await authFetch('/api/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user1Id, user2Id }),
    });
    const json = await res.json();
    if (!res.ok || !json.conversation) {
      throw new Error(json.error || 'Could not open conversation');
    }
    const otherId = json.conversation.user1_id === user1Id ? json.conversation.user2_id : json.conversation.user1_id;
    const otherUser = await this.getProfileById(otherId);
    return { ...json.conversation, other_user: otherUser || undefined };
  }

  public async updateConversationPrefs(
    conversationId: string,
    prefs: { is_muted?: boolean; wallpaper?: ChatWallpaperId; partner_nickname?: string | null }
  ) {
    const res = await authFetch('/api/conversations', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversationId, ...prefs }),
    });
    return res.ok ? await res.json() : null;
  }

  // --- Messages (with Pagination) ---
  public async getMessages(
    conversationId: string,
    options?: { limit?: number; before?: string }
  ): Promise<{ messages: Message[]; hasMore: boolean }> {
    try {
      const params = new URLSearchParams({ conversationId });
      if (options?.limit) params.set('limit', String(options.limit));
      if (options?.before) params.set('before', options.before);

      const res = await authFetch(`/api/messages?${params.toString()}`);
      if (res.ok) {
        const json = await res.json();
        return {
          messages: Array.isArray(json.messages) ? json.messages : [],
          hasMore: Boolean(json.hasMore),
        };
      }
      return { messages: [], hasMore: false };
    } catch {
      return { messages: [], hasMore: false };
    }
  }

  public async sendMessage(
    conversationId: string,
    senderId: string,
    content: string,
    attachments?: { url: string; name: string; type: 'image' | 'video' | 'audio' | 'document'; size?: number; duration_seconds?: number }[],
    replyToId?: string,
    clientId?: string
  ): Promise<Message | null> {
    const res = await authFetch('/api/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        conversationId,
        senderId,
        content,
        attachments,
        replyToId,
        clientId,
      }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to send message');
    }

    const json = await res.json();
    return json.message || null;
  }

  public async messageAction(payload: {
    action: 'edit' | 'delete_for_me' | 'delete_for_everyone' | 'react' | 'pin' | 'star' | 'forward';
    messageId: string;
    conversationId: string;
    content?: string;
    emoji?: string;
    targetConversationIds?: string[];
  }) {
    const res = await authFetch('/api/messages/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Action failed');
    return json;
  }

  // --- Real Device Delivery & Read ACKs ---
  public async sendAck(
    conversationId: string,
    action: 'delivered' | 'read',
    messageIds?: string[]
  ): Promise<void> {
    try {
      await authFetch('/api/messages/ack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversationId, action, messageIds }),
      });
    } catch {}
  }

  // --- Global Multi-Device Realtime Presence ---
  public joinGlobalPresence(
    userId: string,
    onPresenceChange: (onlineMap: Map<string, PresenceEntry[]>) => void
  ) {
    if (this.presenceChannel) {
      this.presenceChannel.unsubscribe();
      this.presenceChannel = null;
    }

    const devId = this.getDeviceId();
    const channel = supabase.channel('zono_global_presence', {
      config: { presence: { key: userId } },
    });

    const emitState = () => {
      const state = channel.presenceState<PresenceEntry>();
      const map = new Map<string, PresenceEntry[]>();
      Object.entries(state).forEach(([key, entries]) => {
        map.set(key, entries || []);
      });
      onPresenceChange(map);
    };

    channel
      .on('presence', { event: 'sync' }, emitState)
      .on('presence', { event: 'join' }, emitState)
      .on('presence', { event: 'leave' }, emitState)
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            userId,
            deviceId: devId,
            activity: 'idle',
            conversationId: null,
            onlineAt: new Date().toISOString(),
          });
          this.pingServerPresence(true);
        }
      });

    this.presenceChannel = channel;

    const handleVisibilityOrUnload = () => {
      if (document.visibilityState === 'hidden') {
        this.sendBeaconOffline();
      } else {
        channel.track({
          userId,
          deviceId: devId,
          activity: 'idle',
          conversationId: null,
          onlineAt: new Date().toISOString(),
        }).catch(() => {});
        this.pingServerPresence(true);
      }
    };

    const handlePageHide = () => {
      this.sendBeaconOffline();
      channel.untrack().catch(() => {});
    };

    window.addEventListener('visibilitychange', handleVisibilityOrUnload);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.removeEventListener('visibilitychange', handleVisibilityOrUnload);
      window.removeEventListener('pagehide', handlePageHide);
      channel.untrack().catch(() => {});
      channel.unsubscribe();
      if (this.presenceChannel === channel) this.presenceChannel = null;
    };
  }

  public updatePresenceActivity(
    userId: string,
    activity: 'idle' | 'typing' | 'recording_audio',
    conversationId: string | null = null
  ) {
    if (!this.presenceChannel) return;
    this.presenceChannel
      .track({
        userId,
        deviceId: this.getDeviceId(),
        activity,
        conversationId,
        onlineAt: new Date().toISOString(),
      })
      .catch(() => {});
  }

  private async pingServerPresence(isOnline: boolean) {
    try {
      await authFetch('/api/presence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isOnline }),
      });
    } catch {}
  }

  private async sendBeaconOffline() {
    try {
      const token = await getAccessToken();
      if (!token || typeof navigator === 'undefined' || !navigator.sendBeacon) return;
      const blob = new Blob([JSON.stringify({ isOnline: false, token })], {
        type: 'application/json',
      });
      navigator.sendBeacon('/api/presence', blob);
    } catch {}
  }

  // --- Conversation Room WebSocket Subscriptions ---
  public subscribeToConversation(
    conversationId: string,
    handlers: {
      onNewMessage?: (msg: Message) => void;
      onMessageUpdated?: (msg: Message) => void;
      onStatusUpdated?: (payload: { status: 'delivered' | 'read'; timestamp: string; messageIds: string[] }) => void;
      onActivity?: (data: { userId: string; activity: 'idle' | 'typing' | 'recording_audio' }) => void;
      onVirtualGesture?: (data: { senderId: string; gesture: 'heart' | 'hug' }) => void;
      onConnectionState?: (state: ConnectionState) => void;
    }
  ) {
    const channelName = `room_${conversationId}`;
    if (this.activeChannels.has(channelName)) {
      this.activeChannels.get(channelName)?.unsubscribe();
      this.activeChannels.delete(channelName);
    }

    handlers.onConnectionState?.('connecting');

    const channel = supabase.channel(channelName, {
      config: { broadcast: { ack: true, self: false } },
    });

    channel.on('broadcast', { event: 'new_message' }, (payload) => {
      if (payload.payload) handlers.onNewMessage?.(payload.payload as Message);
    });

    channel.on('broadcast', { event: 'message_updated' }, (payload) => {
      if (payload.payload) handlers.onMessageUpdated?.(payload.payload as Message);
    });

    channel.on('broadcast', { event: 'message_status_updated' }, (payload) => {
      if (payload.payload) handlers.onStatusUpdated?.(payload.payload);
    });

    channel.on('broadcast', { event: 'activity' }, (payload) => {
      if (payload.payload) handlers.onActivity?.(payload.payload);
    });

    channel.on('broadcast', { event: 'virtual_gesture' }, (payload) => {
      if (payload.payload) handlers.onVirtualGesture?.(payload.payload);
    });

    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') handlers.onConnectionState?.('connected');
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') handlers.onConnectionState?.('reconnecting');
    });

    this.activeChannels.set(channelName, channel);

    return () => {
      channel.unsubscribe();
      if (this.activeChannels.get(channelName) === channel) {
        this.activeChannels.delete(channelName);
      }
    };
  }

  public sendRoomActivity(
    conversationId: string,
    userId: string,
    activity: 'idle' | 'typing' | 'recording_audio'
  ) {
    const channel = this.activeChannels.get(`room_${conversationId}`);
    if (channel) {
      channel.send({
        type: 'broadcast',
        event: 'activity',
        payload: { userId, activity },
      });
    }
    this.updatePresenceActivity(userId, activity, conversationId);
  }

  public sendVirtualGesture(conversationId: string, senderId: string, gesture: 'heart' | 'hug') {
    const channel = this.activeChannels.get(`room_${conversationId}`);
    if (channel) {
      channel.send({
        type: 'broadcast',
        event: 'virtual_gesture',
        payload: { senderId, gesture },
      });
    }
  }

  public broadcastNewMessage(conversationId: string, message: Message) {
    const channel = this.activeChannels.get(`room_${conversationId}`);
    if (channel) {
      channel.send({
        type: 'broadcast',
        event: 'new_message',
        payload: message,
      });
    }
  }

  // User-level channel: cross-conversation updates, instant delivery ACKs, couple space sync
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
      config: { broadcast: { ack: true, self: false } },
    });

    for (const evt of [
      'new_message',
      'message_status_updated',
      'conversation_created',
      'profile_updated',
      'couple_updated',
    ]) {
      channel.on('broadcast', { event: evt }, (payload) => {
        onEvent(evt, payload.payload);
      });
    }

    channel.subscribe();
    this.activeChannels.set(channelName, channel);

    return () => {
      channel.unsubscribe();
      if (this.activeChannels.get(channelName) === channel) {
        this.activeChannels.delete(channelName);
      }
    };
  }
}

export const chatService = new ChatService();
