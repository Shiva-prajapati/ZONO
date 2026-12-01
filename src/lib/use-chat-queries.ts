'use client';

import { useEffect, useCallback, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { chatService, ConnectionState } from '@/lib/chat-service';
import { authFetch } from '@/lib/api-fetch';
import { queryKeys } from '@/lib/query-provider';
import { playIncomingMessageFeedback } from '@/lib/notification-sound';
import { Conversation, Message, CoupleSpace, LoveNote, SpecialDate, Moment } from '@/types/database';

function mergeMessages(existing: Message[], incoming: Message[]): Message[] {
  const map = new Map<string, Message>();
  for (const m of existing) {
    map.set(m.id, m);
  }
  for (const m of incoming) {
    // Replace optimistic temp item matching client_id
    if (m.client_id) {
      map.forEach((v, k) => {
        if ((v.id === m.client_id || v.client_id === m.client_id) && k !== m.id) {
          map.delete(k);
        }
      });
    }
    const prev = map.get(m.id);
    map.set(m.id, prev ? { ...prev, ...m } : m);
  }
  return Array.from(map.values()).sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
}

const processedUserEventKeys = new Set<string>();
function claimUserEventKey(key: string): boolean {
  if (processedUserEventKeys.has(key)) return false;
  processedUserEventKeys.add(key);
  if (processedUserEventKeys.size > 300) {
    const oldest = processedUserEventKeys.values().next().value;
    if (oldest) processedUserEventKeys.delete(oldest);
  }
  return true;
}

// 1. Fetch & Synchronize Conversations + Global User-Level Realtime Ingestion
export function useConversations(
  userId?: string,
  notifPrefs?: { playAudio?: boolean; soundEnabled?: boolean; vibrationEnabled?: boolean }
) {
  const queryClient = useQueryClient();
  const prefsRef = useRef(notifPrefs);
  prefsRef.current = notifPrefs;

  const query = useQuery({
    queryKey: queryKeys.conversations(userId || ''),
    queryFn: () => chatService.getConversations(userId!),
    enabled: !!userId,
    staleTime: 1000 * 10,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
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
        const shouldPlayAudio = Boolean(prefsRef.current?.playAudio);

        if (claimUserEventKey(`new:${userId}:${msg.id}`)) {
          // Immediately merge into messages cache so even backgrounded/inactive chats stay fresh!
          queryClient.setQueryData<{ messages: Message[]; hasMore: boolean }>(
            queryKeys.messages(msg.conversation_id),
            (old) => {
              if (!old) return old;
              return { ...old, messages: mergeMessages(old.messages, [msg]) };
            }
          );

          // Optimistically update last_message & unread_count for <1ms badge feedback
          const isViewingThisConv =
            typeof window !== 'undefined' &&
            typeof document !== 'undefined' &&
            document.visibilityState === 'visible' &&
            document.hasFocus() &&
            window.location.pathname === `/chat/${msg.conversation_id}`;

          queryClient.setQueryData<Conversation[]>(queryKeys.conversations(userId), (old) => {
            if (!old) return old;
            return old.map((c) => {
              if (c.id !== msg.conversation_id) return c;
              const incUnread = msg.sender_id !== userId && !isViewingThisConv ? 1 : 0;
              return {
                ...c,
                last_message: msg,
                last_message_at: msg.created_at,
                unread_count: (c.unread_count || 0) + incUnread,
              };
            });
          });

          if (msg.sender_id !== userId) {
            chatService.sendAck(msg.conversation_id, 'delivered', [msg.id]);
          }
          queryClient.invalidateQueries({ queryKey: queryKeys.conversations(userId) });
        }

        if (shouldPlayAudio && msg.sender_id !== userId) {
          const cachedConvs = queryClient.getQueryData<Conversation[]>(queryKeys.conversations(userId));
          const targetConv = cachedConvs?.find((c) => c.id === msg.conversation_id);
          if (!targetConv?.is_muted) {
            playIncomingMessageFeedback({
              soundEnabled: prefsRef.current?.soundEnabled ?? true,
              vibrationEnabled: prefsRef.current?.vibrationEnabled ?? true,
              messageId: msg.id,
            });
          }
        }
      } else if (event === 'message_status_updated' && payload?.conversationId) {
        const { conversationId, status, messageIds, timestamp } = payload;
        const firstId = Array.isArray(messageIds) && messageIds[0] ? messageIds[0] : '';
        if (claimUserEventKey(`stat:${userId}:${conversationId}:${status}:${firstId}:${timestamp || ''}`)) {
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
                        delivered_at:
                          status === 'delivered' || status === 'read' ? timestamp : m.delivered_at,
                        read_at: status === 'read' ? timestamp : m.read_at,
                      }
                    : m
                ),
              };
            }
          );
          if (status === 'read') {
            queryClient.invalidateQueries({ queryKey: queryKeys.conversations(userId) });
          }
        }
      }
    });

    return () => unsubscribe();
  }, [userId, queryClient]);

  return query;
}

// 2. Fetch, Paginate, and Delta-Sync Conversation Messages
export function useMessages(
  conversationId?: string,
  currentUserId?: string,
  connectionState?: ConnectionState
) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: queryKeys.messages(conversationId || ''),
    queryFn: () => chatService.getMessages(conversationId!, { limit: 50 }),
    enabled: !!conversationId,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });

  // Silent delta sync helper (preserves drafts, keyboard, and scroll!)
  const syncLatestMessages = useCallback(async () => {
    if (!conversationId) return 0;
    const current = queryClient.getQueryData<{ messages: Message[]; hasMore: boolean }>(
      queryKeys.messages(conversationId)
    );
    const list = current?.messages || [];
    const lastTimestamp =
      list.length > 0
        ? list.reduce(
            (latest, m) => (m.updated_at > latest ? m.updated_at : latest),
            list[0].updated_at
          )
        : undefined;

    const result = await chatService.getMessages(
      conversationId,
      lastTimestamp ? { after: lastTimestamp } : { limit: 50 }
    );

    if (result.messages.length > 0) {
      queryClient.setQueryData<{ messages: Message[]; hasMore: boolean }>(
        queryKeys.messages(conversationId),
        (prev) => ({
          messages: mergeMessages(prev?.messages || [], result.messages),
          hasMore: prev?.hasMore ?? result.hasMore,
        })
      );

      if (currentUserId && document.visibilityState === 'visible') {
        const hasUnread = result.messages.some(
          (m) => m.sender_id !== currentUserId && m.status !== 'read'
        );
        if (hasUnread) {
          chatService.sendAck(conversationId, 'read');
        }
      }
      if (currentUserId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.conversations(currentUserId) });
      }
    }
    return result.messages.length;
  }, [conversationId, currentUserId, queryClient]);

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
      (prev) => ({
        messages: mergeMessages(older.messages, prev?.messages || []),
        hasMore: older.hasMore,
      })
    );
    return older.hasMore;
  }, [conversationId, queryClient]);

  // Real read ACK whenever visible messages arrive
  useEffect(() => {
    if (!conversationId || !currentUserId || !query.data?.messages) return;
    const hasUnreadIncoming = query.data.messages.some(
      (m) => m.sender_id !== currentUserId && m.status !== 'read'
    );
    if (hasUnreadIncoming && document.visibilityState === 'visible') {
      chatService.sendAck(conversationId, 'read');
    }
  }, [conversationId, currentUserId, query.data?.messages?.length]);

  // Silent background sync when returning from mobile background, tab focus, or internet restore
  useEffect(() => {
    if (!conversationId) return;

    const syncOnResume = () => {
      if (document.visibilityState === 'visible') {
        syncLatestMessages().catch(() => {});
      }
    };

    window.addEventListener('focus', syncOnResume);
    window.addEventListener('online', syncOnResume);
    document.addEventListener('visibilitychange', syncOnResume);
    return () => {
      window.removeEventListener('focus', syncOnResume);
      window.removeEventListener('online', syncOnResume);
      document.removeEventListener('visibilitychange', syncOnResume);
    };
  }, [conversationId, syncLatestMessages]);

  // Lightweight fallback polling ONLY while WebSocket is disconnected/reconnecting (stops automatically once connected!)
  useEffect(() => {
    if (!conversationId || connectionState !== 'reconnecting') return;
    const interval = setInterval(() => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      syncLatestMessages().catch(() => {});
    }, 4500);
    return () => clearInterval(interval);
  }, [conversationId, connectionState, syncLatestMessages]);

  return { ...query, loadOlderMessages, syncLatestMessages };
}

// 3. Send Message Mutation with Clock -> Single Tick -> Red Retry + Deduplication
export function useSendMessage() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: {
      conversationId: string;
      senderId: string;
      content: string;
      attachments?: {
        url: string;
        name: string;
        type: 'image' | 'video' | 'audio' | 'document';
        size?: number;
        duration_seconds?: number;
      }[];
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

      queryClient.setQueryData<{ messages: Message[]; hasMore: boolean }>(queryKey, (old) => ({
        messages: mergeMessages(old?.messages || [], [optimisticMsg]),
        hasMore: old?.hasMore ?? false,
      }));

      return { clientId, conversationId: params.conversationId, params, prevData };
    },

    onError: (_err, params, context) => {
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

    onSuccess: (savedMsg, params) => {
      const queryKey = queryKeys.messages(params.conversationId);
      queryClient.setQueryData<{ messages: Message[]; hasMore: boolean }>(queryKey, (old) => ({
        messages: mergeMessages(old?.messages || [], [savedMsg]),
        hasMore: old?.hasMore ?? false,
      }));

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
