'use client';

import React, { Suspense, createContext, lazy, useCallback, useContext, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  CheckCircle2,
  Download,
  Menu,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import { usePWA } from '@/lib/pwa-context';
import { useTheme } from '@/lib/theme-context';
import { useDismissibleMenu } from '@/lib/use-dismissible';
import type { InfoSheetTopic } from './LandingInfoModal';

const LazyLandingInfoModal = lazy(() =>
  import('./LandingInfoModal').then((m) => ({ default: m.LandingInfoModal }))
);

interface LandingCtx {
  openHref: string;
  hasSession: boolean;
  isStandalone: boolean;
  triggerInstall: () => void;
  menuOpen: boolean;
  toggleMenu: () => void;
  closeMenu: () => void;
  openInfo: (topic: InfoSheetTopic) => void;
  menuTriggerRef: React.RefObject<HTMLButtonElement>;
  menuDrawerRef: React.RefObject<HTMLDivElement>;
}

const LandingContext = createContext<LandingCtx | null>(null);

function useLandingCtx(): LandingCtx {
  const ctx = useContext(LandingContext);
  if (!ctx) throw new Error('Landing components must be wrapped in LandingProvider');
  return ctx;
}

export function LandingProvider({ children }: { children: React.ReactNode }) {
  const { isStandalone, triggerInstall } = usePWA();
  const { resolvedTheme, setTheme } = useTheme();
  const [hasSession, setHasSession] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [infoTopic, setInfoTopic] = useState<InfoSheetTopic | null>(null);

  const menuDrawerRef = useRef<HTMLDivElement | null>(null);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);

  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const toggleMenu = useCallback(() => setMenuOpen((prev) => !prev), []);
  const openInfo = useCallback((topic: InfoSheetTopic) => setInfoTopic(topic), []);

  useDismissibleMenu({
    menuId: 'landing-nav-drawer',
    isOpen: menuOpen,
    onClose: closeMenu,
    containerRef: menuDrawerRef,
    triggerRef: menuTriggerRef,
  });

  // Read lightweight Supabase session indicator locally without importing Supabase client SDK on /
  useEffect(() => {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('sb-') && key.endsWith('-auth-token')) {
          const raw = localStorage.getItem(key);
          if (raw && raw.includes('access_token')) {
            setHasSession(true);
            break;
          }
        }
      }
    } catch {
      // Ignore storage access restriction
    }
  }, []);

  const openHref = hasSession ? '/dashboard' : '/login';

  return (
    <LandingContext.Provider
      value={{
        openHref,
        hasSession,
        isStandalone,
        triggerInstall,
        menuOpen,
        toggleMenu,
        closeMenu,
        openInfo,
        menuTriggerRef,
        menuDrawerRef,
      }}
    >
      {children}

      {/* Dismissible Info Modal rendered outside header/main tree cleanly */}
      {infoTopic && (
        <Suspense fallback={null}>
          <LazyLandingInfoModal topic={infoTopic} onClose={() => setInfoTopic(null)} />
        </Suspense>
      )}

      {/* Attach Drawer Theme Toggle Support via Context */}
      <LandingDrawerPortal resolvedTheme={resolvedTheme} setTheme={setTheme} />
    </LandingContext.Provider>
  );
}

// Placeholder component omitted from DOM — drawer renders inline right under header nav via LandingNavDrawer
function LandingDrawerPortal({
  resolvedTheme: _resolvedTheme,
  setTheme: _setTheme,
}: {
  resolvedTheme: 'light' | 'dark';
  setTheme: (t: 'light' | 'dark' | 'system') => void;
}) {
  return null;
}

export function LandingMenuButton() {
  const { menuOpen, toggleMenu, menuTriggerRef } = useLandingCtx();
  return (
    <button
      ref={menuTriggerRef}
      data-dismiss-trigger="landing-nav-drawer"
      type="button"
      onClick={toggleMenu}
      className="p-2 -ml-1.5 rounded-full text-zono-ink hover:bg-zono-cardHover transition-colors shrink-0"
      aria-label="Toggle navigation menu"
      aria-expanded={menuOpen}
    >
      {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
    </button>
  );
}

export function LandingDesktopNavTopics() {
  const { openInfo } = useLandingCtx();
  return (
    <div className="hidden md:flex items-center gap-7 text-sm font-medium text-zono-muted">
      <Link href="#features" className="hover:text-zono-ink transition-colors">
        Features
      </Link>
      <button
        type="button"
        onClick={() => openInfo('security')}
        className="hover:text-zono-ink transition-colors"
      >
        Security
      </button>
      <Link href="#intro" className="hover:text-zono-ink transition-colors">
        About
      </Link>
      <button
        type="button"
        onClick={() => openInfo('help')}
        className="hover:text-zono-ink transition-colors"
      >
        Help
      </button>
    </div>
  );
}

export function LandingHeaderActions() {
  const { isStandalone, triggerInstall, openHref } = useLandingCtx();
  return (
    <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
      {!isStandalone ? (
        <button
          type="button"
          onClick={triggerInstall}
          className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-full border border-[#073D2E]/30 dark:border-zono-border bg-zono-surface hover:bg-zono-cardHover text-xs sm:text-sm font-semibold text-zono-ink transition-colors whitespace-nowrap"
          data-testid="landing-header-download"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Download App</span>
        </button>
      ) : (
        <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-zono-surfaceLight text-[11px] font-semibold text-[#073D2E] dark:text-[#00D563]">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Installed</span>
        </span>
      )}

      <Link
        href={openHref}
        prefetch={false}
        className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#00D563] hover:bg-[#00BE57] text-[#062B22] flex items-center justify-center transition-colors shrink-0"
        aria-label="Open ZONO"
        title="Open ZONO"
      >
        <ArrowUpRight className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.25]" />
      </Link>
    </div>
  );
}

export function LandingNavDrawer() {
  const { menuOpen, closeMenu, menuDrawerRef, openInfo, openHref, hasSession } = useLandingCtx();
  const { resolvedTheme, setTheme } = useTheme();
  if (!menuOpen) return null;

  return (
    <div
      ref={menuDrawerRef}
      className="border-t border-zono-border bg-zono-surface shadow-xl px-4 py-4 space-y-3"
    >
      <div className="max-w-6xl mx-auto grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs sm:text-sm font-semibold">
        <Link
          href="#features"
          onClick={closeMenu}
          className="px-3.5 py-2.5 rounded-xl bg-zono-midnight hover:bg-zono-cardHover text-zono-ink text-center"
        >
          Features
        </Link>
        <button
          type="button"
          onClick={() => {
            closeMenu();
            openInfo('security');
          }}
          className="px-3.5 py-2.5 rounded-xl bg-zono-midnight hover:bg-zono-cardHover text-zono-ink text-center"
        >
          Security
        </button>
        <Link
          href={openHref}
          prefetch={false}
          onClick={closeMenu}
          className="px-3.5 py-2.5 rounded-xl bg-[#00D563] text-[#062B22] text-center font-bold"
        >
          {hasSession ? 'Dashboard' : 'Login / Sign Up'}
        </Link>
        <button
          type="button"
          onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
          className="px-3.5 py-2.5 rounded-xl bg-zono-midnight hover:bg-zono-cardHover text-zono-ink flex items-center justify-center gap-1.5"
        >
          {resolvedTheme === 'dark' ? (
            <>
              <Sun className="w-4 h-4 text-[#00D563]" />
              <span>Light Mode</span>
            </>
          ) : (
            <>
              <Moon className="w-4 h-4 text-[#073D2E]" />
              <span>Dark Mode</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}

export function LandingHeroActions() {
  const { openHref, isStandalone, triggerInstall } = useLandingCtx();
  return (
    <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-1">
      <Link
        href={openHref}
        prefetch={false}
        className="inline-flex items-center justify-center gap-1.5 px-5 sm:px-6 py-2.5 sm:py-3 rounded-full bg-[#00D563] hover:bg-[#00BE57] text-[#062B22] font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap"
        data-testid="landing-hero-open"
      >
        <span>Open ZONO</span>
        <ArrowUpRight className="w-4 h-4 stroke-[2.25]" />
      </Link>

      {!isStandalone ? (
        <button
          type="button"
          onClick={triggerInstall}
          className="inline-flex items-center justify-center gap-2 px-5 sm:px-6 py-2.5 sm:py-3 rounded-full border border-white/80 bg-black/25 hover:bg-black/40 text-white font-semibold text-xs sm:text-sm backdrop-blur-sm transition-colors whitespace-nowrap"
          data-testid="landing-hero-download"
        >
          <Download className="w-4 h-4" />
          <span>Download App</span>
        </button>
      ) : (
        <Link
          href="/chat"
          prefetch={false}
          className="inline-flex items-center justify-center gap-2 px-5 sm:px-6 py-2.5 sm:py-3 rounded-full border border-white/80 bg-black/25 hover:bg-black/40 text-white font-semibold text-xs sm:text-sm backdrop-blur-sm transition-colors whitespace-nowrap"
        >
          <CheckCircle2 className="w-4 h-4 text-[#00D563]" />
          <span>Open Chats</span>
        </Link>
      )}
    </div>
  );
}

export function LandingFooterLinks() {
  const { openInfo, triggerInstall } = useLandingCtx();
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 mt-7 text-xs sm:text-sm text-white/85 font-medium">
      <Link href="#features" className="hover:text-white transition-colors">
        Features
      </Link>
      <button
        type="button"
        onClick={() => openInfo('security')}
        className="hover:text-white transition-colors"
      >
        Security
      </button>
      <button
        type="button"
        onClick={triggerInstall}
        className="hover:text-white transition-colors"
      >
        Download
      </button>
      <button
        type="button"
        onClick={() => openInfo('help')}
        className="hover:text-white transition-colors"
      >
        Help
      </button>
      <Link href="#intro" className="hover:text-white transition-colors">
        About
      </Link>
      <button
        type="button"
        onClick={() => openInfo('privacy')}
        className="hover:text-white transition-colors"
      >
        Privacy
      </button>
      <button
        type="button"
        onClick={() => openInfo('terms')}
        className="hover:text-white transition-colors"
      >
        Terms
      </button>
    </div>
  );
}
