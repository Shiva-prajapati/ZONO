'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search, Bell, Menu, X, User } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { Logo } from '@/components/ui/Logo';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';

export function Header() {
  const router = useRouter();
  const { currentUser } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showNotificationToast, setShowNotificationToast] = useState(false);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  return (
    <header className="sticky top-0 z-20 w-full bg-zono-midnight/80 backdrop-blur-md border-b border-zono-border/40 px-4 lg:px-8 py-3.5">
      <div className="flex items-center justify-between gap-4">
        {/* Mobile Logo & Menu button */}
        <div className="flex items-center gap-3 lg:hidden">
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2 rounded-xl text-zono-muted hover:text-white bg-zono-surface/60"
            aria-label="Toggle Menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <Logo size="sm" href="/dashboard" />
        </div>

        {/* Search Bar matching screenshot */}
        <form onSubmit={handleSearch} className="flex-1 max-w-md hidden sm:block">
          <div className="relative flex items-center">
            <Search className="absolute left-3.5 w-4 h-4 text-zono-muted pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by username..."
              className="w-full pl-10 pr-4 py-2 text-sm bg-zono-surface/80 text-zono-softWhite placeholder-zono-muted/70 rounded-full border border-zono-border/70 focus:outline-none focus:border-zono-neonPink focus:ring-1 focus:ring-zono-neonPink transition-all"
            />
          </div>
        </form>

        {/* Right Actions: Notifications & Avatar */}
        <div className="flex items-center gap-3.5">
          {/* Notifications button */}
          <div className="relative">
            <button
              onClick={() => {
                setShowNotificationToast(!showNotificationToast);
              }}
              className="relative p-2.5 rounded-full bg-zono-surface/80 border border-zono-border/50 text-zono-muted hover:text-zono-neonPink hover:border-zono-neonPink/40 transition-colors"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
            </button>

            {showNotificationToast && (
              <div className="absolute right-0 mt-2 w-72 p-4 rounded-2xl bg-zono-card border border-zono-border/80 shadow-2xl text-xs z-50 space-y-2">
                <div className="font-bold text-white mb-1 flex items-center justify-between">
                  <span>Notifications</span>
                  <button
                    onClick={() => setShowNotificationToast(false)}
                    className="text-zono-muted hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="p-3 rounded-xl bg-zono-surface text-center text-zono-muted">
                  You are all caught up! No unread notifications.
                </div>
              </div>
            )}
          </div>

          {/* User Profile Avatar with Online indicator */}
          <Link
            href="/profile"
            className="flex items-center gap-2.5 p-1 pr-2 rounded-full bg-zono-surface/60 border border-zono-border/50 hover:border-zono-royalViolet transition-colors group"
          >
            <ProfileAvatar
              avatarUrl={currentUser?.avatar_url}
              name={currentUser?.display_name || 'My Profile'}
              size="sm"
              isOnline={true}
              showOnlineBadge={true}
            />
            <span className="hidden md:inline text-xs font-medium text-zono-softWhite group-hover:text-zono-neonPink">
              {currentUser?.display_name || 'My Profile'}
            </span>
          </Link>
        </div>
      </div>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="lg:hidden mt-3 pt-3 border-t border-zono-border/50 flex flex-col gap-2 pb-2">
          <form onSubmit={handleSearch} className="mb-2">
            <div className="relative flex items-center">
              <Search className="absolute left-3.5 w-4 h-4 text-zono-muted" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by username..."
                className="w-full pl-10 pr-4 py-2 text-sm bg-zono-surface text-zono-softWhite rounded-xl border border-zono-border focus:outline-none focus:border-zono-neonPink"
              />
            </div>
          </form>

          <Link
            href="/dashboard"
            onClick={() => setMobileMenuOpen(false)}
            className="px-3 py-2 text-sm rounded-xl text-zono-muted hover:text-white hover:bg-zono-surface"
          >
            Home
          </Link>
          <Link
            href="/search"
            onClick={() => setMobileMenuOpen(false)}
            className="px-3 py-2 text-sm rounded-xl text-zono-muted hover:text-white hover:bg-zono-surface"
          >
            Search People
          </Link>
          <Link
            href="/chat"
            onClick={() => setMobileMenuOpen(false)}
            className="px-3 py-2 text-sm rounded-xl text-zono-muted hover:text-white hover:bg-zono-surface flex items-center justify-between"
          >
            <span>My Chats</span>
          </Link>
          <Link
            href="/profile"
            onClick={() => setMobileMenuOpen(false)}
            className="px-3 py-2 text-sm rounded-xl text-zono-muted hover:text-white hover:bg-zono-surface"
          >
            My Profile
          </Link>
          <Link
            href="/settings"
            onClick={() => setMobileMenuOpen(false)}
            className="px-3 py-2 text-sm rounded-xl text-zono-muted hover:text-white hover:bg-zono-surface"
          >
            Settings
          </Link>
        </div>
      )}
    </header>
  );
}
