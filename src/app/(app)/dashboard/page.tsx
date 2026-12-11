'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  BellOff,
  Camera,
  Check,
  CheckCheck,
  Clock,
  FileText,
  Heart,
  Lock,
  LogOut,
  MessageCircle,
  Mic,
  MoreVertical,
  Palette,
  Phone,
  Search,
  Settings,
  SlidersHorizontal,
  SquarePlus,
  Trash2,
  User,
  Video,
  X,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Logo } from '@/components/ui/Logo';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';
import { HighlightText } from '@/components/ui/HighlightText';
import { ThemeSelector } from '@/components/ui/ThemeSelector';
import { InstallBanner } from '@/components/pwa/InstallBanner';
import { InstallAppButton } from '@/components/pwa/InstallAppButton';
import { useAuth } from '@/lib/auth-context';
import { usePresence } from '@/lib/presence-context';
import { useConversations, useSearchAll } from '@/lib/use-chat-queries';
import { useDismissibleMenu } from '@/lib/use-dismissible';
import { chatService } from '@/lib/chat-service';
import { authFetch } from '@/lib/api-fetch';
import { queryKeys } from '@/lib/query-provider';
import { evictConversationCache, idbGet, idbSet } from '@/lib/local-cache';
import { formatMessagePreview, parseCallLogMessage } from '@/lib/call-config';
import { normalizeSearchInput } from '@/lib/presence-utils';
import { Profile } from '@/types/database';

const ConfirmDialog = dynamic(
  () => import('@/components/ui/ConfirmDialog').then((m) => m.ConfirmDialog),
  { ssr: false }
);

type FilterTab = 'all' | 'unread' | 'favourites';

function formatListTimestamp(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfTarget) / 86_400_000);

  if (diffDays === 0) {
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  if (diffDays === 1) {
    return 'Yesterday';
  }
  return d.toLocaleDateString([], { day: '2-digit', month: '2-digit', year: '2-digit' });
}

export default function DashboardPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { currentUser, settings, logout, blockedUserIds } = useAuth();
  const { isUserOnline } = usePresence();
  const { data: conversations = [] } = useConversations(currentUser?.id);
  const cachedCoupleData = currentUser?.id
    ? queryClient.getQueryData<any>(['couple', currentUser.id])
    : null;
  const linkedPartnerId: string | null =
    chatService.lastLinkedPartnerId ?? cachedCoupleData?.couple?.partner?.id ?? null;

  const prefetchedChatIdsRef = useRef<Set<string>>(new Set());
  const prefetchChat = useCallback(
    (convId: string, isLocked?: boolean) => {
      if (!convId || !currentUser?.id) return;
      router.prefetch(`/chat/${convId}`);
      if (isLocked || prefetchedChatIdsRef.current.has(convId)) return;
      prefetchedChatIdsRef.current.add(convId);

      const msgsKey = queryKeys.messages(convId);
      if (queryClient.getQueryData(msgsKey)) return;

      idbGet<{ messages: any[]; hasMore: boolean }>(currentUser.id, `msgs:${convId}`).then(
        (cached) => {
          if (cached?.messages?.length && !queryClient.getQueryData(msgsKey)) {
            queryClient.setQueryData(msgsKey, cached);
          } else {
            queryClient
              .prefetchQuery({
                queryKey: msgsKey,
                queryFn: () => chatService.getMessages(convId, { limit: 50 }),
                staleTime: 25_000,
              })
              .catch(() => {});
          }
        }
      );
    },
    [currentUser?.id, queryClient, router]
  );

  // Warm the top visible chat route in background without triggering extra DB traffic
  useEffect(() => {
    const topConv = conversations[0];
    if (topConv?.id) {
      router.prefetch(`/chat/${topConv.id}`);
    }
  }, [conversations, router]);

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterTab>('all');
  const [startingUserId, setStartingUserId] = useState<string | null>(null);

  const [showNotifPanel, setShowNotifPanel] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);

  // Per-user non-destructive conversation clearing & long-press multi-select
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedConvIds, setSelectedConvIds] = useState<string[]>([]);
  const [contextMenuConv, setContextMenuConv] = useState<{ id: string; name: string } | null>(null);
  const [confirmClearIds, setConfirmClearIds] = useState<string[]>([]);
  const [clearingChats, setClearingChats] = useState(false);
  const [clearFeedback, setClearFeedback] = useState<string | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextClickRef = useRef(false);

  const cancelLongPress = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pointerStartRef.current = null;
  }, []);

  useEffect(() => () => cancelLongPress(), [cancelLongPress]);

  const toggleSelectConversation = useCallback((convId: string) => {
    setSelectedConvIds((prev) =>
      prev.includes(convId) ? prev.filter((id) => id !== convId) : [...prev, convId]
    );
  }, []);

  const exitSelectionMode = useCallback(() => {
    setSelectionMode(false);
    setSelectedConvIds([]);
  }, []);

  const executeClearConversations = useCallback(async () => {
    const ids = [...confirmClearIds];
    if (ids.length === 0 || !currentUser?.id || clearingChats) return;
    setClearingChats(true);
    try {
      const res = await authFetch('/api/conversations/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversationIds: ids }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setClearFeedback(err.error || 'Could not clear conversation.');
        return;
      }

      const clearedSet = new Set(ids);
      const convKey = queryKeys.conversations(currentUser.id);
      const prevConvs = queryClient.getQueryData<any[]>(convKey) || conversations;
      const nextConvs = prevConvs.map((c: any) =>
        clearedSet.has(c.id) ? { ...c, last_message: null, unread_count: 0 } : c
      );
      queryClient.setQueryData(convKey, nextConvs);
      idbSet(currentUser.id, 'conversations', nextConvs).catch(() => {});

      for (const id of ids) {
        evictConversationCache(currentUser.id, id);
        queryClient.removeQueries({ queryKey: queryKeys.messages(id) });
      }
      queryClient.invalidateQueries({ queryKey: convKey });

      setConfirmClearIds([]);
      setContextMenuConv(null);
      exitSelectionMode();
      setClearFeedback(
        ids.length > 1
          ? `Cleared ${ids.length} conversations from your account`
          : 'Conversation cleared from your account'
      );
      setTimeout(() => setClearFeedback(null), 2800);
    } finally {
      setClearingChats(false);
    }
  }, [clearingChats, confirmClearIds, conversations, currentUser?.id, exitSelectionMode, queryClient]);

  const notifRef = useRef<HTMLDivElement | null>(null);
  const notifTriggerRef = useRef<HTMLButtonElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const moreTriggerRef = useRef<HTMLButtonElement | null>(null);

  useDismissibleMenu({
    menuId: 'home-notif-menu',
    isOpen: showNotifPanel,
    onClose: () => setShowNotifPanel(false),
    containerRef: notifRef,
    triggerRef: notifTriggerRef,
  });

  useDismissibleMenu({
    menuId: 'home-more-menu',
    isOpen: showMoreMenu,
    onClose: () => setShowMoreMenu(false),
    containerRef: moreMenuRef,
    triggerRef: moreTriggerRef,
  });

  // 160ms debounce for server user + message search (local chats update instantaneously)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 160);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const { term: qTerm, handleTerm: qHandle } = useMemo(
    () => normalizeSearchInput(searchQuery),
    [searchQuery]
  );

  const { data: serverSearchData, isFetching: searchingUsers } = useSearchAll(
    debouncedQuery,
    currentUser?.id
  );
  const userResults: Profile[] = useMemo(() => {
    const raw = serverSearchData?.users || [];
    return raw.filter((u) => u.id !== currentUser?.id && !blockedUserIds.includes(u.id));
  }, [serverSearchData?.users, currentUser?.id, blockedUserIds]);
  const messageResults = serverSearchData?.messages || [];

  const sortedConversations = useMemo(() => {
    return [...conversations].sort((a, b) => {
      const ta = new Date(a.last_message_at || a.updated_at || a.created_at).getTime();
      const tb = new Date(b.last_message_at || b.updated_at || b.created_at).getTime();
      return tb - ta;
    });
  }, [conversations]);

  const unreadConvs = useMemo(
    () => sortedConversations.filter((c) => (c.unread_count || 0) > 0),
    [sortedConversations]
  );

  const totalUnread = useMemo(
    () => sortedConversations.reduce((sum, c) => sum + (c.unread_count || 0), 0),
    [sortedConversations]
  );

  const convMap = useMemo(() => {
    const m = new Map<string, (typeof conversations)[number]>();
    sortedConversations.forEach((c) => m.set(c.id, c));
    return m;
  }, [sortedConversations]);

  const filteredConversations = useMemo(() => {
    return sortedConversations.filter((conv) => {
      if (activeFilter === 'unread' && !(conv.unread_count && conv.unread_count > 0)) {
        return false;
      }
      if (activeFilter === 'favourites' && !conv.is_favorite) {
        return false;
      }
      if (!qTerm && !qHandle) return true;
      const other = conv.other_user;
      const title = (conv.partner_nickname || other?.display_name || '').toLowerCase();
      const uname = (other?.username || '').toLowerCase();
      const msgText = formatMessagePreview(conv.last_message?.content).toLowerCase();
      return (
        title.includes(qTerm) ||
        (qHandle ? uname.includes(qHandle) : uname.includes(qTerm)) ||
        msgText.includes(qTerm)
      );
    });
  }, [sortedConversations, activeFilter, qTerm, qHandle]);

  // Exclude people who already appear in filtered chats above
  const extraUsers = useMemo(() => {
    if (!qTerm && !qHandle) return [];
    const visibleChatOtherIds = new Set(
      filteredConversations.map((c) => c.other_user?.id).filter(Boolean)
    );
    return userResults.filter((u) => !visibleChatOtherIds.has(u.id));
  }, [userResults, filteredConversations, qTerm, qHandle]);

  const handleOpenUserChat = async (targetUser: Profile) => {
    if (!currentUser?.id || startingUserId) return;
    setStartingUserId(targetUser.id);
    try {
      const conv = await chatService.getOrCreateConversation(currentUser.id, targetUser.id);
      router.push(`/chat/${conv.id}`);
    } catch {
      router.push(`/search?q=${encodeURIComponent(targetUser.display_name || '')}`);
    } finally {
      setStartingUserId(null);
    }
  };

  return (
    <DashboardLayout>
      <div className="min-h-full w-full lg:max-w-4xl mx-auto bg-[#FDF7F2] dark:bg-[#141216] text-zono-ink flex flex-col">
        {/* Romantic Sunset Header with Subtle Couple Silhouette */}
        <header
          className={`relative ${
            showNotifPanel || showMoreMenu ? 'z-30' : 'z-0'
          } w-full bg-[#4A1D2E] dark:bg-[#1B181D] text-white pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[max(0.85rem,calc(env(safe-area-inset-top)+0.65rem))] pb-9`}
        >
          <div className="absolute inset-0 overflow-hidden pointer-events-none select-none">
            <picture className="pointer-events-none select-none">
              <source
                type="image/avif"
                srcSet="/images/home-header-sunset-640.avif 640w, /images/home-header-sunset-1024.avif 1024w"
                sizes="100vw"
              />
              <img
                src="/images/home-header-sunset-1024.webp"
                alt=""
                decoding="async"
                className="absolute inset-0 w-full h-full object-cover object-[50%_72%] opacity-90 dark:opacity-40"
              />
            </picture>
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'linear-gradient(180deg, rgba(58, 22, 37, 0.72) 0%, rgba(116, 59, 80, 0.36) 52%, rgba(69, 25, 43, 0.92) 100%)',
              }}
            />

            {/* Subtle glowing outline heart centered in header twilight sky */}
            <svg
              aria-hidden="true"
              viewBox="0 0 64 58"
              className="pointer-events-none select-none absolute left-[55%] sm:left-[54%] top-2.5 w-14 h-12 -translate-x-1/2 text-[#FFD6DF]/75 drop-shadow-[0_0_12px_rgba(255,196,210,0.65)]"
              fill="none"
            >
              <path
                d="M32 51C32 51 8 36 8 19.5C8 11.8 14 6 21.2 6C26 6 29.8 8.6 32 12.2C34.2 8.6 38 6 42.8 6C50 6 56 11.8 56 19.5C56 36 32 51 32 51Z"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          {/* Header Top Row */}
          <div className="relative z-10 flex items-center justify-between gap-2">
            <Link href="/dashboard" className="flex items-center gap-2.5 min-w-0">
              <Logo size="md" showText={false} href="" />
              <div className="min-w-0">
                <div className="text-[22px] font-black tracking-wide text-white leading-none">
                  ZONO
                </div>
                <div className="text-[11px] font-medium text-[#F4E4E7]/90 leading-tight mt-0.5 truncate">
                  A Private World For Two ♡
                </div>
              </div>
            </Link>

            <div className="flex items-center gap-1 shrink-0">
              {/* Notification Bell Dropdown */}
              <div className="relative">
                <button
                  ref={notifTriggerRef}
                  data-dismiss-trigger="home-notif-menu"
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    setShowNotifPanel((p) => !p);
                  }}
                  className="relative p-2.5 rounded-full text-white/95 hover:bg-white/15 transition-colors"
                  aria-label="Notifications"
                  title="Notifications"
                >
                  <Bell className="w-5 h-5 stroke-[1.9]" />
                  {totalUnread > 0 && (
                    <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 flex items-center justify-center rounded-full bg-[#B76E79] text-white text-[9px] font-bold shadow">
                      {totalUnread > 9 ? '9+' : totalUnread}
                    </span>
                  )}
                </button>

                {showNotifPanel && (
                  <div
                    ref={notifRef}
                    className="fixed inset-x-3 top-14 sm:inset-x-auto sm:top-auto sm:absolute sm:right-0 sm:mt-1 sm:w-80 p-3 rounded-2xl bg-zono-surface border border-zono-border shadow-xl text-xs z-50 space-y-2.5 text-zono-ink"
                  >
                    <div className="font-bold text-zono-ink flex items-center justify-between px-1">
                      <span>Notifications ({totalUnread})</span>
                      <Link
                        href="/settings/notifications"
                        onClick={() => setShowNotifPanel(false)}
                        className="text-[11px] font-semibold text-zono-royalViolet hover:underline"
                      >
                        Settings
                      </Link>
                    </div>

                    {unreadConvs.length > 0 ? (
                      <div className="space-y-1 max-h-64 overflow-y-auto">
                        {unreadConvs.map((conv) => (
                          <Link
                            key={conv.id}
                            href={`/chat/${conv.id}`}
                            onClick={() => setShowNotifPanel(false)}
                            className="flex items-center justify-between gap-2.5 p-2 rounded-xl hover:bg-zono-cardHover transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <ProfileAvatar
                                ownerId={conv.other_user?.id}
                                avatarUrl={conv.other_user?.avatar_url}
                                name={conv.other_user?.display_name}
                                size="sm"
                                borderGradient={false}
                              />
                              <div className="min-w-0">
                                <div className="font-semibold text-zono-ink truncate">
                                  {conv.partner_nickname || conv.other_user?.display_name || 'Private Chat'}
                                </div>
                                <div className="text-[11px] text-zono-muted truncate">
                                  {settings.preview_notifications
                                    ? formatMessagePreview(conv.last_message?.content) || 'New message'
                                    : 'New private message'}
                                </div>
                              </div>
                            </div>
                            <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[var(--zono-primary-green)] text-[var(--zono-primary-green-ink)] text-[10px] font-bold flex items-center justify-center shrink-0">
                              {conv.unread_count}
                            </span>
                          </Link>
                        ))}
                      </div>
                    ) : (
                      <div className="p-3 rounded-xl bg-zono-card/60 text-center text-zono-muted">
                        All caught up — no unread messages.
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Three-Dot Overflow Menu */}
              <div className="relative">
                <button
                  ref={moreTriggerRef}
                  data-dismiss-trigger="home-more-menu"
                  type="button"
                  onClick={() => {
                    setShowNotifPanel(false);
                    setShowMoreMenu((p) => !p);
                  }}
                  className="p-2.5 rounded-full text-white/95 hover:bg-white/15 transition-colors"
                  aria-label="More options"
                  title="Menu"
                >
                  <MoreVertical className="w-5 h-5 stroke-[2]" />
                </button>

                {showMoreMenu && (
                  <div
                    ref={moreMenuRef}
                    className="absolute right-0 mt-1 w-60 max-w-[calc(100vw-2rem)] rounded-2xl bg-zono-surface border border-zono-border shadow-xl p-2 z-50 text-xs space-y-1.5 text-zono-ink"
                  >
                    <div className="px-2 py-1.5 border-b border-zono-border">
                      <div className="font-bold text-zono-ink truncate">{currentUser?.display_name}</div>
                      <div className="text-[11px] text-zono-muted truncate">{currentUser?.phone}</div>
                    </div>

                    <div className="px-1 space-y-1">
                      <div className="text-[11px] font-medium text-zono-muted flex items-center gap-1.5 px-1">
                        <Palette className="w-3.5 h-3.5 text-zono-royalViolet" />
                        <span>Theme</span>
                      </div>
                      <ThemeSelector compact={true} />
                    </div>

                    <div className="pt-1 border-t border-zono-border space-y-0.5">
                      <Link
                        href="/couple"
                        onClick={() => setShowMoreMenu(false)}
                        className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover"
                      >
                        <Heart className="w-4 h-4 text-zono-royalViolet" />
                        <span>Our Universe</span>
                      </Link>
                      <Link
                        href="/search"
                        onClick={() => setShowMoreMenu(false)}
                        className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover"
                      >
                        <Search className="w-4 h-4 text-zono-muted" />
                        <span>Find People</span>
                      </Link>
                      <Link
                        href="/profile"
                        onClick={() => setShowMoreMenu(false)}
                        className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover"
                      >
                        <User className="w-4 h-4 text-zono-muted" />
                        <span>Profile</span>
                      </Link>
                      <Link
                        href="/settings"
                        onClick={() => setShowMoreMenu(false)}
                        className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-zono-ink hover:bg-zono-cardHover"
                      >
                        <Settings className="w-4 h-4 text-zono-muted" />
                        <span>Settings</span>
                      </Link>
                      <InstallAppButton
                        variant="menu"
                        label="Download ZONO App"
                        onClickComplete={() => setShowMoreMenu(false)}
                      />
                    </div>

                    <div className="pt-1 border-t border-zono-border">
                      <button
                        type="button"
                        onClick={async () => {
                          setShowMoreMenu(false);
                          await logout();
                          router.push('/login');
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl font-semibold text-red-500 hover:bg-red-500/10"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>Log out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Rounded Frosted Search Pill inside Header */}
          <div className="relative z-10 mt-3.5 flex items-center rounded-full bg-[#2E1420]/70 dark:bg-[#141216]/85 backdrop-blur-md border border-white/15 px-3.5 h-10 shadow-inner">
            <Search className="w-4 h-4 text-[#EACFC2] shrink-0 mr-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search or find someone..."
              className="flex-1 min-w-0 bg-transparent text-sm text-white placeholder:text-[#EACFC2]/75 focus:outline-none"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="p-1 text-[#EACFC2] hover:text-white shrink-0"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              <Link
                href="/search"
                className="p-1 text-[#EACFC2]/85 hover:text-white shrink-0"
                aria-label="Find people"
                title="Find people"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </Link>
            )}
          </div>
        </header>

        {/* Rounded Main Body Sheet matching Reference — sits cleanly above header edge with zero clipping */}
        <div className="relative z-10 -mt-5 flex-1 flex flex-col w-full rounded-t-[28px] bg-gradient-to-b from-[#FDF7F2] via-[#FBF1EE] to-[#F4E4E7] dark:bg-none dark:bg-[#141216] pt-4 pb-6">
          {clearFeedback && (
            <div className="mx-4 mb-2.5 px-3.5 py-2 rounded-2xl bg-[#743B50] text-[#FDF7F2] text-xs font-medium text-center shadow-sm">
              {clearFeedback}
            </div>
          )}

          {selectionMode && (
            <div className="mx-4 mb-3 px-3.5 py-2 rounded-2xl bg-[#743B50] text-[#FDF7F2] flex items-center justify-between gap-2 shadow-md">
              <span className="text-xs font-semibold">
                {selectedConvIds.length} selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={selectedConvIds.length === 0}
                  onClick={() => setConfirmClearIds([...selectedConvIds])}
                  className="px-3 py-1.5 rounded-full bg-[#FDF7F2] text-[#743B50] text-xs font-bold flex items-center gap-1 disabled:opacity-45 active:scale-95 transition-transform"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Selected</span>
                </button>
                <button
                  type="button"
                  onClick={exitSelectionMode}
                  className="px-2.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-medium"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Rounded Filter Pills: All | Unread | Favourites (16px above, 14px below) */}
          <div className="w-full pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-3.5 flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setActiveFilter('all')}
              className={`px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-all flex items-center gap-1.5 shadow-sm ${
                activeFilter === 'all'
                  ? 'bg-[#743B50] text-[#FDF7F2] font-semibold'
                  : 'bg-[#FFFCF9] dark:bg-[#211D23] border border-[#EACFC2] dark:border-[#383039] text-[#30242B] dark:text-[#F5EDEF] hover:bg-[#F4E4E7] dark:hover:bg-[#2B252D] font-medium'
              }`}
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>All</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveFilter('unread')}
              className={`px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-all flex items-center gap-1.5 shadow-sm ${
                activeFilter === 'unread'
                  ? 'bg-[#743B50] text-[#FDF7F2] font-semibold'
                  : 'bg-[#FFFCF9] dark:bg-[#211D23] border border-[#EACFC2] dark:border-[#383039] text-[#30242B] dark:text-[#F5EDEF] hover:bg-[#F4E4E7] dark:hover:bg-[#2B252D] font-medium'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  activeFilter === 'unread' ? 'bg-[#FDF7F2]' : 'bg-[#B76E79]'
                }`}
              />
              <span>Unread</span>
              {totalUnread > 0 && <span className="font-bold">{totalUnread}</span>}
            </button>

            <button
              type="button"
              onClick={() => setActiveFilter('favourites')}
              className={`px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-all flex items-center gap-1.5 shadow-sm ${
                activeFilter === 'favourites'
                  ? 'bg-[#743B50] text-[#FDF7F2] font-semibold'
                  : 'bg-[#FFFCF9] dark:bg-[#211D23] border border-[#EACFC2] dark:border-[#383039] text-[#30242B] dark:text-[#F5EDEF] hover:bg-[#F4E4E7] dark:hover:bg-[#2B252D] font-medium'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${activeFilter === 'favourites' ? 'fill-current' : 'text-[#743B50] dark:text-[#D9A1AC]'}`} />
              <span>Favourites</span>
            </button>
          </div>

          {/* Rounded Blush-Pink & Champagne Conversation Cards */}
          <div className="flex-1 flex flex-col w-full pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] space-y-2.5">
            <InstallBanner />
            {(qTerm || qHandle) && filteredConversations.length > 0 && (
              <div className="px-1 pt-1 text-[11px] font-bold uppercase tracking-wider text-zono-muted">
                Chats
              </div>
            )}

            {filteredConversations.length > 0 ? (
              filteredConversations.map((conv) => {
                const other = conv.other_user;
                const name = conv.partner_nickname || other?.display_name || 'Private Chat';
                const lastMsg = conv.last_message;
                const isMine = lastMsg?.sender_id === currentUser?.id;
                const unread = conv.unread_count || 0;
                const time = formatListTimestamp(conv.last_message_at || lastMsg?.created_at);
                const online = isUserOnline(
                  other?.id,
                  other?.show_online_status,
                  other?.is_online,
                  other?.last_seen_at
                );
                const isSpecialHeart = Boolean(
                  conv.is_favorite || (linkedPartnerId && other?.id === linkedPartnerId)
                );

                const callLog = parseCallLogMessage(lastMsg?.content);
                const att = lastMsg?.attachments?.[0];
                const cleanPreview = formatMessagePreview(lastMsg?.content);

                const isSelected = selectionMode && selectedConvIds.includes(conv.id);

                return (
                  <Link
                    key={conv.id}
                    href={`/chat/${conv.id}`}
                    prefetch={true}
                    onMouseEnter={() => prefetchChat(conv.id, conv.is_chat_locked)}
                    onTouchStart={() => prefetchChat(conv.id, conv.is_chat_locked)}
                    onPointerDown={(e) => {
                      if (selectionMode || e.button === 2) return;
                      cancelLongPress();
                      suppressNextClickRef.current = false;
                      pointerStartRef.current = { x: e.clientX, y: e.clientY };
                      longPressTimerRef.current = setTimeout(() => {
                        suppressNextClickRef.current = true;
                        setContextMenuConv({ id: conv.id, name });
                        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                          try {
                            navigator.vibrate(14);
                          } catch {}
                        }
                      }, 420);
                    }}
                    onPointerMove={(e) => {
                      if (!pointerStartRef.current || !longPressTimerRef.current) return;
                      const dx = Math.abs(e.clientX - pointerStartRef.current.x);
                      const dy = Math.abs(e.clientY - pointerStartRef.current.y);
                      if (dx > 8 || dy > 8) cancelLongPress();
                    }}
                    onPointerUp={() => cancelLongPress()}
                    onPointerCancel={() => cancelLongPress()}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      cancelLongPress();
                      if (!selectionMode) {
                        setContextMenuConv({ id: conv.id, name });
                      }
                    }}
                    onClick={(e) => {
                      if (suppressNextClickRef.current) {
                        e.preventDefault();
                        suppressNextClickRef.current = false;
                        return;
                      }
                      if (selectionMode) {
                        e.preventDefault();
                        toggleSelectConversation(conv.id);
                      }
                    }}
                    style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 74px' }}
                    className={`w-full rounded-[20px] px-3.5 py-2.5 flex items-center gap-3 select-none transition-all active:scale-[0.985] ${
                      isSelected
                        ? 'bg-[#F4E4E7] dark:bg-[#2F2129] border-2 border-[#743B50] dark:border-[#D9A1AC] shadow-[0_4px_14px_rgba(116,59,80,0.16)]'
                        : 'bg-gradient-to-r from-[#FFFAF7] to-[#F4E4E7]/90 dark:bg-none dark:bg-[#211D23] border border-[#EACFC2]/90 dark:border-[#383039] shadow-[0_2px_10px_rgba(116,59,80,0.06)] hover:shadow-[0_4px_14px_rgba(116,59,80,0.11)] dark:hover:bg-[#2B252D]'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <ProfileAvatar
                        ownerId={other?.id}
                        avatarUrl={other?.avatar_url}
                        name={name}
                        size="lg"
                        isOnline={online}
                        showOnlineBadge={true}
                        borderGradient={false}
                      />
                      {isSpecialHeart && (
                        <span
                          aria-hidden="true"
                          className="absolute -bottom-0.5 -left-0.5 w-4 h-4 rounded-full bg-[#FDF7F2] dark:bg-[#2B252D] border border-[#EACFC2] dark:border-[#383039] flex items-center justify-center shadow-sm"
                        >
                          <Heart className="w-2.5 h-2.5 text-[#B76E79] fill-[#B76E79]" />
                        </span>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[15px] text-zono-ink truncate flex items-center gap-1.5 min-w-0">
                          <span className="truncate">
                            <HighlightText text={name} query={searchQuery} />
                          </span>
                          {isSpecialHeart && (
                            <Heart className="w-3.5 h-3.5 text-[#B76E79] shrink-0" />
                          )}
                          {conv.is_chat_locked && (
                            <Lock className="w-3 h-3 text-zono-royalViolet shrink-0" />
                          )}
                        </span>
                        <span
                          className={`text-xs shrink-0 ${
                            unread > 0 ? 'text-[#743B50] dark:text-[#D9A1AC] font-semibold' : 'text-zono-muted'
                          }`}
                        >
                          {time}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <div className="flex items-center gap-1 min-w-0 flex-1 text-[13px] text-zono-muted">
                          {isMine && lastMsg && !callLog && (
                            <span className="shrink-0 flex items-center">
                              {lastMsg.status === 'sending' ? (
                                <Clock className="w-3.5 h-3.5 text-zono-muted" />
                              ) : lastMsg.status === 'read' ? (
                                <CheckCheck className="w-4 h-4 text-[color:var(--zono-read-blue)]" />
                              ) : lastMsg.status === 'delivered' ? (
                                <CheckCheck className="w-4 h-4 text-zono-muted" />
                              ) : (
                                <Check className="w-3.5 h-3.5 text-zono-muted" />
                              )}
                            </span>
                          )}

                          {callLog ? (
                            <span className="flex items-center gap-1.5 truncate">
                              {callLog.callType === 'video' ? (
                                <Video className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <Phone className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span className="truncate">{cleanPreview}</span>
                            </span>
                          ) : att ? (
                            <span className="flex items-center gap-1 truncate">
                              {att.file_type === 'image' ? (
                                <Camera className="w-3.5 h-3.5 shrink-0" />
                              ) : att.file_type === 'video' ? (
                                <Video className="w-3.5 h-3.5 shrink-0" />
                              ) : att.file_type === 'audio' ? (
                                <Mic className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <FileText className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span className="truncate">
                                {cleanPreview && cleanPreview !== 'Message'
                                  ? <HighlightText text={cleanPreview} query={searchQuery} />
                                  : att.file_type === 'image'
                                  ? 'Photo'
                                  : att.file_type === 'video'
                                  ? 'Video'
                                  : att.file_type === 'audio'
                                  ? 'Voice message'
                                  : att.file_name || 'Document'}
                              </span>
                            </span>
                          ) : (
                            <span className="truncate">
                              {cleanPreview ? (
                                <HighlightText text={cleanPreview} query={searchQuery} />
                              ) : (
                                'Tap to message'
                              )}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {conv.is_muted && <BellOff className="w-3.5 h-3.5 text-zono-muted" />}
                          {unread > 0 && (
                            <span className="min-w-[20px] h-5 px-1.5 flex items-center justify-center rounded-full bg-[#743B50] text-[#FDF7F2] text-[11px] font-bold">
                              {unread}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </Link>
                );
              })
            ) : !qTerm && !qHandle ? (
              <div className="py-16 px-6 text-center space-y-3">
                <MessageCircle className="w-10 h-10 text-zono-muted mx-auto opacity-55" />
                <div className="text-sm font-semibold text-zono-ink">
                  {activeFilter === 'unread'
                    ? 'No unread messages'
                    : activeFilter === 'favourites'
                    ? 'No favourite chats yet'
                    : 'No chats yet'}
                </div>
                <p className="text-xs text-zono-muted max-w-xs mx-auto">
                  {activeFilter === 'favourites'
                    ? 'Mark any conversation as a favourite from its chat menu.'
                    : 'Use the search bar above or tap New Chat below to start messaging.'}
                </p>
                {activeFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setActiveFilter('all')}
                    className="px-4 py-1.5 rounded-full bg-[var(--zono-active-nav-bg)] text-zono-royalViolet text-xs font-semibold"
                  >
                    Show all chats
                  </button>
                )}
              </div>
            ) : null}

            {/* People Section (Registered Users via Fast Ranked Search) */}
            {(qTerm || qHandle) && (searchingUsers || extraUsers.length > 0) && (
              <div className="pt-2 space-y-2">
                <div className="px-1 py-1 text-[11px] font-bold uppercase tracking-wider text-zono-muted">
                  {searchingUsers && extraUsers.length === 0 ? 'Searching people...' : 'People'}
                </div>
                {extraUsers.map((person) => {
                  const online = isUserOnline(
                    person.id,
                    person.show_online_status,
                    person.is_online,
                    person.last_seen_at
                  );
                  return (
                    <button
                      key={person.id}
                      type="button"
                      disabled={startingUserId === person.id}
                      onClick={() => handleOpenUserChat(person)}
                      className="w-full text-left rounded-[20px] px-3.5 py-2.5 flex items-center gap-3 bg-[#FFFAF7] dark:bg-[#211D23] border border-[#EACFC2]/85 dark:border-[#383039] hover:bg-[#F4E4E7]/65 dark:hover:bg-[#2B252D] active:scale-[0.985] transition-all disabled:opacity-60"
                    >
                      <ProfileAvatar
                        ownerId={person?.id}
                        avatarUrl={person.avatar_url}
                        name={person.display_name}
                        size="lg"
                        isOnline={online}
                        showOnlineBadge={true}
                        borderGradient={false}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-[15px] text-zono-ink truncate">
                          <HighlightText text={person.display_name} query={searchQuery} />
                        </div>
                        {person.bio ? (
                          <div className="text-xs text-zono-muted truncate">{person.bio}</div>
                        ) : null}
                      </div>
                      <span className="text-xs font-semibold text-zono-royalViolet shrink-0">
                        {startingUserId === person.id ? 'Opening...' : 'Message'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Messages Section (Authorized Conversation Message Hits) */}
            {(qTerm || qHandle) && messageResults.length > 0 && (
              <div className="pt-2 space-y-2">
                <div className="px-1 py-1 text-[11px] font-bold uppercase tracking-wider text-zono-muted">
                  Messages
                </div>
                {messageResults.map((msg) => {
                  const conv = convMap.get(msg.conversation_id);
                  const chatName =
                    conv?.partner_nickname || conv?.other_user?.display_name || 'Private Chat';
                  return (
                    <Link
                      key={msg.id}
                      href={`/chat/${msg.conversation_id}?focusMsg=${encodeURIComponent(msg.id)}`}
                      className="w-full rounded-[20px] px-3.5 py-2.5 flex items-start gap-3 bg-[#FFFAF7] dark:bg-[#211D23] border border-[#EACFC2]/85 dark:border-[#383039] hover:bg-[#F4E4E7]/65 dark:hover:bg-[#2B252D] active:scale-[0.985] transition-all"
                    >
                      <div className="w-11 h-11 rounded-full bg-[var(--zono-active-nav-bg)] text-zono-royalViolet flex items-center justify-center shrink-0">
                        <MessageCircle className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-zono-ink truncate">{chatName}</span>
                          <span className="text-[11px] text-zono-muted shrink-0">
                            {formatListTimestamp(msg.created_at)}
                          </span>
                        </div>
                        <p className="text-xs text-zono-muted line-clamp-1 mt-0.5">
                          <HighlightText text={msg.content} query={searchQuery} />
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}

            {/* No Results State During Search */}
            {(qTerm || qHandle) &&
              !searchingUsers &&
              filteredConversations.length === 0 &&
              extraUsers.length === 0 &&
              messageResults.length === 0 && (
                <div className="py-14 px-6 text-center space-y-2">
                  <Search className="w-9 h-9 text-zono-muted mx-auto opacity-50" />
                  <div className="text-sm font-semibold text-zono-ink">No results found</div>
                  <p className="text-xs text-zono-muted max-w-xs mx-auto">
                    No chats, people, or messages matched &ldquo;{searchQuery.trim()}&rdquo;.
                  </p>
                </div>
              )}
          </div>
        </div>

        {/* Premium Floating Rosewood New Chat Button Above Bottom Nav */}
        <Link
          href="/search"
          aria-label="New chat"
          title="Start new chat"
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-6 right-4 z-20 w-[52px] h-[52px] rounded-2xl bg-[#743B50] hover:bg-[#5E2E40] text-[#FDF7F2] shadow-lg border border-white/15 flex items-center justify-center transition-transform active:scale-95"
        >
          <SquarePlus className="w-6 h-6 stroke-[1.9]" />
        </Link>

        {/* Single Conversation Long-Press Context Menu */}
        {contextMenuConv && (
          <div
            className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-4"
            onClick={() => setContextMenuConv(null)}
          >
            <div
              className="w-full max-w-sm rounded-3xl bg-[#FFFCF9] dark:bg-[#211D23] border border-[#EACFC2] dark:border-[#383039] p-4 shadow-2xl space-y-2"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-2 pb-2 border-b border-[#EACFC2]/70 dark:border-[#383039]">
                <p className="text-xs font-medium text-zono-muted uppercase tracking-wider">Conversation Options</p>
                <p className="text-base font-semibold text-zono-ink truncate mt-0.5">{contextMenuConv.name}</p>
              </div>

              <button
                type="button"
                onClick={() => {
                  const id = contextMenuConv.id;
                  setContextMenuConv(null);
                  setConfirmClearIds([id]);
                }}
                className="w-full px-3.5 py-3 rounded-2xl flex items-center gap-3 text-sm font-semibold text-[#C93B52] hover:bg-[#F4E4E7] dark:hover:bg-[#2B252D] transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                <span>Clear Conversation</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const id = contextMenuConv.id;
                  setContextMenuConv(null);
                  setSelectionMode(true);
                  setSelectedConvIds([id]);
                }}
                className="w-full px-3.5 py-3 rounded-2xl flex items-center gap-3 text-sm font-semibold text-zono-ink hover:bg-[#F4E4E7] dark:hover:bg-[#2B252D] transition-colors"
              >
                <Check className="w-4 h-4 text-[#743B50] dark:text-[#D9A1AC]" />
                <span>Select Multiple</span>
              </button>

              <button
                type="button"
                onClick={() => setContextMenuConv(null)}
                className="w-full px-3.5 py-2.5 rounded-2xl text-sm font-medium text-zono-muted hover:bg-[#F4E4E7] dark:hover:bg-[#2B252D] transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Clear Conversation Confirmation Dialog */}
        <ConfirmDialog
          isOpen={confirmClearIds.length > 0}
          onClose={() => !clearingChats && setConfirmClearIds([])}
          title={
            confirmClearIds.length > 1
              ? `Clear ${confirmClearIds.length} conversations?`
              : 'Clear this conversation?'
          }
          description="This will clear the chat history from your account without affecting the other person's chat history."
          actions={[
            {
              label: 'Cancel',
              variant: 'secondary',
              onClick: () => {
                if (!clearingChats) setConfirmClearIds([]);
              },
            },
            {
              label: clearingChats ? 'Clearing...' : 'Clear Conversation',
              variant: 'danger',
              onClick: executeClearConversations,
            },
          ]}
        />
      </div>
    </DashboardLayout>
  );
}
