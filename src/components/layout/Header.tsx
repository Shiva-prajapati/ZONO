'use client';

import React, { useState, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Search,
  Bell,
  Menu,
  X,
  User,
  Heart,
  Settings,
  LogOut,
  ChevronDown,
  MessageCircle,
  Palette,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useConversations } from '@/lib/use-chat-queries';
import { useDismissibleMenu } from '@/lib/use-dismissible';
import { Logo } from '@/components/ui/Logo';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';
import { formatMessagePreview } from '@/lib/call-config';
import { ThemeSelector } from '@/components/ui/ThemeSelector';
import { InstallAppButton } from '@/components/pwa/InstallAppButton';

export function Header({ isProfilePage = false }: { isProfilePage?: boolean }) {
  const router = useRouter();
  const { currentUser, settings, logout } = useAuth();
  const { data: conversations = [] } = useConversations(currentUser?.id);

  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showNotificationPanel, setShowNotificationPanel] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);

  const profilePanelRef = useRef<HTMLDivElement | null>(null);
  const profileTriggerRef = useRef<HTMLButtonElement | null>(null);
  const notifPanelRef = useRef<HTMLDivElement | null>(null);
  const notifTriggerRef = useRef<HTMLButtonElement | null>(null);
  const mobileMenuPanelRef = useRef<HTMLDivElement | null>(null);
  const mobileMenuTriggerRef = useRef<HTMLButtonElement | null>(null);

  const unreadConvs = conversations.filter((c) => (c.unread_count || 0) > 0);
  const totalUnread = unreadConvs.reduce((acc, c) => acc + (c.unread_count || 0), 0);

  const closeNotifications = useCallback(() => setShowNotificationPanel(false), []);
  const closeProfileMenu = useCallback(() => setShowProfileMenu(false), []);
  const closeMobileMenu = useCallback(() => setMobileMenuOpen(false), []);

  useDismissibleMenu({
    menuId: 'header-notifications',
    isOpen: showNotificationPanel,
    onClose: closeNotifications,
    containerRef: notifPanelRef,
    triggerRef: notifTriggerRef,
  });

  useDismissibleMenu({
    menuId: 'header-profile',
    isOpen: showProfileMenu,
    onClose: closeProfileMenu,
    containerRef: profilePanelRef,
    triggerRef: profileTriggerRef,
  });

  useDismissibleMenu({
    menuId: 'header-mobile-menu',
    isOpen: mobileMenuOpen,
    onClose: closeMobileMenu,
    containerRef: mobileMenuPanelRef,
    triggerRef: mobileMenuTriggerRef,
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
      setMobileMenuOpen(false);
    }
  };

  return (
    <header data-profile-header={isProfilePage || undefined} className="sticky top-0 z-20 w-full max-w-full bg-[var(--zono-header-bg)] border-b border-zono-border px-2.5 sm:px-4 lg:px-8 py-2.5 sm:py-3 safe-top">
      <div className="flex items-center justify-between gap-2 sm:gap-3 min-w-0">
        {/* Mobile Logo & Drawer Button */}
        <div className="flex items-center gap-2.5 lg:hidden">
          <button
            ref={mobileMenuTriggerRef}
            data-dismiss-trigger="header-mobile-menu"
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2 rounded-xl text-zono-muted hover:text-zono-ink bg-zono-card border border-zono-border/60"
            aria-label="Toggle Menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <Logo size="sm" href="/dashboard" />
        </div>

        {/* Desktop Search Bar */}
        <form onSubmit={handleSearch} className="flex-1 max-w-md hidden sm:block">
          <div className="relative flex items-center">
            <Search className="absolute left-3.5 w-4 h-4 text-zono-muted pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search partner by name..."
              className="w-full pl-10 pr-4 py-2 text-sm bg-zono-card text-zono-softWhite placeholder-zono-muted/70 rounded-full border border-zono-border focus:outline-none focus:border-zono-neonPink focus:ring-1 focus:ring-zono-neonPink transition-all"
            />
          </div>
        </form>

        {/* Right Actions: Install App + Notifications + Profile Dropdown */}
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="hidden sm:block">
            <InstallAppButton variant="compact" label="Install App" />
          </div>

          {/* Real Unread Notifications Dropdown */}
          <div className="relative">
            <button
              ref={notifTriggerRef}
              data-dismiss-trigger="header-notifications"
              type="button"
              onClick={() => setShowNotificationPanel(!showNotificationPanel)}
              className="relative p-2.5 rounded-full bg-zono-card border border-zono-border text-zono-muted hover:text-zono-neonPink hover:border-zono-neonPink/50 transition-colors"
              title="Notifications"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {totalUnread > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 flex items-center justify-center rounded-full bg-[var(--zono-primary-green)] text-[var(--zono-primary-green-ink)] text-[10px] font-bold shadow">
                  {totalUnread > 9 ? '9+' : totalUnread}
                </span>
              )}
            </button>

            {showNotificationPanel && (
              <div
                ref={notifPanelRef}
                className="fixed inset-x-3 top-14 sm:inset-x-auto sm:top-auto sm:absolute sm:right-0 sm:mt-2 sm:w-80 p-3.5 rounded-2xl bg-zono-surface border border-zono-border shadow-2xl text-xs z-50 space-y-2.5"
              >
                <div className="font-bold text-zono-ink flex items-center justify-between px-1">
                  <span>Unread Messages ({totalUnread})</span>
                  <Link
                    href="/settings/notifications"
                    onClick={() => setShowNotificationPanel(false)}
                    className="text-[11px] font-semibold text-zono-neonPink hover:underline"
                  >
                    Settings
                  </Link>
                </div>

                {unreadConvs.length > 0 ? (
                  <div className="space-y-1.5 max-h-60 overflow-y-auto">
                    {unreadConvs.map((conv) => (
                      <Link
                        key={conv.id}
                        href={`/chat/${conv.id}`}
                        onClick={() => setShowNotificationPanel(false)}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-zono-card hover:bg-zono-cardHover border border-zono-border/70 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ProfileAvatar
                            ownerId={conv.other_user?.id}
                            avatarUrl={conv.other_user?.avatar_url}
                            name={conv.other_user?.display_name}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-zono-ink truncate">
                              {conv.partner_nickname || conv.other_user?.display_name || 'Private Chat'}
                            </div>
                            <div className="text-[11px] text-zono-muted truncate">
                              {settings.preview_notifications
                                ? formatMessagePreview(conv.last_message?.content) || 'New message'
                                : 'New private message ❤️'}
                            </div>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-[var(--zono-primary-green)] text-[var(--zono-primary-green-ink)] text-[10px] font-bold">
                          {conv.unread_count}
                        </span>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-zono-card border border-zono-border/60 text-center text-zono-muted">
                    You&apos;re all caught up! No unread messages.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Profile Menu Dropdown (with Theme Selector & Install App) */}
          <div className="relative">
            <button
              ref={profileTriggerRef}
              data-dismiss-trigger="header-profile"
              aria-label="Account menu"
              aria-expanded={showProfileMenu}
              type="button"
              onClick={() => setShowProfileMenu(!showProfileMenu)}
              className="flex items-center gap-2 p-1 pr-2.5 rounded-full bg-zono-card border border-zono-border hover:border-zono-neonPink/50 transition-colors group"
            >
              <ProfileAvatar
                viewDisabled={isProfilePage}
                avatarUrl={currentUser?.avatar_url}
                name={currentUser?.display_name || 'My Profile'}
                size="sm"
                isOnline={true}
                showOnlineBadge={true}
              />
              <span className="hidden md:inline text-xs font-semibold text-zono-ink group-hover:text-zono-neonPink max-w-[110px] truncate">
                {currentUser?.display_name || 'My Profile'}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-zono-muted" />
            </button>

            {showProfileMenu && (
              <div
                ref={profilePanelRef}
                className="absolute right-0 mt-2 w-64 p-3 rounded-2xl bg-zono-surface border border-zono-border shadow-2xl z-50 space-y-2.5"
              >
                <div className="px-2 pb-2 border-b border-zono-border/70">
                  <div className="text-xs font-bold text-zono-ink truncate">
                    {currentUser?.display_name}
                  </div>
                  <div className="text-[11px] text-zono-muted truncate">
                    {currentUser?.phone}
                  </div>
                </div>

                {/* Theme Switcher inside Profile Menu */}
                <div className="space-y-1.5 px-1">
                  <div className="text-[11px] font-semibold text-zono-muted flex items-center gap-1.5">
                    <Palette className="w-3.5 h-3.5 text-zono-neonPink" />
                    <span>App Theme</span>
                  </div>
                  <ThemeSelector compact={true} />
                </div>

                <div className="space-y-1 pt-1 border-t border-zono-border/70">
                  <Link
                    href="/profile"
                    onClick={event => {
                      if (isProfilePage) event.preventDefault();
                      setShowProfileMenu(false);
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-zono-ink hover:bg-zono-cardHover transition-colors"
                  >
                    <User className="w-4 h-4 text-zono-royalViolet" />
                    <span>My Profile</span>
                  </Link>
                  <Link
                    href="/couple"
                    onClick={() => setShowProfileMenu(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-zono-ink hover:bg-zono-cardHover transition-colors"
                  >
                    <Heart className="w-4 h-4 text-zono-neonPink" />
                    <span>Our Universe</span>
                  </Link>
                  <Link
                    href="/settings"
                    onClick={() => setShowProfileMenu(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-zono-ink hover:bg-zono-cardHover transition-colors"
                  >
                    <Settings className="w-4 h-4 text-zono-muted" />
                    <span>Settings</span>
                  </Link>
                  <InstallAppButton
                    variant="menu"
                    label="Install App"
                    onClickComplete={() => setShowProfileMenu(false)}
                  />
                </div>

                <div className="pt-1 border-t border-zono-border/70">
                  <button
                    type="button"
                    onClick={async () => {
                      setShowProfileMenu(false);
                      await logout();
                      router.push('/login');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-red-500 hover:bg-red-500/10 transition-colors"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Logout</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div
          ref={mobileMenuPanelRef}
          className="lg:hidden mt-3 pt-3 border-t border-zono-border/70 flex flex-col gap-1.5 pb-2"
        >
          <form onSubmit={handleSearch} className="mb-2">
            <div className="relative flex items-center">
              <Search className="absolute left-3.5 w-4 h-4 text-zono-muted" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search people..."
                className="w-full pl-10 pr-4 py-2 text-sm bg-zono-card text-zono-softWhite rounded-xl border border-zono-border focus:outline-none focus:border-zono-neonPink"
              />
            </div>
          </form>

          <Link href="/dashboard" onClick={() => setMobileMenuOpen(false)} className="px-3 py-2 text-sm rounded-xl text-zono-ink hover:bg-zono-cardHover">
            Home
          </Link>
          <Link href="/couple" onClick={() => setMobileMenuOpen(false)} className="px-3 py-2 text-sm rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center gap-2">
            <Heart className="w-4 h-4 text-zono-neonPink fill-current" />
            <span>Our Universe</span>
          </Link>
          <Link href="/search" onClick={() => setMobileMenuOpen(false)} className="px-3 py-2 text-sm rounded-xl text-zono-ink hover:bg-zono-cardHover">
            Search People
          </Link>
          <Link href="/chat" onClick={() => setMobileMenuOpen(false)} className="px-3 py-2 text-sm rounded-xl text-zono-ink hover:bg-zono-cardHover flex items-center justify-between">
            <span className="flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-zono-royalViolet" />
              <span>My Chats</span>
            </span>
            {totalUnread > 0 && (
              <span className="px-2 py-0.5 text-[10px] font-bold bg-[var(--zono-primary-green)] text-[var(--zono-primary-green-ink)] rounded-full">
                {totalUnread}
              </span>
            )}
          </Link>
          <Link href="/profile" onClick={() => setMobileMenuOpen(false)} className="px-3 py-2 text-sm rounded-xl text-zono-ink hover:bg-zono-cardHover">
            My Profile
          </Link>
          <Link href="/settings" onClick={() => setMobileMenuOpen(false)} className="px-3 py-2 text-sm rounded-xl text-zono-ink hover:bg-zono-cardHover">
            Settings
          </Link>
          <div className="pt-1">
            <InstallAppButton
              variant="menu"
              label="Take Love With You • Install App"
              onClickComplete={() => setMobileMenuOpen(false)}
            />
          </div>
        </div>
      )}
    </header>
  );
}
