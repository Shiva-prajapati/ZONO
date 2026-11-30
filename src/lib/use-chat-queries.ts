'use client';

import { useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { chatService } from '@/lib/chat-service';
import { queryKeys } from '@/lib/query-provider';
import { Conversation, Message, Profile } from '@/types/database';

// 1. Hook to fetch and synchronize Conversations in real time
export function useConversations(userId?: string) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: queryKeys.conversations(userId || ''),
    queryFn: () => chatService.getConversations(userId!),
    enabled: !!userId,
    staleTime: 1000 * 20, // 20 seconds
    refetchOnWindowFocus: true,
  });

  // Listen for user-level real-time events (conversation created, etc.)
  useEffect(() => {
    if (!userId) return;

    const unsubscribe = chatService.subscribeToUserEvents(userId, (event, payload) => {
      if (event === 'conversation_created' || event === 'profile_updated') {
        queryClient.invalidateQueries({ queryKey: queryKeys.conversations(userId) });
      }
    });

    return () => {
      unsubscribe();
    };
  }, [userId, queryClient]);

  return query;
}

// 2. Hook to fetch and synchronize Messages in real time over WebSockets
export function useMessages(conversationId?: string, currentUserId?: string) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: queryKeys.messages(conversationId || ''),
    queryFn: () => chatService.getMessages(conversationId!),
    enabled: !!conversationId,
    staleTime: 1000 * 30, // 30 seconds
    refetchOnWindowFocus: true,
  });

  // Real-time Supabase WebSocket subscription
  useEffect(() => {
    if (!conversationId) return;

    const unsubscribe = chatService.subscribeToConversation(
      conversationId,
      (newMsg: Message) => {
        // Instant WebSocket message ingestion directly into TanStack Query Cache
        queryClient.setQueryData<Message[]>(queryKeys.messages(conversationId), (old) => {
          if (!old) return [newMsg];
          // Prevent duplicates
          if (old.some((m) => m.id === newMsg.id || (m.id.startsWith('temp_') && m.content === newMsg.content))) {
            return old.map((m) =>
              m.id === newMsg.id || (m.id.startsWith('temp_') && m.content === newMsg.content)
                ? newMsg
                : m
            );
          }
          return [...old, newMsg];
        });

        // Also update conversations list last_message in cache
        if (currentUserId) {
          queryClient.setQueryData<Conversation[]>(
            queryKeys.conversations(currentUserId),
            (oldConvs) => {
              if (!oldConvs) return oldConvs;
              return oldConvs.map((conv) =>
                conv.id === conversationId
                  ? {
                      ...conv,
                      last_message: newMsg,
                      last_message_at: newMsg.created_at,
                      unread_count:
                        newMsg.sender_id !== currentUserId
                          ? (conv.unread_count || 0) + 1
                          : conv.unread_count,
                    }
                  : conv
              );
            }
          );
        }
      }
    );

    return () => {
      unsubscribe();
    };
  }, [conversationId, currentUserId, queryClient]);

  return query;
}

// 3. Mutation hook for sending messages with Optimistic UI and auto-rollback
export function useSendMessage() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      conversationId,
      senderId,
      content,
      attachments,
      replyToId,
    }: {
      conversationId: string;
      senderId: string;
      content: string;
      attachments?: { url: string; name: string; type: 'image' | 'video' | 'audio' | 'document' }[];
      replyToId?: string;
    }) => {
      const res = await chatService.sendMessage(
        conversationId,
        senderId,
        content,
        attachments,
        replyToId
      );
      if (!res) throw new Error('Failed to send message');
      return res;
    },

    // When mutate is called:
    onMutate: async (newMsgParams) => {
      const queryKey = queryKeys.messages(newMsgParams.conversationId);
      await queryClient.cancelQueries({ queryKey });

      const previousMessages = queryClient.getQueryData<Message[]>(queryKey) || [];

      // Create optimistic message
      const tempId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const optimisticMsg: Message = {
        id: tempId,
        conversation_id: newMsgParams.conversationId,
        sender_id: newMsgParams.senderId,
        content: newMsgParams.content,
        attachments: newMsgParams.attachments?.map((att) => ({
          id: `att_${Date.now()}`,
          message_id: tempId,
          file_url: att.url,
          file_name: att.name,
          file_type: att.type,
          file_size: 0,
          created_at: new Date().toISOString(),
        })),
        reply_to_id: newMsgParams.replyToId || null,
        status: 'sent',
        is_deleted: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      // Optimistically insert message into cache
      queryClient.setQueryData<Message[]>(queryKey, (old) => [...(old || []), optimisticMsg]);

      // Optimistically update conversation last_message
      const convsKey = queryKeys.conversations(newMsgParams.senderId);
      const previousConvs = queryClient.getQueryData<Conversation[]>(convsKey);
      if (previousConvs) {
        queryClient.setQueryData<Conversation[]>(convsKey, (old) =>
          (old || []).map((c) =>
            c.id === newMsgParams.conversationId
              ? { ...c, last_message: optimisticMsg, last_message_at: optimisticMsg.created_at }
              : c
          )
        );
      }

      return { previousMessages, previousConvs, tempId, conversationId: newMsgParams.conversationId };
    },

    // If mutation fails: rollback to previous state
    onError: (err, newMsgParams, context) => {
      if (context?.previousMessages) {
        queryClient.setQueryData(
          queryKeys.messages(context.conversationId),
          context.previousMessages
        );
      }
      if (context?.previousConvs) {
        queryClient.setQueryData(
          queryKeys.conversations(newMsgParams.senderId),
          context.previousConvs
        );
      }
    },

    // On success: replace temp message with persisted message and broadcast
    onSuccess: (savedMsg, newMsgParams, context) => {
      const queryKey = queryKeys.messages(newMsgParams.conversationId);
      queryClient.setQueryData<Message[]>(queryKey, (old) =>
        (old || []).map((m) => (m.id === context?.tempId ? savedMsg : m))
      );

      // Broadcast to room over WebSockets
      chatService.broadcastNewMessage(newMsgParams.conversationId, savedMsg);
    },
  });
}

// 4. Hook for Instant Instagram-like People Search with caching
export function useSearchUsers(query: string, currentUserId?: string) {
  const clean = query.trim();

  return useQuery({
    queryKey: queryKeys.userSearch(clean, currentUserId),
    queryFn: ({ signal }) => chatService.searchUsers(clean, currentUserId || '', signal),
    enabled: clean.length > 0,
    staleTime: 1000 * 30, // 30 seconds cache
    placeholderData: (prev) => prev, // Smooth transition between keystrokes (no flicker)
  });
}

// 5. Hook for User Profile with caching
export function useUserProfile(userId?: string) {
  return useQuery({
    queryKey: queryKeys.profile(userId || ''),
    queryFn: () => chatService.getProfileById(userId!),
    enabled: !!userId,
    staleTime: 1000 * 60, // 60 seconds
  });
}
