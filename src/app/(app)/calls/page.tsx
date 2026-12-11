'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Check,
  Clock,
  Heart,
  Info,
  MessageCircle,
  Phone,
  PhoneMissed,
  Search,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';
import { useAuth } from '@/lib/auth-context';
import { useCall } from '@/lib/call-context';
import { authFetch } from '@/lib/api-fetch';
import { formatCallDuration } from '@/lib/call-config';

const ConfirmDialog = dynamic(
  () => import('@/components/ui/ConfirmDialog').then((m) => m.ConfirmDialog),
  { ssr: false }
);

type CallFilter = 'all' | 'audio' | 'video' | 'missed';

export interface CallHistoryItem {
  id: string;
  callId: string;
  conversationId: string;
  callType: 'voice' | 'video';
  outcome: string;
  direction: 'outgoing' | 'incoming';
  isMissed: boolean;
  durationSeconds: number;
  createdAt: string;
  isFavorite: boolean;
  isBlocked: boolean;
  partner: {
    id: string;
    username?: string | null;
    display_name: string;
    avatar_url?: string | null;
    is_online?: boolean;
    show_online_status?: boolean;
    last_seen_at?: string | null;
  };
}

function formatCallDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';

  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startToday - startTarget) / 86_400_000);

  const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (diffDays === 0) return `Today, ${timeStr}`;
  if (diffDays === 1) return `Yesterday, ${timeStr}`;
  const dateStr = d.toLocaleDateString([], { day: '2-digit', month: 'short' });
  return `${dateStr}, ${timeStr}`;
}

function formatCallStatusLabel(item: CallHistoryItem): string {
  if (item.isMissed) {
    if (item.outcome === 'rejected') return 'Declined';
    if (item.outcome === 'busy') return 'Busy';
    return 'Missed';
  }
  if (item.outcome === 'cancelled') return 'Cancelled';
  return item.direction === 'outgoing' ? 'Outgoing' : 'Incoming';
}

export default function CallsPage() {
  const router = useRouter();
  const { currentUser } = useAuth();
  const { startCall, callStatus } = useCall();

  const [calls, setCalls] = useState<CallHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [filter, setFilter] = useState<CallFilter>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Action menus & multi-select deletion
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [contextCall, setContextCall] = useState<CallHistoryItem | null>(null);
  const [detailCall, setDetailCall] = useState<CallHistoryItem | null>(null);
  const [confirmClearAllOpen, setConfirmClearAllOpen] = useState(false);
  const [confirmDeleteSelectedOpen, setConfirmDeleteSelectedOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressTapRef = useRef(false);

  const cancelLongPress = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pointerStartRef.current = null;
  }, []);

  useEffect(() => () => cancelLongPress(), [cancelLongPress]);

  // Seed instant local cache then refresh from backend
  useEffect(() => {
    if (!currentUser?.id) return;
    try {
      const cached = window.localStorage.getItem(`zono:calls_v1:${currentUser.id}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          setCalls(parsed);
          setLoading(false);
        }
      }
    } catch {}
  }, [currentUser?.id]);

  const fetchCalls = useCallback(async () => {
    if (!currentUser?.id) return;
    try {
      const res = await authFetch('/api/calls/history?limit=120');
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(err.error || 'Could not load calls');
        return;
      }
      const data = await res.json();
      const rows: CallHistoryItem[] = Array.isArray(data.calls) ? data.calls : [];
      setCalls(rows);
      setErrorMsg(null);
      try {
        window.localStorage.setItem(`zono:calls_v1:${currentUser.id}`, JSON.stringify(rows.slice(0, 60)));
      } catch {}
    } catch {
      setErrorMsg('Network error loading calls');
    } finally {
      setLoading(false);
    }
  }, [currentUser?.id]);

  useEffect(() => {
    fetchCalls();
  }, [fetchCalls]);

  const filteredCalls = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return calls.filter((item) => {
      if (filter === 'audio' && item.callType !== 'voice') return false;
      if (filter === 'video' && item.callType !== 'video') return false;
      if (filter === 'missed' && !item.isMissed) return false;
      if (q) {
        const nameMatch = (item.partner?.display_name || '').toLowerCase().includes(q);
        const handleMatch = (item.partner?.username || '').toLowerCase().includes(q);
        if (!nameMatch && !handleMatch) return false;
      }
      return true;
    });
  }, [calls, filter, searchQuery]);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  const handleDeleteSelected = useCallback(
    async (idsToDelete: string[]) => {
      if (idsToDelete.length === 0 || deleting) return;
      setDeleting(true);
      try {
        const res = await authFetch('/api/calls/history', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'selected', callIds: idsToDelete }),
        });
        if (res.ok) {
          const removeSet = new Set(idsToDelete);
          setCalls((prev) => {
            const next = prev.filter((c) => !removeSet.has(c.id));
            if (currentUser?.id) {
              try {
                window.localStorage.setItem(`zono:calls_v1:${currentUser.id}`, JSON.stringify(next.slice(0, 60)));
              } catch {}
            }
            return next;
          });
          setSelectedIds([]);
          setSelectionMode(false);
          setConfirmDeleteSelectedOpen(false);
          setContextCall(null);
        }
      } finally {
        setDeleting(false);
      }
    },
    [currentUser?.id, deleting]
  );

  const handleClearAllCalls = useCallback(async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      const res = await authFetch('/api/calls/history', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'clear_all' }),
      });
      if (res.ok) {
        setCalls([]);
        setSelectedIds([]);
        setSelectionMode(false);
        setConfirmClearAllOpen(false);
        if (currentUser?.id) {
          try {
            window.localStorage.setItem(`zono:calls_v1:${currentUser.id}`, '[]');
          } catch {}
        }
      }
    } finally {
      setDeleting(false);
    }
  }, [currentUser?.id, deleting]);

  const handleCallback = useCallback(
    async (item: CallHistoryItem, overrideType?: 'voice' | 'video') => {
      if (item.isBlocked || callStatus !== 'idle') return;
      await startCall({
        conversationId: item.conversationId,
        partner: item.partner as any,
        partnerDisplayName: item.partner.display_name,
        callType: overrideType || item.callType,
      });
    },
    [callStatus, startCall]
  );

  const filterChips: { id: CallFilter; label: string; icon?: React.ReactNode }[] = [
    { id: 'all', label: 'All' },
    { id: 'audio', label: 'Audio', icon: <Phone className="w-3.5 h-3.5" /> },
    { id: 'video', label: 'Video', icon: <Video className="w-3.5 h-3.5" /> },
    { id: 'missed', label: 'Missed', icon: <PhoneMissed className="w-3.5 h-3.5 text-[#EF4444]" /> },
  ];

  return (
    <DashboardLayout>
      <div className="relative flex-1 min-h-full w-full overflow-x-hidden flex flex-col bg-gradient-to-b from-[#FDF7F2] via-[#FBF1EE] to-[#F4E4E7] dark:bg-none dark:bg-[#190D16]">
        {/* Atmospheric Dusk Sunset Backdrop at the lower half (melts seamlessly via CSS mask) */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 bottom-0 h-[55vh] z-0 opacity-25 dark:opacity-60 bg-cover bg-bottom transition-opacity"
          style={{
            backgroundImage: "url('/images/chat-sunset-couple-1080.webp')",
            maskImage: 'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.75) 55%, black 100%)',
            WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.75) 55%, black 100%)',
          }}
        />

        {/* Sticky Premium Header */}
        <header className="relative z-10 w-full pt-[max(1rem,env(safe-area-inset-top))] pb-3 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => router.push('/dashboard')}
                aria-label="Back to Home"
                className="w-9 h-9 rounded-full flex items-center justify-center text-zono-ink dark:text-[#FDF7F2] hover:bg-[#743B50]/10 dark:hover:bg-white/10 transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2 min-w-0">
                <Phone className="w-4 h-4 text-[#743B50] dark:text-[#E598A5] shrink-0" />
                <h1 className="text-xl font-serif font-semibold tracking-tight text-zono-ink dark:text-[#FDF7F2] truncate">
                  Calls
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSearchOpen((prev) => {
                    if (prev) setSearchQuery('');
                    return !prev;
                  });
                }}
                aria-label="Search call history"
                className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                  searchOpen
                    ? 'bg-[#743B50] text-[#FDF7F2]'
                    : 'text-zono-ink dark:text-[#FDF7F2]/90 hover:bg-[#743B50]/10 dark:hover:bg-white/10'
                }`}
              >
                {searchOpen ? <X className="w-4 h-4" /> : <Search className="w-5 h-5" />}
              </button>

              {calls.length > 0 && (
                <button
                  type="button"
                  onClick={() => setConfirmClearAllOpen(true)}
                  aria-label="Clear Call History"
                  title="Clear Call History"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-zono-ink dark:text-[#FDF7F2]/90 hover:bg-[#C93B52]/15 hover:text-[#EF4444] transition-colors"
                >
                  <Trash2 className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>

          {searchOpen && (
            <div className="mt-3">
              <div className="relative flex items-center rounded-full bg-[#FFFCF9] dark:bg-[#271824]/90 border border-[#EACFC2] dark:border-[#4A3343] px-3.5 py-2 shadow-sm">
                <Search className="w-4 h-4 text-zono-muted shrink-0 mr-2" />
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search call contact..."
                  className="w-full bg-transparent text-sm text-zono-ink dark:text-[#FDF7F2] placeholder:text-zono-muted focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="p-0.5 text-zono-muted hover:text-zono-ink"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Filter Pills: All | Audio | Video | Missed */}
          <div className="mt-3.5 flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {filterChips.map((chip) => {
              const active = filter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setFilter(chip.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-all flex items-center gap-1.5 shadow-sm shrink-0 ${
                    active
                      ? 'bg-[#743B50] text-[#FDF7F2] font-semibold'
                      : 'bg-[#FFFCF9] dark:bg-[#261823]/85 border border-[#EACFC2] dark:border-[#4B3444] text-zono-ink dark:text-[#F5EDEF] font-medium hover:bg-[#F4E4E7] dark:hover:bg-[#32202E]'
                  }`}
                >
                  {chip.icon}
                  <span>{chip.label}</span>
                </button>
              );
            })}
          </div>
        </header>

        {/* Multi-Selection Action Bar */}
        {selectionMode && (
          <div className="relative z-10 mx-4 mb-2.5 px-3.5 py-2 rounded-2xl bg-[#743B50] text-[#FDF7F2] flex items-center justify-between gap-2 shadow-md">
            <span className="text-xs font-semibold">{selectedIds.length} selected</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={selectedIds.length === 0 || deleting}
                onClick={() => setConfirmDeleteSelectedOpen(true)}
                className="px-3 py-1.5 rounded-full bg-[#FDF7F2] text-[#743B50] text-xs font-bold flex items-center gap-1 disabled:opacity-45"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectionMode(false);
                  setSelectedIds([]);
                }}
                className="px-2.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-medium"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Call History Cards */}
        <main className="relative z-10 flex-1 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-24 pt-1 space-y-2.5">
          <div className="flex items-center justify-between px-1 pb-0.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zono-muted dark:text-[#D9B6C1]">
              Recent Calls
            </h2>
            {!loading && filteredCalls.length > 0 && (
              <span className="text-[11px] text-zono-muted dark:text-[#D9B6C1]/80">
                {filteredCalls.length} {filteredCalls.length === 1 ? 'record' : 'records'}
              </span>
            )}
          </div>

          {errorMsg && (
            <div className="rounded-2xl bg-[#C93B52]/15 border border-[#C93B52]/30 px-4 py-3 text-xs text-[#C93B52] dark:text-[#FCA5A5]">
              {errorMsg}
            </div>
          )}

          {loading ? (
            <div className="space-y-2.5">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="h-[68px] rounded-[20px] bg-[#FFFAF7]/75 dark:bg-[#261823]/65 border border-[#EACFC2]/70 dark:border-[#4A3343]/50 animate-pulse"
                />
              ))}
            </div>
          ) : filteredCalls.length > 0 ? (
            <div className="space-y-2.5">
              {filteredCalls.map((item) => {
                const isSelected = selectionMode && selectedIds.includes(item.id);
                const statusLabel = formatCallStatusLabel(item);
                const formattedDuration =
                  item.durationSeconds > 0 ? formatCallDuration(item.durationSeconds) : '';

                return (
                  <div
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    onPointerDown={(e) => {
                      if (selectionMode || e.button === 2) return;
                      cancelLongPress();
                      suppressTapRef.current = false;
                      pointerStartRef.current = { x: e.clientX, y: e.clientY };
                      longPressTimerRef.current = setTimeout(() => {
                        suppressTapRef.current = true;
                        setContextCall(item);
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
                      if (!selectionMode) setContextCall(item);
                    }}
                    onClick={() => {
                      if (suppressTapRef.current) {
                        suppressTapRef.current = false;
                        return;
                      }
                      if (selectionMode) {
                        toggleSelect(item.id);
                        return;
                      }
                      setDetailCall(item);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (selectionMode) toggleSelect(item.id);
                        else setDetailCall(item);
                      }
                    }}
                    className={`w-full rounded-[20px] px-3.5 py-2.5 flex items-center gap-3 select-none cursor-pointer transition-all active:scale-[0.985] ${
                      isSelected
                        ? 'bg-[#F4E4E7] dark:bg-[#3A2231] border-2 border-[#743B50] dark:border-[#E598A5]'
                        : 'bg-[#FFFAF7]/90 dark:bg-[#261823]/80 backdrop-blur-md border border-[#EACFC2]/85 dark:border-[#4A3343]/75 shadow-[0_2px_10px_rgba(116,59,80,0.06)] hover:bg-[#F9EDF0] dark:hover:bg-[#301E2B]/90'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <ProfileAvatar
                        viewDisabled={item.isBlocked}
                        ownerId={item.partner.id}
                        avatarUrl={item.partner.avatar_url}
                        name={item.partner.display_name}
                        size="md"
                        isOnline={Boolean(item.partner.is_online)}
                        showOnlineBadge={Boolean(item.partner.show_online_status)}
                      />
                      {isSelected && (
                        <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#743B50] text-[#FDF7F2] flex items-center justify-center ring-2 ring-[#FDF7F2] dark:ring-[#261823]">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-semibold text-[15px] text-zono-ink dark:text-[#FDF7F2] truncate">
                          {item.partner.display_name}
                        </span>
                        {item.isFavorite && (
                          <Heart className="w-3.5 h-3.5 text-[#B76E79] dark:text-[#E598A5] shrink-0" />
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 mt-0.5 text-[12.5px] min-w-0">
                        {item.callType === 'video' && (
                          <Video
                            className={`w-3.5 h-3.5 shrink-0 ${
                              item.isMissed ? 'text-[#EF4444]' : 'text-[#22C55E]'
                            }`}
                          />
                        )}
                        {item.isMissed ? (
                          <ArrowDownLeft className="w-3.5 h-3.5 text-[#EF4444] shrink-0" />
                        ) : item.direction === 'outgoing' ? (
                          <ArrowUpRight className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                        ) : (
                          <ArrowDownLeft className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                        )}

                        <span
                          className={`font-medium shrink-0 ${
                            item.isMissed
                              ? 'text-[#DC2626] dark:text-[#F87171]'
                              : 'text-[#16A34A] dark:text-[#4ADE80]'
                          }`}
                        >
                          {statusLabel}
                        </span>

                        <span className="text-zono-muted dark:text-[#D9B6C1]/85 truncate">
                          · {formatCallDateTime(item.createdAt)}
                          {formattedDuration ? ` (${formattedDuration})` : ''}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={item.isBlocked || callStatus !== 'idle'}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCallback(item);
                      }}
                      aria-label={
                        item.callType === 'video'
                          ? `Video call ${item.partner.display_name}`
                          : `Voice call ${item.partner.display_name}`
                      }
                      className="w-10 h-10 rounded-full flex items-center justify-center text-[#743B50] dark:text-[#FDF7F2] hover:bg-[#743B50]/12 dark:hover:bg-white/10 transition-colors shrink-0 disabled:opacity-40"
                    >
                      {item.callType === 'video' ? (
                        <Video className="w-5 h-5" />
                      ) : (
                        <Phone className="w-5 h-5" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-16 px-6 text-center space-y-2.5 rounded-3xl bg-[#FFFAF7]/70 dark:bg-[#241621]/65 border border-[#EACFC2]/70 dark:border-[#4A3343]/60 mt-2">
              <div className="w-12 h-12 rounded-full bg-[#743B50]/12 dark:bg-[#743B50]/35 text-[#743B50] dark:text-[#E598A5] flex items-center justify-center mx-auto">
                <Phone className="w-6 h-6" />
              </div>
              <h3 className="text-base font-semibold text-zono-ink dark:text-[#FDF7F2]">
                {searchQuery.trim()
                  ? 'No matching calls'
                  : filter === 'missed'
                  ? 'No missed calls'
                  : 'No calls yet'}
              </h3>
              <p className="text-xs text-zono-muted dark:text-[#D9B6C1]/80 max-w-xs mx-auto">
                {searchQuery.trim()
                  ? 'Try another contact name or filter.'
                  : 'Voice and video calls made inside ZONO chats appear right here.'}
              </p>
            </div>
          )}
        </main>

        {/* Single Call Long-Press Menu */}
        {contextCall && (
          <div
            className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-4"
            onClick={() => setContextCall(null)}
          >
            <div
              className="w-full max-w-sm rounded-3xl bg-[#FFFCF9] dark:bg-[#211D23] border border-[#EACFC2] dark:border-[#383039] p-4 shadow-2xl space-y-1.5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-2 pb-2 border-b border-[#EACFC2]/70 dark:border-[#383039]">
                <p className="text-xs font-medium text-zono-muted uppercase tracking-wider">Call Record</p>
                <p className="text-base font-semibold text-zono-ink truncate mt-0.5">
                  {contextCall.partner.display_name}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  const target = contextCall;
                  setContextCall(null);
                  setDetailCall(target);
                }}
                className="w-full px-3.5 py-3 rounded-2xl flex items-center gap-3 text-sm font-semibold text-zono-ink hover:bg-[#F4E4E7] dark:hover:bg-[#2B252D]"
              >
                <Info className="w-4 h-4 text-[#743B50] dark:text-[#D9A1AC]" />
                <span>Call details</span>
              </button>

              <button
                type="button"
                onClick={() => handleDeleteSelected([contextCall.id])}
                className="w-full px-3.5 py-3 rounded-2xl flex items-center gap-3 text-sm font-semibold text-[#C93B52] hover:bg-[#F4E4E7] dark:hover:bg-[#2B252D]"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete call record</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const id = contextCall.id;
                  setContextCall(null);
                  setSelectionMode(true);
                  setSelectedIds([id]);
                }}
                className="w-full px-3.5 py-3 rounded-2xl flex items-center gap-3 text-sm font-semibold text-zono-ink hover:bg-[#F4E4E7] dark:hover:bg-[#2B252D]"
              >
                <Check className="w-4 h-4 text-[#743B50] dark:text-[#D9A1AC]" />
                <span>Select multiple</span>
              </button>

              <button
                type="button"
                onClick={() => setContextCall(null)}
                className="w-full px-3.5 py-2.5 rounded-2xl text-sm font-medium text-zono-muted hover:bg-[#F4E4E7] dark:hover:bg-[#2B252D]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Call Details Sheet */}
        {detailCall && (
          <div
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-4"
            onClick={() => setDetailCall(null)}
          >
            <div
              className="w-full max-w-sm rounded-3xl bg-[#FFFCF9] dark:bg-[#211D23] border border-[#EACFC2] dark:border-[#383039] p-5 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <ProfileAvatar
                    viewDisabled={detailCall.isBlocked}
                    ownerId={detailCall.partner.id}
                    avatarUrl={detailCall.partner.avatar_url}
                    name={detailCall.partner.display_name}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-zono-ink truncate">
                      {detailCall.partner.display_name}
                    </h3>
                    <p className="text-xs text-zono-muted">
                      {detailCall.callType === 'video' ? 'Video Call' : 'Voice Call'} ·{' '}
                      {formatCallStatusLabel(detailCall)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailCall(null)}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-zono-muted hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-2xl bg-[#FDF7F2] dark:bg-[#19151B] border border-[#EACFC2]/70 dark:border-[#383039] p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-zono-muted flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    Date & Time
                  </span>
                  <span className="font-semibold text-zono-ink">
                    {new Date(detailCall.createdAt).toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-zono-muted">Direction</span>
                  <span className="font-semibold text-zono-ink capitalize">{detailCall.direction}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-zono-muted">Duration</span>
                  <span className="font-semibold text-zono-ink">
                    {detailCall.durationSeconds > 0
                      ? formatCallDuration(detailCall.durationSeconds)
                      : detailCall.isMissed
                      ? 'Unanswered'
                      : '0:00'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={detailCall.isBlocked || callStatus !== 'idle'}
                  onClick={() => {
                    const target = detailCall;
                    setDetailCall(null);
                    handleCallback(target, 'voice');
                  }}
                  className="py-2.5 rounded-2xl bg-[#743B50] text-[#FDF7F2] text-xs font-semibold flex flex-col items-center justify-center gap-1 disabled:opacity-45"
                >
                  <Phone className="w-4 h-4" />
                  <span>Audio</span>
                </button>
                <button
                  type="button"
                  disabled={detailCall.isBlocked || callStatus !== 'idle'}
                  onClick={() => {
                    const target = detailCall;
                    setDetailCall(null);
                    handleCallback(target, 'video');
                  }}
                  className="py-2.5 rounded-2xl bg-[#743B50]/90 text-[#FDF7F2] text-xs font-semibold flex flex-col items-center justify-center gap-1 disabled:opacity-45"
                >
                  <Video className="w-4 h-4" />
                  <span>Video</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const cid = detailCall.conversationId;
                    setDetailCall(null);
                    router.push(`/chat/${cid}`);
                  }}
                  className="py-2.5 rounded-2xl border border-[#EACFC2] dark:border-[#383039] text-zono-ink text-xs font-semibold flex flex-col items-center justify-center gap-1"
                >
                  <MessageCircle className="w-4 h-4 text-[#743B50] dark:text-[#D9A1AC]" />
                  <span>Message</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Clear All Confirmation Dialog */}
        <ConfirmDialog
          isOpen={confirmClearAllOpen}
          onClose={() => !deleting && setConfirmClearAllOpen(false)}
          title="Clear Call History"
          description="Are you sure you want to clear your call history?"
          actions={[
            {
              label: 'Cancel',
              variant: 'secondary',
              onClick: () => {
                if (!deleting) setConfirmClearAllOpen(false);
              },
            },
            {
              label: deleting ? 'Clearing...' : 'Clear',
              variant: 'danger',
              onClick: handleClearAllCalls,
            },
          ]}
        />

        {/* Delete Selected Confirmation Dialog */}
        <ConfirmDialog
          isOpen={confirmDeleteSelectedOpen}
          onClose={() => !deleting && setConfirmDeleteSelectedOpen(false)}
          title={`Delete ${selectedIds.length} call ${selectedIds.length === 1 ? 'record' : 'records'}?`}
          description="These call logs will be removed from your call history only."
          actions={[
            {
              label: 'Cancel',
              variant: 'secondary',
              onClick: () => {
                if (!deleting) setConfirmDeleteSelectedOpen(false);
              },
            },
            {
              label: deleting ? 'Deleting...' : 'Delete',
              variant: 'danger',
              onClick: () => handleDeleteSelected(selectedIds),
            },
          ]}
        />
      </div>
    </DashboardLayout>
  );
}
