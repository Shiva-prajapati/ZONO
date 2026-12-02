'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Send,
  Paperclip,
  Smile,
  MoreVertical,
  ArrowLeft,
  ArrowDown,
  Check,
  CheckCheck,
  Clock,
  RotateCcw,
  Trash2,
  Reply,
  X,
  Heart,
  Ban,
  Shield,
  MessageCircle,
  Search,
  User as UserIcon,
  BellOff,
  Bell,
  Loader2,
  Pin,
  Star,
  Copy,
  Edit3,
  Forward,
  FileText,
  Download,
  Palette,
  CheckSquare,
  RefreshCw,
  Phone,
  Video,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneMissed,
  PhoneOff,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth-context';
import { usePresence } from '@/lib/presence-context';
import { usePWA } from '@/lib/pwa-context';
import { useCall } from '@/lib/call-context';
import { formatCallDuration, formatMessagePreview, parseCallLogMessage } from '@/lib/call-config';
import { chatService, ConnectionState } from '@/lib/chat-service';
import { useConversations, useMessages, useSendMessage } from '@/lib/use-chat-queries';
import { queryKeys } from '@/lib/query-provider';
import { uploadMediaFile } from '@/lib/storage';
import { Conversation, Message, ChatWallpaperId } from '@/types/database';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';
import { AudioPlayer } from '@/components/chat/AudioPlayer';
import { VoiceRecorder } from '@/components/chat/VoiceRecorder';
import { ForwardModal } from '@/components/chat/ForwardModal';

const ImageViewerModal = dynamic(
  () => import('@/components/ui/ImageViewerModal').then((mod) => mod.ImageViewerModal),
  { ssr: false }
);

interface ChatViewProps {
  conversationId?: string;
}

const WALLPAPERS: { id: ChatWallpaperId; label: string }[] = [
  { id: 'romantic-default', label: 'Default Romantic' },
  { id: 'rose-petals', label: 'Rose Petals' },
  { id: 'soft-lavender', label: 'Soft Lavender' },
  { id: 'warm-sunset', label: 'Warm Sunset' },
  { id: 'velvet-hearts', label: 'Velvet Glow' },
  { id: 'starlit-night', label: 'Starlit Night' },
];

const REACTION_EMOJIS = ['❤️', '😍', '🥰', '😂', '🥺', '🔥', '👍'];

const EMOJI_GROUPS: { label: string; emojis: string[] }[] = [
  { label: 'Love', emojis: ['❤️', '💕', '💖', '💘', '😍', '🥰', '😘', '🤗', '🌹', '💍'] },
  { label: 'Mood', emojis: ['😊', '🥺', '🙈', '😂', '😭', '✨', '🔥', '💫', '🌸', '🍓'] },
  { label: 'Vibe', emojis: ['👍', '👏', '🙌', '🫶', '☕', '🌙', '⭐', '🎶', '🎁', '🍫'] },
];

function formatDateSeparator(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
}

function formatLastSeen(iso?: string): string {
  if (!iso) return 'Offline';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Offline';
  const today = new Date();
  const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) return `Last seen today at ${timeStr}`;
  const dateStr = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `Last seen ${dateStr} at ${timeStr}`;
}

function formatBytes(bytes: number): string {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ChatView({ conversationId }: ChatViewProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const withUserId = searchParams ? searchParams.get('with') : null;
  const { currentUser, blockedUserIds, blockUser, unblockUser, settings } = useAuth();
  const { isUserOnline, getUserActivity } = usePresence();
  const { setHasPendingMessages } = usePWA();
  const { startCall, callStatus } = useCall();

  const { data: conversations = [] } = useConversations(currentUser?.id);
  const [activeConv, setActiveConv] = useState<Conversation | null>(null);

  const [inputMessage, setInputMessage] = useState('');
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [partnerActivity, setPartnerActivity] = useState<'idle' | 'typing' | 'recording_audio'>('idle');
  const [connectionState, setConnectionState] = useState<ConnectionState>('connected');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showWallpaperPicker, setShowWallpaperPicker] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [refreshingChat, setRefreshingChat] = useState(false);

  const [stagedMedia, setStagedMedia] = useState<{
    file: File;
    previewUrl: string;
    type: 'image' | 'video' | 'audio' | 'document';
    progress: number;
    uploading: boolean;
    error?: string;
    uploadedUrl?: string;
  } | null>(null);

  const [isSearchingInChat, setIsSearchingInChat] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState('');
  const [showStarredOnly, setShowStarredOnly] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<string[]>([]);
  const [activeMsgMenuId, setActiveMsgMenuId] = useState<string | null>(null);
  const [forwardMsg, setForwardMsg] = useState<Message | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [newMsgWhileUpCount, setNewMsgWhileUpCount] = useState(0);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [floatingHearts, setFloatingHearts] = useState<{ id: number; type: 'heart' | 'hug' }[]>([]);
  const [toastMsg, setToastMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const retryQueueRef = useRef<Map<string, Message>>(new Map());
  const isNearBottomRef = useRef<boolean>(true);
  const prevConvIdRef = useRef<string | undefined>(undefined);
  const lastMsgCountRef = useRef<number>(0);

  const showToast = (text: string, isError = false) => {
    setToastMsg({ text, isError });
    setTimeout(() => setToastMsg(null), 2400);
  };

  const triggerFloatingAnimation = useCallback((type: 'heart' | 'hug') => {
    const id = Date.now() + Math.random();
    setFloatingHearts((prev) => [...prev, { id, type }]);
    setTimeout(() => {
      setFloatingHearts((prev) => prev.filter((item) => item.id !== id));
    }, 2500);
  }, []);

  // Resolve active conversation
  useEffect(() => {
    if (!currentUser) return;
    if (conversationId) {
      const found = conversations.find((c) => c.id === conversationId);
      if (found) {
        setActiveConv((prev) => (prev?.id === found.id ? { ...prev, ...found } : found));
      } else {
        chatService.getConversationById(conversationId, currentUser.id).then((direct) => {
          if (direct) setActiveConv(direct);
        });
      }
    } else if (withUserId) {
      chatService.getOrCreateConversation(currentUser.id, withUserId).then((direct) => {
        if (direct) setActiveConv(direct);
      });
    } else if (
      conversations.length > 0 &&
      typeof window !== 'undefined' &&
      window.innerWidth >= 768 &&
      !activeConv
    ) {
      setActiveConv(conversations[0]);
    }
  }, [currentUser, conversationId, withUserId, conversations, activeConv]);

  // Restore saved unsent message draft per conversation
  useEffect(() => {
    if (!activeConv?.id || editingMsg) return;
    if (typeof window === 'undefined') return;
    const savedDraft = localStorage.getItem(`zono_draft_${activeConv.id}`) || '';
    if (prevConvIdRef.current !== activeConv.id) {
      prevConvIdRef.current = activeConv.id;
      setInputMessage(savedDraft);
      isNearBottomRef.current = true;
      setShowScrollBottom(false);
      setNewMsgWhileUpCount(0);
      lastMsgCountRef.current = 0;
    }
  }, [activeConv?.id, editingMsg]);

  const {
    data: msgData,
    loadOlderMessages,
    syncLatestMessages,
  } = useMessages(activeConv?.id, currentUser?.id, connectionState);
  const messages = msgData?.messages || [];
  const hasMoreMessages = msgData?.hasMore || false;
  const sendMessageMutation = useSendMessage();

  const syncLatestRef = useRef(syncLatestMessages);
  syncLatestRef.current = syncLatestMessages;

  // Track failed/pending messages & draft so updates never interrupt typing
  useEffect(() => {
    const failedOrSending = messages.filter((m) => m.status === 'failed' || m.status === 'sending');
    setHasPendingMessages(
      failedOrSending.length > 0 || Boolean(inputMessage.trim()) || Boolean(stagedMedia)
    );
  }, [messages, inputMessage, stagedMedia, setHasPendingMessages]);

  // Network online listener: auto-retry queued failed messages
  useEffect(() => {
    const handleOnline = async () => {
      setConnectionState('connected');
      if (!activeConv?.id || !currentUser?.id) return;
      const pending = Array.from(retryQueueRef.current.values());
      for (const m of pending) {
        retryQueueRef.current.delete(m.id);
        await sendMessageMutation
          .mutateAsync({
            conversationId: m.conversation_id,
            senderId: currentUser.id,
            content: m.content,
            replyToId: m.reply_to_id || undefined,
            clientId: m.client_id || m.id,
          })
          .catch(() => {});
      }
    };
    const handleOffline = () => setConnectionState('reconnecting');

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [activeConv?.id, currentUser?.id, sendMessageMutation]);

  // Subscribe to active room WebSocket (ref-counted Dual Broadcast + Postgres CDC!)
  useEffect(() => {
    if (!activeConv?.id || !currentUser?.id) return;
    const convId = activeConv.id;
    let prevConn: ConnectionState = 'connecting';

    const unsubscribe = chatService.subscribeToConversation(convId, {
      onConnectionState: (nextState) => {
        setConnectionState(nextState);
        // Silent catch-up sync the moment socket finishes connecting/reconnecting
        if (nextState === 'connected' && prevConn !== 'connected') {
          syncLatestRef.current().catch(() => {});
        }
        prevConn = nextState;
      },
      onNewMessage: (newMsg) => {
        queryClient.setQueryData<{ messages: Message[]; hasMore: boolean }>(
          queryKeys.messages(convId),
          (old) => {
            const list = old?.messages || [];
            const exists = list.some(
              (m) => m.id === newMsg.id || (m.client_id && m.client_id === newMsg.client_id)
            );
            const nextList = exists
              ? list.map((m) =>
                  m.id === newMsg.id || (m.client_id && m.client_id === newMsg.client_id)
                    ? { ...m, ...newMsg }
                    : m
                )
              : [...list, newMsg].sort(
                  (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
                );

            return { messages: nextList, hasMore: old?.hasMore ?? false };
          }
        );

        if (newMsg.sender_id !== currentUser.id) {
          if (document.visibilityState === 'visible') {
            chatService.sendAck(convId, 'read', [newMsg.id]);
          } else {
            chatService.sendAck(convId, 'delivered', [newMsg.id]);
          }
          if (!isNearBottomRef.current) {
            setNewMsgWhileUpCount((c) => c + 1);
          }
        }
      },
      onMessageUpdated: (updatedMsg) => {
        queryClient.setQueryData<{ messages: Message[]; hasMore: boolean }>(
          queryKeys.messages(convId),
          (old) => {
            if (!old) return old;
            return {
              ...old,
              messages: old.messages.map((m) =>
                m.id === updatedMsg.id ? { ...m, ...updatedMsg } : m
              ),
            };
          }
        );
      },
      onStatusUpdated: ({ status, timestamp, messageIds }) => {
        queryClient.setQueryData<{ messages: Message[]; hasMore: boolean }>(
          queryKeys.messages(convId),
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
      },
      onActivity: ({ userId, activity }) => {
        if (userId !== currentUser.id) setPartnerActivity(activity);
      },
      onVirtualGesture: ({ senderId, gesture }) => {
        if (senderId !== currentUser.id) {
          triggerFloatingAnimation(gesture);
        }
      },
    });

    chatService.sendAck(convId, 'read');

    return () => {
      unsubscribe();
      setPartnerActivity('idle');
    };
  }, [activeConv?.id, currentUser?.id, queryClient, triggerFloatingAnimation]);

  const scrollToBottom = useCallback((smooth = true) => {
    messagesEndRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
    setNewMsgWhileUpCount(0);
    setShowScrollBottom(false);
    isNearBottomRef.current = true;
  }, []);

  // Smart WhatsApp Scroll: Only auto-scroll if near bottom or initial load
  useEffect(() => {
    const count = messages.length;
    if (count === 0) return;

    const isInitialLoad = lastMsgCountRef.current === 0;
    const lastMsg = messages[count - 1];
    const isMyNewMsg = lastMsg?.sender_id === currentUser?.id;

    if (isInitialLoad) {
      scrollToBottom(false);
    } else if (isNearBottomRef.current || isMyNewMsg) {
      scrollToBottom(true);
    }
    lastMsgCountRef.current = count;
  }, [messages.length, currentUser?.id, scrollToBottom]);

  useEffect(() => {
    if (partnerActivity !== 'idle' && isNearBottomRef.current) {
      scrollToBottom(true);
    }
  }, [partnerActivity, scrollToBottom]);

  const handleScroll = () => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 120;
    isNearBottomRef.current = nearBottom;
    setShowScrollBottom(!nearBottom);
    if (nearBottom) {
      setNewMsgWhileUpCount(0);
    }
  };

  // Manual Backup Chat Refresh Button Handler (no reload, preserves drafts, keyboard & scroll)
  const handleManualRefresh = async () => {
    if (!activeConv?.id || !currentUser?.id || refreshingChat) return;
    setRefreshingChat(true);
    try {
      await Promise.all([
        syncLatestMessages(),
        chatService.sendAck(activeConv.id, 'read'),
        connectionState !== 'connected'
          ? chatService.reconnectConversation(activeConv.id)
          : Promise.resolve(),
        activeConv.other_user?.id
          ? chatService.getProfileById(activeConv.other_user.id).then((freshPartner) => {
              if (freshPartner) {
                setActiveConv((prev) =>
                  prev && prev.id === activeConv.id ? { ...prev, other_user: freshPartner } : prev
                );
              }
            })
          : Promise.resolve(),
      ]);
    } catch {
      showToast('Could not sync chat. Check connection.', true);
    } finally {
      setRefreshingChat(false);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setInputMessage(val);
    if (activeConv?.id && !editingMsg && typeof window !== 'undefined') {
      if (val) localStorage.setItem(`zono_draft_${activeConv.id}`, val);
      else localStorage.removeItem(`zono_draft_${activeConv.id}`);
    }

    if (!activeConv || !currentUser || editingMsg) return;
    chatService.sendRoomActivity(activeConv.id, currentUser.id, 'typing');
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      if (activeConv && currentUser) {
        chatService.sendRoomActivity(activeConv.id, currentUser.id, 'idle');
      }
    }, 2000);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const uploadStagedFile = async (media: NonNullable<typeof stagedMedia>): Promise<string | null> => {
    if (!activeConv) return null;
    if (media.uploadedUrl) return media.uploadedUrl;
    setStagedMedia((prev) => (prev ? { ...prev, uploading: true, error: undefined, progress: 5 } : null));

    const res = await uploadMediaFile(media.file, 'chat-attachments', {
      conversationId: activeConv.id,
      onProgress: (pct) => {
        setStagedMedia((prev) => (prev ? { ...prev, progress: pct } : null));
      },
    });

    if (res.url) {
      setStagedMedia((prev) =>
        prev ? { ...prev, uploading: false, uploadedUrl: res.url, progress: 100 } : null
      );
      return res.url;
    }

    setStagedMedia((prev) =>
      prev ? { ...prev, uploading: false, error: res.error || 'Upload failed' } : null
    );
    return null;
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeConv || !currentUser) return;

    if (editingMsg) {
      const cleanEdit = inputMessage.trim();
      if (!cleanEdit) return;
      const target = editingMsg;
      setEditingMsg(null);
      setInputMessage('');
      try {
        await chatService.messageAction({
          action: 'edit',
          messageId: target.id,
          conversationId: activeConv.id,
          content: cleanEdit,
        });
        showToast('Message edited');
      } catch {
        showToast('Failed to edit message', true);
      }
      return;
    }

    const content = inputMessage.trim();
    const currentMedia = stagedMedia;
    if (!content && !currentMedia) return;

    let attachments: any[] | undefined;
    if (currentMedia) {
      const url = await uploadStagedFile(currentMedia);
      if (!url) return;
      attachments = [
        {
          url,
          name: currentMedia.file.name,
          type: currentMedia.type,
          size: currentMedia.file.size,
        },
      ];
      if (currentMedia.previewUrl) URL.revokeObjectURL(currentMedia.previewUrl);
      setStagedMedia(null);
    }

    setInputMessage('');
    if (typeof window !== 'undefined') {
      localStorage.removeItem(`zono_draft_${activeConv.id}`);
    }
    const replyId = replyingTo?.id;
    setReplyingTo(null);
    setShowEmojiPicker(false);
    chatService.sendRoomActivity(activeConv.id, currentUser.id, 'idle');

    const clientId = `cli_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const defaultCaption =
      attachments?.[0]?.type === 'image'
        ? '📷 Photo'
        : attachments?.[0]?.type === 'video'
        ? '🎥 Video'
        : attachments?.[0]?.type === 'audio'
        ? '🎤 Voice message'
        : attachments?.[0]
        ? `📎 ${attachments[0].name}`
        : '';

    try {
      await sendMessageMutation.mutateAsync({
        conversationId: activeConv.id,
        senderId: currentUser.id,
        content: content || defaultCaption,
        attachments,
        replyToId: replyId,
        clientId,
      });
    } catch {
      retryQueueRef.current.set(clientId, {
        id: clientId,
        client_id: clientId,
        conversation_id: activeConv.id,
        sender_id: currentUser.id,
        content: content || defaultCaption,
        reply_to_id: replyId || null,
        status: 'failed',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    }
  };

  const handleVoiceRecorded = async (file: File, durationSeconds: number) => {
    if (!activeConv || !currentUser) return;
    const res = await uploadMediaFile(file, 'chat-attachments', { conversationId: activeConv.id });
    if (!res.url) {
      showToast(res.error || 'Voice upload failed', true);
      return;
    }
    const clientId = `cli_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    await sendMessageMutation
      .mutateAsync({
        conversationId: activeConv.id,
        senderId: currentUser.id,
        content: `🎤 Voice message (${Math.floor(durationSeconds / 60)}:${durationSeconds % 60 < 10 ? '0' : ''}${durationSeconds % 60})`,
        attachments: [
          {
            url: res.url,
            name: file.name,
            type: 'audio',
            size: file.size,
            duration_seconds: durationSeconds,
          },
        ],
        clientId,
      })
      .catch(() => {});
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      alert('File must be under 25MB');
      return;
    }
    const mime = file.type.toLowerCase();
    const type: 'image' | 'video' | 'audio' | 'document' = mime.startsWith('image/')
      ? 'image'
      : mime.startsWith('video/')
      ? 'video'
      : mime.startsWith('audio/')
      ? 'audio'
      : 'document';

    const previewUrl = type === 'image' || type === 'video' ? URL.createObjectURL(file) : '';
    setStagedMedia({ file, previewUrl, type, progress: 0, uploading: false });
    if (fileInputRef.current) fileInputRef.current.value = '';
    textareaRef.current?.focus();
  };

  const handleRetryMessage = async (msg: Message) => {
    if (!activeConv || !currentUser) return;
    retryQueueRef.current.delete(msg.id);
    await sendMessageMutation
      .mutateAsync({
        conversationId: msg.conversation_id,
        senderId: currentUser.id,
        content: msg.content,
        replyToId: msg.reply_to_id || undefined,
        clientId: msg.client_id || msg.id,
      })
      .catch(() => {});
  };

  const handleSendGesture = async (gesture: 'heart' | 'hug') => {
    if (!activeConv || !currentUser) return;
    triggerFloatingAnimation(gesture);
    chatService.sendVirtualGesture(activeConv.id, currentUser.id, gesture);
    await sendMessageMutation
      .mutateAsync({
        conversationId: activeConv.id,
        senderId: currentUser.id,
        content: gesture === 'heart' ? '❤️ Sent a virtual heart' : '🤗 Sent a warm virtual hug',
      })
      .catch(() => {});
  };

  const partner = activeConv?.other_user;
  const partnerDisplayName =
    activeConv?.partner_nickname || partner?.display_name || 'ZONO Partner';
  const isPartnerBlocked = partner ? blockedUserIds.includes(partner.id) : false;

  const partnerPresenceOnline = isUserOnline(
    partner?.id,
    partner?.show_online_status,
    partner?.is_online
  );
  const globalPartnerActivity = getUserActivity(partner?.id, activeConv?.id);
  const effectiveActivity =
    partnerActivity !== 'idle' ? partnerActivity : globalPartnerActivity;

  const pinnedMessage = useMemo(
    () => [...messages].reverse().find((m) => m.is_pinned && !m.is_deleted),
    [messages]
  );

  const filteredConversations = conversations.filter((c) => {
    const name = c.partner_nickname || c.other_user?.display_name || '';
    const user = c.other_user?.username || '';
    return (
      name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user.toLowerCase().includes(searchTerm.toLowerCase())
    );
  });

  const displayedMessages = useMemo(() => {
    let list = messages;
    if (showStarredOnly && currentUser) {
      list = list.filter((m) => Array.isArray(m.starred_by) && m.starred_by.includes(currentUser.id));
    }
    if (isSearchingInChat && chatSearchQuery.trim()) {
      const q = chatSearchQuery.toLowerCase();
      list = list.filter((m) => m.content.toLowerCase().includes(q));
    }
    return list;
  }, [messages, showStarredOnly, currentUser, isSearchingInChat, chatSearchQuery]);

  const activeWallpaper: ChatWallpaperId =
    activeConv?.wallpaper || settings.chat_wallpaper || 'romantic-default';

  const scrollToMessage = (id: string) => {
    const el = document.getElementById(`msg-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-2', 'ring-zono-neonPink');
      setTimeout(() => el.classList.remove('ring-2', 'ring-zono-neonPink'), 1800);
    }
  };

  return (
    <div className="flex h-full w-full max-w-full bg-zono-midnight overflow-x-hidden select-none relative">
      {toastMsg && (
        <div
          className={`fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full text-xs font-bold text-white shadow-xl max-w-[90%] truncate ${
            toastMsg.isError ? 'bg-red-500' : 'neon-btn-primary'
          }`}
        >
          {toastMsg.text}
        </div>
      )}

      {/* LEFT PANE: Conversations List */}
      <div
        className={`w-full md:w-80 lg:w-96 flex flex-col bg-zono-surface border-r border-zono-border h-full shrink-0 min-w-0 ${
          activeConv ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="p-3.5 px-4 bg-zono-card border-b border-zono-border flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href="/dashboard"
              className="md:hidden p-1.5 rounded-full hover:bg-zono-cardHover text-zono-muted hover:text-zono-ink shrink-0"
              title="Back to Home"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <ProfileAvatar avatarUrl={currentUser?.avatar_url} name={currentUser?.display_name} size="sm" />
            <h1 className="text-base font-bold text-zono-ink tracking-wide truncate">Chats</h1>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <Link
              href="/couple"
              className="p-2 rounded-full hover:bg-zono-cardHover text-zono-neonPink"
              title="Couple Space"
            >
              <Heart className="w-4 h-4 fill-current" />
            </Link>
            <Link
              href="/search"
              className="p-2 rounded-full hover:bg-zono-cardHover text-zono-muted hover:text-zono-ink"
              title="Search People"
            >
              <Search className="w-4 h-4" />
            </Link>
          </div>
        </div>

        <div className="p-2.5 px-3 bg-zono-midnight border-b border-zono-border/60">
          <div className="relative flex items-center">
            <Search className="absolute left-3 w-3.5 h-3.5 text-zono-muted pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search or start new chat"
              className="w-full pl-9 pr-8 py-1.5 text-xs bg-zono-card text-zono-softWhite placeholder-zono-muted/70 rounded-xl border border-zono-border focus:outline-none focus:border-zono-neonPink"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 text-zono-muted hover:text-zono-ink"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-zono-border/40">
          {filteredConversations.length > 0 ? (
            filteredConversations.map((conv) => {
              const isSelected = activeConv?.id === conv.id;
              const other = conv.other_user;
              const name = conv.partner_nickname || other?.display_name || 'Private Chat';
              const lastMsg = formatMessagePreview(conv.last_message?.content) || 'Tap to chat';
              const time = conv.last_message_at
                ? new Date(conv.last_message_at).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '';
              const online = isUserOnline(other?.id, other?.show_online_status, other?.is_online);

              return (
                <div
                  key={conv.id}
                  onClick={() => {
                    setActiveConv(conv);
                    router.push(`/chat/${conv.id}`);
                  }}
                  className={`flex items-center gap-3 p-3 px-3.5 cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-zono-surfaceLight border-l-4 border-l-zono-neonPink'
                      : 'hover:bg-zono-cardHover'
                  }`}
                >
                  <ProfileAvatar
                    avatarUrl={other?.avatar_url}
                    name={name}
                    size="md"
                    isOnline={online}
                    showOnlineBadge={true}
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between mb-0.5 gap-2">
                      <span className="text-sm font-semibold text-zono-ink truncate flex items-center gap-1 min-w-0">
                        <span className="truncate">{name}</span>
                        {conv.is_muted && <BellOff className="w-3 h-3 text-zono-muted shrink-0" />}
                      </span>
                      <span className="text-[11px] text-zono-muted shrink-0">{time}</span>
                    </div>

                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs text-zono-muted truncate flex-1">{lastMsg}</p>
                      {conv.unread_count && conv.unread_count > 0 ? (
                        <span className="w-5 h-5 flex items-center justify-center text-[10px] font-bold text-white bg-zono-neonPink rounded-full shrink-0">
                          {conv.unread_count}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="text-center py-12 p-4 space-y-3">
              <div className="w-12 h-12 rounded-full bg-zono-surfaceLight mx-auto flex items-center justify-center text-zono-neonPink">
                <MessageCircle className="w-6 h-6" />
              </div>
              <p className="text-xs font-semibold text-zono-ink">No chats found</p>
              <Link href="/search" className="inline-block text-xs font-bold text-zono-neonPink hover:underline">
                Find people to message
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* RIGHT PANE: Full-Screen Active Chat */}
      {activeConv ? (
        <div className={`flex-1 flex flex-col h-full min-w-0 max-w-full overflow-x-hidden relative wallpaper-${activeWallpaper}`}>
          {/* Floating Virtual Hearts & Hugs */}
          <div className="pointer-events-none fixed bottom-24 right-6 z-40 flex flex-col items-center">
            {floatingHearts.map((item) => (
              <div key={item.id} className="text-3xl sm:text-4xl animate-heart-burst select-none">
                {item.type === 'heart' ? '❤️' : '🤗'}
              </div>
            ))}
          </div>

          {/* 1. UPPER CHAT HEADER */}
          <div className="h-16 px-2.5 sm:px-5 bg-zono-surface/95 backdrop-blur-md border-b border-zono-border flex items-center justify-between gap-2 shrink-0 z-20 safe-top">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => {
                  setActiveConv(null);
                  router.push('/chat');
                }}
                className="md:hidden p-1.5 text-zono-muted hover:text-zono-ink rounded-full hover:bg-zono-cardHover shrink-0"
                title="Back to Chats"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>

              <Link
                href={`/profile/${partner?.id}`}
                className="flex items-center gap-2.5 min-w-0 flex-1 hover:opacity-90"
              >
                <ProfileAvatar
                  avatarUrl={partner?.avatar_url}
                  name={partnerDisplayName}
                  size="md"
                  isOnline={partnerPresenceOnline}
                  showOnlineBadge={true}
                />

                <div className="min-w-0 flex-1">
                  <h2 className="text-sm sm:text-base font-bold text-zono-ink truncate leading-tight">
                    {partnerDisplayName}
                  </h2>
                  <div className="text-[11px] truncate flex items-center gap-1.5">
                    {connectionState === 'reconnecting' ? (
                      <span className="text-amber-500 font-medium">Reconnecting...</span>
                    ) : connectionState === 'connecting' ? (
                      <span className="text-zono-muted">Connecting...</span>
                    ) : effectiveActivity === 'recording_audio' ? (
                      <span className="text-zono-neonPink font-semibold animate-pulse">
                        recording audio...
                      </span>
                    ) : effectiveActivity === 'typing' ? (
                      <span className="text-zono-neonPink font-semibold animate-pulse">
                        typing...
                      </span>
                    ) : partnerPresenceOnline ? (
                      <span className="text-emerald-500 font-semibold flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
                        <span>Online</span>
                      </span>
                    ) : partner?.show_last_seen === false ? (
                      <span className="text-zono-muted">Offline</span>
                    ) : (
                      <span className="text-zono-muted truncate">{formatLastSeen(partner?.last_seen_at)}</span>
                    )}
                  </div>
                </div>
              </Link>
            </div>

            {/* Header Right Actions: Voice Call + Video Call + Refresh + Heart + Search + More */}
            <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
              {partner && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      startCall({
                        conversationId: activeConv.id,
                        partner,
                        partnerDisplayName: partnerDisplayName,
                        callType: 'voice',
                      })
                    }
                    disabled={isPartnerBlocked || callStatus !== 'idle'}
                    className="p-1.5 sm:p-2 rounded-full text-zono-muted hover:text-zono-neonPink hover:bg-zono-cardHover transition-colors disabled:opacity-40"
                    title="Voice Call"
                    aria-label="Start Voice Call"
                  >
                    <Phone className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      startCall({
                        conversationId: activeConv.id,
                        partner,
                        partnerDisplayName: partnerDisplayName,
                        callType: 'video',
                      })
                    }
                    disabled={isPartnerBlocked || callStatus !== 'idle'}
                    className="p-1.5 sm:p-2 rounded-full text-zono-muted hover:text-zono-neonPink hover:bg-zono-cardHover transition-colors disabled:opacity-40"
                    title="Video Call"
                    aria-label="Start Video Call"
                  >
                    <Video className="w-4 h-4" />
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={handleManualRefresh}
                disabled={refreshingChat}
                className="p-1.5 sm:p-2 rounded-full text-zono-muted hover:text-zono-neonPink hover:bg-zono-cardHover transition-colors"
                title="Refresh & sync messages"
                aria-label="Sync messages"
              >
                <RefreshCw className={`w-4 h-4 ${refreshingChat ? 'animate-spin text-zono-neonPink' : ''}`} />
              </button>

              <button
                type="button"
                onClick={() => handleSendGesture('heart')}
                disabled={isPartnerBlocked}
                className="p-1.5 sm:p-2 rounded-full text-zono-neonPink hover:bg-zono-surfaceLight transition-transform active:scale-125"
                title="Send Virtual Heart"
              >
                <Heart className="w-4 h-4 fill-current" />
              </button>

              <button
                type="button"
                onClick={() => setIsSearchingInChat(!isSearchingInChat)}
                className={`p-1.5 sm:p-2 rounded-full transition-colors hidden min-[360px]:inline-flex ${
                  isSearchingInChat ? 'bg-zono-surfaceLight text-zono-neonPink' : 'text-zono-muted hover:text-zono-ink'
                }`}
                title="Search in conversation"
              >
                <Search className="w-4 h-4" />
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowMoreMenu(!showMoreMenu)}
                  className="p-2 rounded-full text-zono-muted hover:text-zono-ink hover:bg-zono-cardHover"
                  title="More options"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>

                {showMoreMenu && (
                  <div className="absolute right-0 mt-1 w-52 max-w-[calc(100vw-2rem)] rounded-2xl bg-zono-surface border border-zono-border shadow-2xl p-1.5 z-50 text-xs space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        handleManualRefresh();
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-zono-neonPink" />
                      <span>Refresh Chat</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        if (partner?.id) router.push(`/profile/${partner.id}`);
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                    >
                      <UserIcon className="w-3.5 h-3.5 text-zono-neonPink" />
                      <span>View Profile</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        router.push('/couple');
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                    >
                      <Heart className="w-3.5 h-3.5 text-zono-neonPink" />
                      <span>Couple Space</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setShowStarredOnly(!showStarredOnly);
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                    >
                      <Star className="w-3.5 h-3.5 text-amber-500" />
                      <span>{showStarredOnly ? 'Show All Messages' : 'Starred Messages'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setSelectionMode(!selectionMode);
                        setSelectedMsgIds([]);
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                    >
                      <CheckSquare className="w-3.5 h-3.5 text-zono-royalViolet" />
                      <span>{selectionMode ? 'Exit Select Mode' : 'Select Messages'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setShowWallpaperPicker(!showWallpaperPicker);
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                    >
                      <Palette className="w-3.5 h-3.5 text-zono-neonPink" />
                      <span>Chat Wallpaper</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setShowMoreMenu(false);
                        const nextMute = !activeConv.is_muted;
                        setActiveConv((prev) => (prev ? { ...prev, is_muted: nextMute } : null));
                        await chatService.updateConversationPrefs(activeConv.id, { is_muted: nextMute });
                        showToast(nextMute ? 'Chat muted' : 'Chat unmuted');
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                    >
                      {activeConv.is_muted ? (
                        <Bell className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <BellOff className="w-3.5 h-3.5 text-zono-muted" />
                      )}
                      <span>{activeConv.is_muted ? 'Unmute Chat' : 'Mute Notifications'}</span>
                    </button>
                    {partner?.id && (
                      <button
                        type="button"
                        onClick={async () => {
                          setShowMoreMenu(false);
                          if (isPartnerBlocked) await unblockUser(partner.id);
                          else await blockUser(partner.id);
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl text-red-500 hover:bg-red-500/10 flex items-center gap-2"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>{isPartnerBlocked ? 'Unblock Contact' : 'Block Contact'}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Wallpaper Picker Bar */}
          {showWallpaperPicker && (
            <div className="p-2.5 px-3 bg-zono-surface border-b border-zono-border flex items-center gap-2 overflow-x-auto z-10 max-w-full">
              <span className="text-[11px] font-bold text-zono-muted shrink-0">Wallpaper:</span>
              {WALLPAPERS.map((wp) => (
                <button
                  type="button"
                  key={wp.id}
                  onClick={async () => {
                    setActiveConv((prev) => (prev ? { ...prev, wallpaper: wp.id } : null));
                    await chatService.updateConversationPrefs(activeConv.id, { wallpaper: wp.id });
                    setShowWallpaperPicker(false);
                  }}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold border shrink-0 ${
                    activeWallpaper === wp.id
                      ? 'neon-btn-primary border-transparent text-white'
                      : 'bg-zono-card border-zono-border text-zono-ink'
                  }`}
                >
                  {wp.label}
                </button>
              ))}
              <button type="button" onClick={() => setShowWallpaperPicker(false)} className="ml-auto text-zono-muted shrink-0">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Pinned Message Banner */}
          {pinnedMessage && (
            <div
              onClick={() => scrollToMessage(pinnedMessage.id)}
              className="px-3 sm:px-4 py-2 bg-zono-surfaceLight/90 border-b border-zono-border flex items-center justify-between gap-2 text-xs cursor-pointer z-10 min-w-0"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <Pin className="w-3.5 h-3.5 text-zono-neonPink shrink-0" />
                <span className="font-bold text-zono-ink shrink-0">Pinned:</span>
                <span className="text-zono-muted truncate">{pinnedMessage.content}</span>
              </div>
              <button
                type="button"
                onClick={async (e) => {
                  e.stopPropagation();
                  await chatService.messageAction({
                    action: 'pin',
                    messageId: pinnedMessage.id,
                    conversationId: activeConv.id,
                  });
                }}
                className="text-zono-muted hover:text-zono-ink shrink-0"
                title="Unpin"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Multi-Select Bulk Action Bar */}
          {selectionMode && (
            <div className="px-3 sm:px-4 py-2 bg-zono-surface border-b border-zono-border flex items-center justify-between text-xs z-10 gap-2">
              <span className="font-bold text-zono-ink">{selectedMsgIds.length} selected</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={selectedMsgIds.length === 0}
                  onClick={() => {
                    const text = messages
                      .filter((m) => selectedMsgIds.includes(m.id))
                      .map((m) => m.content)
                      .join('\n');
                    navigator.clipboard?.writeText(text);
                    setSelectionMode(false);
                    setSelectedMsgIds([]);
                    showToast('Copied selected messages');
                  }}
                  className="px-3 py-1 rounded-lg bg-zono-card border border-zono-border text-zono-ink disabled:opacity-40"
                >
                  Copy
                </button>
                <button
                  type="button"
                  disabled={selectedMsgIds.length === 0}
                  onClick={async () => {
                    for (const id of selectedMsgIds) {
                      await chatService.messageAction({
                        action: 'delete_for_me',
                        messageId: id,
                        conversationId: activeConv.id,
                      });
                    }
                    queryClient.invalidateQueries({ queryKey: queryKeys.messages(activeConv.id) });
                    setSelectionMode(false);
                    setSelectedMsgIds([]);
                  }}
                  className="px-3 py-1 rounded-lg bg-red-500 text-white font-semibold disabled:opacity-40"
                >
                  Delete for Me
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectionMode(false);
                    setSelectedMsgIds([]);
                  }}
                  className="p-1 text-zono-muted"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Inline Search & Starred Filter */}
          {(isSearchingInChat || showStarredOnly) && (
            <div className="p-2.5 px-3 sm:px-4 bg-zono-surface border-b border-zono-border flex items-center gap-2 z-10 min-w-0">
              {showStarredOnly && (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-500 text-[11px] font-bold flex items-center gap-1 shrink-0">
                  <Star className="w-3 h-3 fill-current" />
                  <span>Starred</span>
                </span>
              )}
              <Search className="w-3.5 h-3.5 text-zono-muted shrink-0" />
              <input
                type="text"
                value={chatSearchQuery}
                onChange={(e) => setChatSearchQuery(e.target.value)}
                placeholder="Search messages..."
                className="flex-1 min-w-0 bg-transparent text-xs text-zono-ink placeholder-zono-muted focus:outline-none"
                autoFocus={isSearchingInChat}
              />
              <button
                type="button"
                onClick={() => {
                  setChatSearchQuery('');
                  setIsSearchingInChat(false);
                  setShowStarredOnly(false);
                }}
                className="p-1 text-zono-muted hover:text-zono-ink shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* 2. CHAT MESSAGE STREAM */}
          <div
            ref={messagesContainerRef}
            onScroll={handleScroll}
            className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-5 space-y-2.5 z-0 relative"
          >
            {hasMoreMessages && (
              <div className="flex justify-center py-1">
                <button
                  type="button"
                  disabled={loadingOlder}
                  onClick={async () => {
                    const container = messagesContainerRef.current;
                    const prevHeight = container?.scrollHeight || 0;
                    const prevTop = container?.scrollTop || 0;
                    setLoadingOlder(true);
                    await loadOlderMessages();
                    setLoadingOlder(false);
                    requestAnimationFrame(() => {
                      if (container) {
                        container.scrollTop = container.scrollHeight - prevHeight + prevTop;
                      }
                    });
                  }}
                  className="px-4 py-1.5 rounded-full bg-zono-surface border border-zono-border text-[11px] font-semibold text-zono-ink hover:border-zono-neonPink shadow-sm"
                >
                  {loadingOlder ? 'Loading...' : 'Load earlier messages'}
                </button>
              </div>
            )}

            <div className="flex justify-center my-2">
              <div className="px-3.5 py-1.5 rounded-full bg-zono-surface/90 border border-zono-border text-[11px] text-zono-muted flex items-center gap-1.5 shadow-sm max-w-full text-center">
                <Shield className="w-3 h-3 text-zono-neonPink shrink-0" />
                <span className="truncate">Private &amp; RLS-protected couple conversation</span>
              </div>
            </div>

            {displayedMessages.map((msg, index) => {
              const isMine = msg.sender_id === currentUser?.id;
              const prevMsg = index > 0 ? displayedMessages[index - 1] : null;
              const showDateDivider =
                !prevMsg ||
                new Date(prevMsg.created_at).toDateString() !== new Date(msg.created_at).toDateString();

              const time = new Date(msg.created_at).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              });
              const isStarred =
                currentUser && Array.isArray(msg.starred_by) && msg.starred_by.includes(currentUser.id);
              const reactionEntries = msg.reactions ? Object.entries(msg.reactions) : [];
              const isSelectedForBulk = selectedMsgIds.includes(msg.id);
              const callLog = !msg.is_deleted ? parseCallLogMessage(msg.content) : null;

              if (callLog) {
                const iCalled = callLog.callerId === currentUser?.id;
                const isMissedLike =
                  callLog.outcome === 'missed' ||
                  callLog.outcome === 'rejected' ||
                  callLog.outcome === 'busy';
                const label =
                  callLog.outcome === 'completed'
                    ? `${callLog.callType === 'video' ? 'Video' : 'Voice'} Call · ${formatCallDuration(callLog.durationSeconds)}`
                    : callLog.outcome === 'missed'
                    ? iCalled
                      ? `Unanswered ${callLog.callType} call`
                      : `Missed ${callLog.callType} call`
                    : callLog.outcome === 'rejected'
                    ? `Call declined`
                    : callLog.outcome === 'busy'
                    ? `Busy`
                    : `Cancelled ${callLog.callType} call`;

                return (
                  <React.Fragment key={msg.id}>
                    {showDateDivider && (
                      <div className="flex justify-center my-3">
                        <span className="px-3 py-1 rounded-full bg-zono-surface/90 border border-zono-border text-[10px] font-semibold text-zono-muted shadow-sm">
                          {formatDateSeparator(msg.created_at)}
                        </span>
                      </div>
                    )}
                    <div
                      id={`msg-${msg.id}`}
                      className={`flex w-full min-w-0 ${isMine ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`flex items-center gap-3 px-3.5 py-2.5 rounded-2xl border shadow-sm max-w-[85%] sm:max-w-xs ${
                          isMissedLike && !iCalled
                            ? 'bg-red-500/10 border-red-500/30 text-zono-ink'
                            : 'bg-zono-surface/95 border-zono-border text-zono-ink'
                        }`}
                      >
                        <div
                          className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                            isMissedLike && !iCalled
                              ? 'bg-red-500/15 text-red-500'
                              : 'bg-zono-neonPink/15 text-zono-neonPink'
                          }`}
                        >
                          {callLog.outcome === 'missed' && !iCalled ? (
                            <PhoneMissed className="w-4 h-4" />
                          ) : callLog.outcome === 'rejected' || callLog.outcome === 'busy' ? (
                            <PhoneOff className="w-4 h-4" />
                          ) : callLog.callType === 'video' ? (
                            <Video className="w-4 h-4" />
                          ) : iCalled ? (
                            <PhoneOutgoing className="w-4 h-4" />
                          ) : (
                            <PhoneIncoming className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold truncate">{label}</div>
                          <div className="text-[10px] text-zono-muted">
                            {iCalled ? 'Outgoing' : 'Incoming'} · {time}
                          </div>
                        </div>
                        {partner && !isPartnerBlocked && (
                          <button
                            type="button"
                            onClick={() =>
                              startCall({
                                conversationId: activeConv.id,
                                partner,
                                partnerDisplayName: partnerDisplayName,
                                callType: callLog.callType,
                              })
                            }
                            disabled={callStatus !== 'idle'}
                            className="px-2.5 py-1.5 rounded-xl bg-zono-neonPink/15 hover:bg-zono-neonPink hover:text-white text-zono-neonPink text-[11px] font-bold transition-colors shrink-0 disabled:opacity-40"
                            title="Call back"
                          >
                            Call back
                          </button>
                        )}
                      </div>
                    </div>
                  </React.Fragment>
                );
              }

              return (
                <React.Fragment key={msg.id}>
                  {showDateDivider && (
                    <div className="flex justify-center my-3">
                      <span className="px-3 py-1 rounded-full bg-zono-surface/90 border border-zono-border text-[10px] font-semibold text-zono-muted shadow-sm">
                        {formatDateSeparator(msg.created_at)}
                      </span>
                    </div>
                  )}

                  <div
                    id={`msg-${msg.id}`}
                    onClick={() => {
                      if (selectionMode) {
                        setSelectedMsgIds((prev) =>
                          prev.includes(msg.id) ? prev.filter((x) => x !== msg.id) : [...prev, msg.id]
                        );
                      }
                    }}
                    className={`flex flex-col w-full min-w-0 ${isMine ? 'items-end' : 'items-start'} group rounded-2xl transition-all ${
                      isSelectedForBulk ? 'bg-zono-neonPink/10 p-1' : ''
                    }`}
                  >
                    <div
                      className={`relative max-w-[85%] sm:max-w-[70%] min-w-0 rounded-2xl p-2.5 sm:p-3 shadow-md ${
                        isMine ? 'bubble-sent rounded-tr-sm' : 'bubble-received rounded-tl-sm'
                      } ${msg.is_deleted ? 'opacity-70 italic' : ''}`}
                    >
                      {msg.reply_to_id && !msg.is_deleted && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            scrollToMessage(msg.reply_to_id!);
                          }}
                          className={`w-full text-left mb-1.5 p-1.5 px-2.5 rounded-lg border-l-2 border-zono-neonPink text-[11px] truncate ${
                            isMine ? 'bg-black/20 text-white/90' : 'bg-zono-surfaceLight text-zono-muted'
                          }`}
                        >
                          {msg.reply_to?.content || 'Replied message'}
                        </button>
                      )}

                      {!msg.is_deleted && msg.attachments && msg.attachments.length > 0 && (
                        <div className="mb-2 space-y-1.5 max-w-full">
                          {msg.attachments.map((att, idx) => {
                            const url = att.file_url || (att as any).url;
                            if (att.file_type === 'audio') {
                              return (
                                <AudioPlayer
                                  key={idx}
                                  src={url}
                                  durationSeconds={att.duration_seconds}
                                  isMine={isMine}
                                />
                              );
                            }
                            if (att.file_type === 'video') {
                              return (
                                <div key={idx} className="rounded-xl overflow-hidden w-full max-w-xs sm:max-w-sm bg-black">
                                  <video src={url} controls playsInline className="max-h-64 w-full" />
                                </div>
                              );
                            }
                            if (att.file_type === 'document') {
                              return (
                                <a
                                  key={idx}
                                  href={url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  download={att.file_name}
                                  className={`flex items-center gap-2.5 p-2.5 rounded-xl border min-w-0 ${
                                    isMine
                                      ? 'bg-white/15 border-white/25 text-white'
                                      : 'bg-zono-surfaceLight border-zono-border text-zono-ink'
                                  }`}
                                >
                                  <FileText className="w-5 h-5 shrink-0" />
                                  <div className="min-w-0 flex-1">
                                    <div className="text-xs font-bold truncate">{att.file_name}</div>
                                    <div className="text-[10px] opacity-75">{formatBytes(att.file_size)}</div>
                                  </div>
                                  <Download className="w-4 h-4 shrink-0" />
                                </a>
                              );
                            }
                            return (
                              <div
                                key={idx}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedPhoto(url);
                                }}
                                className="rounded-xl overflow-hidden cursor-pointer max-h-72 w-full max-w-xs sm:max-w-sm hover:opacity-95 transition-opacity bg-black/15"
                              >
                                <img
                                  src={url}
                                  alt={att.file_name || 'Shared photo'}
                                  className="w-full h-full object-cover"
                                  loading="lazy"
                                  decoding="async"
                                />
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <p className="text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">
                        {msg.content}
                      </p>

                      <div
                        className={`flex items-center justify-end gap-1.5 mt-1 text-[10px] select-none ${
                          isMine ? 'text-white/80' : 'text-zono-muted'
                        }`}
                      >
                        {msg.is_pinned && <Pin className="w-2.5 h-2.5 inline" />}
                        {isStarred && <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400 inline" />}
                        {msg.edited_at && !msg.is_deleted && <span>edited</span>}
                        <span>{time}</span>
                        {isMine && (
                          <span>
                            {msg.status === 'sending' ? (
                              <Clock className="w-3 h-3 text-white/75 inline" />
                            ) : msg.status === 'failed' ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRetryMessage(msg);
                                }}
                                className="text-red-300 hover:text-white inline-flex items-center gap-0.5 font-bold"
                                title="Failed to send — click to retry"
                              >
                                <RotateCcw className="w-3 h-3" />
                              </button>
                            ) : msg.status === 'read' ? (
                              <CheckCheck className="w-3.5 h-3.5 text-sky-300 inline" />
                            ) : msg.status === 'delivered' ? (
                              <CheckCheck className="w-3.5 h-3.5 text-white/75 inline" />
                            ) : (
                              <Check className="w-3 h-3 text-white/75 inline" />
                            )}
                          </span>
                        )}
                      </div>
                    </div>

                    {reactionEntries.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1 px-1 max-w-full">
                        {reactionEntries.map(([emoji, users]) => (
                          <button
                            type="button"
                            key={emoji}
                            onClick={() =>
                              chatService.messageAction({
                                action: 'react',
                                messageId: msg.id,
                                conversationId: activeConv.id,
                                emoji,
                              })
                            }
                            className={`px-2 py-0.5 rounded-full text-[11px] border shadow-sm flex items-center gap-1 ${
                              currentUser && users.includes(currentUser.id)
                                ? 'bg-zono-surfaceLight border-zono-neonPink text-zono-ink'
                                : 'bg-zono-surface border-zono-border text-zono-muted'
                            }`}
                          >
                            <span>{emoji}</span>
                            <span className="text-[10px] font-bold">{users.length}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {!msg.is_deleted && !selectionMode && (
                      <div className="relative opacity-85 sm:opacity-0 group-hover:opacity-100 transition-opacity mt-0.5 px-1 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setReplyingTo(msg)}
                          className="text-[10px] text-zono-muted hover:text-zono-ink flex items-center gap-0.5"
                        >
                          <Reply className="w-3 h-3" />
                          <span>Reply</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setActiveMsgMenuId(activeMsgMenuId === msg.id ? null : msg.id)
                          }
                          className="text-[10px] text-zono-muted hover:text-zono-ink px-1"
                        >
                          •••
                        </button>

                        {activeMsgMenuId === msg.id && (
                          <div
                            className={`absolute bottom-5 ${
                              isMine ? 'right-0' : 'left-0'
                            } w-48 max-w-[calc(100vw-2rem)] rounded-2xl bg-zono-surface border border-zono-border shadow-2xl p-2 z-50 text-xs space-y-1`}
                          >
                            <div className="flex items-center justify-between pb-1.5 mb-1 border-b border-zono-border">
                              {REACTION_EMOJIS.map((em) => (
                                <button
                                  type="button"
                                  key={em}
                                  onClick={async () => {
                                    setActiveMsgMenuId(null);
                                    await chatService.messageAction({
                                      action: 'react',
                                      messageId: msg.id,
                                      conversationId: activeConv.id,
                                      emoji: em,
                                    });
                                  }}
                                  className="hover:scale-125 transition-transform text-sm"
                                >
                                  {em}
                                </button>
                              ))}
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setActiveMsgMenuId(null);
                                navigator.clipboard?.writeText(msg.content);
                                showToast('Message copied');
                              }}
                              className="w-full text-left px-2.5 py-1.5 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy</span>
                            </button>

                            {isMine && (
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveMsgMenuId(null);
                                  setEditingMsg(msg);
                                  setInputMessage(msg.content);
                                  textareaRef.current?.focus();
                                }}
                                className="w-full text-left px-2.5 py-1.5 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>Edit</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setActiveMsgMenuId(null);
                                setForwardMsg(msg);
                              }}
                              className="w-full text-left px-2.5 py-1.5 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                            >
                              <Forward className="w-3.5 h-3.5" />
                              <span>Forward</span>
                            </button>

                            <button
                              type="button"
                              onClick={async () => {
                                setActiveMsgMenuId(null);
                                await chatService.messageAction({
                                  action: 'pin',
                                  messageId: msg.id,
                                  conversationId: activeConv.id,
                                });
                              }}
                              className="w-full text-left px-2.5 py-1.5 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                            >
                              <Pin className="w-3.5 h-3.5" />
                              <span>{msg.is_pinned ? 'Unpin' : 'Pin'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={async () => {
                                setActiveMsgMenuId(null);
                                await chatService.messageAction({
                                  action: 'star',
                                  messageId: msg.id,
                                  conversationId: activeConv.id,
                                });
                              }}
                              className="w-full text-left px-2.5 py-1.5 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                            >
                              <Star className="w-3.5 h-3.5 text-amber-500" />
                              <span>{isStarred ? 'Unstar' : 'Star'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={async () => {
                                setActiveMsgMenuId(null);
                                await chatService.messageAction({
                                  action: 'delete_for_me',
                                  messageId: msg.id,
                                  conversationId: activeConv.id,
                                });
                                queryClient.invalidateQueries({ queryKey: queryKeys.messages(activeConv.id) });
                              }}
                              className="w-full text-left px-2.5 py-1.5 rounded-xl text-red-500 hover:bg-red-500/10 flex items-center gap-2"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete for me</span>
                            </button>

                            {isMine && (
                              <button
                                type="button"
                                onClick={async () => {
                                  setActiveMsgMenuId(null);
                                  await chatService.messageAction({
                                    action: 'delete_for_everyone',
                                    messageId: msg.id,
                                    conversationId: activeConv.id,
                                  });
                                }}
                                className="w-full text-left px-2.5 py-1.5 rounded-xl text-red-500 hover:bg-red-500/10 flex items-center gap-2 font-semibold"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete for everyone</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </React.Fragment>
              );
            })}

            {effectiveActivity !== 'idle' && (
              <div className="flex items-center gap-2 p-2 px-3 rounded-2xl bg-zono-surface/90 border border-zono-border w-fit text-xs text-zono-muted shadow-sm">
                <span>
                  {partnerDisplayName}{' '}
                  {effectiveActivity === 'recording_audio' ? 'is recording audio' : 'is typing'}
                </span>
                <span className="flex items-center gap-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-zono-neonPink animate-bounce [animation-delay:0s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-zono-neonPink animate-bounce [animation-delay:0.2s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-zono-neonPink animate-bounce [animation-delay:0.4s]" />
                </span>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Scroll to Bottom / New Messages Indicator */}
          {showScrollBottom && (
            <button
              type="button"
              onClick={() => scrollToBottom(true)}
              className="absolute bottom-24 right-4 z-20 px-3 py-2 rounded-full bg-zono-surface border border-zono-border text-zono-neonPink shadow-xl hover:scale-105 transition-transform flex items-center gap-1.5 text-xs font-bold"
              title="Scroll to latest message"
            >
              {newMsgWhileUpCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-zono-neonPink text-white text-[10px]">
                  {newMsgWhileUpCount} new
                </span>
              )}
              <ArrowDown className="w-4 h-4" />
            </button>
          )}

          {/* Staged Media Preview */}
          {stagedMedia && (
            <div className="p-3 bg-zono-surface border-t border-zono-border flex items-center justify-between gap-3 z-10 min-w-0">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-12 h-12 rounded-xl overflow-hidden border border-zono-border bg-zono-card flex items-center justify-center shrink-0">
                  {stagedMedia.type === 'image' && stagedMedia.previewUrl ? (
                    <img src={stagedMedia.previewUrl} alt="Preview" className="w-full h-full object-cover" />
                  ) : (
                    <FileText className="w-5 h-5 text-zono-neonPink" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-xs font-semibold text-zono-ink truncate">{stagedMedia.file.name}</div>
                  {stagedMedia.uploading ? (
                    <div className="w-full h-1.5 rounded-full bg-zono-deepPurple overflow-hidden">
                      <div className="h-full bg-zono-neonPink transition-all" style={{ width: `${stagedMedia.progress}%` }} />
                    </div>
                  ) : stagedMedia.error ? (
                    <div className="flex items-center gap-2 text-[11px] text-red-500">
                      <span className="truncate">{stagedMedia.error}</span>
                      <button type="button" onClick={() => uploadStagedFile(stagedMedia)} className="font-bold underline shrink-0">
                        Retry
                      </button>
                    </div>
                  ) : (
                    <span className="text-[11px] text-zono-muted">Ready to send ({formatBytes(stagedMedia.file.size)})</span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (stagedMedia.previewUrl) URL.revokeObjectURL(stagedMedia.previewUrl);
                  setStagedMedia(null);
                }}
                className="p-1.5 rounded-full hover:bg-zono-cardHover text-zono-muted shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Reply / Edit Banner */}
          {(replyingTo || editingMsg) && (
            <div className="px-3 sm:px-4 py-2 bg-zono-surfaceLight border-t border-zono-border flex items-center justify-between text-xs text-zono-ink z-10 min-w-0 gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {editingMsg ? (
                  <Edit3 className="w-3.5 h-3.5 text-zono-neonPink shrink-0" />
                ) : (
                  <Reply className="w-3.5 h-3.5 text-zono-neonPink shrink-0" />
                )}
                <span className="truncate">
                  {editingMsg ? 'Editing: ' : 'Replying to: '}
                  <span className="text-zono-muted italic">
                    &ldquo;{(editingMsg || replyingTo)?.content}&rdquo;
                  </span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setReplyingTo(null);
                  setEditingMsg(null);
                  if (editingMsg) setInputMessage('');
                }}
                className="p-1 text-zono-muted hover:text-zono-ink shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Emoji Drawer */}
          {showEmojiPicker && (
            <div className="p-3 bg-zono-surface border-t border-zono-border space-y-2 z-10 max-h-44 overflow-y-auto max-w-full">
              <div className="flex items-center gap-2 pb-1.5 border-b border-zono-border flex-wrap">
                <button
                  type="button"
                  onClick={() => handleSendGesture('heart')}
                  className="px-3 py-1 rounded-full bg-zono-surfaceLight border border-zono-neonPink/30 text-xs font-bold text-zono-neonPink"
                >
                  ❤️ Send Heart
                </button>
                <button
                  type="button"
                  onClick={() => handleSendGesture('hug')}
                  className="px-3 py-1 rounded-full bg-zono-surfaceLight border border-zono-border text-xs font-bold text-zono-ink"
                >
                  🤗 Virtual Hug
                </button>
              </div>
              {EMOJI_GROUPS.map((grp) => (
                <div key={grp.label} className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-bold text-zono-muted w-9">{grp.label}</span>
                  {grp.emojis.map((em) => (
                    <button
                      type="button"
                      key={em}
                      onClick={() => setInputMessage((prev) => prev + em)}
                      className="p-1 text-lg hover:scale-125 transition-transform"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}

          {/* Bottom Composer */}
          <form
            onSubmit={handleSendMessage}
            className="p-2 sm:p-3 px-2.5 sm:px-4 bg-zono-surface/95 backdrop-blur-md border-t border-zono-border flex items-end gap-1 sm:gap-2 shrink-0 z-20 safe-bottom max-w-full"
          >
            <button
              type="button"
              onClick={() => setShowEmojiPicker(!showEmojiPicker)}
              className="p-2 text-zono-muted hover:text-zono-neonPink transition-colors mb-0.5 rounded-full hover:bg-zono-cardHover shrink-0"
              title="Emoji & Gestures"
            >
              <Smile className="w-5 h-5" />
            </button>

            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileSelect}
              accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.txt,.zip"
              className="hidden"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={stagedMedia?.uploading || isPartnerBlocked}
              className="p-2 text-zono-muted hover:text-zono-neonPink transition-colors mb-0.5 rounded-full hover:bg-zono-cardHover disabled:opacity-40 shrink-0"
              title="Share Photo, Video, Audio, or Document"
            >
              <Paperclip className="w-5 h-5" />
            </button>

            <div className="flex-1 min-w-0 bg-zono-card rounded-2xl border border-zono-border focus-within:border-zono-neonPink transition-colors px-3 py-1.5">
              <textarea
                ref={textareaRef}
                value={inputMessage}
                onChange={handleInputChange}
                onKeyDown={handleKeyDown}
                rows={1}
                disabled={isPartnerBlocked}
                placeholder={
                  isPartnerBlocked
                    ? 'Contact blocked'
                    : editingMsg
                    ? 'Edit message...'
                    : 'Type a message...'
                }
                className="w-full bg-transparent text-sm text-zono-softWhite placeholder-zono-muted/70 focus:outline-none resize-none max-h-32 leading-relaxed"
              />
            </div>

            {!inputMessage.trim() && !stagedMedia && !editingMsg ? (
              <VoiceRecorder
                disabled={isPartnerBlocked}
                onRecordingStateChange={(isRec) => {
                  if (activeConv && currentUser) {
                    chatService.sendRoomActivity(
                      activeConv.id,
                      currentUser.id,
                      isRec ? 'recording_audio' : 'idle'
                    );
                  }
                }}
                onRecorded={handleVoiceRecorded}
              />
            ) : (
              <button
                type="submit"
                disabled={(!inputMessage.trim() && !stagedMedia) || isPartnerBlocked || stagedMedia?.uploading}
                className="p-2.5 sm:p-3 rounded-full neon-btn-primary text-white shadow-md disabled:opacity-40 hover:scale-105 transition-transform shrink-0 mb-0.5"
                title={editingMsg ? 'Save Edit' : 'Send Message'}
              >
                {stagedMedia?.uploading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
              </button>
            )}
          </form>
        </div>
      ) : (
        <div className="hidden md:flex flex-1 flex-col items-center justify-center p-8 text-center space-y-4 bg-zono-chatCanvas">
          <div className="w-16 h-16 rounded-full bg-zono-surface flex items-center justify-center text-zono-neonPink border border-zono-neonPink/30 heart-glow">
            <Heart className="w-8 h-8 fill-zono-neonPink/20" />
          </div>
          <h2 className="text-xl font-bold text-zono-ink">Select a chat or start a new one</h2>
          <p className="text-xs text-zono-muted max-w-sm">
            Private, RLS-protected real-time messaging on ZONO. Search for your partner to begin.
          </p>
          <Link
            href="/search"
            className="neon-btn-primary px-6 py-2.5 rounded-full text-xs font-bold text-white inline-flex items-center gap-2 shadow-lg"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Search People</span>
          </Link>
        </div>
      )}

      <ImageViewerModal
        isOpen={!!selectedPhoto}
        imageUrl={selectedPhoto || ''}
        caption="Shared Photo"
        onClose={() => setSelectedPhoto(null)}
      />

      <ForwardModal
        isOpen={!!forwardMsg}
        conversations={conversations}
        onClose={() => setForwardMsg(null)}
        onForward={async (targetIds) => {
          if (!forwardMsg || !activeConv) return;
          await chatService.messageAction({
            action: 'forward',
            messageId: forwardMsg.id,
            conversationId: activeConv.id,
            targetConversationIds: targetIds,
          });
          showToast('Message forwarded');
        }}
      />
    </div>
  );
}
