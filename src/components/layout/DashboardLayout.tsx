'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import '@/styles/chat.css';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Home, Search, MessageCircle, Phone, CircleDot, User, X } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
import { OurUniverseHeartIcon } from '@/components/universe/UniverseIcons';
import { useAuth } from '@/lib/auth-context';
import { authFetch } from '@/lib/api-fetch';
import { useConversations } from '@/lib/use-chat-queries';
import { bindAudioUnlockOnce } from '@/lib/notification-sound';
import { syncGrantedPushSubscription } from '@/lib/push-client';
import { useViewportLock } from '@/lib/use-viewport-lock';
import { VerifyEmailSecurityPrompt } from '@/components/auth/VerifyEmailSecurityPrompt';

let globalLastPushSyncAt = 0;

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
  const queryClient = useQueryClient();
  const isChatRoute = pathname.startsWith('/chat');
  const isDashboardRoute = pathname === '/dashboard';
  const isCustomHeaderRoute = pathname.startsWith('/calls') || pathname.startsWith('/moments');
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

  const { data: officialAlert = null } = useQuery<{
    id: string;
    title: string;
    message: string;
    ctaPath: string;
  } | null>({
    queryKey: ['official_notifications', currentUser?.id],
    enabled: !isLoading && Boolean(currentUser?.id) && userRole === 'user',
    staleTime: 1000 * 60,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const r = await authFetch('/api/notifications/official');
      if (!r.ok) return null;
      const data = await r.json().catch(() => null);
      if (!data?.notifications) return null;
      return data.notifications.find((n: any) => !n.read) || null;
    },
  });

  const totalUnread = conversations.reduce((sum, c) => sum + (c.unread_count || 0), 0);

  // Unlock ZONO audio on first tap & maintain Web Push subscription without redundant route-change calls
  useEffect(() => {
    bindAudioUnlockOnce();
    if (isLoading || !currentUser?.id || settings.notifications_enabled === false) return;

    let cancelled = false;

    const ensureSubscribed = async (forceIfStale = false) => {
      const now = Date.now();
      if (now - globalLastPushSyncAt < (forceIfStale ? 180_000 : 180_000)) return;
      globalLastPushSyncAt = now;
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
    { label: 'Home', href: '/dashboard', icon: Home, badge: totalUnread },
    { label: 'Calls', href: '/calls', icon: Phone },
    { label: 'Our Universe', href: '/couple', icon: OurUniverseHeartIcon, isUniverseCenter: true },
    { label: 'Moments', href: '/moments', icon: CircleDot },
    { label: 'Profile', href: '/profile', icon: User },
  ];

  // Hide mobile bottom navigation bar when inside an active chat conversation
  const isInActiveChat = pathname.startsWith('/chat/') && pathname !== '/chat';

  if (isLoading || !currentUser || userRole === 'super_admin') {
    return (
      <div className="flex items-center justify-center min-h-[100dvh] w-full max-w-full bg-zono-midnight text-zono-softWhite px-4">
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
      className={`flex w-full max-w-full min-w-0 bg-zono-midnight text-zono-softWhite ${
        isChatViewportLocked
          ? 'overflow-hidden overscroll-none'
          : isWallpaperPage
          ? 'min-h-[100dvh]'
          : 'h-[100dvh] overflow-hidden'
      }`}
    >
      <Sidebar />

      <div
        className={`flex-1 flex flex-col min-w-0 w-full max-w-full ${
          isWallpaperPage ? 'min-h-[100dvh]' : 'h-full min-h-0 overflow-hidden'
        }`}
      >
        {!isChatRoute && !isDashboardRoute && !isCustomHeaderRoute && <Header isProfilePage={pathname === '/profile'} />}

        <main
          className={`flex-1 min-w-0 min-h-0 max-w-full ${
            isChatViewportLocked
              ? 'p-0 m-0 w-full h-full overflow-hidden overscroll-none'
              : isWallpaperPage
              ? 'p-0 m-0 w-full overflow-y-auto overflow-x-hidden'
              : pathname === '/profile'
              ? 'p-0 w-full overflow-y-auto overflow-x-hidden overscroll-y-contain'
              : isDashboardRoute || isUniverseRoute || isCustomHeaderRoute
              ? 'p-0 m-0 w-full overflow-y-auto overflow-x-hidden overscroll-y-contain pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:pb-8'
              : 'p-3 sm:p-5 md:p-6 lg:p-8 max-w-7xl mx-auto w-full overflow-y-auto overflow-x-hidden overscroll-y-contain pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:pb-8'
          }`}
        >
          {children}
        </main>
      </div>

      {!isInActiveChat && (
        <nav data-profile-nav={pathname === '/profile' || undefined} className="lg:hidden fixed bottom-0 inset-x-0 z-30 w-full max-w-full rounded-t-[26px] bg-gradient-to-b from-[#743B50] to-[#58293C] dark:from-[#1B181D] dark:to-[#141216] dark:border-t dark:border-[#383039] pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] grid grid-cols-[minmax(0,0.92fr)_minmax(0,0.92fr)_minmax(0,1.32fr)_minmax(0,0.92fr)_minmax(0,0.92fr)] gap-0.5 shadow-[0_-6px_24px_rgba(74,29,46,0.22)]">
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              pathname === item.href ||
              (item.href === '/couple' && pathname.startsWith('/our-universe')) ||
              (item.href !== '/dashboard' && pathname.startsWith(item.href));

            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                className={`relative flex flex-col items-center justify-center gap-0.5 px-1 py-1.5 min-w-0 w-full rounded-2xl transition-all active:scale-95 ${
                  isActive
                    ? 'bg-white/20 dark:bg-[#743B50] text-white shadow-sm'
                    : 'text-[#F4E4E7]/85 hover:text-white dark:text-[#B7AAB3] dark:hover:text-[#F5EDEF]'
                }`}
              >
                <div className="relative flex items-center justify-center">
                  <Icon
                    className={`w-5 h-5 ${
                      isActive ? 'stroke-[2.25]' : 'stroke-[1.85]'
                    }`}
                  />
                  {item.badge && item.badge > 0 ? (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 flex items-center justify-center rounded-full bg-[#FDF7F2] text-[#743B50] dark:bg-[#B76E79] dark:text-[#141216] text-[9px] font-bold shadow">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  ) : null}
                </div>
                <span
                  className={`text-[9.5px] min-[390px]:text-[10.5px] leading-tight text-center whitespace-nowrap max-w-full truncate ${
                    isActive ? 'font-bold' : 'font-medium'
                  }`}
                >
                  {item.label}
                </span>
              </Link>
            );
          })}
        </nav>
      )}

      {/* Official ZONO Admin Announcement Banner (in-app delivery without modifying personal chat alerts) */}
      {!isInActiveChat && officialAlert && (
        <div className="fixed top-3 inset-x-3 sm:left-auto sm:right-4 sm:w-80 z-40 rounded-2xl bg-zono-surface/95 border border-[#743B50]/35 dark:border-[#B76E79]/40 backdrop-blur-xl shadow-xl p-3 flex items-start gap-2.5 safe-top">
          <img src="/icon-v2-192.png" alt="ZONO" className="w-9 h-9 rounded-xl shrink-0" />
          <div
            onClick={() => {
              const target = officialAlert.ctaPath || '/dashboard';
              const id = officialAlert.id;
              queryClient.setQueryData(['official_notifications', currentUser?.id], null);
              authFetch('/api/notifications/official', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ notificationId: id }),
              }).catch(() => {});
              router.push(target);
            }}
            className="flex-1 min-w-0 cursor-pointer"
          >
            <div className="text-xs font-bold text-zono-ink truncate">{officialAlert.title}</div>
            <p className="text-[11px] text-zono-muted line-clamp-2 mt-0.5">{officialAlert.message}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              const id = officialAlert.id;
              queryClient.setQueryData(['official_notifications', currentUser?.id], null);
              authFetch('/api/notifications/official', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ notificationId: id, dismiss: true }),
              }).catch(() => {});
            }}
            className="p-1 rounded-full text-zono-muted hover:text-zono-ink shrink-0"
            aria-label="Dismiss announcement"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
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
