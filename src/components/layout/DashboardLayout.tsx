'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import '@/styles/chat.css';
import { usePathname, useRouter } from 'next/navigation';
import { Home, Search, MessageCircle, User } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
import { OurUniverseHeartIcon } from '@/components/universe/UniverseIcons';
import { useAuth } from '@/lib/auth-context';
import { useConversations } from '@/lib/use-chat-queries';
import { bindAudioUnlockOnce } from '@/lib/notification-sound';
import { syncGrantedPushSubscription } from '@/lib/push-client';
import { useViewportLock } from '@/lib/use-viewport-lock';
import { VerifyEmailSecurityPrompt } from '@/components/auth/VerifyEmailSecurityPrompt';

export function DashboardLayout({ children }: { children: React.ReactNode }) {
  const {
    currentUser,
    userRole,
    emailVerified,
    emailPromptDismissed,
    markEmailVerified,
    dismissEmailPrompt,
    settings,
    isLoading,
  } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const isChatRoute = pathname.startsWith('/chat');
  const isDashboardRoute = pathname === '/dashboard';
  const isWallpaperPage = pathname.startsWith('/chat/wallpapers');
  const isWallpaperPreview = pathname.startsWith('/chat/wallpapers/preview');
  const isUniverseRoute = pathname.startsWith('/couple') || pathname.startsWith('/our-universe');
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
    } else if (!isLoading && userRole === 'super_admin') {
      router.replace('/control');
    }
  }, [isLoading, currentUser, userRole, router]);

  const mobileNavItems = [
    { label: 'Home', href: '/dashboard', icon: Home },
    { label: 'Chats', href: '/chat', icon: MessageCircle, badge: totalUnread },
    { label: 'Our Universe', href: '/couple', icon: OurUniverseHeartIcon, isUniverseCenter: true },
    { label: 'Search', href: '/search', icon: Search },
    { label: 'Profile', href: '/profile', icon: User },
  ];

  // Hide mobile bottom navigation bar when inside an active chat conversation
  const isInActiveChat = pathname.startsWith('/chat/') && pathname !== '/chat';

  if (isLoading || !currentUser || userRole === 'super_admin') {
    return (
      <div className="flex items-center justify-center min-h-screen bg-zono-midnight text-zono-softWhite">
        <div className="flex flex-col items-center gap-4">
          <Logo size="lg" showText={true} href="" />
          <div className="w-8 h-8 rounded-full border-2 border-[#743B50] dark:border-[#D9A1AC] border-t-transparent animate-spin" />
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
        {!isChatRoute && !isDashboardRoute && <Header />}

        <main
          className={`flex-1 min-w-0 min-h-0 ${
            isChatViewportLocked
              ? 'p-0 m-0 w-full h-full overflow-hidden overscroll-none'
              : isWallpaperPage
              ? 'p-0 m-0 w-full overflow-y-auto overflow-x-hidden'
              : isDashboardRoute || isUniverseRoute
              ? 'p-0 m-0 w-full overflow-y-auto overflow-x-hidden overscroll-y-contain pb-24 lg:pb-8'
              : 'p-3 sm:p-5 md:p-6 lg:p-8 max-w-7xl mx-auto w-full overflow-y-auto overflow-x-hidden overscroll-y-contain pb-24 lg:pb-8'
          }`}
        >
          {children}
        </main>
      </div>

      {!isInActiveChat && (
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[var(--zono-header-bg)] border-t border-zono-border px-1 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] flex items-center justify-around">
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              pathname === item.href ||
              (item.href === '/couple' && pathname.startsWith('/our-universe')) ||
              (item.href !== '/dashboard' && pathname.startsWith(item.href));

            if (item.isUniverseCenter) {
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={true}
                  className="flex flex-col items-center justify-center gap-0.5 py-0.5 min-w-[64px] active:scale-95 transition-transform"
                >
                  <div
                    className={`px-3.5 py-1 rounded-full flex items-center justify-center transition-colors ${
                      isActive
                        ? 'bg-[#743B50] text-[#FDF7F2] shadow-sm'
                        : 'bg-zono-surfaceLight text-zono-royalViolet hover:bg-zono-cardHover'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <span
                    className={`text-[10px] leading-tight whitespace-nowrap ${
                      isActive
                        ? 'font-bold text-zono-royalViolet'
                        : 'font-semibold text-zono-muted'
                    }`}
                  >
                    {item.label}
                  </span>
                </Link>
              );
            }

            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                className="flex flex-col items-center justify-center gap-0.5 py-0.5 min-w-[54px] active:scale-95 transition-transform"
              >
                <div
                  className={`relative px-3.5 py-1 rounded-full flex items-center justify-center transition-colors ${
                    isActive
                      ? 'bg-[var(--zono-active-nav-bg)] text-zono-royalViolet'
                      : 'text-zono-muted hover:text-zono-ink'
                  }`}
                >
                  <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.3]' : 'stroke-[1.85]'}`} />
                  {item.badge && item.badge > 0 ? (
                    <span className="absolute -top-0.5 right-1.5 min-w-[17px] h-[17px] px-1 flex items-center justify-center rounded-full bg-[var(--zono-primary-green)] text-[var(--zono-primary-green-ink)] text-[9px] font-bold">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  ) : null}
                </div>
                <span
                  className={`text-[11px] leading-tight ${
                    isActive ? 'font-bold text-zono-ink' : 'font-medium text-zono-muted'
                  }`}
                >
                  {item.label}
                </span>
              </Link>
            );
          })}
        </nav>
      )}

      {/* Security prompt for existing users without a verified recovery email */}
      <VerifyEmailSecurityPrompt
        open={
          !isLoading &&
          !!currentUser &&
          userRole === 'user' &&
          !emailVerified &&
          !emailPromptDismissed
        }
        onDismiss={() => {
          dismissEmailPrompt().catch(() => {});
        }}
        onVerified={(verifiedEmail) => {
          markEmailVerified(verifiedEmail);
        }}
      />
    </div>
  );
}
