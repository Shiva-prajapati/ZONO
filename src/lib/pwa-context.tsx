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

  useEffect(() => {
    if (typeof window === 'undefined') return;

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

    // 5. Register Service Worker & watch for version updates
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((reg) => {
          registrationRef.current = reg;

          if (reg.waiting) {
            waitingWorkerRef.current = reg.waiting;
            setUpdateAvailable(true);
          }

          reg.addEventListener('updatefound', () => {
            const newWorker = reg.installing;
            if (!newWorker) return;
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                waitingWorkerRef.current = newWorker;
                setUpdateAvailable(true);
              }
            });
          });
        })
        .catch((err) => {
          console.warn('Service worker registration notice:', err);
        });

      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshing || hasPendingMessagesRef.current) return;
        refreshing = true;
        window.location.reload();
      });
    }

    return () => {
      mq.removeEventListener?.('change', checkStandalone);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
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
