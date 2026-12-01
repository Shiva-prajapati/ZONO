'use client';

import React, { useState, useEffect, useRef, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Search,
  MessageCircle,
  Shield,
  User,
  X,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';
import { useAuth } from '@/lib/auth-context';
import { usePresence } from '@/lib/presence-context';
import { chatService } from '@/lib/chat-service';
import { useSearchUsers } from '@/lib/use-chat-queries';
import { Profile } from '@/types/database';

function SearchContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get('q') || '';

  const { currentUser } = useAuth();
  const { isUserOnline } = usePresence();
  const [query, setQuery] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const [chatStartingId, setChatStartingId] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);

  // 180ms Debounce keystroke before triggering TanStack Query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 180);
    return () => clearTimeout(timer);
  }, [query]);

  // TanStack Query for caching, cancellation, and background synchronization
  const { data: searchResults, isLoading, isFetching } = useSearchUsers(
    debouncedQuery,
    currentUser?.id
  );

  const results: Profile[] = searchResults || [];
  const isSearching = isFetching || (query.trim() !== debouncedQuery && query.trim().length > 0);
  const hasSearched = debouncedQuery.length > 0;

  // Clear query button
  const handleClear = () => {
    setQuery('');
    setDebouncedQuery('');
    inputRef.current?.focus();
  };

  // Send Message button handler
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
    } catch (err) {
      console.error('Error starting conversation:', err);
      router.push(`/chat?with=${targetUserId}`);
    } finally {
      setChatStartingId(null);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5 px-1 sm:px-0">
      {/* Page Header */}
      <div className="space-y-1">
        <h1 className="text-xl sm:text-2xl font-bold text-zono-ink flex items-center gap-2">
          <span>Search People</span>
          <Sparkles className="w-4 h-4 text-zono-neonPink" />
        </h1>
        <p className="text-xs text-zono-muted">
          Type any username or name to instantly find and connect with your special someone.
        </p>
      </div>

      {/* Instagram-Style Search Bar */}
      <div className="relative flex items-center">
        <Search className="absolute left-4 w-4 h-4 text-zono-muted pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by username or name (e.g. shiva, vansh)..."
          className="w-full pl-11 pr-12 py-3 bg-zono-surface/90 text-zono-softWhite placeholder-zono-muted/70 text-sm rounded-2xl border border-zono-border/80 focus:outline-none focus:border-zono-neonPink focus:ring-1 focus:ring-zono-neonPink shadow-lg transition-all"
          autoFocus
        />
        <div className="absolute right-3.5 flex items-center gap-1.5">
          {isSearching ? (
            <Loader2 className="w-4 h-4 text-zono-neonPink animate-spin" />
          ) : query ? (
            <button
              type="button"
              onClick={handleClear}
              className="p-1 rounded-full bg-zono-card hover:bg-zono-cardHover text-zono-muted hover:text-white transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Privacy Notice Pill */}
      <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-zono-surface/50 border border-zono-border/40 text-[11px] text-zono-muted">
        <Shield className="w-3.5 h-3.5 text-zono-neonPink shrink-0" />
        <span>
          Only discoverable accounts appear in search. Mobile numbers are always strictly private.
        </span>
      </div>

      {/* Search Results / States */}
      {isSearching && results.length === 0 ? (
        // Skeleton Loading State
        <div className="space-y-2.5">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="flex items-center justify-between p-3.5 rounded-2xl bg-zono-surface/60 border border-zono-border/40 animate-pulse"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-zono-card" />
                <div className="space-y-1.5">
                  <div className="w-28 h-3.5 rounded-md bg-zono-card" />
                  <div className="w-20 h-2.5 rounded-md bg-zono-card/70" />
                </div>
              </div>
              <div className="w-20 h-8 rounded-xl bg-zono-card" />
            </div>
          ))}
        </div>
      ) : hasSearched && results.length === 0 ? (
        // No Results Found State
        <div className="text-center py-10 px-6 rounded-3xl bg-zono-surface/40 border border-zono-border/50 space-y-3">
          <div className="w-12 h-12 mx-auto rounded-full bg-zono-card flex items-center justify-center text-zono-muted">
            <User className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-zono-ink">No user found</h3>
          <p className="text-xs text-zono-muted max-w-xs mx-auto">
            We couldn't find anyone matching &ldquo;{debouncedQuery}&rdquo;. Check spelling or try a partial username.
          </p>
        </div>
      ) : results.length > 0 ? (
        // Search Results List
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1 text-[11px] text-zono-muted">
            <span>{results.length} {results.length === 1 ? 'person' : 'people'} found</span>
            <span className="text-zono-neonPink font-medium">Instant Results</span>
          </div>

          {results.map((user) => (
            <div
              key={user.id}
              className="flex items-center justify-between p-3 sm:p-3.5 rounded-2xl bg-zono-surface/80 border border-zono-border/70 hover:border-zono-neonPink/50 transition-all shadow-sm group hover:bg-zono-surface"
            >
              <Link
                href={`/profile/${user.id}`}
                className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
              >
                {/* Avatar with gradient ring */}
                <ProfileAvatar
                  avatarUrl={user.avatar_url}
                  name={user.display_name}
                  size="md"
                  isOnline={isUserOnline(user.id, user.show_online_status, user.is_online)}
                  showOnlineBadge={true}
                />

                {/* User Info */}
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm text-zono-ink group-hover:text-zono-neonPink transition-colors truncate">
                    {user.display_name}
                  </div>
                  <div className="text-xs text-zono-neonPink font-medium truncate">
                    @{user.username}
                  </div>
                  {user.bio ? (
                    <div className="text-[11px] text-zono-muted truncate max-w-xs">{user.bio}</div>
                  ) : null}
                </div>
              </Link>

              {/* Action Buttons */}
              <div className="flex items-center gap-2 shrink-0 ml-3">
                <Link
                  href={`/profile/${user.id}`}
                  className="px-3 py-1.5 rounded-xl bg-zono-card hover:bg-zono-cardHover text-xs font-semibold text-zono-softWhite border border-zono-border/60 transition-colors flex items-center gap-1"
                >
                  <span>View</span>
                </Link>

                <button
                  type="button"
                  onClick={() => handleStartChat(user.id)}
                  disabled={chatStartingId === user.id}
                  className="neon-btn-primary px-3 sm:px-3.5 py-1.5 rounded-xl text-xs font-bold text-white flex items-center gap-1.5 shadow-md disabled:opacity-50"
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
          ))}
        </div>
      ) : null}
    </div>
  );
}

export default function SearchPage() {
  return (
    <DashboardLayout>
      <Suspense
        fallback={
          <div className="py-20 flex justify-center items-center">
            <div className="w-8 h-8 rounded-full border-2 border-zono-neonPink border-t-transparent animate-spin" />
          </div>
        }
      >
        <SearchContent />
      </Suspense>
    </DashboardLayout>
  );
}
