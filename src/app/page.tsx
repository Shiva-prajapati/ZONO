'use client';

import React, { useState, useRef, useCallback } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCheck,
  CheckCircle2,
  Download,
  Heart,
  Lock,
  Menu,
  Moon,
  MoreVertical,
  Phone,
  ShieldCheck,
  Sun,
  Video,
  X,
  Zap,
} from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { useAuth } from '@/lib/auth-context';
import { usePWA } from '@/lib/pwa-context';
import { useTheme } from '@/lib/theme-context';
import { useDismissibleMenu } from '@/lib/use-dismissible';

type InfoSheetTopic = 'security' | 'help' | 'privacy' | 'terms' | null;

const INFO_CONTENT: Record<
  Exclude<InfoSheetTopic, null>,
  { title: string; points: string[] }
> = {
  security: {
    title: 'Security & Private Access',
    points: [
      'Every conversation on ZONO is protected by Supabase Row Level Security (RLS), ensuring only the two participants can access their messages and media.',
      'Media uploads are stored in access-controlled buckets with short-lived signed URLs.',
      'You can block contacts, customize read receipts, and permanently delete your account from Settings at any time.',
    ],
  },
  help: {
    title: 'Help & Getting Started',
    points: [
      'Tap Open ZONO to sign in or create your account using your mobile number.',
      'Use Search People inside the app to find your partner by their @username and start a private chat.',
      'Tap Download App to install ZONO directly onto your Android, iPhone (via Safari Share → Add to Home Screen), or desktop.',
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    points: [
      'ZONO displays zero third-party advertisements and never sells or shares your personal messages.',
      'Custom chat wallpapers are private to your own account and never alter your partner’s screen.',
      'Notification message previews can be turned off under Settings → Notifications & Sounds.',
    ],
  },
  terms: {
    title: 'Terms of Use',
    points: [
      'ZONO is designed for respectful, private one-to-one communication.',
      'You remain the owner of the photos, notes, and messages you share.',
      'Accounts found abusing spam, harassment, or automated scraping protections may be restricted.',
    ],
  },
};

export default function LandingPage() {
  const { currentUser } = useAuth();
  const { isStandalone, triggerInstall } = usePWA();
  const { resolvedTheme, setTheme } = useTheme();

  const [menuOpen, setMenuOpen] = useState(false);
  const [infoTopic, setInfoTopic] = useState<InfoSheetTopic>(null);

  const menuDrawerRef = useRef<HTMLDivElement | null>(null);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  useDismissibleMenu({
    menuId: 'landing-nav-drawer',
    isOpen: menuOpen,
    onClose: closeMenu,
    containerRef: menuDrawerRef,
    triggerRef: menuTriggerRef,
  });

  const openHref = currentUser ? '/dashboard' : '/login';

  const features = [
    {
      title: 'Private & Secure',
      description: 'Your chats stay between you two.',
      icon: Lock,
    },
    {
      title: 'Real-time Messaging',
      description: 'Send and receive messages instantly.',
      icon: Zap,
    },
    {
      title: 'Couple Space',
      description: 'Share memories, notes and special moments.',
      icon: Heart,
    },
  ];

  return (
    <div className="min-h-[100dvh] w-full max-w-full overflow-x-clip bg-zono-midnight text-zono-ink flex flex-col">
      {/* Sticky Minimal Header */}
      <header className="sticky top-0 z-30 w-full bg-zono-midnight/95 backdrop-blur-md border-b border-zono-border/40 safe-top">
        <nav className="max-w-6xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              ref={menuTriggerRef}
              data-dismiss-trigger="landing-nav-drawer"
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="p-2 -ml-1.5 rounded-full text-zono-ink hover:bg-zono-cardHover transition-colors shrink-0"
              aria-label="Toggle navigation menu"
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            <Logo size="sm" href="/" />
          </div>

          <div className="hidden md:flex items-center gap-7 text-sm font-medium text-zono-muted">
            <Link href="#features" className="hover:text-zono-ink transition-colors">
              Features
            </Link>
            <button
              type="button"
              onClick={() => setInfoTopic('security')}
              className="hover:text-zono-ink transition-colors"
            >
              Security
            </button>
            <Link href="#intro" className="hover:text-zono-ink transition-colors">
              About
            </Link>
            <button
              type="button"
              onClick={() => setInfoTopic('help')}
              className="hover:text-zono-ink transition-colors"
            >
              Help
            </button>
          </div>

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
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#00D563] hover:bg-[#00BE57] text-[#062B22] flex items-center justify-center transition-colors shrink-0"
              aria-label="Open ZONO"
              title="Open ZONO"
            >
              <ArrowUpRight className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.25]" />
            </Link>
          </div>
        </nav>

        {/* Outside-touch Dismissible Hamburger Drawer */}
        {menuOpen && (
          <div
            ref={menuDrawerRef}
            className="border-t border-zono-border bg-zono-surface shadow-xl px-4 py-4 space-y-3"
          >
            <div className="max-w-6xl mx-auto grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs sm:text-sm font-semibold">
              <Link
                href="#features"
                onClick={() => setMenuOpen(false)}
                className="px-3.5 py-2.5 rounded-xl bg-zono-midnight hover:bg-zono-cardHover text-zono-ink text-center"
              >
                Features
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setInfoTopic('security');
                }}
                className="px-3.5 py-2.5 rounded-xl bg-zono-midnight hover:bg-zono-cardHover text-zono-ink text-center"
              >
                Security
              </button>
              <Link
                href={openHref}
                onClick={() => setMenuOpen(false)}
                className="px-3.5 py-2.5 rounded-xl bg-[#00D563] text-[#062B22] text-center font-bold"
              >
                {currentUser ? 'Dashboard' : 'Login / Sign Up'}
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
        )}
      </header>

      {/* Hero Section */}
      <section id="hero" className="w-full max-w-6xl mx-auto px-3 sm:px-6 pt-2 pb-8 sm:pt-4 sm:pb-12">
        <div className="relative w-full rounded-[26px] sm:rounded-[32px] overflow-hidden min-h-[370px] min-[400px]:min-h-[410px] sm:min-h-[470px] lg:min-h-[510px] flex items-end sm:items-center shadow-sm">
          <img
            src="/images/hero-couple.jpg"
            alt="Happy couple sharing messages together on ZONO"
            className="absolute inset-0 w-full h-full object-cover object-[72%_center] sm:object-center"
          />

          {/* Subtle clean dark gradient scrim for crisp white typography readability */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(95deg, rgba(6, 43, 34, 0.86) 0%, rgba(6, 43, 34, 0.56) 46%, rgba(6, 43, 34, 0.14) 100%), linear-gradient(180deg, rgba(6, 43, 34, 0.12) 0%, rgba(6, 43, 34, 0.52) 100%)',
            }}
          />

          <div className="relative z-10 w-full max-w-xl p-5 sm:p-10 lg:p-14 space-y-4">
            <h1 className="text-[36px] min-[380px]:text-[42px] sm:text-5xl lg:text-[56px] font-bold text-white tracking-tight leading-[1.06]">
              Message
              <br />
              privately
            </h1>

            <p className="text-sm sm:text-base text-white/90 max-w-[300px] sm:max-w-sm leading-relaxed font-normal">
              Simple, reliable, private messaging for two — with the person who matters most.
            </p>

            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-1">
              <Link
                href={openHref}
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
                  className="inline-flex items-center justify-center gap-2 px-5 sm:px-6 py-2.5 sm:py-3 rounded-full border border-white/80 bg-black/25 hover:bg-black/40 text-white font-semibold text-xs sm:text-sm backdrop-blur-sm transition-colors whitespace-nowrap"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#00D563]" />
                  <span>Open Chats</span>
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Introduction Section */}
      <section id="intro" className="w-full max-w-2xl mx-auto px-5 sm:px-6 pt-3 pb-7 sm:pt-4 sm:pb-10 text-center">
        <h2 className="text-[28px] sm:text-4xl font-bold text-zono-ink tracking-tight leading-tight">
          A private space
          <br className="sm:hidden" /> just for two
        </h2>
        <p className="text-sm sm:text-base text-zono-muted mt-3 leading-relaxed max-w-md mx-auto">
          Chat, share notes, photos and more with your special one — safely and privately.
        </p>
      </section>

      {/* Clean Minimal Features Section (No Boxed Cards or Clutter) */}
      <section id="features" className="w-full max-w-xl lg:max-w-4xl mx-auto px-5 sm:px-6 pb-10 sm:pb-14">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-8">
          {features.map((feat) => {
            const Icon = feat.icon;
            return (
              <div key={feat.title} className="flex items-start lg:flex-col gap-4 lg:gap-3">
                <div className="w-11 h-11 rounded-xl bg-[#DCF3E3] dark:bg-[#0B4D3B] text-[#073D2E] dark:text-[#00D563] flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5 stroke-[1.9]" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-zono-ink leading-snug">
                    {feat.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-zono-muted mt-0.5 leading-relaxed">
                    {feat.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Realistic Smartphone Chat Preview */}
      <section className="w-full max-w-xl mx-auto px-3 sm:px-6 pt-2 flex-1 flex items-end justify-center overflow-hidden">
        <div className="w-full rounded-t-[150px] sm:rounded-t-[190px] bg-[#DCF3E3]/75 dark:bg-[#073D2E]/55 pt-8 sm:pt-10 px-6 sm:px-12 flex justify-center overflow-hidden">
          <div className="w-full max-w-[295px] sm:max-w-[320px] bg-[#062B22] rounded-t-[34px] border-t-[6px] border-x-[6px] border-[#101820] shadow-xl -rotate-2 translate-y-2 overflow-hidden">
            {/* Mock Phone Status Bar */}
            <div className="bg-[#073D2E] px-5 pt-2.5 pb-1.5 flex items-center justify-between text-[10px] font-semibold text-white/90">
              <span>8:29</span>
              <div className="w-16 h-3.5 rounded-full bg-[#101820]" aria-hidden="true" />
              <div className="flex items-center gap-1">
                <span className="inline-block w-3 h-2 border border-white/80 rounded-[2px]" />
              </div>
            </div>

            {/* Deep Forest Green Chat Header */}
            <div className="bg-[#073D2E] px-3 py-2.5 flex items-center justify-between gap-2 text-white border-b border-white/10">
              <div className="flex items-center gap-2 min-w-0">
                <ArrowLeft className="w-4 h-4 text-white/90 shrink-0" />
                <div className="w-7 h-7 rounded-full bg-[#00D563]/20 border border-[#00D563]/50 flex items-center justify-center text-[11px] font-bold text-[#DCF3E3] shrink-0">
                  M
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate leading-tight">My Love ❤️</div>
                  <div className="text-[10px] text-[#00D563] flex items-center gap-1 font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#00D563] inline-block" />
                    <span>Online</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2.5 text-white/85 shrink-0">
                <Video className="w-3.5 h-3.5" />
                <Phone className="w-3.5 h-3.5" />
                <MoreVertical className="w-3.5 h-3.5" />
              </div>
            </div>

            {/* Sample Dark-Green WhatsApp-Style Chat Stream */}
            <div className="bg-[#062B22] px-3.5 pt-5 pb-9 space-y-3">
              <div className="flex justify-start">
                <div className="max-w-[82%] bg-[#0D4A3A] text-white px-3 py-2 rounded-2xl rounded-tl-sm shadow-sm">
                  <div className="flex items-end gap-2">
                    <span className="text-xs sm:text-[13px]">Heyy ❤️</span>
                    <span className="text-[9px] text-white/70 flex items-center gap-0.5 shrink-0">
                      8:20 PM
                      <CheckCheck className="w-3 h-3 text-[#34B7F1]" />
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <div className="max-w-[84%] bg-[#DCF3E3] text-[#101820] px-3 py-2 rounded-2xl rounded-tr-sm shadow-sm">
                  <div className="flex items-end gap-2">
                    <span className="text-xs sm:text-[13px] font-medium">Miss you... 💕</span>
                    <span className="text-[9px] text-[#4C5C55] flex items-center gap-0.5 shrink-0">
                      8:21 PM
                      <CheckCheck className="w-3 h-3 text-[#34B7F1]" />
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Deep Forest Green Footer */}
      <footer className="w-full bg-[#073D2E] text-white py-10 sm:py-12 px-4 sm:px-6 safe-bottom">
        <div className="max-w-4xl mx-auto flex flex-col items-center text-center">
          <Logo size="md" href="/" textClassName="!text-white" />

          <p className="text-xs sm:text-sm text-white/90 mt-2.5 flex items-center justify-center gap-1.5">
            <span>Your private space for two.</span>
            <Heart className="w-3.5 h-3.5 text-white/85" />
          </p>

          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 mt-7 text-xs sm:text-sm text-white/85 font-medium">
            <Link href="#features" className="hover:text-white transition-colors">
              Features
            </Link>
            <button
              type="button"
              onClick={() => setInfoTopic('security')}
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
              onClick={() => setInfoTopic('help')}
              className="hover:text-white transition-colors"
            >
              Help
            </button>
            <Link href="#intro" className="hover:text-white transition-colors">
              About
            </Link>
            <button
              type="button"
              onClick={() => setInfoTopic('privacy')}
              className="hover:text-white transition-colors"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => setInfoTopic('terms')}
              className="hover:text-white transition-colors"
            >
              Terms
            </button>
          </div>
        </div>
      </footer>

      {/* Dismissible Info Modal for Security / Help / Privacy / Terms */}
      {infoTopic && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setInfoTopic(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-md rounded-3xl bg-zono-surface border border-zono-border p-6 space-y-4 shadow-2xl text-zono-ink"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#DCF3E3] dark:bg-[#0B4D3B] text-[#073D2E] dark:text-[#00D563] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold">{INFO_CONTENT[infoTopic].title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setInfoTopic(null)}
                className="p-1.5 rounded-full text-zono-muted hover:text-zono-ink hover:bg-zono-cardHover"
                aria-label="Close dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ul className="space-y-2.5 text-xs sm:text-sm text-zono-muted leading-relaxed">
              {INFO_CONTENT[infoTopic].points.map((pt, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#00D563] mt-2 shrink-0" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => setInfoTopic(null)}
              className="w-full py-2.5 rounded-full bg-[#00D563] hover:bg-[#00BE57] text-[#062B22] font-bold text-xs sm:text-sm transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
