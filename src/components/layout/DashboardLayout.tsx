'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Home, Search, MessageCircle, Heart, User } from 'lucide-react';
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
import { useAuth } from '@/lib/auth-context';
import { useConversations } from '@/lib/use-chat-queries';
import { bindAudioUnlockOnce } from '@/lib/notification-sound';
import { syncGrantedPushSubscription } from '@/lib/push-client';
import { useViewportLock } from '@/lib/use-viewport-lock';

export function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { currentUser, settings, isLoading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const isChatRoute = pathname.startsWith('/chat');
  const isWallpaperPage = pathname.startsWith('/chat/wallpapers');
  const isWallpaperPreview = pathname.startsWith('/chat/wallpapers/preview');
  const isChatViewportLocked = (isChatRoute && !isWallpaperPage) || isWallpaperPreview;

  useViewportLock(isChatViewportLocked);
  const { data: conversations = [] } = useConversations(currentUser?.id, {
    playAudio: true,
    soundEnabled: settings.sound_enabled,
    vibrationEnabled: settings.vibration_enabled,
  });

  const totalUnread = conversations.reduce((sum, c) => sum + (c.unread_count || 0), 0);

  // Unlock ZONO audio on first tap & reliably maintain granted Web Push subscription
  useEffect(() => {
    bindAudioUnlockOnce();
    if (isLoading || !currentUser?.id || settings.notifications_enabled === false) return;

    let cancelled = false;
    let lastSyncedAt = 0;

    const ensureSubscribed = async (force = false) => {
      const now = Date.now();
      if (!force && now - lastSyncedAt < 180_000) return;
      lastSyncedAt = now;
      const res = await syncGrantedPushSubscription();
      if (!res.synced && !cancelled) {
        setTimeout(() => {
          if (!cancelled) syncGrantedPushSubscription().catch(() => {});
        }, 2500);
      }
    };

    ensureSubscribed(true).catch(() => {});

    const onVisibleOrOnline = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        ensureSubscribed(false).catch(() => {});
      }
    };

    window.addEventListener('online', onVisibleOrOnline);
    document.addEventListener('visibilitychange', onVisibleOrOnline);
    return () => {
      cancelled = true;
      window.removeEventListener('online', onVisibleOrOnline);
      document.removeEventListener('visibilitychange', onVisibleOrOnline);
    };
  }, [isLoading, currentUser?.id, settings.notifications_enabled]);

  // Keep OS app badge & browser tab unread counter updated in real time
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = totalUnread > 0 ? `(${totalUnread}) ZONO` : 'ZONO — Your Space. Your People. Your Moments.';
    }
    if (typeof navigator !== 'undefined' && 'setAppBadge' in navigator) {
      try {
        if (totalUnread > 0) {
          (navigator as any).setAppBadge(totalUnread).catch(() => {});
        } else {
          (navigator as any).clearAppBadge?.().catch(() => {});
        }
      } catch {}
    }
  }, [totalUnread]);

  useEffect(() => {
    if (!isLoading && !currentUser) {
      router.replace('/login');
    }
  }, [isLoading, currentUser, router]);

  const mobileNavItems = [
    { label: 'Home', href: '/dashboard', icon: Home },
    { label: 'Chats', href: '/chat', icon: MessageCircle, badge: totalUnread },
    { label: 'Us', href: '/couple', icon: Heart },
    { label: 'Search', href: '/search', icon: Search },
    { label: 'Profile', href: '/profile', icon: User },
  ];

  // Hide mobile bottom navigation bar when inside an active chat conversation
  const isInActiveChat = pathname.startsWith('/chat/') && pathname !== '/chat';

  if (isLoading || !currentUser) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-zono-midnight text-zono-softWhite">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-full border-2 border-zono-neonPink border-t-transparent animate-spin" />
          <div className="text-xs font-medium text-zono-muted tracking-wider">Loading your space...</div>
        </div>
      </div>
    );
  }

  return (
    <div
      style={isChatViewportLocked ? { height: 'var(--zono-app-height, 100dvh)' } : undefined}
      className={`flex w-full max-w-full bg-zono-midnight text-zono-softWhite ${
        isChatViewportLocked
          ? 'overflow-hidden overscroll-none'
          : isWallpaperPage
          ? 'min-h-[100dvh]'
          : 'h-[100dvh] overflow-hidden'
      }`}
    >
      <Sidebar />

      <div
        className={`flex-1 flex flex-col min-w-0 w-full ${
          isWallpaperPage ? 'min-h-[100dvh]' : 'h-full min-h-0 overflow-hidden'
        }`}
      >
        {!isChatRoute && <Header />}

        <main
          className={`flex-1 min-w-0 min-h-0 ${
            isChatViewportLocked
              ? 'p-0 m-0 w-full h-full overflow-hidden overscroll-none'
              : isWallpaperPage
              ? 'p-0 m-0 w-full overflow-y-auto overflow-x-hidden'
              : 'p-3 sm:p-5 md:p-6 lg:p-8 max-w-7xl mx-auto w-full overflow-y-auto overflow-x-hidden overscroll-y-contain pb-24 lg:pb-8'
          }`}
        >
          {children}
        </main>
      </div>

      {!isInActiveChat && (
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-zono-surface/95 backdrop-blur-xl border-t border-zono-border px-2 py-1.5 flex items-center justify-around shadow-2xl safe-bottom">
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href));

            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                className={`flex flex-col items-center justify-center py-1.5 px-3 rounded-2xl transition-all duration-200 ${
                  isActive
                    ? 'text-zono-neonPink font-bold scale-105'
                    : 'text-zono-muted hover:text-zono-ink font-medium'
                }`}
              >
                <div className="relative">
                  <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.5]' : 'stroke-[1.75]'}`} />
                  {item.badge && item.badge > 0 ? (
                    <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 flex items-center justify-center rounded-full bg-zono-neonPink text-white text-[9px] font-bold">
                      {item.badge > 9 ? '9+' : item.badge}
                    </span>
                  ) : null}
                  {isActive && (
                    <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-zono-neonPink" />
                  )}
                </div>
                <span className="text-[10px] mt-1">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
