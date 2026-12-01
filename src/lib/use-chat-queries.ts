'use client';

import { useEffect, useCallback, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { chatService } from '@/lib/chat-service';
import { authFetch } from '@/lib/api-fetch';
import { queryKeys } from '@/lib/query-provider';
import { playIncomingMessageFeedback } from '@/lib/notification-sound';
import { Conversation, Message, CoupleSpace, LoveNote, SpecialDate, Moment } from '@/types/database';

// 1. Fetch and synchronize Conversations + global incoming delivery ACKs
export function useConversations(
  userId?: string,
  notifPrefs?: { soundEnabled?: boolean; vibrationEnabled?: boolean }
) {
  const queryClient = useQueryClient();
  const prefsRef = useRef(notifPrefs);
  prefsRef.current = notifPrefs;

  const query = useQuery({
    queryKey: queryKeys.conversations(userId || ''),
    queryFn: () => chatService.getConversations(userId!),
    enabled: !!userId,
    staleTime: 1000 * 20,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (!userId) return;

    const unsubscribe = chatService.subscribeToUserEvents(userId, (event, payload) => {
      if (event === 'conversation_created' || event === 'profile_updated') {
        queryClient.invalidateQueries({ queryKey: queryKeys.conversations(userId) });
      } else if (event === 'couple_updated') {
        queryClient.invalidateQueries({ queryKey: ['couple', userId] });
      } else if (event === 'new_message' && payload?.conversation_id) {
        const msg = payload as Message;
        // Recipient device sends REAL delivery ACK immediately when receiving message over WebSocket
        if (msg.sender_id !== userId) {
          chatService.sendAck(msg.conversation_id, 'delivered', [msg.id]);

          // Check mute state from cached conversations before ringing/vibrating
          const cachedConvs = queryClient.getQueryData<Conversation[]>(queryKeys.conversations(userId));
          const targetConv = cachedConvs?.find((c) => c.id === msg.conversation_id);
          if (!targetConv?.is_muted) {
            playIncomingMessageFeedback({
              soundEnabled: prefsRef.current?.soundEnabled ?? true,
              vibrationEnabled: prefsRef.current?.vibrationEnabled ?? true,
            });
          }
        }
        queryClient.invalidateQueries({ queryKey: queryKeys.conversations(userId) });
      } else if (event === 'message_status_updated' && payload?.conversationId) {
        const { conversationId, status, messageIds, timestamp } = payload;
        queryClient.setQueryData<{ messages: Message[]; hasMore: boolean }>(
          queryKeys.messages(conversationId),
          (old) => {
            if (!old) return old;
            return {
              ...old,
              messages: old.messages.map((m) =>
                messageIds.includes(m.id)
                  ? {
                      ...m,
                      status,
                      delivered_at: status === 'delivered' || status === 'read' ? timestamp : m.delivered_at,
                      read_at: status === 'read' ? timestamp : m.read_at,
                    }
                  : m
              ),
            };
          }
        );
      }
    });

    return () => unsubscribe();
  }, [userId, queryClient]);

  return query;
}

// 2. Fetch and synchronize Conversation Messages (Paginated + Realtime + Status ACKs + Retry Queue)
export function useMessages(conversationId?: string, currentUserId?: string) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: queryKeys.messages(conversationId || ''),
    queryFn: () => chatService.getMessages(conversationId!, { limit: 50 }),
    enabled: !!conversationId,
    staleTime: 1000 * 30,
    refetchOnWindowFocus: true,
  });

  const loadOlderMessages = useCallback(async () => {
    if (!conversationId) return false;
    const current = queryClient.getQueryData<{ messages: Message[]; hasMore: boolean }>(
      queryKeys.messages(conversationId)
    );
    if (!current || !current.hasMore || current.messages.length === 0) return false;
    const oldestTime = current.messages[0].created_at;
    const older = await chatService.getMessages(conversationId, { limit: 50, before: oldestTime });
    queryClient.setQueryData<{ messages: Message[]; hasMore: boolean }>(
      queryKeys.messages(conversationId),
      (prev) => {
        if (!prev) return older;
        const existingIds = new Set(prev.messages.map((m) => m.id));
        const merged = [...older.messages.filter((m) => !existingIds.has(m.id)), ...prev.messages];
        return { messages: merged, hasMore: older.hasMore };
      }
    );
    return older.hasMore;
  }, [conversationId, queryClient]);

  // Real delivery + read ACK helper whenever user opens or receives messages while visible
  useEffect(() => {
    if (!conversationId || !currentUserId || !query.data?.messages) return;
    const hasUnreadIncoming = query.data.messages.some(
      (m) => m.sender_id !== currentUserId && m.status !== 'read'
    );
    if (hasUnreadIncoming && document.visibilityState === 'visible') {
      chatService.sendAck(conversationId, 'read');
    }
  }, [conversationId, currentUserId, query.data?.messages?.length]);

  useEffect(() => {
    if (!conversationId) return;
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible' && currentUserId) {
        chatService.sendAck(conversationId, 'read');
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [conversationId, currentUserId]);

  return { ...query, loadOlderMessages };
}

// 3. Send Message Mutation with Clock -> Single Tick -> Red Retry + Deduplication
export function useSendMessage() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: {
      conversationId: string;
      senderId: string;
      content: string;
      attachments?: { url: string; name: string; type: 'image' | 'video' | 'audio' | 'document'; size?: number; duration_seconds?: number }[];
      replyToId?: string;
      clientId?: string;
    }) => {
      const clientId = params.clientId || `cli_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const saved = await chatService.sendMessage(
        params.conversationId,
        params.senderId,
        params.content,
        params.attachments,
        params.replyToId,
        clientId
      );
      if (!saved) throw new Error('Failed to send');
      return saved;
    },

    onMutate: async (params) => {
      const queryKey = queryKeys.messages(params.conversationId);
      await queryClient.cancelQueries({ queryKey });

      const clientId = params.clientId || `cli_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const prevData = queryClient.getQueryData<{ messages: Message[]; hasMore: boolean }>(queryKey);

      const optimisticMsg: Message = {
        id: clientId,
        client_id: clientId,
        conversation_id: params.conversationId,
        sender_id: params.senderId,
        content: params.content,
        attachments: params.attachments?.map((att, idx) => ({
          id: `att_${Date.now()}_${idx}`,
          message_id: clientId,
          file_url: att.url,
          file_name: att.name,
          file_type: att.type,
          file_size: att.size || 0,
          duration_seconds: att.duration_seconds || 0,
          created_at: new Date().toISOString(),
        })),
        reply_to_id: params.replyToId || null,
        status: 'sending',
        is_deleted: false,
        reactions: {},
        starred_by: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      queryClient.setQueryData<{ messages: Message[]; hasMore: boolean }>(queryKey, (old) => {
        const list = old?.messages || [];
        const existingIdx = list.findIndex((m) => m.id === clientId || m.client_id === clientId);
        if (existingIdx >= 0) {
          const next = [...list];
          next[existingIdx] = optimisticMsg;
          return { messages: next, hasMore: old?.hasMore ?? false };
        }
        return { messages: [...list, optimisticMsg], hasMore: old?.hasMore ?? false };
      });

      return { clientId, conversationId: params.conversationId, params, prevData };
    },

    onError: (_err, params, context) => {
      // Mark the optimistic bubble as 'failed' (red retry icon) instead of vanishing silently!
      if (!context?.clientId) return;
      const queryKey = queryKeys.messages(params.conversationId);
      queryClient.setQueryData<{ messages: Message[]; hasMore: boolean }>(queryKey, (old) => {
        if (!old) return old;
        return {
          ...old,
          messages: old.messages.map((m) =>
            m.id === context.clientId || m.client_id === context.clientId
              ? { ...m, status: 'failed' }
              : m
          ),
        };
      });
    },

    onSuccess: (savedMsg, params, context) => {
      const queryKey = queryKeys.messages(params.conversationId);
      queryClient.setQueryData<{ messages: Message[]; hasMore: boolean }>(queryKey, (old) => {
        const list = old?.messages || [];
        const replaced = list.map((m) =>
          m.id === context?.clientId || m.client_id === context?.clientId || m.id === savedMsg.id
            ? savedMsg
            : m
        );
        // Ensure no duplicates if WebSocket raced before HTTP return
        const seen = new Set<string>();
        const deduped = replaced.filter((m) => {
          if (seen.has(m.id)) return false;
          seen.add(m.id);
          return true;
        });
        return { messages: deduped, hasMore: old?.hasMore ?? false };
      });

      chatService.broadcastNewMessage(params.conversationId, savedMsg);
      queryClient.invalidateQueries({ queryKey: queryKeys.conversations(params.senderId) });
    },
  });
}

// 4. Instant People Search Hook
export function useSearchUsers(query: string, currentUserId?: string) {
  const clean = query.trim();
  return useQuery({
    queryKey: queryKeys.userSearch(clean, currentUserId),
    queryFn: ({ signal }) => chatService.searchUsers(clean, currentUserId || '', signal),
    enabled: clean.length > 0 && !!currentUserId,
    staleTime: 1000 * 30,
    placeholderData: (prev) => prev,
  });
}

// 5. User Profile Hook
export function useUserProfile(userId?: string) {
  return useQuery({
    queryKey: queryKeys.profile(userId || ''),
    queryFn: () => chatService.getProfileById(userId!),
    enabled: !!userId,
    staleTime: 1000 * 60,
  });
}

// 6. Couple Space Hook
export function useCoupleSpace(userId?: string, partnerId?: string) {
  return useQuery<{
    couple: CoupleSpace | null;
    notes: LoveNote[];
    dates: SpecialDate[];
    moments: Moment[];
    migrationPending?: boolean;
  }>({
    queryKey: ['couple', userId || '', partnerId || ''],
    queryFn: async () => {
      const url = partnerId ? `/api/couple?partnerId=${encodeURIComponent(partnerId)}` : '/api/couple';
      const res = await authFetch(url);
      if (!res.ok) return { couple: null, notes: [], dates: [], moments: [] };
      return res.json();
    },
    enabled: !!userId,
    staleTime: 1000 * 20,
  });
}
