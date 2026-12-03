'use client';

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

interface PWAContextType {
  isStandalone: boolean;
  isIOS: boolean;
  canPromptInstall: boolean;
  bannerDismissed: boolean;
  updateAvailable: boolean;
  checkingUpdate: boolean;
  showInstallGuide: boolean;
  setShowInstallGuide: (open: boolean) => void;
  triggerInstall: () => Promise<'prompted' | 'guide' | 'already-installed'>;
  dismissBanner: () => void;
  applyUpdateNow: () => void;
  checkForUpdate: () => Promise<void>;
  setHasPendingMessages: (hasPending: boolean) => void;
}

const PWAContext = createContext<PWAContextType | undefined>(undefined);

const BANNER_DISMISSED_KEY = 'zono_install_banner_dismissed_v1';

export function PWAProvider({ children }: { children: React.ReactNode }) {
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(true);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  const waitingWorkerRef = useRef<ServiceWorker | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const hasPendingMessagesRef = useRef(false);
  const shouldReloadOnChangeRef = useRef(false);
  const lastUpdateCheckRef = useRef(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const isSafeToAutoApply = () => {
      const inChat = window.location.pathname.startsWith('/chat');
      const isTyping = Boolean(document.activeElement?.matches('input, textarea, select'));
      return !inChat && !isTyping && !hasPendingMessagesRef.current;
    };

    const handleWaitingWorker = (worker: ServiceWorker | null) => {
      if (!worker) return;
      waitingWorkerRef.current = worker;
      setUpdateAvailable(true);
      // Silently apply new PWA version automatically when outside active chat and idle
      if (isSafeToAutoApply()) {
        shouldReloadOnChangeRef.current = true;
        worker.postMessage({ type: 'SKIP_WAITING' });
      }
    };

    // 1. Detect installed standalone PWA mode
    const checkStandalone = () => {
      const standaloneMedia = window.matchMedia('(display-mode: standalone)').matches;
      const iosStandalone = (window.navigator as any).standalone === true;
      setIsStandalone(standaloneMedia || iosStandalone);
    };
    checkStandalone();

    const mq = window.matchMedia('(display-mode: standalone)');
    mq.addEventListener?.('change', checkStandalone);

    // 2. Detect iOS (iPhone / iPad / iPod)
    const ua = window.navigator.userAgent || '';
    const iosDevice = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    setIsIOS(iosDevice);

    // 3. Banner dismissal state
    const dismissed = localStorage.getItem(BANNER_DISMISSED_KEY) === '1';
    setBannerDismissed(dismissed);

    // 4. Native Android/Desktop install prompt listener
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setIsStandalone(true);
      setDeferredPrompt(null);
      setShowInstallGuide(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    const silentCheckForUpdate = () => {
      const now = Date.now();
      if (now - lastUpdateCheckRef.current < 45_000) return;
      lastUpdateCheckRef.current = now;
      const reg = registrationRef.current;
      if (reg) {
        reg.update().catch(() => {});
        if (reg.waiting) handleWaitingWorker(reg.waiting);
      }
    };

    let updateInterval: ReturnType<typeof setInterval> | null = null;
    let initTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const onWake = () => {
      if (document.visibilityState === 'visible') {
        silentCheckForUpdate();
      }
    };

    const onControllerChange = () => {
      if (!shouldReloadOnChangeRef.current || !isSafeToAutoApply()) return;
      shouldReloadOnChangeRef.current = false;
      window.location.reload();
    };

    // 5. Defer Service Worker registration until after initial paint & load so LCP bandwidth stays uncontested
    const startServiceWorker = () => {
      if (disposed || !('serviceWorker' in navigator)) return;
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((reg) => {
          if (disposed) return;
          registrationRef.current = reg;
          lastUpdateCheckRef.current = Date.now();
          reg.update().catch(() => {});

          if (reg.waiting) {
            handleWaitingWorker(reg.waiting);
          }

          reg.addEventListener('updatefound', () => {
            const newWorker = reg.installing;
            if (!newWorker) return;
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                handleWaitingWorker(newWorker);
              }
            });
          });
        })
        .catch((err) => {
          console.warn('Service worker registration notice:', err);
        });

      navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
      window.addEventListener('focus', silentCheckForUpdate);
      window.addEventListener('online', silentCheckForUpdate);
      document.addEventListener('visibilitychange', onWake);
      updateInterval = setInterval(silentCheckForUpdate, 4 * 60 * 1000);
    };

    const scheduleSW = () => {
      if (typeof (window as any).requestIdleCallback === 'function') {
        (window as any).requestIdleCallback(startServiceWorker, { timeout: 2000 });
      } else {
        initTimer = setTimeout(startServiceWorker, 800);
      }
    };

    if (document.readyState === 'complete') {
      scheduleSW();
    } else {
      window.addEventListener('load', scheduleSW, { once: true });
    }

    return () => {
      disposed = true;
      window.removeEventListener('load', scheduleSW);
      if (initTimer) clearTimeout(initTimer);
      mq.removeEventListener?.('change', checkStandalone);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      }
      window.removeEventListener('focus', silentCheckForUpdate);
      window.removeEventListener('online', silentCheckForUpdate);
      document.removeEventListener('visibilitychange', onWake);
      if (updateInterval) clearInterval(updateInterval);
    };
  }, []);

  const triggerInstall = useCallback(async (): Promise<'prompted' | 'guide' | 'already-installed'> => {
    if (isStandalone) return 'already-installed';

    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          setDeferredPrompt(null);
          return 'prompted';
        }
      } catch {}
    }

    setShowInstallGuide(true);
    return 'guide';
  }, [isStandalone, deferredPrompt]);

  const dismissBanner = useCallback(() => {
    setBannerDismissed(true);
    if (typeof window !== 'undefined') {
      localStorage.setItem(BANNER_DISMISSED_KEY, '1');
    }
  }, []);

  const applyUpdateNow = useCallback(() => {
    shouldReloadOnChangeRef.current = true;
    if (waitingWorkerRef.current) {
      waitingWorkerRef.current.postMessage({ type: 'SKIP_WAITING' });
      setUpdateAvailable(false);
    } else if (!hasPendingMessagesRef.current) {
      window.location.reload();
    }
  }, []);

  const checkForUpdate = useCallback(async () => {
    setCheckingUpdate(true);
    try {
      const reg = registrationRef.current || (await navigator.serviceWorker?.getRegistration());
      if (reg) {
        await reg.update();
        if (reg.waiting) {
          waitingWorkerRef.current = reg.waiting;
          setUpdateAvailable(true);
        }
      }
    } catch {}
    setCheckingUpdate(false);
  }, []);

  const setHasPendingMessages = useCallback((hasPending: boolean) => {
    hasPendingMessagesRef.current = hasPending;
  }, []);

  return (
    <PWAContext.Provider
      value={{
        isStandalone,
        isIOS,
        canPromptInstall: !!deferredPrompt,
        bannerDismissed,
        updateAvailable,
        checkingUpdate,
        showInstallGuide,
        setShowInstallGuide,
        triggerInstall,
        dismissBanner,
        applyUpdateNow,
        checkForUpdate,
        setHasPendingMessages,
      }}
    >
      {children}
    </PWAContext.Provider>
  );
}

export function usePWA() {
  const ctx = useContext(PWAContext);
  if (!ctx) throw new Error('usePWA must be used within PWAProvider');
  return ctx;
}
