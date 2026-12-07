'use client';

import React from 'react';
import Link from 'next/link';
import { Sun, Moon, Download, MessageCircle, Heart, Sparkles } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { useTheme } from '@/lib/theme-context';
import { usePWA } from '@/lib/pwa-context';

interface AuthSunsetShellProps {
  activeTab: 'login' | 'register';
  children: React.ReactNode;
}

export function AuthSunsetShell({ activeTab, children }: AuthSunsetShellProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  return (
    <div className="min-h-[100dvh] w-full max-w-full overflow-x-clip relative flex flex-col items-center justify-between px-3.5 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] bg-[#EED0D6] dark:bg-[#141118]">
      {/* Scoped Light & Dark Sunset Mountains + Reflective Lake Backdrop (zero external bloat) */}
      <div aria-hidden="true" className="fixed inset-0 pointer-events-none select-none z-0 overflow-hidden">
        <picture className="block dark:hidden w-full h-full">
          <source
            type="image/avif"
            srcSet="/images/auth-sunset-light-640.avif 640w, /images/auth-sunset-light-1280.avif 1280w"
            sizes="100vw"
          />
          <img
            src="/images/auth-sunset-light-1280.webp"
            alt=""
            fetchPriority="high"
            decoding="async"
            className="w-full h-full object-cover object-bottom"
          />
        </picture>

        <picture className="hidden dark:block w-full h-full">
          <source
            type="image/avif"
            srcSet="/images/auth-sunset-dark-640.avif 640w, /images/auth-sunset-dark-1280.avif 1280w"
            sizes="100vw"
          />
          <img
            src="/images/auth-sunset-dark-1280.webp"
            alt=""
            fetchPriority="high"
            decoding="async"
            className="w-full h-full object-cover object-bottom"
          />
        </picture>
      </div>

      {/* Top-Right Light / Dark Mode Toggle */}
      <button
        type="button"
        onClick={() => {
          const currentlyDark =
            typeof document !== 'undefined' && document.documentElement.classList.contains('theme-dark');
          setTheme(currentlyDark ? 'light' : 'dark');
        }}
        className="fixed top-[max(0.9rem,env(safe-area-inset-top))] right-3.5 sm:top-5 sm:right-5 z-30 w-10 h-10 rounded-full bg-white/65 dark:bg-[#231C26]/85 border border-white/85 dark:border-white/15 backdrop-blur-md text-[#6B1938] dark:text-[#F5EDEF] shadow-sm flex items-center justify-center hover:scale-105 transition-transform motion-reduce:transition-none"
        aria-label="Toggle theme"
      >
        <Sun className="w-4 h-4 hidden dark:block" />
        <Moon className="w-4 h-4 block dark:hidden" />
      </button>

      {/* Top Spacer for Balanced Vertical Centering on Desktop & Tablet */}
      <div className="w-full flex flex-col items-center relative z-10 my-auto py-2 sm:py-4">
        {/* Centered Approved Pink ZONO Icon, Brand Name & Tagline */}
        <div className="mb-4 sm:mb-5 text-center max-w-full px-2 flex flex-col items-center">
          <div className="rounded-2xl shadow-[0_10px_26px_rgba(124,25,57,0.30)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.45)]">
            <Logo size="xl" showText={false} href="/" />
          </div>
          <h1 className="mt-2.5 text-[28px] sm:text-[32px] font-black tracking-[0.06em] text-[#351320] dark:text-[#F8EFF2] leading-none select-none">
            ZONO
          </h1>
          <p className="mt-1.5 text-[10.5px] sm:text-xs font-medium tracking-[0.14em] uppercase text-[#562839] dark:text-[#D8BBC5]">
            A Little World, Just For Two. ♡
          </p>
          <div className="mt-2 flex items-center justify-center gap-2 select-none" aria-hidden="true">
            <span className="h-px w-10 bg-[#8F4A61]/35 dark:bg-[#D9A1AC]/30" />
            <span className="text-[10px] leading-none text-[#7B1E3E] dark:text-[#E2A5B5]">♥</span>
            <span className="h-px w-10 bg-[#8F4A61]/35 dark:bg-[#D9A1AC]/30" />
          </div>
        </div>

        {/* Translucent Glassmorphic Authentication Card */}
        <div className="w-full max-w-[404px] rounded-[28px] p-5 sm:p-7 bg-gradient-to-b from-[#FDF5F7]/75 via-[#FBEBEF]/66 to-[#F8DFE7]/72 dark:bg-none dark:bg-[#19151C]/80 border border-white/85 dark:border-[#D9A1AC]/20 backdrop-blur-xl shadow-[0_22px_50px_-10px_rgba(104,35,61,0.22),inset_0_1px_0_rgba(255,255,255,0.88)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.58),inset_0_1px_0_rgba(255,255,255,0.08)] relative z-10">
          {/* Segmented Pill Switcher: Login | Sign Up */}
          <div className="flex p-1 rounded-full bg-white/55 dark:bg-[#241E28]/90 border border-white/80 dark:border-white/10 shadow-inner mb-5">
            {activeTab === 'login' ? (
              <>
                <span
                  aria-current="page"
                  className="flex-1 py-2 text-xs sm:text-[13px] font-bold rounded-full text-center text-white shadow-[0_4px_14px_rgba(110,23,52,0.38)] select-none"
                  style={{ background: 'linear-gradient(180deg, #9E2A50 0%, #681330 100%)' }}
                >
                  Login
                </span>
                <Link
                  href="/register"
                  className="flex-1 py-2 text-xs sm:text-[13px] font-semibold rounded-full text-center text-[#4D2434] dark:text-[#D5C3CB] hover:text-[#2E101C] dark:hover:text-white transition-colors motion-reduce:transition-none"
                >
                  Sign Up
                </Link>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="flex-1 py-2 text-xs sm:text-[13px] font-semibold rounded-full text-center text-[#4D2434] dark:text-[#D5C3CB] hover:text-[#2E101C] dark:hover:text-white transition-colors motion-reduce:transition-none"
                >
                  Login
                </Link>
                <span
                  aria-current="page"
                  className="flex-1 py-2 text-xs sm:text-[13px] font-bold rounded-full text-center text-white shadow-[0_4px_14px_rgba(110,23,52,0.38)] select-none"
                  style={{ background: 'linear-gradient(180deg, #9E2A50 0%, #681330 100%)' }}
                >
                  Sign Up
                </span>
              </>
            )}
          </div>

          {children}
        </div>

        {/* Non-Interactive Decorative Branding Feature Strip matching Reference */}
        <div
          aria-hidden="true"
          className="mt-5 w-full max-w-[380px] flex items-center justify-center gap-2.5 min-[360px]:gap-4 sm:gap-5 px-2 text-[#572638] dark:text-[#DEC8D0] select-none"
        >
          <div className="flex flex-col items-center gap-1 min-w-0">
            <MessageCircle className="w-[18px] h-[18px] stroke-[1.75]" />
            <span className="text-[10.5px] font-medium tracking-wide">Chat</span>
          </div>
          <span className="h-5 w-px bg-[#8F4A61]/25 dark:bg-white/15 shrink-0" />
          <div className="flex flex-col items-center gap-1 min-w-0">
            <Heart className="w-[18px] h-[18px] stroke-[1.75]" />
            <span className="text-[10.5px] font-medium tracking-wide">Share</span>
          </div>
          <span className="h-5 w-px bg-[#8F4A61]/25 dark:bg-white/15 shrink-0" />
          <div className="flex flex-col items-center gap-1 min-w-0">
            <svg viewBox="0 0 24 24" className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="1.75">
              <circle cx="9.5" cy="13.5" r="4.5" />
              <circle cx="14.5" cy="13.5" r="4.5" />
              <circle cx="12" cy="9" r="4.5" />
            </svg>
            <span className="text-[10.5px] font-medium tracking-wide">Connect</span>
          </div>
          <span className="h-5 w-px bg-[#8F4A61]/25 dark:bg-white/15 shrink-0" />
          <div className="flex flex-col items-center gap-1 min-w-0">
            <Sparkles className="w-[18px] h-[18px] stroke-[1.75]" />
            <span className="text-[10.5px] font-medium tracking-wide">Together</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AuthDownloadAppButton() {
  const { isStandalone, triggerInstall } = usePWA();
  if (isStandalone) return null;

  return (
    <button
      type="button"
      onClick={() => triggerInstall()}
      className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-full bg-white/60 dark:bg-[#241E28]/90 border border-white/85 dark:border-white/15 text-xs font-bold text-[#351724] dark:text-[#F5EDEF] shadow-sm hover:bg-white/80 dark:hover:bg-[#2C2431] transition-colors motion-reduce:transition-none"
      title="Your private space, just one tap away."
    >
      <Download className="w-3.5 h-3.5 text-[#7D1D3E] dark:text-[#E2A5B5] shrink-0" />
      <span className="whitespace-nowrap">Download ZONO App</span>
      <span className="h-3.5 w-px bg-[#8F4A61]/30 dark:bg-white/20 shrink-0" aria-hidden="true" />
      {/* Platform badges cleanly decorative beside CTA */}
      <span className="flex items-center gap-1.5 text-[#5D2438] dark:text-[#D9C0C8] shrink-0" aria-hidden="true">
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current">
          <path d="M17.523 15.3414c-.5511 0-.9993-.4486-.9993-.9997s.4483-.9993.9993-.9993c.5511 0 .9993.4483.9993.9993.0001.5511-.4482.9997-.9993.9997m-11.046 0c-.5511 0-.9993-.4486-.9993-.9997s.4482-.9993.9993-.9993c.5511 0 .9993.4483.9993.9993 0 .5511-.4483.9997-.9993.9997m11.4045-6.02l1.9973-3.4592a.416.416 0 00-.1521-.5676.416.416 0 00-.5676.1521l-2.0223 3.503C15.5902 8.2439 13.8533 7.8508 12 7.8508s-3.5902.3931-5.1367 1.0989L4.841 5.4467a.4161.4161 0 00-.5677-.1521.4157.4157 0 00-.1521.5676l1.9973 3.4592C2.6889 11.1867.3432 14.6589 0 18.761h24c-.3435-4.1021-2.6892-7.5743-6.1185-9.4396" />
        </svg>
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current">
          <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
        </svg>
      </span>
    </button>
  );
}
