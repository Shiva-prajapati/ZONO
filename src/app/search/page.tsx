'use client';

import React, { useState, useEffect, useRef, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Search,
  MessageCircle,
  Shield,
  User,
  X,
  Loader2,
  MessageSquare,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';
import { HighlightText } from '@/components/ui/HighlightText';
import { useAuth } from '@/lib/auth-context';
import { usePresence } from '@/lib/presence-context';
import { chatService } from '@/lib/chat-service';
import { useConversations, useSearchAll } from '@/lib/use-chat-queries';
import { formatMessagePreview } from '@/lib/call-config';
import { normalizeSearchInput } from '@/lib/presence-utils';
import { Profile } from '@/types/database';

function SearchContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get('q') || '';

  const { currentUser, blockedUserIds } = useAuth();
  const { isUserOnline } = usePresence();
  const { data: conversations = [] } = useConversations(currentUser?.id);

  const [query, setQuery] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const [chatStartingId, setChatStartingId] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);

  // 160ms debounce for server search while local chats match instantaneously
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, 160);
    return () => clearTimeout(timer);
  }, [query]);

  const { term, handleTerm } = useMemo(() => normalizeSearchInput(query), [query]);
  const debouncedNorm = useMemo(() => normalizeSearchInput(debouncedQuery), [debouncedQuery]);

  // Synchronous local search across existing conversations
  const matchingChats = useMemo(() => {
    if (!term && !handleTerm) return [];
    return conversations.filter((conv) => {
      const other = conv.other_user;
      if (other?.id && blockedUserIds.includes(other.id)) return false;
      const dname = (conv.partner_nickname || other?.display_name || '').toLowerCase();
      const uname = (other?.username || '').toLowerCase();
      const lastText = formatMessagePreview(conv.last_message?.content).toLowerCase();
      return (
        dname.includes(term) ||
        (handleTerm ? uname.includes(handleTerm) : uname.includes(term)) ||
        lastText.includes(term)
      );
    });
  }, [conversations, blockedUserIds, term, handleTerm]);

  const { data: serverData, isFetching } = useSearchAll(debouncedQuery, currentUser?.id);
  const peopleResults: Profile[] = useMemo(() => {
    const raw = serverData?.users || [];
    return raw.filter((u) => u.id !== currentUser?.id && !blockedUserIds.includes(u.id));
  }, [serverData?.users, currentUser?.id, blockedUserIds]);

  const messageResults = serverData?.messages || [];

  const convMap = useMemo(() => {
    const m = new Map<string, (typeof conversations)[number]>();
    conversations.forEach((c) => m.set(c.id, c));
    return m;
  }, [conversations]);

  const isTypingDebounce = query.trim() !== debouncedQuery.trim() && Boolean(term || handleTerm);
  const isSearching = (isFetching || isTypingDebounce) && peopleResults.length === 0 && messageResults.length === 0;
  const hasQuery = Boolean(debouncedNorm.term || debouncedNorm.handleTerm);
  const totalResults = matchingChats.length + peopleResults.length + messageResults.length;

  const handleClear = () => {
    setQuery('');
    setDebouncedQuery('');
    inputRef.current?.focus();
  };

  const handleStartChat = async (targetUserId: string) => {
    if (!currentUser) {
      router.push('/login');
      return;
    }
    if (chatStartingId) return;
    setChatStartingId(targetUserId);

    try {
      const conv = await chatService.getOrCreateConversation(currentUser.id, targetUserId);
      router.push(`/chat/${conv.id}`);
    } catch {
      router.push(`/chat?with=${targetUserId}`);
    } finally {
      setChatStartingId(null);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-4 px-1 sm:px-0">
      <div className="space-y-1">
        <h1 className="text-xl sm:text-2xl font-bold text-zono-ink">Search ZONO</h1>
        <p className="text-xs text-zono-muted">
          Find people by name or @username, existing chats, and private messages instantly.
        </p>
      </div>

      {/* WhatsApp-Style Search Bar */}
      <div className="relative flex items-center rounded-full bg-zono-card px-4 h-11 border border-zono-border focus-within:border-[#21C063] transition-colors">
        <Search className="w-4 h-4 text-zono-muted shrink-0 mr-2.5" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search @username, name, chats, or messages"
          className="flex-1 min-w-0 bg-transparent text-sm text-zono-ink placeholder:text-zono-muted focus:outline-none"
          autoFocus
        />
        <div className="flex items-center gap-1.5 ml-2 shrink-0">
          {isFetching ? (
            <Loader2 className="w-4 h-4 text-[#21C063] animate-spin" />
          ) : query ? (
            <button
              type="button"
              onClick={handleClear}
              className="p-1 rounded-full hover:bg-zono-cardHover text-zono-muted hover:text-zono-ink transition-colors"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Privacy Notice */}
      <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-zono-surface/70 border border-zono-border text-[11px] text-zono-muted">
        <Shield className="w-3.5 h-3.5 text-[#075E54] dark:text-[#21C063] shrink-0" />
        <span>Only discoverable accounts &amp; your authorized messages appear in search.</span>
      </div>

      {/* States & Categorized Results */}
      {isSearching && matchingChats.length === 0 ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="flex items-center justify-between p-3 rounded-2xl bg-zono-surface border border-zono-border animate-pulse"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-zono-card" />
                <div className="space-y-1.5">
                  <div className="w-28 h-3.5 rounded bg-zono-card" />
                  <div className="w-20 h-2.5 rounded bg-zono-card" />
                </div>
              </div>
              <div className="w-20 h-8 rounded-full bg-zono-card" />
            </div>
          ))}
        </div>
      ) : hasQuery && !isSearching && totalResults === 0 ? (
        <div className="text-center py-12 px-6 rounded-3xl bg-zono-surface border border-zono-border space-y-2.5">
          <div className="w-12 h-12 mx-auto rounded-full bg-zono-card flex items-center justify-center text-zono-muted">
            <User className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-zono-ink">No results found</h3>
          <p className="text-xs text-zono-muted max-w-xs mx-auto">
            Nothing matched &ldquo;{query.trim()}&rdquo;. Check the spelling or try a shorter keyword.
          </p>
        </div>
      ) : null}

      {/* 1. CHATS */}
      {matchingChats.length > 0 && (
        <section className="space-y-1.5">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-zono-muted px-1">
            Chats ({matchingChats.length})
          </h2>
          <div className="divide-y divide-zono-border/40 rounded-2xl bg-zono-surface border border-zono-border overflow-hidden">
            {matchingChats.map((conv) => {
              const other = conv.other_user;
              const name = conv.partner_nickname || other?.display_name || 'Private Chat';
              const online = isUserOnline(other?.id, other?.show_online_status, other?.is_online, other?.last_seen_at);
              return (
                <Link
                  key={conv.id}
                  href={`/chat/${conv.id}`}
                  className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-zono-cardHover transition-colors"
                >
                  <ProfileAvatar
                    avatarUrl={other?.avatar_url}
                    name={name}
                    size="md"
                    isOnline={online}
                    showOnlineBadge={true}
                    borderGradient={false}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-sm text-zono-ink truncate">
                      <HighlightText text={name} query={query} />
                    </div>
                    <div className="text-xs text-zono-muted truncate">
                      @{other?.username ? <HighlightText text={other.username} query={query} /> : 'chat'}
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[#075E54] dark:text-[#21C063] shrink-0">
                    Open
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. PEOPLE */}
      {peopleResults.length > 0 && (
        <section className="space-y-1.5">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-zono-muted px-1">
            People ({peopleResults.length})
          </h2>
          <div className="divide-y divide-zono-border/40 rounded-2xl bg-zono-surface border border-zono-border overflow-hidden">
            {peopleResults.map((user) => {
              const online = isUserOnline(user.id, user.show_online_status, user.is_online, user.last_seen_at);
              return (
                <div
                  key={user.id}
                  className="flex items-center justify-between px-3.5 py-2.5 hover:bg-zono-cardHover transition-colors gap-2"
                >
                  <Link
                    href={`/profile/${user.id}`}
                    className="flex items-center gap-3 min-w-0 flex-1"
                  >
                    <ProfileAvatar
                      avatarUrl={user.avatar_url}
                      name={user.display_name}
                      size="md"
                      isOnline={online}
                      showOnlineBadge={true}
                      borderGradient={false}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-sm text-zono-ink truncate">
                        <HighlightText text={user.display_name} query={query} />
                      </div>
                      <div className="text-xs text-[#075E54] dark:text-[#21C063] truncate">
                        @<HighlightText text={user.username} query={query} />
                      </div>
                      {user.bio ? (
                        <div className="text-[11px] text-zono-muted truncate max-w-xs">{user.bio}</div>
                      ) : null}
                    </div>
                  </Link>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Link
                      href={`/profile/${user.id}`}
                      className="px-3 py-1.5 rounded-full bg-zono-card hover:bg-zono-cardHover text-xs font-semibold text-zono-ink border border-zono-border transition-colors"
                    >
                      View
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleStartChat(user.id)}
                      disabled={chatStartingId === user.id}
                      className="neon-btn-primary px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1 disabled:opacity-50"
                    >
                      {chatStartingId === user.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <MessageCircle className="w-3.5 h-3.5" />
                      )}
                      <span>Message</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. MESSAGES */}
      {messageResults.length > 0 && (
        <section className="space-y-1.5">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-zono-muted px-1">
            Messages ({messageResults.length})
          </h2>
          <div className="divide-y divide-zono-border/40 rounded-2xl bg-zono-surface border border-zono-border overflow-hidden">
            {messageResults.map((msg) => {
              const conv = convMap.get(msg.conversation_id);
              const chatName =
                conv?.partner_nickname || conv?.other_user?.display_name || 'Private Chat';
              const dateLabel = new Date(msg.created_at).toLocaleDateString([], {
                month: 'short',
                day: 'numeric',
              });
              return (
                <Link
                  key={msg.id}
                  href={`/chat/${msg.conversation_id}?focusMsg=${encodeURIComponent(msg.id)}`}
                  className="flex items-start gap-3 px-3.5 py-2.5 hover:bg-zono-cardHover transition-colors"
                >
                  <div className="w-9 h-9 rounded-full bg-[var(--zono-active-nav-bg)] text-[#075E54] dark:text-[#21C063] flex items-center justify-center shrink-0 mt-0.5">
                    <MessageSquare className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zono-ink truncate">{chatName}</span>
                      <span className="text-[10px] text-zono-muted shrink-0">{dateLabel}</span>
                    </div>
                    <p className="text-xs text-zono-muted line-clamp-2 mt-0.5">
                      <HighlightText text={msg.content} query={query} />
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

export default function SearchPage() {
  return (
    <DashboardLayout>
      <Suspense
        fallback={
          <div className="py-20 flex justify-center items-center">
            <div className="w-8 h-8 rounded-full border-2 border-[#21C063] border-t-transparent animate-spin" />
          </div>
        }
      >
        <SearchContent />
      </Suspense>
    </DashboardLayout>
  );
}
