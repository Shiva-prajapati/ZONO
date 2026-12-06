'use client';

import React, { Suspense, createContext, lazy, useCallback, useContext, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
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
      className="p-2 -ml-1.5 rounded-full text-white hover:bg-white/15 transition-colors shrink-0"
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
    <div className="hidden md:flex items-center gap-7 text-sm font-medium text-white/85">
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
      <Link href="#intro" className="hover:text-white transition-colors">
        About
      </Link>
      <button
        type="button"
        onClick={() => openInfo('help')}
        className="hover:text-white transition-colors"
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
          className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-full border border-white/25 bg-[#3A1926]/60 hover:bg-[#3A1926]/80 backdrop-blur-md text-xs sm:text-sm font-semibold text-white transition-colors whitespace-nowrap"
          data-testid="landing-header-download"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Download App</span>
        </button>
      ) : (
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/25 bg-[#3A1926]/65 backdrop-blur-md text-[11px] font-semibold text-white/95">
          <CheckCircle2 className="w-3.5 h-3.5 text-[#EACFC2]" />
          <span>Installed</span>
        </span>
      )}

      <Link
        href={openHref}
        prefetch={false}
        className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#DF939F] hover:bg-[#B76E79] text-[#351824] flex items-center justify-center shadow-sm transition-colors shrink-0"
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
          className="px-3.5 py-2.5 rounded-xl neon-btn-primary text-center font-bold"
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
              <Sun className="w-4 h-4 text-zono-royalViolet" />
              <span>Light Mode</span>
            </>
          ) : (
            <>
              <Moon className="w-4 h-4 text-zono-royalViolet" />
              <span>Dark Mode</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}

export function LandingHeroActions() {
  const { openHref, hasSession, isStandalone, triggerInstall } = useLandingCtx();
  const getStartedHref = hasSession ? '/dashboard' : '/register';

  return (
    <div className="w-full max-w-[330px] mx-auto space-y-2.5">
      <div className="flex items-center justify-center gap-1.5 pb-1" aria-hidden="true">
        <span className="w-1.5 h-1.5 rounded-full bg-white/95" />
        <span className="w-1.5 h-1.5 rounded-full bg-white/50" />
        <span className="w-1.5 h-1.5 rounded-full bg-white/50" />
      </div>

      <Link
        href={getStartedHref}
        prefetch={false}
        className="w-full py-3.5 px-6 rounded-full flex items-center justify-center gap-2 text-[15px] font-semibold text-white border border-white/25 shadow-lg hover:brightness-105 active:scale-[0.985] transition-all"
        style={{ background: 'linear-gradient(135deg, #D18491 0%, #8E485D 100%)' }}
        data-testid="landing-hero-open"
      >
        <span>Get Started</span>
        <ArrowRight className="w-4 h-4 stroke-[2.2]" />
      </Link>

      <Link
        href={openHref}
        prefetch={false}
        className="w-full py-3.5 px-6 rounded-full flex items-center justify-center text-[15px] font-semibold text-white bg-[#2B1922]/75 hover:bg-[#2B1922]/90 backdrop-blur-md border border-white/20 shadow-md active:scale-[0.985] transition-all"
        data-testid="landing-hero-login"
      >
        <span>{hasSession ? 'Open ZONO' : 'Log in'}</span>
      </Link>

      {!isStandalone ? (
        <button
          type="button"
          onClick={triggerInstall}
          className="w-full py-3.5 px-6 rounded-full flex items-center justify-center gap-2 text-[15px] font-semibold text-[#30242B] bg-[#F4E4E7]/95 hover:bg-[#FDF7F2] shadow-md active:scale-[0.985] transition-all"
          data-testid="landing-hero-download"
        >
          <Download className="w-4 h-4 stroke-[2.1]" />
          <span>Download App</span>
        </button>
      ) : (
        <Link
          href="/chat"
          prefetch={false}
          className="w-full py-3.5 px-6 rounded-full flex items-center justify-center gap-2 text-[15px] font-semibold text-[#30242B] bg-[#F4E4E7]/95 hover:bg-[#FDF7F2] shadow-md active:scale-[0.985] transition-all"
        >
          <CheckCircle2 className="w-4 h-4 text-[#743B50]" />
          <span>Open Chats</span>
        </Link>
      )}
    </div>
  );
}

export function LandingFooterLinks() {
  const { openInfo, triggerInstall } = useLandingCtx();
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-5 sm:gap-x-6 gap-y-2.5 mt-6 text-xs sm:text-sm text-[#EACFC2]/90 font-medium">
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
