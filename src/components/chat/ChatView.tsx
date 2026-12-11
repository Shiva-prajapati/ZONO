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
  ChevronsDown,
  Camera,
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
  Lock,
  Bookmark,
  Sparkles,
} from 'lucide-react';
import '@/styles/universe.css';
import dynamic from 'next/dynamic';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth-context';
import { useTheme } from '@/lib/theme-context';
import { usePresence } from '@/lib/presence-context';
import { usePWA } from '@/lib/pwa-context';
import { useCall } from '@/lib/call-context';
import { formatCallDuration, formatMessagePreview, parseCallLogMessage } from '@/lib/call-config';
import { chatService, ConnectionState } from '@/lib/chat-service';
import { authFetch } from '@/lib/api-fetch';
import {
  clearChatUnlockToken,
  getChatUnlockToken,
  setChatUnlockToken,
  subscribeLockChanges,
} from '@/lib/universe-lock-client';
import { useConversations, useMessages, useSendMessage } from '@/lib/use-chat-queries';
import { useDismissibleMenu, closeAllDismissibleMenus } from '@/lib/use-dismissible';
import { getWallpaperContainerProps } from '@/lib/wallpapers';
import { queryKeys } from '@/lib/query-provider';
import { uploadMediaFile } from '@/lib/storage';
import { Conversation, Message, ChatWallpaperId } from '@/types/database';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';
import { ConfirmDialogAction } from '@/components/ui/ConfirmDialog';
import { AudioPlayer } from '@/components/chat/AudioPlayer';
import { evictConversationCache, idbGet } from '@/lib/local-cache';

const ConfirmDialog = dynamic(
  () => import('@/components/ui/ConfirmDialog').then((mod) => mod.ConfirmDialog),
  { ssr: false }
);
const VoiceRecorder = dynamic(
  () => import('@/components/chat/VoiceRecorder').then((mod) => mod.VoiceRecorder),
  { ssr: false }
);
const ForwardModal = dynamic(
  () => import('@/components/chat/ForwardModal').then((mod) => mod.ForwardModal),
  { ssr: false }
);
const SixDigitPinPad = dynamic(
  () => import('@/components/universe/PinPadModal').then((mod) => mod.SixDigitPinPad),
  { ssr: false }
);
const ForgotPinResetModal = dynamic(
  () => import('@/components/universe/PinPadModal').then((mod) => mod.ForgotPinResetModal),
  { ssr: false }
);

const ImageViewerModal = dynamic(
  () => import('@/components/ui/ImageViewerModal').then((mod) => mod.ImageViewerModal),
  { ssr: false }
);
const UsSpaceSheet = dynamic(
  () => import('@/components/chat/UsSpaceSheet').then((mod) => mod.UsSpaceSheet),
  { ssr: false }
);
const PolishMessageSheet = dynamic(
  () => import('@/components/chat/PolishMessageSheet').then((mod) => mod.PolishMessageSheet),
  { ssr: false }
);

interface ChatViewProps {
  conversationId?: string;
}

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
  const focusMsgId = searchParams ? searchParams.get('focusMsg') : null;
  const openUsSpaceParam = searchParams ? searchParams.get('openUsSpace') : null;
  const { currentUser, blockedUserIds, blockUser, unblockUser, settings } = useAuth();
  const { resolvedTheme } = useTheme();
  const { isUserOnline, getUserActivity, getLastSeenOverride } = usePresence();
  const { setHasPendingMessages } = usePWA();
  const { startCall, callStatus } = useCall();

  const { data: conversations = [] } = useConversations(currentUser?.id);
  const [activeConv, setActiveConv] = useState<Conversation | null>(() =>
    conversationId ? conversations.find((c) => c.id === conversationId) || null : null
  );

  const [inputMessage, setInputMessage] = useState('');
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [partnerActivity, setPartnerActivity] = useState<'idle' | 'typing' | 'recording_audio'>('idle');
  const [connectionState, setConnectionState] = useState<ConnectionState>('connected');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showSelectionMenu, setShowSelectionMenu] = useState(false);
  const [viewerPhoto, setViewerPhoto] = useState<{
    url: string;
    caption: string;
    allowDownload?: boolean;
  } | null>(null);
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
  const [forwardMsgs, setForwardMsgs] = useState<Message[]>([]);
  const [deleteConfirmState, setDeleteConfirmState] = useState<{
    ids: string[];
    canDeleteForEveryone: boolean;
  } | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [newMsgWhileUpCount, setNewMsgWhileUpCount] = useState(0);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [floatingHearts, setFloatingHearts] = useState<{ id: number; type: 'heart' | 'hug' }[]>([]);
  const [toastMsg, setToastMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [, setLockTick] = useState(0);
  const [pinError, setPinError] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [showForgotPinModal, setShowForgotPinModal] = useState(false);
  const [usSpaceOpen, setUsSpaceOpen] = useState(false);
  const [usSpaceTab, setUsSpaceTab] = useState<'timeline' | 'plans'>('timeline');
  const [usSpaceSyncTick, setUsSpaceSyncTick] = useState(0);
  const [polishOpen, setPolishOpen] = useState(false);
  const [draftVersion, setDraftVersion] = useState(0);

  useEffect(() => subscribeLockChanges(() => setLockTick((t) => t + 1)), []);

  useEffect(() => {
    if (openUsSpaceParam && activeConv?.id) {
      setUsSpaceTab(openUsSpaceParam === 'plans' ? 'plans' : 'timeline');
      setUsSpaceOpen(true);
    }
  }, [openUsSpaceParam, activeConv?.id]);

  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const headerContainerRef = useRef<HTMLDivElement | null>(null);
  const composerFormRef = useRef<HTMLFormElement | null>(null);
  const chatPaneRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastTypingBroadcastRef = useRef<number>(0);
  const scrolledFocusRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const shouldKeepKeyboardRef = useRef<boolean>(false);
  const composerFocusLockUntilRef = useRef<number>(0);
  const dismissingKeyboardRef = useRef<boolean>(false);
  const retryQueueRef = useRef<Map<string, Message>>(new Map());
  const isNearBottomRef = useRef<boolean>(true);
  const prevConvIdRef = useRef<string | undefined>(undefined);
  const lastMsgCountRef = useRef<number>(0);

  const dismissKeyboardIfFocused = useCallback(() => {
    const el = textareaRef.current;
    shouldKeepKeyboardRef.current = false;
    composerFocusLockUntilRef.current = 0;
    if (el && typeof document !== 'undefined' && document.activeElement === el) {
      dismissingKeyboardRef.current = true;
      el.blur();
      setTimeout(() => {
        dismissingKeyboardRef.current = false;
      }, 60);
    }
  }, []);

  const keepComposerFocused = useCallback(() => {
    const el = textareaRef.current;
    if (!el || el.disabled) return;
    shouldKeepKeyboardRef.current = true;
    composerFocusLockUntilRef.current = Date.now() + 300;
    el.focus({ preventScroll: true });
  }, []);

  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const moreMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const msgMenuRef = useRef<HTMLDivElement | null>(null);
  const msgMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const emojiPickerRef = useRef<HTMLDivElement | null>(null);
  const emojiTriggerRef = useRef<HTMLButtonElement | null>(null);
  const selectionMenuRef = useRef<HTMLDivElement | null>(null);
  const selectionMenuTriggerRef = useRef<HTMLButtonElement | null>(null);

  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressSelectionClickRef = useRef<boolean>(false);
  const swipeGestureRef = useRef<{
    msg: Message;
    pointerId: number;
    startX: number;
    startY: number;
    direction: 'pending' | 'horizontal' | 'vertical';
    offsetX: number;
    triggered: boolean;
    bubbleEl: HTMLElement | null;
    arrowEl: HTMLElement | null;
    captured: boolean;
  } | null>(null);
  const [reactionPopupPos, setReactionPopupPos] = useState<{
    top: number;
    left: number;
    placement: 'above' | 'below';
  } | null>(null);

  const closeMoreMenu = useCallback(() => setShowMoreMenu(false), []);
  const closeMsgMenu = useCallback(() => setActiveMsgMenuId(null), []);
  const closeEmojiPicker = useCallback(() => setShowEmojiPicker(false), []);
  const closeSelectionMenu = useCallback(() => setShowSelectionMenu(false), []);

  useDismissibleMenu({
    menuId: 'chat-more-menu',
    isOpen: showMoreMenu,
    onClose: closeMoreMenu,
    containerRef: moreMenuRef,
    triggerRef: moreMenuTriggerRef,
  });

  useDismissibleMenu({
    menuId: 'chat-msg-menu',
    isOpen: Boolean(activeMsgMenuId),
    onClose: closeMsgMenu,
    containerRef: msgMenuRef,
    triggerRef: msgMenuTriggerRef,
  });

  useDismissibleMenu({
    menuId: 'chat-emoji-drawer',
    isOpen: showEmojiPicker,
    onClose: closeEmojiPicker,
    containerRef: emojiPickerRef,
    triggerRef: emojiTriggerRef,
    allowUnderlyingClick: true,
  });

  useDismissibleMenu({
    menuId: 'chat-selection-menu',
    isOpen: showSelectionMenu,
    onClose: closeSelectionMenu,
    containerRef: selectionMenuRef,
    triggerRef: selectionMenuTriggerRef,
  });

  const exitSelectionMode = useCallback(() => {
    setSelectionMode(false);
    setSelectedMsgIds([]);
    setShowSelectionMenu(false);
  }, []);

  useEffect(() => {
    if (!selectionMode) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleteConfirmState && !showSelectionMenu) {
        exitSelectionMode();
      }
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [selectionMode, deleteConfirmState, showSelectionMenu, exitSelectionMode]);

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

  const activeConvIdRef = useRef<string | undefined>(undefined);
  activeConvIdRef.current = activeConv?.id;

  // Resolve active conversation without causing infinite state identity re-renders
  useEffect(() => {
    if (!currentUser) return;
    if (conversationId) {
      const found = conversations.find((c) => c.id === conversationId);
      if (found) {
        setActiveConv((prev) => {
          if (
            prev &&
            prev.id === found.id &&
            prev.wallpaper === found.wallpaper &&
            prev.is_muted === found.is_muted &&
            prev.is_favorite === found.is_favorite &&
            prev.partner_nickname === found.partner_nickname &&
            prev.unread_count === found.unread_count &&
            prev.last_message_at === found.last_message_at &&
            prev.other_user?.avatar_url === found.other_user?.avatar_url &&
            prev.other_user?.display_name === found.other_user?.display_name &&
            prev.other_user?.is_online === found.other_user?.is_online
          ) {
            return prev;
          }
          return prev?.id === found.id ? { ...prev, ...found } : found;
        });
      } else {
        idbGet<Conversation[]>(currentUser.id, 'conversations').then((cachedConvs) => {
          const fromIdb = cachedConvs?.find((c) => c.id === conversationId);
          if (fromIdb) {
            setActiveConv((prev) => prev || fromIdb);
          } else {
            chatService.getConversationById(conversationId, currentUser.id).then((direct) => {
              if (direct) setActiveConv(direct);
            });
          }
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
      !activeConvIdRef.current
    ) {
      setActiveConv(conversations[0]);
    }
  }, [currentUser, conversationId, withUserId, conversations]);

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

  const activeUnlockToken = activeConv?.id ? getChatUnlockToken(activeConv.id) : null;
  const isConvLockedNow = Boolean(activeConv?.is_chat_locked && !activeUnlockToken);

  // Clear unlocked token & message cache immediately when leaving, backgrounding, or going idle
  useEffect(() => {
    if (!activeConv?.id || !activeConv?.is_chat_locked) return;
    const cid = activeConv.id;
    const relockNow = () => {
      clearChatUnlockToken(cid);
      queryClient.removeQueries({ queryKey: queryKeys.messages(cid) });
      if (currentUser?.id) {
        evictConversationCache(currentUser.id, cid).catch(() => {});
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') relockNow();
    };
    window.addEventListener('pagehide', relockNow);
    document.addEventListener('visibilitychange', onVis);
    let idleTimer: ReturnType<typeof setTimeout> | null = setTimeout(relockNow, 120_000);
    const bumpIdle = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(relockNow, 120_000);
    };
    const acts = ['pointerdown', 'keydown', 'scroll'];
    acts.forEach((evt) => window.addEventListener(evt, bumpIdle, { passive: true }));
    return () => {
      window.removeEventListener('pagehide', relockNow);
      document.removeEventListener('visibilitychange', onVis);
      acts.forEach((evt) => window.removeEventListener(evt, bumpIdle));
      if (idleTimer) clearTimeout(idleTimer);
      relockNow();
    };
  }, [activeConv?.id, activeConv?.is_chat_locked, queryClient]);

  const {
    data: msgData,
    loadOlderMessages,
    syncLatestMessages,
  } = useMessages(activeConv?.id, currentUser?.id, connectionState, !isConvLockedNow);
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
    if (!activeConv?.id || !currentUser?.id || isConvLockedNow) return;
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
          const isForeground =
            typeof document !== 'undefined' &&
            document.visibilityState === 'visible' &&
            (typeof document.hasFocus !== 'function' || document.hasFocus());
          chatService.sendAck(convId, isForeground ? 'read' : 'delivered', [newMsg.id]);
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
      onUsSpaceSync: () => {
        setUsSpaceSyncTick((t) => t + 1);
      },
    });

    const markForegroundRead = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        (typeof document.hasFocus !== 'function' || document.hasFocus())
      ) {
        const cached = queryClient.getQueryData<{ messages: Message[]; hasMore: boolean }>(
          queryKeys.messages(convId)
        );
        const hasUnread = cached?.messages?.some(
          (m) => m.sender_id !== currentUser.id && m.status !== 'read'
        );
        if (hasUnread) {
          chatService.sendAck(convId, 'read');
        }
      }
    };

    markForegroundRead();
    window.addEventListener('focus', markForegroundRead);
    document.addEventListener('visibilitychange', markForegroundRead);

    return () => {
      window.removeEventListener('focus', markForegroundRead);
      document.removeEventListener('visibilitychange', markForegroundRead);
      unsubscribe();
      setPartnerActivity('idle');
    };
  }, [activeConv?.id, currentUser?.id, isConvLockedNow, queryClient, triggerFloatingAnimation]);

  const scrollToBottom = useCallback((smooth = true) => {
    const el = messagesContainerRef.current;
    if (el) {
      el.scrollTo({
        top: el.scrollHeight,
        behavior: smooth ? 'smooth' : 'auto',
      });
    } else {
      messagesEndRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'end' });
    }
    setNewMsgWhileUpCount(0);
    setShowScrollBottom(false);
    isNearBottomRef.current = true;
  }, []);

  // Keep inner messages pinned cleanly to bottom when mobile keyboard opens/resizes viewport
  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const onResize = () => {
      if (isNearBottomRef.current) {
        requestAnimationFrame(() => scrollToBottom(false));
      }
    };
    vv.addEventListener('resize', onResize);
    return () => vv.removeEventListener('resize', onResize);
  }, [scrollToBottom]);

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
    setDraftVersion((v) => v + 1);
    if (activeConv?.id && !editingMsg && typeof window !== 'undefined') {
      if (val) localStorage.setItem(`zono_draft_${activeConv.id}`, val);
      else localStorage.removeItem(`zono_draft_${activeConv.id}`);
    }

    if (!activeConv || !currentUser || editingMsg) return;
    const now = Date.now();
    if (now - lastTypingBroadcastRef.current >= 1400) {
      lastTypingBroadcastRef.current = now;
      chatService.sendRoomActivity(activeConv.id, currentUser.id, 'typing');
    }
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      if (activeConv && currentUser) {
        lastTypingBroadcastRef.current = 0;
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

    const wasComposerFocused =
      typeof document !== 'undefined' &&
      (document.activeElement === textareaRef.current || shouldKeepKeyboardRef.current);

    if (editingMsg) {
      const cleanEdit = inputMessage.trim();
      if (!cleanEdit) return;
      const target = editingMsg;
      if (wasComposerFocused) keepComposerFocused();
      setEditingMsg(null);
      setInputMessage('');
      setDraftVersion((v) => v + 1);
      if (wasComposerFocused) {
        requestAnimationFrame(() => keepComposerFocused());
      }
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

    // Preserve active soft keyboard / textarea focus across instant state flush & button swap
    if (wasComposerFocused) {
      keepComposerFocused();
    }

    // Clear input & UI state immediately so outgoing message renders within <50ms
    setInputMessage('');
    setDraftVersion((v) => v + 1);
    if (typeof window !== 'undefined') {
      localStorage.removeItem(`zono_draft_${activeConv.id}`);
    }
    const replyId = replyingTo?.id;
    setReplyingTo(null);
    setShowEmojiPicker(false);

    if (wasComposerFocused) {
      keepComposerFocused();
      requestAnimationFrame(() => keepComposerFocused());
    }
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    if (lastTypingBroadcastRef.current > 0) {
      lastTypingBroadcastRef.current = 0;
      chatService.sendRoomActivity(activeConv.id, currentUser.id, 'idle');
    }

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

    const finalContent = content || defaultCaption;

    // Trigger optimistic mutation non-blocking so keyboard stays responsive for rapid messaging
    sendMessageMutation.mutate(
      {
        conversationId: activeConv.id,
        senderId: currentUser.id,
        content: finalContent,
        attachments,
        replyToId: replyId,
        clientId,
      },
      {
        onError: () => {
          retryQueueRef.current.set(clientId, {
            id: clientId,
            client_id: clientId,
            conversation_id: activeConv.id,
            sender_id: currentUser.id,
            content: finalContent,
            reply_to_id: replyId || null,
            status: 'failed',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          });
        },
      }
    );
  };

  const handleVoiceRecorded = async (file: File, durationSeconds: number) => {
    if (!activeConv || !currentUser) return;
    const res = await uploadMediaFile(file, 'chat-attachments', { conversationId: activeConv.id });
    if (!res.url) {
      showToast(res.error || 'Voice upload failed', true);
      return;
    }
    const clientId = `cli_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    sendMessageMutation.mutate({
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
    });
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
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    textareaRef.current?.focus();
  };

  const handleRetryMessage = async (msg: Message) => {
    if (!activeConv || !currentUser) return;
    retryQueueRef.current.delete(msg.id);
    sendMessageMutation.mutate({
      conversationId: msg.conversation_id,
      senderId: currentUser.id,
      content: msg.content,
      replyToId: msg.reply_to_id || undefined,
      clientId: msg.client_id || msg.id,
    });
  };

  const handleSendGesture = async (gesture: 'heart' | 'hug') => {
    if (!activeConv || !currentUser) return;
    triggerFloatingAnimation(gesture);
    chatService.sendVirtualGesture(activeConv.id, currentUser.id, gesture);
    sendMessageMutation.mutate({
      conversationId: activeConv.id,
      senderId: currentUser.id,
      content: gesture === 'heart' ? '❤️ Sent a virtual heart' : '🤗 Sent a warm virtual hug',
    });
  };

  const partner = activeConv?.other_user;
  const partnerDisplayName =
    activeConv?.partner_nickname || partner?.display_name || 'ZONO Partner';
  const isPartnerBlocked = partner ? blockedUserIds.includes(partner.id) : false;

  const { data: linkedCouplePartnerId = null } = useQuery<string | null>({
    queryKey: ['couple_partner_badge', currentUser?.id],
    enabled: Boolean(currentUser?.id),
    staleTime: 60_000,
    queryFn: async () => {
      try {
        const res = await authFetch('/api/couple');
        if (!res.ok) return null;
        const json = await res.json();
        return json?.partner?.id || null;
      } catch {
        return null;
      }
    },
  });

  const showPartnerHeartBadge = Boolean(
    activeConv?.is_favorite || (partner?.id && linkedCouplePartnerId === partner.id)
  );

  const partnerLastSeen = getLastSeenOverride(partner?.id) || partner?.last_seen_at;
  const partnerPresenceOnline = isUserOnline(
    partner?.id,
    partner?.show_online_status,
    partner?.is_online,
    partnerLastSeen
  );
  const globalPartnerActivity = getUserActivity(partner?.id, activeConv?.id);
  const effectiveActivity =
    partnerActivity !== 'idle' ? partnerActivity : globalPartnerActivity;

  const pinnedMessage = useMemo(
    () => [...messages].reverse().find((m) => m.is_pinned && !m.is_deleted),
    [messages]
  );

  // Jump to focused message when navigated from global Search
  useEffect(() => {
    if (!focusMsgId || messages.length === 0 || scrolledFocusRef.current === focusMsgId) return;
    const targetEl = document.getElementById(`msg-${focusMsgId}`);
    if (targetEl) {
      scrolledFocusRef.current = focusMsgId;
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      targetEl.classList.add('ring-2', 'ring-[#B76E79]');
      setTimeout(() => targetEl.classList.remove('ring-2', 'ring-[#B76E79]'), 2200);
    }
  }, [focusMsgId, messages.length]);

  const filteredConversations = conversations.filter((c) => {
    const clean = searchTerm.replace(/\s+/g, ' ').trim().toLowerCase();
    const handle = clean.replace(/^@+/, '').trim();
    if (!handle) return true;
    const name = (c.partner_nickname || c.other_user?.display_name || '').toLowerCase();
    const user = (c.other_user?.username || '').toLowerCase();
    return name.includes(handle) || user.includes(handle);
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

  const wallpaperProps = useMemo(
    () =>
      getWallpaperContainerProps(activeWallpaper, {
        isDarkTheme: resolvedTheme === 'dark',
        userId: currentUser?.id,
        conversationId: activeConv?.id,
      }),
    [activeWallpaper, resolvedTheme, currentUser?.id, activeConv?.id]
  );

  const messagesById = useMemo(() => {
    const map = new Map<string, Message>();
    for (const m of messages) {
      map.set(m.id, m);
    }
    return map;
  }, [messages]);

  const selectedMessages = useMemo(
    () => messages.filter((m) => selectedMsgIds.includes(m.id)),
    [messages, selectedMsgIds]
  );

  const isMsgEligibleForTimeline = useCallback((m: Message | null | undefined): boolean => {
    if (!m || m.is_deleted || parseCallLogMessage(m.content)) return false;
    if ((m as any).expires_at || (m as any).disappears_at || (m as any).is_temporary || (m as any).view_once) {
      return false;
    }
    const atts = Array.isArray(m.attachments) ? m.attachments : [];
    const hasPhotoOrVoice = atts.some((a) => a.file_type === 'image' || a.file_type === 'audio');
    if (hasPhotoOrVoice) return true;
    return atts.length === 0 && Boolean(m.content?.trim());
  }, []);

  const handleSaveToTimeline = useCallback(
    async (msg: Message) => {
      if (!activeConv?.id) return;
      try {
        const res = await authFetch('/api/us-space/timeline', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ conversationId: activeConv.id, messageId: msg.id }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 409 && data.code === 'SPACE_NOT_PAIRED') {
          setUsSpaceTab('timeline');
          setUsSpaceOpen(true);
          showToast('Pair inside Us Space first to save items to Our Timeline');
          return;
        }
        if (!res.ok) {
          showToast(data.error || 'Could not save to Our Timeline', true);
          return;
        }
        setUsSpaceSyncTick((t) => t + 1);
        showToast(data.alreadySaved ? 'Already saved to Our Timeline' : 'Saved to Our Timeline ❤️');
      } catch {
        showToast('Network error saving to Our Timeline', true);
      }
    },
    [activeConv?.id]
  );

  const selectionCaps = useMemo(() => {
    const count = selectedMessages.length;
    const single = count === 1 ? selectedMessages[0] : null;
    const allNonDeleted = count > 0 && selectedMessages.every((m) => !m.is_deleted);
    return {
      count,
      canReply: Boolean(single && !single.is_deleted),
      canReact: Boolean(single && !single.is_deleted && !parseCallLogMessage(single.content)),
      canSaveToTimeline: Boolean(single && isMsgEligibleForTimeline(single)),
      canCopy:
        count > 0 &&
        selectedMessages.some((m) => !m.is_deleted && !parseCallLogMessage(m.content) && Boolean(m.content?.trim())),
      canEdit: Boolean(
        single &&
          single.sender_id === currentUser?.id &&
          !single.is_deleted &&
          !parseCallLogMessage(single.content)
      ),
      canForward: allNonDeleted,
      canPin: Boolean(single && !single.is_deleted),
      canStar: allNonDeleted,
      allSelectedStarred:
        Boolean(currentUser) &&
        count > 0 &&
        selectedMessages.every((m) => Array.isArray(m.starred_by) && m.starred_by.includes(currentUser!.id)),
      canDeleteForMe: count > 0,
      canDeleteForEveryone:
        count > 0 && selectedMessages.every((m) => m.sender_id === currentUser?.id && !m.is_deleted),
    };
  }, [selectedMessages, currentUser]);

  const updateReactionPopupPosition = useCallback(() => {
    if (
      !selectionMode ||
      !selectionCaps.canReact ||
      selectedMessages.length !== 1 ||
      typeof window === 'undefined'
    ) {
      setReactionPopupPos(null);
      return;
    }

    const targetMsg = selectedMessages[0];
    const rowEl = document.getElementById(`msg-${targetMsg.id}`);
    const bubbleEl = rowEl?.querySelector('[data-message-bubble]') as HTMLElement | null;
    const paneEl = chatPaneRef.current;
    if (!bubbleEl || !paneEl) {
      setReactionPopupPos(null);
      return;
    }

    const paneRect = paneEl.getBoundingClientRect();
    const bubbleRect = bubbleEl.getBoundingClientRect();
    const headerBottom = headerContainerRef.current?.getBoundingClientRect().bottom ?? paneRect.top + 66;
    const composerTop =
      composerFormRef.current?.getBoundingClientRect().top ?? paneRect.bottom - 62;

    if (bubbleRect.bottom < headerBottom || bubbleRect.top > composerTop) {
      setReactionPopupPos(null);
      return;
    }

    const popupHeight = 46;
    const gap = 8;
    const spaceAbove = bubbleRect.top - headerBottom;
    const spaceBelow = composerTop - bubbleRect.bottom;
    const placeAbove = spaceAbove >= popupHeight + gap + 4 || spaceAbove >= spaceBelow;

    const rawTop = placeAbove ? bubbleRect.top - popupHeight - gap : bubbleRect.bottom + gap;
    const minTop = headerBottom + 4;
    const maxTop = Math.max(minTop, composerTop - popupHeight - 4);
    const clampedViewportTop = Math.max(minTop, Math.min(maxTop, rawTop));

    const popupWidth = Math.min(294, Math.max(220, paneRect.width - 20));
    const isMineMsg = targetMsg.sender_id === currentUser?.id;
    const rawViewportLeft = isMineMsg
      ? bubbleRect.right - popupWidth
      : bubbleRect.left;
    const minLeft = paneRect.left + 10;
    const maxLeft = Math.max(minLeft, paneRect.right - popupWidth - 10);
    const clampedViewportLeft = Math.max(minLeft, Math.min(maxLeft, rawViewportLeft));

    setReactionPopupPos({
      top: Math.round(clampedViewportTop - paneRect.top),
      left: Math.round(clampedViewportLeft - paneRect.left),
      placement: placeAbove ? 'above' : 'below',
    });
  }, [selectionMode, selectionCaps.canReact, selectedMessages, currentUser?.id]);

  useEffect(() => {
    if (!selectionMode || !selectionCaps.canReact) {
      setReactionPopupPos(null);
      return;
    }

    const raf = requestAnimationFrame(updateReactionPopupPosition);
    const container = messagesContainerRef.current;
    const onScrollOrResize = () => requestAnimationFrame(updateReactionPopupPosition);

    container?.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize);
    window.visualViewport?.addEventListener('resize', onScrollOrResize);

    return () => {
      cancelAnimationFrame(raf);
      container?.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
      window.visualViewport?.removeEventListener('resize', onScrollOrResize);
    };
  }, [selectionMode, selectionCaps.canReact, selectedMsgIds, updateReactionPopupPosition]);

  const cancelLongPress = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
  }, []);

  const resetSwipeVisuals = useCallback((gesture: typeof swipeGestureRef.current) => {
    if (!gesture) return;
    if (gesture.bubbleEl) {
      gesture.bubbleEl.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
      gesture.bubbleEl.style.transform = 'translate3d(0px, 0px, 0px)';
    }
    if (gesture.arrowEl) {
      gesture.arrowEl.style.transition = 'opacity 180ms ease, transform 180ms ease';
      gesture.arrowEl.style.opacity = '0';
      gesture.arrowEl.style.transform = 'translateY(-50%) scale(0.75)';
    }
  }, []);

  const toggleMessageSelection = useCallback((msgId: string) => {
    setSelectedMsgIds((prev) => {
      const exists = prev.includes(msgId);
      const next = exists ? prev.filter((x) => x !== msgId) : [...prev, msgId];
      if (exists && prev.length > 0 && next.length === 0) {
        setSelectionMode(false);
        setShowSelectionMenu(false);
      }
      return next;
    });
  }, []);

  const handleBubblePointerDown = useCallback(
    (msg: Message, e: React.PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('a, button, audio, video, input, textarea')) return;
      if (selectionMode) return;

      cancelLongPress();
      longPressStartRef.current = { x: e.clientX, y: e.clientY };

      const canSwipeThis = !msg.is_deleted && !parseCallLogMessage(msg.content);
      if (canSwipeThis) {
        const bubbleContainer = e.currentTarget as HTMLElement;
        const rowEl = bubbleContainer.closest('[data-message-row]') as HTMLElement | null;
        const arrowEl = rowEl?.querySelector('[data-swipe-arrow]') as HTMLElement | null;
        swipeGestureRef.current = {
          msg,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          direction: 'pending',
          offsetX: 0,
          triggered: false,
          bubbleEl: bubbleContainer,
          arrowEl,
          captured: false,
        };
      } else {
        swipeGestureRef.current = null;
      }

      longPressTimerRef.current = setTimeout(() => {
        try {
          if (typeof navigator !== 'undefined' && navigator.vibrate) {
            navigator.vibrate(25);
          }
        } catch {}
        swipeGestureRef.current = null;
        closeAllDismissibleMenus();
        setActiveMsgMenuId(null);
        setShowMoreMenu(false);
        suppressSelectionClickRef.current = true;
        setTimeout(() => {
          suppressSelectionClickRef.current = false;
        }, 380);
        setSelectionMode(true);
        setSelectedMsgIds([msg.id]);
        longPressStartRef.current = null;
      }, 420);
    },
    [selectionMode, cancelLongPress]
  );

  const handleBubblePointerMove = useCallback(
    (e: React.PointerEvent) => {
      const start = longPressStartRef.current;
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) {
        cancelLongPress();
      }

      const g = swipeGestureRef.current;
      if (!g || g.pointerId !== e.pointerId) return;

      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;

      if (g.direction === 'pending') {
        if (Math.hypot(dx, dy) < 8) return;
        if (dx > 6 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          g.direction = 'horizontal';
          cancelLongPress();
          if (!g.captured && g.bubbleEl) {
            try {
              g.bubbleEl.setPointerCapture(e.pointerId);
              g.captured = true;
            } catch {}
          }
        } else {
          g.direction = 'vertical';
          swipeGestureRef.current = null;
          return;
        }
      }

      if (g.direction === 'horizontal') {
        const isMineMsg = g.msg.sender_id === currentUser?.id;
        const maxBubbleOffset = isMineMsg ? 12 : 56;
        const offset = Math.max(0, Math.min(maxBubbleOffset, isMineMsg ? dx * 0.24 : dx * 0.72));
        g.offsetX = offset;
        if (g.bubbleEl) {
          g.bubbleEl.style.transition = 'none';
          g.bubbleEl.style.transform = `translate3d(${offset}px, 0px, 0px)`;
        }
        const progress = Math.min(1, Math.max(0, dx / 44));
        if (g.arrowEl) {
          g.arrowEl.style.transition = 'none';
          g.arrowEl.style.opacity = String(progress);
          g.arrowEl.style.transform = `translateY(-50%) scale(${0.75 + progress * 0.28})`;
        }
        if (dx >= 44 && !g.triggered) {
          g.triggered = true;
          try {
            if (typeof navigator !== 'undefined' && navigator.vibrate) {
              navigator.vibrate(14);
            }
          } catch {}
        }
      }
    },
    [cancelLongPress, currentUser?.id]
  );

  const finishSwipeGesture = useCallback(
    (e?: React.PointerEvent) => {
      cancelLongPress();
      const g = swipeGestureRef.current;
      if (!g) return;
      if (e && g.pointerId !== e.pointerId) return;

      if (g.captured && g.bubbleEl) {
        try {
          if (g.bubbleEl.hasPointerCapture?.(g.pointerId)) {
            g.bubbleEl.releasePointerCapture(g.pointerId);
          }
        } catch {}
      }

      resetSwipeVisuals(g);
      const shouldReply = g.direction === 'horizontal' && g.triggered;
      const targetMsg = g.msg;
      if (g.direction === 'horizontal') {
        suppressSelectionClickRef.current = true;
        setTimeout(() => {
          suppressSelectionClickRef.current = false;
        }, 250);
      }
      swipeGestureRef.current = null;

      if (shouldReply) {
        setEditingMsg(null);
        setReplyingTo(targetMsg);
        keepComposerFocused();
      }
    },
    [cancelLongPress, resetSwipeVisuals, keepComposerFocused]
  );

  const handleMessageClick = useCallback(
    (msg: Message, e: React.MouseEvent) => {
      if (suppressSelectionClickRef.current) {
        suppressSelectionClickRef.current = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (!selectionMode) return;
      e.stopPropagation();
      toggleMessageSelection(msg.id);
    },
    [selectionMode, toggleMessageSelection]
  );

  const handleCopySelected = () => {
    const text = selectedMessages
      .filter((m) => !m.is_deleted && !parseCallLogMessage(m.content) && m.content?.trim())
      .map((m) => m.content)
      .join('\n');
    if (text) {
      navigator.clipboard?.writeText(text);
      showToast(selectedMessages.length > 1 ? 'Messages copied' : 'Message copied');
    }
    exitSelectionMode();
  };

  const handleStarSelected = async () => {
    if (!activeConv || !currentUser || !selectionCaps.canStar) return;
    const targets = selectionCaps.allSelectedStarred
      ? selectedMessages
      : selectedMessages.filter(
          (m) => !Array.isArray(m.starred_by) || !m.starred_by.includes(currentUser.id)
        );
    for (const m of targets) {
      await chatService.messageAction({
        action: 'star',
        messageId: m.id,
        conversationId: activeConv.id,
      });
    }
    showToast(selectionCaps.allSelectedStarred ? 'Removed star' : 'Starred');
    exitSelectionMode();
  };

  const executeConfirmedDelete = async (mode: 'delete_for_me' | 'delete_for_everyone') => {
    if (!activeConv || !deleteConfirmState) return;
    const { ids } = deleteConfirmState;
    setDeleteConfirmState(null);
    exitSelectionMode();

    // Immediate optimistic update so sender UX feels instant even on slow connections
    queryClient.setQueryData<{ messages: Message[]; hasMore: boolean }>(
      queryKeys.messages(activeConv.id),
      (old) => {
        if (!old) return old;
        if (mode === 'delete_for_me') {
          return {
            ...old,
            messages: old.messages.filter((m) => !ids.includes(m.id)),
          };
        }
        return {
          ...old,
          messages: old.messages.map((m) =>
            ids.includes(m.id)
              ? { ...m, is_deleted: true, content: 'This message was deleted' }
              : m
          ),
        };
      }
    );

    try {
      for (const id of ids) {
        await chatService.messageAction({
          action: mode,
          messageId: id,
          conversationId: activeConv.id,
        });
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.messages(activeConv.id) });
      showToast(
        mode === 'delete_for_me'
          ? ids.length > 1
            ? 'Messages deleted for you'
            : 'Message deleted for you'
          : ids.length > 1
          ? 'Deleted for everyone'
          : 'Message deleted for everyone'
      );
    } catch {
      queryClient.invalidateQueries({ queryKey: queryKeys.messages(activeConv.id) });
      showToast('Failed to delete message', true);
    }
  };

  const scrollToMessage = (id: string) => {
    const container = messagesContainerRef.current;
    const el = document.getElementById(`msg-${id}`);
    if (el && container) {
      const containerRect = container.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      const nextTop =
        container.scrollTop +
        (elRect.top - containerRect.top) -
        container.clientHeight / 2 +
        el.clientHeight / 2;
      container.scrollTo({ top: Math.max(0, nextTop), behavior: 'smooth' });
      el.classList.add('ring-2', 'ring-[#B76E79]');
      setTimeout(() => el.classList.remove('ring-2', 'ring-[#B76E79]'), 1800);
    }
  };

  return (
    <div className="flex h-full min-h-0 w-full max-w-full bg-zono-midnight overflow-hidden overscroll-none relative">
      {toastMsg && (
        <div
          className={`fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full text-xs font-bold shadow-lg max-w-[90%] truncate ${
            toastMsg.isError ? 'bg-red-500 text-white' : 'bg-[var(--zono-primary-green)] text-[var(--zono-primary-green-ink)]'
          }`}
        >
          {toastMsg.text}
        </div>
      )}

      {/* LEFT PANE: Conversations List */}
      <div
        className={`w-full md:w-80 lg:w-96 flex flex-col bg-zono-midnight border-r border-zono-border h-full shrink-0 min-w-0 ${
          activeConv ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="px-4 h-14 sm:h-16 bg-[var(--zono-header-bg)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href="/dashboard"
              className="md:hidden p-1.5 -ml-1.5 rounded-full hover:bg-zono-cardHover text-zono-muted hover:text-zono-ink shrink-0"
              title="Back to Home"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <ProfileAvatar avatarUrl={currentUser?.avatar_url} name={currentUser?.display_name} size="sm" borderGradient={false} />
            <h1 className="text-lg font-bold text-zono-ink tracking-tight truncate">Chats</h1>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <Link
              href="/couple"
              className="p-2 rounded-full hover:bg-zono-cardHover text-zono-royalViolet"
              title="Our Universe"
            >
              <Heart className="w-4 h-4 fill-current" />
            </Link>
            <Link
              href="/search"
              className="p-2 rounded-full hover:bg-zono-cardHover text-zono-muted hover:text-zono-ink"
              title="Find Someone"
            >
              <Search className="w-4 h-4" />
            </Link>
          </div>
        </div>

        <div className="px-3.5 pb-2.5 bg-[var(--zono-header-bg)] border-b border-zono-border/70">
          <div className="relative flex items-center rounded-full bg-zono-card px-3.5 h-9">
            <Search className="w-3.5 h-3.5 text-zono-muted pointer-events-none mr-2 shrink-0" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search or find someone"
              className="w-full text-xs bg-transparent text-zono-ink placeholder:text-zono-muted focus:outline-none"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="text-zono-muted hover:text-zono-ink ml-1 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y pb-20 md:pb-0">
          {filteredConversations.length > 0 ? (
            filteredConversations.map((conv) => {
              const isSelected = activeConv?.id === conv.id;
              const other = conv.other_user;
              const name = conv.partner_nickname || other?.display_name || 'Private Chat';
              const lastMsgObj = conv.last_message;
              const lastMsg = formatMessagePreview(lastMsgObj?.content) || 'Tap to chat';
              const isLastMine = lastMsgObj?.sender_id === currentUser?.id;
              const time = conv.last_message_at
                ? new Date(conv.last_message_at).toLocaleTimeString([], {
                    hour: 'numeric',
                    minute: '2-digit',
                  })
                : '';
              const online = isUserOnline(other?.id, other?.show_online_status, other?.is_online, other?.last_seen_at);

              return (
                <div
                  key={conv.id}
                  onClick={() => {
                    setActiveConv(conv);
                    router.push(`/chat/${conv.id}`);
                  }}
                  className={`flex items-center gap-3 px-4 py-3 cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[var(--zono-active-nav-bg)]'
                      : 'hover:bg-zono-card/55'
                  }`}
                >
                  <ProfileAvatar
                    ownerId={other?.id}
                    avatarUrl={other?.avatar_url}
                    name={name}
                    size="md"
                    isOnline={online}
                    showOnlineBadge={true}
                    borderGradient={false}
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between mb-0.5 gap-2">
                      <span className="text-sm font-semibold text-zono-ink truncate flex items-center gap-1 min-w-0">
                        <span className="truncate">{name}</span>
                        {conv.is_chat_locked && (
                          <Lock className="w-3 h-3 text-zono-royalViolet shrink-0" />
                        )}
                        {(conv.is_favorite || (other?.id && linkedCouplePartnerId === other.id)) && (
                          <Heart className="w-3 h-3 text-[#B76E79] dark:text-[#D9A1AC] shrink-0" />
                        )}
                      </span>
                      <span
                        className={`text-[11px] shrink-0 ${
                          conv.unread_count && conv.unread_count > 0
                            ? 'text-zono-royalViolet font-semibold'
                            : 'text-zono-muted'
                        }`}
                      >
                        {time}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1 text-xs text-zono-muted truncate flex-1 min-w-0">
                        {isLastMine && lastMsgObj && (
                          <span className="shrink-0 flex items-center">
                            {lastMsgObj.status === 'read' ? (
                              <CheckCheck className="w-3.5 h-3.5 text-[color:var(--zono-read-blue)]" />
                            ) : lastMsgObj.status === 'delivered' ? (
                              <CheckCheck className="w-3.5 h-3.5 text-zono-muted" />
                            ) : (
                              <Check className="w-3 h-3 text-zono-muted" />
                            )}
                          </span>
                        )}
                        <span className="truncate">{lastMsg}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {conv.is_muted && <BellOff className="w-3 h-3 text-zono-muted" />}
                        {conv.unread_count && conv.unread_count > 0 ? (
                          <span className="min-w-[20px] h-5 px-1.5 flex items-center justify-center text-[10px] font-bold bg-[var(--zono-primary-green)] text-[var(--zono-primary-green-ink)] rounded-full">
                            {conv.unread_count}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="text-center py-12 p-4 space-y-3">
              <div className="w-12 h-12 rounded-full bg-[var(--zono-active-nav-bg)] mx-auto flex items-center justify-center text-zono-royalViolet">
                <MessageCircle className="w-6 h-6" />
              </div>
              <p className="text-xs font-semibold text-zono-ink">No chats found</p>
              <Link href="/search" className="inline-block text-xs font-bold text-zono-royalViolet hover:underline">
                Find people to message
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* RIGHT PANE: Full-Screen Active Chat */}
      {activeConv ? (
        isConvLockedNow ? (
          <div className="universe-scope flex-1 flex flex-col items-center justify-center p-4 sm:p-6 h-full min-h-0 min-w-0 max-w-full overflow-y-auto relative">
            <div className="w-full max-w-sm mb-3 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setActiveConv(null);
                  router.push('/chat');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold uni-card text-[var(--uni-text)] active:scale-95 transition-transform"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Chats</span>
              </button>
              <span className="text-xs font-semibold text-[var(--uni-muted)] truncate max-w-[180px]">
                {activeConv.partner_nickname || activeConv.other_user?.display_name || 'Locked Chat'}
              </span>
            </div>

            <SixDigitPinPad
              title="Partner Chat Locked"
              subtitle="Enter your 6-digit personal PIN to view this conversation"
              mode="verify"
              errorText={pinError}
              busy={pinBusy}
              onForgotPin={() => setShowForgotPinModal(true)}
              onSubmitPin={async (enteredPin) => {
                setPinError('');
                setPinBusy(true);
                try {
                  const res = await authFetch('/api/universe/lock', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      action: 'verify',
                      conversationId: activeConv.id,
                      pin: enteredPin,
                    }),
                  });
                  const json = await res.json();
                  if (!res.ok || !json.unlockToken) {
                    setPinError(json.error || 'Incorrect 6-digit PIN.');
                    return;
                  }
                  setChatUnlockToken(activeConv.id, json.unlockToken, json.expiresAt);
                  setLockTick((t) => t + 1);
                } finally {
                  setPinBusy(false);
                }
              }}
            />

            {showForgotPinModal && (
              <ForgotPinResetModal
                apiEndpoint="/api/universe/lock"
                resetActionName="reset"
                title="Reset Partner Chat PIN"
                onClose={() => setShowForgotPinModal(false)}
                onSuccess={(json) => {
                  if (json.unlockToken) {
                    setChatUnlockToken(activeConv.id, json.unlockToken, json.expiresAt);
                  }
                  setShowForgotPinModal(false);
                  setPinError('');
                  setLockTick((t) => t + 1);
                  showToast('PIN reset and conversation unlocked.');
                }}
              />
            )}
          </div>
        ) : (
        <div
          ref={chatPaneRef}
          style={wallpaperProps.style}
          className="flex-1 flex flex-col h-full min-h-0 min-w-0 max-w-full overflow-hidden overscroll-none relative"
        >
          {/* Floating Virtual Hearts & Hugs */}
          <div className="pointer-events-none fixed bottom-24 right-6 z-40 flex flex-col items-center">
            {floatingHearts.map((item) => (
              <div key={item.id} className="text-3xl sm:text-4xl animate-heart-burst select-none">
                {item.type === 'heart' ? '❤️' : '🤗'}
              </div>
            ))}
          </div>

          {/* 1. UPPER ROUNDED GLASS CHAT HEADER (Contextual Multi-Select Bar OR Partner Header) */}
          {selectionMode ? (
            <div ref={headerContainerRef} className="px-2 sm:px-3.5 pt-2 pb-1 shrink-0 z-30 safe-top">
              <div
                data-testid="chat-selection-header"
                className="h-[54px] sm:h-[58px] px-2.5 sm:px-4 rounded-[22px] bg-[#5F2D40]/90 dark:bg-[#3A202C]/85 backdrop-blur-md text-[#FDF7F2] border border-white/20 dark:border-white/15 flex items-center justify-between gap-2 shadow-[0_8px_24px_-6px_rgba(24,8,16,0.48)]"
              >
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <button
                  type="button"
                  onClick={exitSelectionMode}
                  className="p-1.5 sm:p-2 rounded-full text-[#FDF7F2] hover:bg-white/10 shrink-0"
                  aria-label="Exit selection"
                  title="Close selection"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <span
                  data-testid="selection-count"
                  className="text-sm sm:text-base font-bold text-[#FDF7F2] whitespace-nowrap"
                >
                  {selectedMsgIds.length} selected
                </span>
              </div>

              <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                {selectionCaps.canReply && (
                  <button
                    type="button"
                    onClick={() => {
                      setReplyingTo(selectedMessages[0]);
                      exitSelectionMode();
                      keepComposerFocused();
                    }}
                    className="p-2 rounded-full text-[#FDF7F2] hover:bg-white/10"
                    title="Reply"
                    aria-label="Reply"
                  >
                    <Reply className="w-4 h-4" />
                  </button>
                )}

                {selectionCaps.canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedMessages[0];
                      setEditingMsg(target);
                      setInputMessage(target.content);
                      exitSelectionMode();
                      keepComposerFocused();
                    }}
                    className="p-2 rounded-full text-[#FDF7F2] hover:bg-white/10"
                    title="Edit"
                    aria-label="Edit"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                )}

                {selectionCaps.canCopy && (
                  <button
                    type="button"
                    onClick={handleCopySelected}
                    className="p-2 rounded-full text-[#FDF7F2] hover:bg-white/10"
                    title="Copy"
                    aria-label="Copy"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                )}

                {selectionCaps.canStar && (
                  <button
                    type="button"
                    onClick={handleStarSelected}
                    className="p-2 rounded-full text-amber-300 hover:bg-white/10"
                    title={selectionCaps.allSelectedStarred ? 'Unstar' : 'Star'}
                    aria-label={selectionCaps.allSelectedStarred ? 'Unstar' : 'Star'}
                  >
                    <Star
                      className={`w-4 h-4 ${selectionCaps.allSelectedStarred ? 'fill-current' : ''}`}
                    />
                  </button>
                )}

                {selectionCaps.canForward && (
                  <button
                    type="button"
                    onClick={() => {
                      setForwardMsgs(selectedMessages);
                      exitSelectionMode();
                    }}
                    className="hidden min-[380px]:inline-flex p-2 rounded-full text-[#FDF7F2] hover:bg-white/10"
                    title="Forward"
                    aria-label="Forward"
                  >
                    <Forward className="w-4 h-4" />
                  </button>
                )}

                {selectionCaps.canDeleteForMe && (
                  <button
                    type="button"
                    onClick={() =>
                      setDeleteConfirmState({
                        ids: selectedMsgIds,
                        canDeleteForEveryone: selectionCaps.canDeleteForEveryone,
                      })
                    }
                    className="p-2 rounded-full text-red-500 hover:bg-red-500/10"
                    title="Delete"
                    aria-label="Delete"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}

                {selectionCaps.count > 0 && (
                  <div className="relative">
                    <button
                      ref={selectionMenuTriggerRef}
                      data-dismiss-trigger="chat-selection-menu"
                      type="button"
                      onClick={() => setShowSelectionMenu(!showSelectionMenu)}
                      className="p-2 rounded-full text-[#FDF7F2] hover:bg-white/10"
                      title="More actions"
                      aria-label="More selection actions"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    {showSelectionMenu && (
                      <div
                        ref={selectionMenuRef}
                        className="absolute right-0 mt-1 w-44 max-w-[calc(100vw-2rem)] rounded-2xl bg-zono-surface border border-zono-border shadow-xl p-1.5 z-50 text-xs space-y-0.5"
                      >
                        {selectionCaps.canPin && (
                          <button
                            type="button"
                            onClick={async () => {
                              const target = selectedMessages[0];
                              exitSelectionMode();
                              await chatService.messageAction({
                                action: 'pin',
                                messageId: target.id,
                                conversationId: activeConv.id,
                              });
                            }}
                            className="w-full text-left px-3 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                          >
                            <Pin className="w-3.5 h-3.5 text-zono-royalViolet" />
                            <span>{selectedMessages[0].is_pinned ? 'Unpin' : 'Pin'}</span>
                          </button>
                        )}
                        {selectionCaps.canSaveToTimeline && (
                          <button
                            type="button"
                            onClick={() => {
                              const target = selectedMessages[0];
                              exitSelectionMode();
                              handleSaveToTimeline(target);
                            }}
                            className="w-full text-left px-3 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                          >
                            <Bookmark className="w-3.5 h-3.5 text-zono-royalViolet" />
                            <span>Save to Our Timeline</span>
                          </button>
                        )}
                        {selectionCaps.canForward && (
                          <button
                            type="button"
                            onClick={() => {
                              const targets = [...selectedMessages];
                              exitSelectionMode();
                              setForwardMsgs(targets);
                            }}
                            className="w-full text-left px-3 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                          >
                            <Forward className="w-3.5 h-3.5 text-zono-royalViolet" />
                            <span>Forward</span>
                          </button>
                        )}
                        {selectionCaps.canCopy && (
                          <button
                            type="button"
                            onClick={handleCopySelected}
                            className="w-full text-left px-3 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy Text</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={exitSelectionMode}
                          className="w-full text-left px-3 py-2 rounded-xl text-zono-muted hover:bg-zono-cardHover flex items-center gap-2"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Clear Selection</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
              </div>
            </div>
          ) : (
            <div ref={headerContainerRef} className="px-2 sm:px-3.5 pt-2 pb-1 shrink-0 z-30 safe-top">
              <div
                data-testid="chat-header"
                className="h-[54px] sm:h-[58px] px-2 sm:px-3.5 rounded-[22px] bg-[#5F2D40]/90 dark:bg-[#3A202C]/85 backdrop-blur-md text-[#FDF7F2] border border-white/20 dark:border-white/15 flex items-center justify-between gap-1.5 shadow-[0_8px_24px_-6px_rgba(24,8,16,0.48)]"
              >
                <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => {
                      dismissKeyboardIfFocused();
                      setActiveConv(null);
                      router.push('/chat');
                    }}
                    className="md:hidden p-1.5 text-[#FDF7F2] rounded-full hover:bg-white/10 shrink-0"
                    title="Back to Chats"
                    aria-label="Back to Chats"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    data-testid="chat-header-avatar-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (partner?.avatar_url && !isPartnerBlocked) {
                        setViewerPhoto({
                          url: partner.avatar_url,
                          caption: partnerDisplayName,
                          allowDownload: false,
                        });
                      } else if (partner?.id && !isPartnerBlocked) {
                        router.push(`/profile/${partner.id}`);
                      } else {
                        showToast('Profile picture unavailable', true);
                      }
                    }}
                    className="rounded-full shrink-0 focus:outline-none focus:ring-2 focus:ring-white/40 transition-transform active:scale-95"
                    title="View profile picture"
                    aria-label="View profile picture"
                  >
                    <ProfileAvatar
                      avatarUrl={isPartnerBlocked ? null : partner?.avatar_url}
                      name={partnerDisplayName}
                      size="md"
                      isOnline={partnerPresenceOnline}
                      showOnlineBadge={true}
                      borderGradient={false}
                      className="ring-1 ring-white/25"
                    />
                  </button>

                  <Link
                    href={`/profile/${partner?.id}`}
                    className="min-w-0 flex-1 hover:opacity-90 pl-0.5"
                  >
                    <h2 className="text-[15px] sm:text-base font-semibold text-[#FDF7F2] truncate leading-tight flex items-center gap-1">
                      <span className="truncate">{partnerDisplayName}</span>
                      {showPartnerHeartBadge && (
                        <Heart className="w-3.5 h-3.5 text-[#FF6B8A] fill-[#FF6B8A]/80 shrink-0" />
                      )}
                    </h2>
                    <div className="text-[11px] truncate flex items-center gap-1.5">
                      {connectionState === 'reconnecting' ? (
                        <span className="text-amber-200 font-medium">Reconnecting...</span>
                      ) : connectionState === 'connecting' ? (
                        <span className="text-[#E8C7CF] dark:text-[#D1B8C2]">Connecting...</span>
                      ) : effectiveActivity === 'recording_audio' ? (
                        <span className="text-[#FFE0E6] dark:text-[#F6CBD4] font-semibold animate-pulse">
                          recording audio...
                        </span>
                      ) : effectiveActivity === 'typing' ? (
                        <span className="text-[#FFE0E6] dark:text-[#F6CBD4] font-semibold animate-pulse">
                          typing...
                        </span>
                      ) : partnerPresenceOnline ? (
                        <span className="text-[#FDF7F2]/95 font-medium flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-[#25D366] inline-block shrink-0" />
                          <span>Online</span>
                        </span>
                      ) : partner?.show_last_seen === false ? (
                        <span className="text-[#E8C7CF] dark:text-[#D1B8C2]">offline</span>
                      ) : (
                        <span className="text-[#E8C7CF] dark:text-[#D1B8C2] truncate">{formatLastSeen(partnerLastSeen)}</span>
                      )}
                    </div>
                  </Link>
                </div>

                {/* Header Right Actions: Voice Call + Video Call + Refresh + More */}
                <div className="flex items-center gap-0.5 shrink-0">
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
                        className="p-1.5 sm:p-2 rounded-full text-[#FDF7F2] hover:bg-white/10 transition-colors disabled:opacity-40"
                        title="Voice Call"
                        aria-label="Start Voice Call"
                      >
                        <Phone className="w-[18px] h-[18px]" />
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
                        className="p-1.5 sm:p-2 rounded-full text-[#FDF7F2] hover:bg-white/10 transition-colors disabled:opacity-40"
                        title="Video Call"
                        aria-label="Start Video Call"
                      >
                        <Video className="w-[18px] h-[18px]" />
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    data-testid="chat-manual-refresh"
                    onClick={handleManualRefresh}
                    disabled={refreshingChat}
                    className="p-1.5 sm:p-2 rounded-full text-[#F4D8DF] hover:text-white hover:bg-white/10 transition-colors"
                    title="Refresh & sync messages"
                    aria-label="Sync messages"
                  >
                    <RefreshCw className={`w-4 h-4 ${refreshingChat ? 'animate-spin text-[#F6CBD4]' : ''}`} />
                  </button>

                  <div className="relative">
                    <button
                      ref={moreMenuTriggerRef}
                      data-dismiss-trigger="chat-more-menu"
                      type="button"
                      onClick={() => setShowMoreMenu(!showMoreMenu)}
                      className="p-1.5 sm:p-2 rounded-full text-[#FDF7F2] hover:bg-white/10"
                      title="More options"
                      aria-label="More options"
                    >
                      <MoreVertical className="w-[18px] h-[18px]" />
                    </button>

                    {showMoreMenu && (
                      <div
                        ref={moreMenuRef}
                        className="absolute right-0 mt-1.5 w-52 max-w-[calc(100vw-2rem)] rounded-2xl bg-zono-surface border border-zono-border shadow-xl p-1.5 z-50 text-xs space-y-0.5"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setShowMoreMenu(false);
                            setIsSearchingInChat(!isSearchingInChat);
                          }}
                          className="w-full text-left px-3 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                        >
                          <Search className="w-3.5 h-3.5 text-zono-royalViolet" />
                          <span>Search in Chat</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowMoreMenu(false);
                            handleSendGesture('heart');
                          }}
                          disabled={isPartnerBlocked}
                          className="w-full text-left px-3 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2 disabled:opacity-40"
                        >
                          <Heart className="w-3.5 h-3.5 text-zono-royalViolet" />
                          <span>Send Virtual Heart</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setShowMoreMenu(false);
                            const nextFav = !activeConv.is_favorite;
                            setActiveConv((prev) => (prev ? { ...prev, is_favorite: nextFav } : null));
                            if (currentUser?.id) {
                              queryClient.setQueryData<Conversation[]>(
                                queryKeys.conversations(currentUser.id),
                                (old) =>
                                  old
                                    ? old.map((c) =>
                                        c.id === activeConv.id ? { ...c, is_favorite: nextFav } : c
                                      )
                                    : old
                              );
                            }
                            await chatService.updateConversationPrefs(activeConv.id, { is_favorite: nextFav });
                            showToast(nextFav ? 'Added to Favourites' : 'Removed from Favourites');
                          }}
                          className="w-full text-left px-3 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                        >
                          <Star className={`w-3.5 h-3.5 ${activeConv.is_favorite ? 'fill-amber-400 text-amber-400' : 'text-zono-muted'}`} />
                          <span>{activeConv.is_favorite ? 'Remove Favourite' : 'Add to Favourites'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowMoreMenu(false);
                            if (partner?.id) router.push(`/profile/${partner.id}`);
                          }}
                          className="w-full text-left px-3 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                        >
                          <UserIcon className="w-3.5 h-3.5 text-zono-royalViolet" />
                          <span>View Profile</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowMoreMenu(false);
                            setUsSpaceTab('timeline');
                            setUsSpaceOpen(true);
                          }}
                          className="w-full text-left px-3 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                        >
                          <Heart className="w-3.5 h-3.5 text-[#B76E79] fill-[#B76E79]/30" />
                          <span>Us Space</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowMoreMenu(false);
                            router.push('/couple');
                          }}
                          className="w-full text-left px-3 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                        >
                          <Heart className="w-3.5 h-3.5 text-zono-royalViolet" />
                          <span>Our Universe</span>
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
                            setSelectionMode(true);
                            setSelectedMsgIds([]);
                          }}
                          className="w-full text-left px-3 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                        >
                          <CheckSquare className="w-3.5 h-3.5 text-zono-royalViolet" />
                          <span>Select Messages</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowMoreMenu(false);
                            router.push(`/chat/wallpapers?conversationId=${encodeURIComponent(activeConv.id)}`);
                          }}
                          className="w-full text-left px-3 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                        >
                          <Palette className="w-3.5 h-3.5 text-zono-royalViolet" />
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
            </div>
          )}

          {/* Dynamically Anchored Emoji Reaction Bar directly above/below selected message */}
          {selectionMode && selectionCaps.canReact && reactionPopupPos && (
            <div
              data-testid="reaction-popup"
              data-reaction-popup="true"
              data-placement={reactionPopupPos.placement}
              style={{
                top: `${reactionPopupPos.top}px`,
                left: `${reactionPopupPos.left}px`,
              }}
              onClick={(e) => e.stopPropagation()}
              className="absolute px-3 py-1.5 rounded-full bg-[#1E171B]/95 backdrop-blur-md border border-white/15 shadow-[0_12px_28px_-6px_rgba(0,0,0,0.62)] flex items-center justify-center gap-2 z-40 max-w-[calc(100%-20px)] animate-reaction-pop"
            >
              {REACTION_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={async () => {
                    const target = selectedMessages[0];
                    exitSelectionMode();
                    await chatService.messageAction({
                      action: 'react',
                      messageId: target.id,
                      conversationId: activeConv.id,
                      emoji: em,
                    });
                  }}
                  className="w-8 h-8 rounded-full hover:bg-white/15 active:scale-125 transition-transform text-[20px] leading-none flex items-center justify-center shrink-0"
                >
                  {em}
                </button>
              ))}
            </div>
          )}

          {/* Pinned Message Banner */}
          {pinnedMessage && (
            <div
              onClick={() => scrollToMessage(pinnedMessage.id)}
              className="px-3 sm:px-4 py-2 bg-zono-surfaceLight/90 border-b border-zono-border flex items-center justify-between gap-2 text-xs cursor-pointer z-10 min-w-0 shrink-0"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <Pin className="w-3.5 h-3.5 text-zono-royalViolet shrink-0" />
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
            onScroll={() => {
              cancelLongPress();
              handleScroll();
            }}
            onTouchMove={dismissKeyboardIfFocused}
            onWheel={dismissKeyboardIfFocused}
            onClick={(e) => {
              if (suppressSelectionClickRef.current) {
                suppressSelectionClickRef.current = false;
                return;
              }
              if (
                selectionMode &&
                !(e.target as HTMLElement)?.closest('[data-message-bubble], button, a')
              ) {
                exitSelectionMode();
              }
              if (!(e.target as HTMLElement)?.closest('[data-composer-root], [data-emoji-drawer]')) {
                dismissKeyboardIfFocused();
              }
            }}
            className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain touch-pan-y p-3 sm:p-5 space-y-2.5 z-10 relative"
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
                  className="px-4 py-1.5 rounded-full bg-[#FDF7F2]/90 dark:bg-[#211D23] border border-white/25 dark:border-[#383039] text-[11px] font-semibold text-zono-ink shadow-sm"
                >
                  {loadingOlder ? 'Loading...' : 'Load earlier messages'}
                </button>
              </div>
            )}

            <div className="flex justify-center my-2">
              <div className="px-3.5 py-1.5 rounded-full bg-[#4B2332]/65 dark:bg-[#211D23]/90 backdrop-blur-md border border-white/20 dark:border-[#383039] text-[11px] text-[#FDF7F2] dark:text-[#B7AAB3] flex items-center gap-1.5 shadow-sm max-w-full text-center">
                <Lock className="w-3 h-3 text-[#F6CBD4] dark:text-[#D9A1AC] shrink-0" />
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
                        <span className="px-3.5 py-1 rounded-full bg-[#5A2D3E]/70 dark:bg-[#211D23]/90 backdrop-blur-md border border-white/15 dark:border-[#383039] text-[11px] font-medium text-[#FDF7F2] dark:text-[#B7AAB3] shadow-sm">
                          {formatDateSeparator(msg.created_at)}
                        </span>
                      </div>
                    )}
                    <div
                      id={`msg-${msg.id}`}
                      data-message-row="true"
                      className={`flex w-full min-w-0 p-1 rounded-2xl transition-colors ${
                        isMine ? 'justify-end' : 'justify-start'
                      } ${
                        isSelectedForBulk
                          ? 'bg-[#B76E79]/15 ring-1 ring-inset ring-[#B76E79]/40'
                          : ''
                      }`}
                    >
                      <div
                        data-message-bubble="true"
                        onPointerDown={(e) => handleBubblePointerDown(msg, e)}
                        onPointerMove={handleBubblePointerMove}
                        onPointerUp={cancelLongPress}
                        onPointerCancel={cancelLongPress}
                        onContextMenu={(e) => e.preventDefault()}
                        onClick={(e) => handleMessageClick(msg, e)}
                        className={`flex items-center gap-3 px-3.5 py-2.5 rounded-[20px] border shadow-[0_6px_18px_-6px_rgba(45,20,32,0.22)] max-w-[88%] sm:max-w-xs no-native-callout ${
                          isMissedLike && !iCalled
                            ? 'bg-[#FDF7F2]/95 dark:bg-[#211D23]/95 border-red-400/50 text-[#2E1E24] dark:text-[#F5EDEF]'
                            : 'bg-[#FDF7F2]/95 dark:bg-[#211D23]/95 border-[#EACFC2]/85 dark:border-[#383039] text-[#2E1E24] dark:text-[#F5EDEF]'
                        }`}
                      >
                        <div
                          className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                            isMissedLike && !iCalled
                              ? 'bg-red-500/15 text-red-500'
                              : 'bg-[#F4E4E7] dark:bg-[#2B252D] text-[#743B50] dark:text-[#D9A1AC]'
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
                          <div className="text-[10px] text-[#7C5A65] dark:text-[#B7AAB3]">
                            {iCalled ? 'Outgoing' : 'Incoming'} · {time}
                          </div>
                        </div>
                        {partner && !isPartnerBlocked && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              startCall({
                                conversationId: activeConv.id,
                                partner,
                                partnerDisplayName: partnerDisplayName,
                                callType: callLog.callType,
                              });
                            }}
                            disabled={callStatus !== 'idle'}
                            className="px-3.5 py-1.5 rounded-full bg-[#743B50] hover:bg-[#5E2E40] dark:bg-[#9E5269] dark:hover:bg-[#843F54] text-[#FDF7F2] text-[11px] font-bold transition-colors shrink-0 disabled:opacity-40 shadow-sm"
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

                    const quotedMsg =
                      msg.reply_to || (msg.reply_to_id ? messagesById.get(msg.reply_to_id) : null) || null;
                    const isQuotedDeleted = Boolean(quotedMsg?.is_deleted || !quotedMsg);
                    const quotedSenderName = quotedMsg
                      ? quotedMsg.sender_id === currentUser?.id
                        ? 'You'
                        : partnerDisplayName
                      : 'Deleted message';
                    const quotedSnippet = isQuotedDeleted
                      ? 'Original message was deleted'
                      : formatMessagePreview(quotedMsg?.content) || 'Attachment';
                    const showTail = !msg.is_deleted;

                    return (
                  <React.Fragment key={msg.id}>
                  {showDateDivider && (
                    <div className="flex justify-center my-2.5">
                      <span className="px-3.5 py-1 rounded-full bg-[#381C28]/72 dark:bg-[#211B21]/86 backdrop-blur-md border border-white/15 text-[11px] font-medium text-[#FDF7F2] dark:text-[#D5C6CE] shadow-sm">
                        {formatDateSeparator(msg.created_at)}
                      </span>
                    </div>
                  )}

                    <div
                      id={`msg-${msg.id}`}
                      data-message-row="true"
                      className={`relative flex flex-col w-full min-w-0 px-3 sm:px-4 py-[2.5px] ${
                        isMine ? 'items-end' : 'items-start'
                      } group rounded-2xl transition-colors touch-pan-y ${
                        isSelectedForBulk
                          ? 'bg-[#B76E79]/20 ring-1 ring-inset ring-[#B76E79]/45'
                          : ''
                      }`}
                    >
                    {!isMine && !msg.is_deleted && (
                      <div
                        data-swipe-arrow="true"
                        aria-hidden="true"
                        style={{ opacity: 0, transform: 'translateY(-50%) scale(0.75)' }}
                        className="pointer-events-none absolute left-3 top-1/2 w-8 h-8 rounded-full bg-[#4A2535]/90 border border-white/15 text-[#FDF7F2] flex items-center justify-center shadow-md z-0"
                      >
                        <Reply className="w-4 h-4" />
                      </div>
                    )}

                    <div
                      data-swipe-wrapper="true"
                      className={`relative flex flex-col max-w-[82%] sm:max-w-[68%] min-w-0 will-change-transform touch-pan-y ${
                        isMine ? 'items-end' : 'items-start'
                      }`}
                      onPointerDown={(e) => handleBubblePointerDown(msg, e)}
                      onPointerMove={handleBubblePointerMove}
                      onPointerUp={finishSwipeGesture}
                      onPointerCancel={finishSwipeGesture}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        if (!msg.is_deleted && !selectionMode) {
                          setActiveMsgMenuId(activeMsgMenuId === msg.id ? null : msg.id);
                        }
                      }}
                      onClick={(e) => handleMessageClick(msg, e)}
                    >
                      {isMine && !msg.is_deleted && (
                        <div
                          data-swipe-arrow="true"
                          aria-hidden="true"
                          style={{ opacity: 0, transform: 'translateY(-50%) scale(0.75)' }}
                          className="pointer-events-none absolute -left-11 top-1/2 w-8 h-8 rounded-full bg-[#4A2535]/90 border border-white/15 text-[#FDF7F2] flex items-center justify-center shadow-md z-0"
                        >
                          <Reply className="w-4 h-4" />
                        </div>
                      )}

                      <div
                        data-message-bubble="true"
                        className={`relative w-fit max-w-full min-w-0 rounded-[18px] px-3.5 py-2 no-native-callout ${
                          isMine ? 'bubble-sent rounded-tr-[4px]' : 'bubble-received rounded-tl-[4px]'
                        } ${msg.is_deleted ? 'opacity-70 italic' : ''}`}
                      >
                        {showTail && (
                          isMine ? (
                            <svg
                              aria-hidden="true"
                              viewBox="0 0 10 12"
                              className="pointer-events-none absolute -right-[6px] top-0 w-[8px] h-[11px]"
                              fill="var(--zono-bubble-sent-solid)"
                            >
                              <path d="M0 0 H10 C6 1 3 4 1 11 L0 11 Z" />
                            </svg>
                          ) : (
                            <svg
                              aria-hidden="true"
                              viewBox="0 0 10 12"
                              className="pointer-events-none absolute -left-[6px] top-0 w-[8px] h-[11px]"
                              fill="var(--zono-bubble-received-bg)"
                            >
                              <path d="M10 0 H0 C4 1 7 4 9 11 L10 11 Z" />
                            </svg>
                          )
                        )}

                        {msg.reply_to_id && !msg.is_deleted && (
                          <button
                            type="button"
                            data-testid="message-quoted-reply"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!isQuotedDeleted) scrollToMessage(msg.reply_to_id!);
                            }}
                            className={`relative overflow-hidden w-full text-left mb-1.5 pl-3 pr-2.5 py-1.5 rounded-[10px] min-w-[140px] transition-opacity hover:opacity-90 ${
                              isMine
                                ? 'bg-black/25 dark:bg-black/30 text-[#FDF7F2]'
                                : 'bg-black/5 dark:bg-black/30 text-[#2E1E24] dark:text-[#F5EDEF]'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className={`absolute left-0 top-0 bottom-0 w-[3px] ${
                                isMine ? 'bg-[#F6CBD4]' : 'bg-[#B76E79]'
                              }`}
                            />
                            <div className="text-[11.5px] font-semibold truncate leading-tight">
                              {quotedSenderName}
                            </div>
                            <div
                              className={`text-[12px] line-clamp-2 leading-snug mt-0.5 ${
                                isQuotedDeleted ? 'italic opacity-70' : 'opacity-90'
                              }`}
                            >
                              {quotedSnippet}
                            </div>
                          </button>
                        )}

                        {!msg.is_deleted && msg.attachments && msg.attachments.length > 0 && (
                          <div className="mb-1.5 space-y-1.5 max-w-full">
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
                                        ? 'bg-black/18 border-white/15 text-[#FDF7F2]'
                                        : 'bg-zono-card border-zono-border text-zono-ink'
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
                                    if (selectionMode) return;
                                    e.stopPropagation();
                                    setViewerPhoto({
                                      url,
                                      caption: 'Shared Photo',
                                      allowDownload: true,
                                    });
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

                        <div className="flex flex-wrap items-end gap-x-2.5 gap-y-0.5 min-w-0">
                          {msg.content ? (
                            <p className="text-[14.5px] leading-[1.36] whitespace-pre-wrap wrap-anywhere min-w-0">
                              {msg.content}
                            </p>
                          ) : null}

                          <div
                            className={`ml-auto flex items-center gap-1 text-[10.5px] leading-none pb-[1px] select-none shrink-0 ${
                              isMine ? 'bubble-sent-muted' : 'bubble-received-muted'
                            }`}
                          >
                            {msg.is_pinned && <Pin className="w-2.5 h-2.5 inline" />}
                            {isStarred && <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400 inline" />}
                            {msg.edited_at && !msg.is_deleted && <span>Edited</span>}
                            <span>{time}</span>
                            {isMine && (
                              <span className="inline-flex items-center">
                                {msg.status === 'sending' ? (
                                  <Clock className="w-3 h-3 bubble-sent-muted inline" />
                                ) : msg.status === 'failed' ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleRetryMessage(msg);
                                    }}
                                    className="text-red-300 hover:opacity-80 inline-flex items-center gap-0.5 font-bold"
                                    title="Failed to send — click to retry"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                  </button>
                                ) : msg.status === 'read' ? (
                                  <CheckCheck className="w-3.5 h-3.5 text-[#53BDEB] inline" />
                                ) : msg.status === 'delivered' ? (
                                  <CheckCheck className="w-3.5 h-3.5 bubble-sent-muted inline" />
                                ) : (
                                  <Check className="w-3 h-3 bubble-sent-muted inline" />
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {reactionEntries.length > 0 && (
                        <div className={`flex flex-wrap gap-1 -mt-1.5 px-1.5 relative z-10 max-w-full ${isMine ? 'justify-end' : 'justify-start'}`}>
                          {reactionEntries.map(([emoji, users]) => (
                            <button
                              type="button"
                              key={emoji}
                              onClick={(e) => {
                                e.stopPropagation();
                                chatService.messageAction({
                                  action: 'react',
                                  messageId: msg.id,
                                  conversationId: activeConv.id,
                                  emoji,
                                });
                              }}
                              className={`px-2 py-0.5 rounded-full text-[11px] border shadow-md flex items-center gap-1 ${
                                currentUser && users.includes(currentUser.id)
                                  ? 'bg-[#2C1D24]/95 border-[#D98296]/70 text-[#FDF7F2]'
                                  : 'bg-[#241B20]/90 border-white/15 text-[#F5EDEF]'
                              }`}
                            >
                              <span>{emoji}</span>
                              <span className="text-[10px] font-bold">{users.length}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {!msg.is_deleted && !selectionMode && activeMsgMenuId === msg.id && (
                      <div
                        ref={msgMenuRef}
                        data-msg-context-menu="true"
                        className={`mt-1 ${
                          isMine ? 'self-end' : 'self-start'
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
                            setReplyingTo(msg);
                            keepComposerFocused();
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                        >
                          <Reply className="w-3.5 h-3.5" />
                          <span>Reply</span>
                        </button>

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
                              keepComposerFocused();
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
                            setForwardMsgs([msg]);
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

                        {isMsgEligibleForTimeline(msg) && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveMsgMenuId(null);
                              handleSaveToTimeline(msg);
                            }}
                            className="w-full text-left px-2.5 py-1.5 rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2"
                          >
                            <Bookmark className="w-3.5 h-3.5 text-zono-royalViolet" />
                            <span>Save to Our Timeline</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setActiveMsgMenuId(null);
                            setDeleteConfirmState({
                              ids: [msg.id],
                              canDeleteForEveryone: isMine && !msg.is_deleted,
                            });
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded-xl text-red-500 hover:bg-red-500/10 flex items-center gap-2"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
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
                  <span className="w-1.5 h-1.5 rounded-full bg-[#B76E79] animate-bounce [animation-delay:0s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#B76E79] animate-bounce [animation-delay:0.2s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#B76E79] animate-bounce [animation-delay:0.4s]" />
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
              className="absolute bottom-[4.75rem] right-3 z-20 p-2 rounded-full bg-zono-card border border-zono-border text-zono-muted hover:text-zono-ink shadow-md hover:scale-105 transition-transform flex items-center gap-1 text-xs font-bold"
              title="Scroll to latest message"
              aria-label="Scroll to latest message"
            >
              {newMsgWhileUpCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[var(--zono-primary-green)] text-[var(--zono-primary-green-ink)] text-[10px]">
                  {newMsgWhileUpCount}
                </span>
              )}
              <ChevronsDown className="w-4 h-4" />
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
                    <FileText className="w-5 h-5 text-zono-royalViolet" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-xs font-semibold text-zono-ink truncate">{stagedMedia.file.name}</div>
                  {stagedMedia.uploading ? (
                    <div className="w-full h-1.5 rounded-full bg-zono-border overflow-hidden">
                      <div className="h-full bg-[#743B50] dark:bg-[#B76E79] transition-all" style={{ width: `${stagedMedia.progress}%` }} />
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

          {/* Floating Reply / Edit Preview Bar */}
          {(replyingTo || editingMsg) && (
            <div
              data-testid="reply-preview-bar"
              className="mx-2.5 sm:mx-3.5 mb-1.5 px-3 py-2 rounded-[18px] bg-[#FDF7F2]/95 dark:bg-[#231B20]/90 backdrop-blur-md border border-[#EACFC2]/75 dark:border-white/15 shadow-[0_6px_18px_-4px_rgba(20,8,14,0.38)] flex items-center justify-between gap-2.5 z-20 min-w-0 shrink-0"
            >
              <div className="relative overflow-hidden flex-1 min-w-0 pl-2.5">
                <span aria-hidden="true" className="absolute left-0 top-0.5 bottom-0.5 w-[3px] rounded-full bg-[#C8647D]" />
                <div className="text-[11.5px] font-semibold text-[#743B50] dark:text-[#F6CBD4] truncate flex items-center gap-1.5">
                  {editingMsg ? (
                    <span>Editing message</span>
                  ) : (
                    <span>
                      Replying to{' '}
                      {replyingTo?.sender_id === currentUser?.id ? 'You' : partnerDisplayName}
                    </span>
                  )}
                </div>
                <div className="text-[12px] text-[#5A434D] dark:text-[#E7D9DF]/90 truncate mt-0.5">
                  {formatMessagePreview((editingMsg || replyingTo)?.content) || 'Attachment'}
                </div>
              </div>
              <button
                type="button"
                data-testid="reply-preview-close"
                onClick={() => {
                  setReplyingTo(null);
                  setEditingMsg(null);
                  if (editingMsg) setInputMessage('');
                }}
                className="p-1.5 rounded-full text-[#7C5A65] dark:text-[#D1C0C8] hover:text-[#2E1E24] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                title="Cancel reply"
                aria-label="Cancel reply"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Emoji Drawer */}
          {showEmojiPicker && (
            <div
              ref={emojiPickerRef}
              data-emoji-drawer="true"
              className="p-3 bg-zono-surface border-t border-zono-border space-y-2 z-10 max-h-44 overflow-y-auto overscroll-y-contain max-w-full shrink-0"
            >
              <div className="flex items-center gap-2 pb-1.5 border-b border-zono-border flex-wrap">
                <button
                  type="button"
                  tabIndex={-1}
                  onPointerDown={(e) => e.preventDefault()}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSendGesture('heart')}
                  className="px-3 py-1 rounded-full bg-[var(--zono-active-nav-bg)] border border-[#B76E79]/35 text-xs font-bold text-zono-royalViolet"
                >
                  ❤️ Send Heart
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onPointerDown={(e) => e.preventDefault()}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSendGesture('hug')}
                  className="px-3 py-1 rounded-full bg-zono-card border border-zono-border text-xs font-bold text-zono-ink"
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
                      tabIndex={-1}
                      onPointerDown={(e) => e.preventDefault()}
                      onMouseDown={(e) => e.preventDefault()}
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

          {/* Optional Polish Message chip above composer (only while typing a draft; never shifts existing controls) */}
          {inputMessage.trim().length > 0 && !isPartnerBlocked && (
            <div className="px-3 sm:px-4 pb-1 flex justify-end shrink-0 z-20">
              <button
                type="button"
                tabIndex={-1}
                data-testid="polish-message-trigger"
                onPointerDown={(e) => e.preventDefault()}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setPolishOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FDF7F2]/95 dark:bg-[#231B20]/90 backdrop-blur-md border border-[#EACFC2]/85 dark:border-white/15 text-[11px] font-semibold text-[#743B50] dark:text-[#F6CBD4] shadow-sm hover:bg-[#F4E4E7] dark:hover:bg-[#32242C] active:scale-95 transition-all"
              >
                <Sparkles className="w-3 h-3" />
                <span>Polish message</span>
              </button>
            </div>
          )}

          {/* Rounded Romantic Bottom Composer */}
          <form
            ref={composerFormRef}
            data-composer-root="true"
            onSubmit={handleSendMessage}
            className="px-2.5 sm:px-3.5 pt-1 pb-[max(0.55rem,env(safe-area-inset-bottom))] bg-transparent flex items-end gap-2 shrink-0 z-20 max-w-full"
          >
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileSelect}
              accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.txt,.zip"
              className="hidden"
            />
            <input
              type="file"
              ref={cameraInputRef}
              onChange={handleFileSelect}
              accept="image/*"
              capture="environment"
              className="hidden"
            />

            <div
              data-testid="chat-composer-pill"
              className="flex-1 min-w-0 bg-[#FDF7F2]/95 dark:bg-[#221A20]/90 backdrop-blur-md rounded-[26px] border border-[#EACFC2]/85 dark:border-white/15 px-2 sm:px-2.5 py-0.5 flex items-end gap-0.5 shadow-[0_8px_22px_-6px_rgba(20,8,16,0.45)] focus-within:border-[#C8647D]/75 transition-colors"
            >
              <button
                ref={emojiTriggerRef}
                data-dismiss-trigger="chat-emoji-drawer"
                type="button"
                tabIndex={-1}
                onPointerDown={(e) => e.preventDefault()}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                className="p-2 text-[#7C5A65] dark:text-[#D1C0C8] hover:text-[#5F2D40] dark:hover:text-white transition-colors rounded-full shrink-0"
                title="Emoji & Gestures"
                aria-label="Emoji picker"
              >
                <Smile className="w-5 h-5" />
              </button>

              <textarea
                key="chat-composer-input"
                ref={textareaRef}
                value={inputMessage}
                onChange={handleInputChange}
                onKeyDown={handleKeyDown}
                onFocus={() => {
                  dismissingKeyboardRef.current = false;
                  shouldKeepKeyboardRef.current = true;
                }}
                onBlur={() => {
                  if (!dismissingKeyboardRef.current && Date.now() < composerFocusLockUntilRef.current) {
                    requestAnimationFrame(() => {
                      textareaRef.current?.focus({ preventScroll: true });
                    });
                    return;
                  }
                  shouldKeepKeyboardRef.current = false;
                }}
                enterKeyHint="send"
                rows={1}
                disabled={isPartnerBlocked}
                placeholder={
                  isPartnerBlocked
                    ? 'Contact blocked'
                    : editingMsg
                    ? 'Edit message'
                    : 'Message...'
                }
                className="flex-1 min-w-0 bg-transparent text-sm text-[#2E1E24] dark:text-[#F5EDEF] placeholder:text-[#8E6F79] dark:placeholder:text-[#C5B3BC] focus:outline-none resize-none max-h-28 leading-snug py-2.5 px-1"
              />

              <button
                type="button"
                tabIndex={-1}
                onPointerDown={(e) => e.preventDefault()}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => fileInputRef.current?.click()}
                disabled={stagedMedia?.uploading || isPartnerBlocked}
                className="p-2 text-[#7C5A65] dark:text-[#D1C0C8] hover:text-[#5F2D40] dark:hover:text-white transition-colors rounded-full disabled:opacity-40 shrink-0"
                title="Share Photo, Video, Audio, or Document"
                aria-label="Attach file"
              >
                <Paperclip className="w-5 h-5" />
              </button>

              <button
                type="button"
                tabIndex={-1}
                onPointerDown={(e) => e.preventDefault()}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => cameraInputRef.current?.click()}
                disabled={stagedMedia?.uploading || isPartnerBlocked}
                className="p-2 text-[#7C5A65] dark:text-[#D1C0C8] hover:text-[#5F2D40] dark:hover:text-white transition-colors rounded-full disabled:opacity-40 shrink-0"
                title="Take or pick photo"
                aria-label="Camera"
              >
                <Camera className="w-5 h-5" />
              </button>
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
                tabIndex={-1}
                onPointerDown={(e) => e.preventDefault()}
                onMouseDown={(e) => e.preventDefault()}
                disabled={(!inputMessage.trim() && !stagedMedia) || isPartnerBlocked || stagedMedia?.uploading}
                className="w-11 h-11 rounded-full bg-gradient-to-br from-[#C8647D] to-[#8C3650] hover:from-[#B5546C] hover:to-[#7A2D44] text-[#FDF7F2] flex items-center justify-center shadow-[0_6px_18px_-4px_rgba(140,54,80,0.55)] disabled:opacity-40 transition-transform active:scale-95 shrink-0"
                title={editingMsg ? 'Save Edit' : 'Send Message'}
                aria-label={editingMsg ? 'Save Edit' : 'Send Message'}
              >
                {stagedMedia?.uploading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Send className="w-5 h-5" />
                )}
              </button>
            )}
          </form>
        </div>
        )
      ) : (
        <div className="hidden md:flex flex-1 flex-col items-center justify-center p-8 text-center space-y-4 bg-zono-chatCanvas">
          <div className="w-16 h-16 rounded-full bg-[var(--zono-active-nav-bg)] flex items-center justify-center text-zono-royalViolet border border-[#B76E79]/30">
            <Heart className="w-8 h-8 fill-[#B76E79]/20" />
          </div>
          <h2 className="text-xl font-bold text-zono-ink">Select a chat or start a new one</h2>
          <p className="text-xs text-zono-muted max-w-sm">
            Private, RLS-protected real-time messaging on ZONO. Search for your partner to begin.
          </p>
          <Link
            href="/search"
            className="neon-btn-primary px-6 py-2.5 rounded-full text-xs font-bold inline-flex items-center gap-2 shadow-sm"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Search People</span>
          </Link>
        </div>
      )}

      <ImageViewerModal
        isOpen={Boolean(viewerPhoto)}
        imageUrl={viewerPhoto?.url || ''}
        caption={viewerPhoto?.caption || 'Photo'}
        allowDownload={viewerPhoto?.allowDownload ?? true}
        onClose={() => setViewerPhoto(null)}
      />

      {activeConv && currentUser && (
        <UsSpaceSheet
          isOpen={usSpaceOpen}
          initialTab={usSpaceTab}
          conversationId={activeConv.id}
          currentUserId={currentUser.id}
          partnerName={partnerDisplayName}
          isPartnerBlocked={isPartnerBlocked}
          syncTick={usSpaceSyncTick}
          onClose={() => setUsSpaceOpen(false)}
          onOpenPhoto={(url, caption) =>
            setViewerPhoto({ url, caption: caption || 'Timeline Photo', allowDownload: true })
          }
          canStartCall={Boolean(partner) && callStatus === 'idle'}
          onJoinCall={(callType) => {
            if (!partner || isPartnerBlocked || callStatus !== 'idle') return;
            startCall({
              conversationId: activeConv.id,
              partner,
              partnerDisplayName,
              callType,
            });
          }}
          onToast={showToast}
        />
      )}

      {activeConv && currentUser && (
        <PolishMessageSheet
          isOpen={polishOpen}
          userId={currentUser.id}
          conversationId={activeConv.id}
          draft={inputMessage}
          draftVersion={draftVersion}
          onUseSuggestion={(polishedText) => {
            setInputMessage(polishedText);
            if (!editingMsg && typeof window !== 'undefined') {
              localStorage.setItem(`zono_draft_${activeConv.id}`, polishedText);
            }
            setPolishOpen(false);
            requestAnimationFrame(() => keepComposerFocused());
          }}
          onClose={() => {
            setPolishOpen(false);
            requestAnimationFrame(() => keepComposerFocused());
          }}
        />
      )}

      <ForwardModal
        isOpen={forwardMsgs.length > 0}
        conversations={conversations}
        onClose={() => setForwardMsgs([])}
        onForward={async (targetIds) => {
          if (forwardMsgs.length === 0 || !activeConv) return;
          for (const item of forwardMsgs) {
            await chatService.messageAction({
              action: 'forward',
              messageId: item.id,
              conversationId: activeConv.id,
              targetConversationIds: targetIds,
            });
          }
          showToast(forwardMsgs.length > 1 ? 'Messages forwarded' : 'Message forwarded');
          setForwardMsgs([]);
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteConfirmState)}
        title={
          deleteConfirmState && deleteConfirmState.ids.length > 1
            ? `Delete ${deleteConfirmState.ids.length} messages?`
            : 'Delete this message?'
        }
        description={
          deleteConfirmState?.canDeleteForEveryone
            ? 'Choose whether to remove this for only yourself or for everyone in the chat.'
            : 'This message will be permanently hidden from your view.'
        }
        onClose={() => setDeleteConfirmState(null)}
        actions={
          deleteConfirmState
            ? [
                ...(deleteConfirmState.canDeleteForEveryone
                  ? ([
                      {
                        label: 'Delete for everyone',
                        variant: 'danger',
                        onClick: () => executeConfirmedDelete('delete_for_everyone'),
                      },
                    ] as ConfirmDialogAction[])
                  : []),
                {
                  label: 'Delete for me',
                  variant: deleteConfirmState.canDeleteForEveryone ? 'secondary' : 'danger',
                  onClick: () => executeConfirmedDelete('delete_for_me'),
                },
                {
                  label: 'Cancel',
                  variant: 'secondary',
                  onClick: () => setDeleteConfirmState(null),
                },
              ]
            : []
        }
      />
    </div>
  );
}
