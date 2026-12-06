'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bell,
  BellOff,
  Camera,
  Check,
  CheckCheck,
  Clock,
  FileText,
  Heart,
  LogOut,
  MessageCircle,
  MessageSquarePlus,
  Mic,
  MoreVertical,
  Palette,
  Phone,
  Search,
  Settings,
  Star,
  User,
  Video,
  X,
  Lock,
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
import { formatMessagePreview, parseCallLogMessage } from '@/lib/call-config';
import { normalizeSearchInput } from '@/lib/presence-utils';
import { Profile } from '@/types/database';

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
  const { currentUser, settings, logout, blockedUserIds } = useAuth();
  const { isUserOnline } = usePresence();
  const { data: conversations = [] } = useConversations(currentUser?.id);

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterTab>('all');
  const [startingUserId, setStartingUserId] = useState<string | null>(null);

  const [showNotifPanel, setShowNotifPanel] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);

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
      <div className="min-h-full w-full max-w-4xl mx-auto bg-zono-midnight text-zono-ink flex flex-col">
        {/* Compact WhatsApp-Style Header */}
        <header className="sticky top-0 z-20 bg-[var(--zono-header-bg)] px-4 h-14 flex items-center justify-between gap-2 safe-top">
          <div className="flex items-center gap-2 min-w-0">
            <Logo size="sm" href="/dashboard" />
          </div>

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
                className="relative p-2.5 rounded-full text-zono-ink hover:bg-zono-cardHover transition-colors"
                aria-label="Notifications"
                title="Notifications"
              >
                <Bell className="w-5 h-5 stroke-[1.9]" />
                {totalUnread > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 flex items-center justify-center rounded-full bg-[var(--zono-primary-green)] text-[var(--zono-primary-green-ink)] text-[9px] font-bold">
                    {totalUnread > 9 ? '9+' : totalUnread}
                  </span>
                )}
              </button>

              {showNotifPanel && (
                <div
                  ref={notifRef}
                  className="fixed inset-x-3 top-14 sm:inset-x-auto sm:top-auto sm:absolute sm:right-0 sm:mt-1 sm:w-80 p-3 rounded-2xl bg-zono-surface border border-zono-border shadow-xl text-xs z-50 space-y-2.5"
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
                className="p-2.5 rounded-full text-zono-ink hover:bg-zono-cardHover transition-colors"
                aria-label="More options"
                title="Menu"
              >
                <MoreVertical className="w-5 h-5 stroke-[2]" />
              </button>

              {showMoreMenu && (
                <div
                  ref={moreMenuRef}
                  className="absolute right-0 mt-1 w-60 max-w-[calc(100vw-2rem)] rounded-2xl bg-zono-surface border border-zono-border shadow-xl p-2 z-50 text-xs space-y-1.5"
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
        </header>

        {/* Rounded Full-Width Search Pill */}
        <div className="px-3.5 pt-1 pb-2.5 bg-[var(--zono-header-bg)]">
          <div className="relative flex items-center rounded-full bg-zono-card px-3.5 h-10">
            <Search className="w-4 h-4 text-zono-muted shrink-0 mr-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search or find someone"
              className="flex-1 min-w-0 bg-transparent text-sm text-zono-ink placeholder:text-zono-muted focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="p-1 text-zono-muted hover:text-zono-ink shrink-0"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* WhatsApp Filter Pills: All | Unread | Favourites */}
        <div className="px-3.5 pb-2.5 bg-[var(--zono-header-bg)] flex items-center gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveFilter('all')}
            className={`px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-colors ${
              activeFilter === 'all'
                ? 'bg-[var(--zono-active-nav-bg)] text-zono-royalViolet font-semibold'
                : 'border border-zono-border text-zono-muted hover:text-zono-ink font-medium'
            }`}
          >
            All
          </button>

          <button
            type="button"
            onClick={() => setActiveFilter('unread')}
            className={`px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-colors flex items-center gap-1 ${
              activeFilter === 'unread'
                ? 'bg-[var(--zono-active-nav-bg)] text-zono-royalViolet font-semibold'
                : 'border border-zono-border text-zono-muted hover:text-zono-ink font-medium'
            }`}
          >
            <span>Unread</span>
            {totalUnread > 0 && <span className="font-bold">{totalUnread}</span>}
          </button>

          <button
            type="button"
            onClick={() => setActiveFilter('favourites')}
            className={`px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-colors ${
              activeFilter === 'favourites'
                ? 'bg-[var(--zono-active-nav-bg)] text-zono-royalViolet font-semibold'
                : 'border border-zono-border text-zono-muted hover:text-zono-ink font-medium'
            }`}
          >
            Favourites
          </button>
        </div>

        {/* Subtle Dismissible PWA Install Banner if installable */}
        <div className="px-3.5">
          <InstallBanner />
        </div>

        {/* Full-Width Flat Chat List + People + Messages Search */}
        <div className="flex-1 flex flex-col">
          {(qTerm || qHandle) && filteredConversations.length > 0 && (
            <div className="px-4 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-zono-muted">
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

              const callLog = parseCallLogMessage(lastMsg?.content);
              const att = lastMsg?.attachments?.[0];
              const cleanPreview = formatMessagePreview(lastMsg?.content);

              return (
                <Link
                  key={conv.id}
                  href={`/chat/${conv.id}`}
                  className="w-full px-4 py-3 flex items-center gap-3.5 hover:bg-zono-card/55 active:bg-zono-card transition-colors"
                >
                  <ProfileAvatar
                    avatarUrl={other?.avatar_url}
                    name={name}
                    size="lg"
                    isOnline={online}
                    showOnlineBadge={true}
                    borderGradient={false}
                  />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[15px] text-zono-ink truncate flex items-center gap-1.5 min-w-0">
                        <span className="truncate">
                          <HighlightText text={name} query={searchQuery} />
                        </span>
                        {conv.is_chat_locked && (
                          <Lock className="w-3 h-3 text-zono-royalViolet shrink-0" />
                        )}
                        {conv.is_favorite && (
                          <Star className="w-3 h-3 fill-amber-400 text-amber-400 shrink-0" />
                        )}
                      </span>
                      <span
                        className={`text-xs shrink-0 ${
                          unread > 0 ? 'text-zono-royalViolet font-semibold' : 'text-zono-muted'
                        }`}
                      >
                        {time}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <div className="flex items-center gap-1 min-w-0 flex-1 text-[13.5px] text-zono-muted">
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
                          <span className="min-w-[20px] h-5 px-1.5 flex items-center justify-center rounded-full bg-[var(--zono-primary-green)] text-[var(--zono-primary-green-ink)] text-[11px] font-bold">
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
            <div className="pt-2">
              <div className="px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-zono-muted">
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
                    className="w-full text-left px-4 py-3 flex items-center gap-3.5 hover:bg-zono-card/55 active:bg-zono-card transition-colors disabled:opacity-60"
                  >
                    <ProfileAvatar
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
            <div className="pt-2">
              <div className="px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-zono-muted">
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
                    className="w-full px-4 py-3 flex items-start gap-3.5 hover:bg-zono-card/55 active:bg-zono-card transition-colors"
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

        {/* Premium Floating Green New Chat Button Above Bottom Nav */}
        <Link
          href="/search"
          aria-label="New chat"
          title="Start new chat"
          className="fixed bottom-[calc(4.9rem+env(safe-area-inset-bottom))] lg:bottom-6 right-4 z-20 w-14 h-14 rounded-2xl bg-[var(--zono-primary-green)] hover:bg-[var(--zono-primary-green-hover)] text-[var(--zono-primary-green-ink)] shadow-lg flex items-center justify-center transition-transform active:scale-95"
        >
          <MessageSquarePlus className="w-6 h-6 stroke-[2.2]" />
        </Link>
      </div>
    </DashboardLayout>
  );
}
