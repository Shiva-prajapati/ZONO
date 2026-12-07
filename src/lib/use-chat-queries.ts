'use client';

import { useEffect, useCallback, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { chatService, ConnectionState, SearchMessageHit } from '@/lib/chat-service';
import { authFetch } from '@/lib/api-fetch';
import { queryKeys } from '@/lib/query-provider';
import { idbGet, idbSet, getCachedSync, setCachedMessages, evictConversationCache } from '@/lib/local-cache';
import { playIncomingMessageFeedback } from '@/lib/notification-sound';
import { getChatUnlockToken } from '@/lib/universe-lock-client';
import { Conversation, Message, Profile, CoupleSpace, LoveNote, SpecialDate, Moment } from '@/types/database';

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
    initialData: () => (userId ? getCachedSync<Conversation[]>(userId, 'conversations') || undefined : undefined),
    queryFn: async () => {
      const list = await chatService.getConversations(userId!);
      if (userId) {
        idbSet(userId, 'conversations', list).catch(() => {});
        if (chatService.lastLinkedPartnerId !== undefined) {
          idbSet(userId, 'linkedPartnerId', chatService.lastLinkedPartnerId).catch(() => {});
        }
      }
      return list;
    },
    enabled: !!userId,
    staleTime: 1000 * 30,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
  });

  // Hydrate user-isolated IndexedDB conversation cache immediately on mount if memory cache is empty
  useEffect(() => {
    if (!userId) return;
    if (!queryClient.getQueryData(queryKeys.conversations(userId))) {
      idbGet<Conversation[]>(userId, 'conversations').then((cached) => {
        if (cached && !queryClient.getQueryData(queryKeys.conversations(userId))) {
          queryClient.setQueryData(queryKeys.conversations(userId), cached);
        }
      });
    }
    if (chatService.lastLinkedPartnerId === undefined) {
      idbGet<string | null>(userId, 'linkedPartnerId').then((pid) => {
        if (pid !== null && chatService.lastLinkedPartnerId === undefined) {
          chatService.lastLinkedPartnerId = pid;
        }
      });
    }
  }, [userId, queryClient]);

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
          const cachedConvsList = queryClient.getQueryData<Conversation[]>(queryKeys.conversations(userId));
          const targetMeta = cachedConvsList?.find((c) => c.id === msg.conversation_id);
          const isConvLockedNow = Boolean(
            targetMeta?.is_chat_locked && !getChatUnlockToken(msg.conversation_id)
          );

          // Immediately merge into messages cache ONLY if conversation is not currently PIN-locked
          if (!isConvLockedNow) {
            queryClient.setQueryData<{ messages: Message[]; hasMore: boolean }>(
              queryKeys.messages(msg.conversation_id),
              (old) => {
                if (!old) return old;
                const next = { ...old, messages: mergeMessages(old.messages, [msg]) };
                if (!targetMeta?.is_chat_locked) {
                  setCachedMessages(userId, msg.conversation_id, next, false).catch(() => {});
                }
                return next;
              }
            );
          }

          // Optimistically update last_message & unread_count for <1ms badge feedback
          const isViewingThisConv =
            !isConvLockedNow &&
            typeof window !== 'undefined' &&
            typeof document !== 'undefined' &&
            document.visibilityState === 'visible' &&
            (typeof document.hasFocus !== 'function' || document.hasFocus()) &&
            window.location.pathname === `/chat/${msg.conversation_id}`;

          let foundInCache = false;
          queryClient.setQueryData<Conversation[]>(queryKeys.conversations(userId), (old) => {
            if (!old) return old;
            const idx = old.findIndex((c) => c.id === msg.conversation_id);
            if (idx === -1) return old;
            foundInCache = true;
            const target = old[idx];
            const incUnread = msg.sender_id !== userId && !isViewingThisConv ? 1 : 0;
            const safeLastMsg = isConvLockedNow
              ? { ...msg, content: '🔒 Locked message', attachments: [] }
              : msg;
            const updated: Conversation = {
              ...target,
              last_message: safeLastMsg,
              last_message_at: msg.created_at,
              unread_count: (target.unread_count || 0) + incUnread,
            };
            const rest = [...old];
            rest.splice(idx, 1);
            return [updated, ...rest];
          });

          if (msg.sender_id !== userId) {
            chatService.sendAck(msg.conversation_id, isViewingThisConv ? 'read' : 'delivered', [msg.id]);
          }
          if (!foundInCache) {
            queryClient.invalidateQueries({ queryKey: queryKeys.conversations(userId) });
          }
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

          queryClient.setQueryData<Conversation[]>(queryKeys.conversations(userId), (old) => {
            if (!old) return old;
            return old.map((c) => {
              if (c.id !== conversationId) return c;
              const lastMatches = c.last_message && messageIds.includes(c.last_message.id);
              return {
                ...c,
                ...(status === 'read' ? { unread_count: 0 } : {}),
                ...(lastMatches && c.last_message
                  ? { last_message: { ...c.last_message, status } }
                  : {}),
              };
            });
          });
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
  connectionState?: ConnectionState,
  isUnlockedForViewing = true
) {
  const queryClient = useQueryClient();

  const convsList = currentUserId
    ? queryClient.getQueryData<Conversation[]>(queryKeys.conversations(currentUserId))
    : undefined;
  const targetMeta = conversationId ? convsList?.find((c) => c.id === conversationId) : undefined;
  const isConvChatLocked = Boolean(targetMeta?.is_chat_locked);

  // Immediately hydrate unlocked message history from user-scoped IndexedDB for <100ms instant render
  useEffect(() => {
    if (!currentUserId || !conversationId) return;
    if (!isUnlockedForViewing || isConvChatLocked) {
      evictConversationCache(currentUserId, conversationId).catch(() => {});
      return;
    }
    if (!queryClient.getQueryData(queryKeys.messages(conversationId))) {
      idbGet<{ messages: Message[]; hasMore: boolean }>(
        currentUserId,
        `msgs:${conversationId}`
      ).then((cached) => {
        if (cached?.messages?.length && !queryClient.getQueryData(queryKeys.messages(conversationId))) {
          queryClient.setQueryData(queryKeys.messages(conversationId), cached);
        }
      });
    }
  }, [currentUserId, conversationId, isUnlockedForViewing, isConvChatLocked, queryClient]);

  const query = useQuery({
    queryKey: queryKeys.messages(conversationId || ''),
    initialData: () =>
      currentUserId && conversationId && isUnlockedForViewing && !isConvChatLocked
        ? getCachedSync<{ messages: Message[]; hasMore: boolean }>(
            currentUserId,
            `msgs:${conversationId}`
          ) || undefined
        : undefined,
    queryFn: async () => {
      const existingMem = queryClient.getQueryData<{ messages: Message[]; hasMore: boolean }>(
        queryKeys.messages(conversationId!)
      );
      let base = existingMem;
      if (!base && currentUserId && !isConvChatLocked && isUnlockedForViewing) {
        const fromIdb = await idbGet<{ messages: Message[]; hasMore: boolean }>(
          currentUserId,
          `msgs:${conversationId!}`
        );
        if (fromIdb?.messages?.length) {
          base = fromIdb;
          queryClient.setQueryData(queryKeys.messages(conversationId!), fromIdb);
        }
      }

      if (base && base.messages.length > 0) {
        const lastTimestamp = base.messages.reduce(
          (latest, m) => (m.updated_at > latest ? m.updated_at : latest),
          base.messages[0].updated_at
        );
        const delta = await chatService.getMessages(conversationId!, { after: lastTimestamp });
        const merged = {
          messages: delta.messages.length > 0 ? mergeMessages(base.messages, delta.messages) : base.messages,
          hasMore: base.hasMore,
        };
        if (currentUserId && isUnlockedForViewing && !isConvChatLocked) {
          setCachedMessages(currentUserId, conversationId!, merged, false).catch(() => {});
        }
        return merged;
      }

      const fresh = await chatService.getMessages(conversationId!, { limit: 50 });
      if (currentUserId && isUnlockedForViewing && !isConvChatLocked) {
        setCachedMessages(currentUserId, conversationId!, fresh, false).catch(() => {});
      }
      return fresh;
    },
    enabled: !!conversationId && isUnlockedForViewing,
    staleTime: 1000 * 25,
    refetchOnWindowFocus: false,
    refetchOnReconnect: isUnlockedForViewing,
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
        (prev) => {
          const next = {
            messages: mergeMessages(prev?.messages || [], result.messages),
            hasMore: prev?.hasMore ?? result.hasMore,
          };
          if (currentUserId && isUnlockedForViewing && !isConvChatLocked) {
            setCachedMessages(currentUserId, conversationId, next, false).catch(() => {});
          }
          return next;
        }
      );

      const isForeground =
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        (typeof document.hasFocus !== 'function' || document.hasFocus());

      if (currentUserId && isForeground) {
        const hasUnread = result.messages.some(
          (m) => m.sender_id !== currentUserId && m.status !== 'read'
        );
        if (hasUnread) {
          chatService.sendAck(conversationId, 'read');
        }
      }
      if (currentUserId) {
        const lastSyncedMsg = result.messages[result.messages.length - 1];
        queryClient.setQueryData<Conversation[]>(queryKeys.conversations(currentUserId), (old) => {
          if (!old) return old;
          return old.map((c) =>
            c.id === conversationId
              ? {
                  ...c,
                  last_message: lastSyncedMsg || c.last_message,
                  last_message_at: lastSyncedMsg?.created_at || c.last_message_at,
                  ...(isForeground ? { unread_count: 0 } : {}),
                }
              : c
          );
        });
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

  // Real read ACK only when receiver is actively viewing the conversation in foreground
  useEffect(() => {
    if (!conversationId || !currentUserId || !query.data?.messages) return;
    const isForeground =
      typeof document !== 'undefined' &&
      document.visibilityState === 'visible' &&
      (typeof document.hasFocus !== 'function' || document.hasFocus());
    if (!isForeground) return;

    const hasUnreadIncoming = query.data.messages.some(
      (m) => m.sender_id !== currentUserId && m.status !== 'read'
    );
    if (hasUnreadIncoming) {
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

    onMutate: (params) => {
      const queryKey = queryKeys.messages(params.conversationId);
      const clientId = params.clientId || `cli_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const nowIso = new Date().toISOString();

      const existingList = queryClient.getQueryData<{ messages: Message[]; hasMore: boolean }>(queryKey)?.messages || [];
      const replyTarget = params.replyToId
        ? existingList.find((m) => m.id === params.replyToId)
        : undefined;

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
          created_at: nowIso,
        })),
        reply_to_id: params.replyToId || null,
        reply_to: replyTarget
          ? { id: replyTarget.id, content: replyTarget.content, sender_id: replyTarget.sender_id }
          : null,
        status: 'sending',
        is_deleted: false,
        reactions: {},
        starred_by: [],
        created_at: nowIso,
        updated_at: nowIso,
      };

      // Update active conversation & chat list caches synchronously (<10ms instant UI)
      queryClient.setQueryData<{ messages: Message[]; hasMore: boolean }>(queryKey, (old) => ({
        messages: mergeMessages(old?.messages || [], [optimisticMsg]),
        hasMore: old?.hasMore ?? false,
      }));

      queryClient.setQueryData<Conversation[]>(queryKeys.conversations(params.senderId), (old) => {
        if (!old) return old;
        const idx = old.findIndex((c) => c.id === params.conversationId);
        if (idx === -1) return old;
        const nextConv: Conversation = {
          ...old[idx],
          last_message: optimisticMsg,
          last_message_at: nowIso,
        };
        const rest = [...old];
        rest.splice(idx, 1);
        return [nextConv, ...rest];
      });

      void queryClient.cancelQueries({ queryKey });

      return { clientId, conversationId: params.conversationId, params };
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
      const convsList = queryClient.getQueryData<Conversation[]>(queryKeys.conversations(params.senderId));
      const convMeta = convsList?.find((c) => c.id === params.conversationId);

      queryClient.setQueryData<{ messages: Message[]; hasMore: boolean }>(queryKey, (old) => {
        const next = {
          messages: mergeMessages(old?.messages || [], [savedMsg]),
          hasMore: old?.hasMore ?? false,
        };
        if (!convMeta?.is_chat_locked) {
          setCachedMessages(params.senderId, params.conversationId, next, false).catch(() => {});
        }
        return next;
      });

      queryClient.setQueryData<Conversation[]>(queryKeys.conversations(params.senderId), (old) => {
        if (!old) return old;
        return old.map((c) =>
          c.id === params.conversationId
            ? { ...c, last_message: savedMsg, last_message_at: savedMsg.created_at }
            : c
        );
      });
    },
  });
}

// 4. Instant People + Authorized Message Search Hook
export function useSearchUsers(query: string, currentUserId?: string) {
  const clean = query.replace(/\s+/g, ' ').trim();
  const handle = clean.replace(/^@+/, '').trim();
  return useQuery({
    queryKey: queryKeys.userSearch(clean, currentUserId),
    queryFn: ({ signal }) => chatService.searchUsers(clean, currentUserId || '', signal),
    enabled: handle.length > 0 && !!currentUserId,
    staleTime: 1000 * 15,
    placeholderData: (prev) => prev,
  });
}

export function useSearchAll(query: string, currentUserId?: string) {
  const clean = query.replace(/\s+/g, ' ').trim();
  const handle = clean.replace(/^@+/, '').trim();
  return useQuery<{ users: Profile[]; messages: SearchMessageHit[] }>({
    queryKey: ['searchAll', clean.toLowerCase(), currentUserId || ''],
    queryFn: ({ signal }) => chatService.searchAll(clean, currentUserId || '', signal),
    enabled: handle.length > 0 && !!currentUserId,
    staleTime: 1000 * 10,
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

// 6. Our Universe Hook
export function useCoupleSpace(userId?: string) {
  return useQuery<{
    couple: CoupleSpace | null;
    partnerConversationId?: string | null;
    daysTogether?: number | null;
    chatLock?: { enabled: boolean; conversationId: string | null; autoLockSeconds: number; lockedUntil: string | null };
    invitations?: { incoming: any[]; outgoing: any[] };
    notes: LoveNote[];
    dates: SpecialDate[];
    moments: any[];
    migrationPending?: boolean;
  }>({
    queryKey: ['couple', userId || ''],
    queryFn: async () => {
      const res = await authFetch('/api/couple', { cache: 'no-store' });
      if (!res.ok) return { couple: null, notes: [], dates: [], moments: [], invitations: { incoming: [], outgoing: [] } };
      return res.json();
    },
    enabled: !!userId,
    staleTime: 1000 * 15,
  });
}
