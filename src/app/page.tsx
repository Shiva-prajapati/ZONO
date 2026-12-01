'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Shield,
  Zap,
  Camera,
  Lock,
  Sparkles,
  Heart,
  ChevronRight,
  Play,
  Sun,
  Moon,
  Menu,
  X,
} from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { InstallAppButton } from '@/components/pwa/InstallAppButton';
import { useTheme } from '@/lib/theme-context';

export default function LandingPage() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const features = [
    {
      title: 'Ultra Privacy',
      desc: 'Private couple chats with zero tracking or ads',
      icon: Shield,
    },
    {
      title: 'Instant Chat',
      desc: 'Real-time messages, ticks & live presence',
      icon: Zap,
    },
    {
      title: 'Couple Space',
      desc: 'Love notes, days counter & shared moments',
      icon: Camera,
    },
    {
      title: 'Secure & Private',
      desc: 'Protected by Row Level Security policies',
      icon: Lock,
    },
    {
      title: 'App Experience',
      desc: 'Install directly on iOS, Android & Desktop',
      icon: Sparkles,
    },
  ];

  return (
    <div className="relative min-h-[100dvh] w-full max-w-full overflow-x-clip bg-gradient-to-b from-zono-midnight via-zono-surface/40 to-zono-midnight text-zono-softWhite flex flex-col selection:bg-zono-neonPink selection:text-white">
      {/* Clipped Ambient Romantic Glows (Zero Horizontal Overflow) */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0" aria-hidden="true">
        <div className="absolute -top-24 -left-24 w-72 sm:w-[28rem] h-72 sm:h-[28rem] bg-zono-royalViolet/14 rounded-full blur-3xl" />
        <div className="absolute top-1/3 -right-24 w-72 sm:w-[28rem] h-72 sm:h-[28rem] bg-zono-neonPink/14 rounded-full blur-3xl" />
      </div>

      {/* Compact Sticky Mobile & Desktop Navigation Header */}
      <header className="sticky top-0 z-30 w-full bg-zono-midnight/85 backdrop-blur-lg border-b border-zono-border/50 safe-top">
        <nav className="w-full max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-1.5 sm:gap-3 min-w-0">
          <div className="shrink-0 flex items-center min-w-0">
            <Logo size="sm" href="/" />
          </div>

          <div className="hidden md:flex items-center gap-8 text-sm font-medium text-zono-muted">
            <Link href="#hero" className="text-zono-ink font-semibold transition-colors">
              Home
            </Link>
            <Link href="#features" className="hover:text-zono-ink transition-colors">
              Features
            </Link>
            <Link href="#about" className="hover:text-zono-ink transition-colors">
              Couple World
            </Link>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-zono-card/90 border border-zono-border text-zono-muted hover:text-zono-neonPink transition-colors flex items-center justify-center shrink-0"
              title={resolvedTheme === 'dark' ? 'Switch to Romantic Light' : 'Switch to Dark Mode'}
              aria-label="Toggle theme"
            >
              {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <InstallAppButton
              variant="compact"
              label="Install"
              className="!px-2 sm:!px-3 !py-1.5 !text-[11px] sm:!text-xs shrink-0 whitespace-nowrap"
            />

            <Link
              href="/login"
              className="text-sm font-semibold text-zono-muted hover:text-zono-ink transition-colors hidden md:block px-2 whitespace-nowrap"
            >
              Login
            </Link>

            <Link
              href="/register"
              className="neon-btn-primary px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-full text-[11px] sm:text-sm font-semibold text-white flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>Get Started</span>
              <ArrowRight className="w-3.5 h-3.5 hidden min-[380px]:inline" />
            </Link>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="md:hidden w-8 h-8 rounded-full bg-zono-card/90 border border-zono-border text-zono-ink flex items-center justify-center shrink-0"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </nav>

        {/* Compact Mobile Menu Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-zono-border/60 bg-zono-surface/95 backdrop-blur-xl px-4 py-3 space-y-2">
            <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
              <Link
                href="#hero"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-zono-card/70 text-zono-ink text-center"
              >
                Home
              </Link>
              <Link
                href="#features"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-zono-card/70 text-zono-muted hover:text-zono-ink text-center"
              >
                Features
              </Link>
              <Link
                href="#about"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-zono-card/70 text-zono-muted hover:text-zono-ink text-center"
              >
                Couple World
              </Link>
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-zono-card/70 text-zono-neonPink text-center"
              >
                Login
              </Link>
            </div>
            <InstallAppButton
              variant="soft"
              label="Install ZONO App"
              className="w-full justify-center py-2.5 text-xs"
            />
          </div>
        )}
      </header>

      {/* Seamless Edge-to-Edge Hero Section (Unboxed Native Mobile Flow) */}
      <section
        id="hero"
        className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-8 sm:pt-10 sm:pb-14 flex-1 flex flex-col justify-center"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 sm:gap-10 items-center">
          <div className="lg:col-span-7 space-y-4 sm:space-y-5 min-w-0">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-zono-neonPink/12 border border-zono-neonPink/25 text-[11px] sm:text-xs font-semibold text-zono-neonPink">
              <Heart className="w-3.5 h-3.5 fill-current shrink-0" />
              <span>Private Sanctuary for Two</span>
            </div>

            <div className="space-y-1.5 sm:space-y-2">
              <h1 className="text-4xl min-[360px]:text-5xl sm:text-7xl font-black tracking-tight gradient-text-pink">
                ZONO
              </h1>
              <h2 className="text-2xl min-[360px]:text-[28px] sm:text-4xl lg:text-5xl font-bold text-zono-ink tracking-tight leading-tight">
                Your Space. Your People.
                <br />
                <span className="gradient-text">Your Moments.</span>
              </h2>
              <p className="text-xs sm:text-base font-semibold text-zono-neonPink tracking-wide pt-1">
                Chat • Love Notes • Memories
              </p>
            </div>

            <p className="text-zono-muted text-sm sm:text-base max-w-lg leading-relaxed">
              Create your own private little world. Connect intimately with real-time chat, voice messages, shared memories, and couples-only moments.
            </p>

            <div className="flex flex-col min-[400px]:flex-row flex-wrap items-stretch min-[400px]:items-center gap-2.5 sm:gap-3 pt-1">
              <Link
                href="/register"
                className="neon-btn-primary px-6 py-3 rounded-full font-bold text-white flex items-center justify-center gap-2 text-sm sm:text-base"
              >
                <span>Start Now</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </Link>

              <InstallAppButton
                variant="soft"
                label="Take Love With You"
                className="px-5 py-3 rounded-full text-sm font-bold justify-center"
              />

              <Link
                href="#features"
                className="px-5 py-3 rounded-full font-semibold text-zono-ink bg-zono-surface/80 hover:bg-zono-cardHover border border-zono-border transition-colors flex items-center justify-center gap-2 text-sm"
              >
                <Play className="w-4 h-4 fill-current text-zono-neonPink shrink-0" />
                <span>Explore</span>
              </Link>
            </div>

            <p className="text-xs text-zono-muted leading-relaxed">
              Your private space, just one tap away — no Play Store or App Store needed.
            </p>

            <div className="pt-0.5 flex items-center gap-2 text-xs sm:text-sm italic text-zono-neonPink font-medium">
              <span>Some connections are meant to be private...</span>
              <Heart className="w-4 h-4 fill-current shrink-0" />
            </div>
          </div>

          <div className="lg:col-span-5 relative flex justify-center items-center w-full min-w-0">
            <div className="relative w-full max-w-lg aspect-[4/3] rounded-2xl overflow-hidden group shadow-lg shadow-zono-neonPink/10">
              <img
                src="https://images.unsplash.com/photo-1518199266791-5375a83190b7?w=1000&auto=format&fit=crop&q=85"
                alt="Couple under romantic sky"
                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#25143F]/80 via-transparent to-[#8B2BE2]/15" />
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <svg viewBox="0 0 200 200" className="w-3/4 h-3/4 heart-glow" fill="none">
                  <path
                    d="M100 170C100 170 20 120 20 65C20 35 45 15 75 25C90 30 100 45 100 45C100 45 110 30 125 25C155 15 180 35 180 65C180 120 100 170 100 170Z"
                    stroke="url(#neonHeartGrad)"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                  />
                  <defs>
                    <linearGradient id="neonHeartGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#8B2BE2" />
                      <stop offset="50%" stopColor="#F02C9B" />
                      <stop offset="100%" stopColor="#FF66C4" />
                    </linearGradient>
                  </defs>
                </svg>
              </div>
              <div className="absolute bottom-3 left-3 right-3 bg-[#100D1D]/75 backdrop-blur-md px-3.5 py-2 rounded-xl border border-white/15 text-center">
                <span className="text-xs font-semibold text-pink-100">
                  A little world, just for two.
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Cards */}
      <section id="features" className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
          {features.map((feat, idx) => {
            const Icon = feat.icon;
            return (
              <div key={idx} className="glass-panel glass-panel-hover p-3.5 sm:p-4 rounded-2xl flex flex-col items-center text-center group">
                <div className="w-10 h-10 rounded-xl bg-zono-surfaceLight border border-zono-neonPink/30 flex items-center justify-center text-zono-neonPink mb-2.5 group-hover:scale-110 transition-transform">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-bold text-zono-ink mb-1">{feat.title}</h3>
                <p className="text-xs text-zono-muted leading-relaxed">{feat.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Seamless Full-Width Romantic Strip */}
      <section id="about" className="relative z-10 w-full border-y border-zono-border/60 bg-gradient-to-r from-zono-deepPurple/65 via-zono-surface/85 to-zono-deepPurple/65 py-6 sm:py-8 px-4 sm:px-6 lg:px-8 mt-4">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4 sm:gap-6">
          <div className="space-y-1 text-center md:text-left">
            <h4 className="text-lg font-black tracking-wider gradient-text-pink">ZONO</h4>
            <p className="text-sm text-zono-softWhite font-medium italic">
              More than a chat... It&apos;s your private world. ♡
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <InstallAppButton variant="soft" label="Install App" />
            <Link href="/register" className="neon-btn-primary px-6 py-2.5 rounded-full text-xs font-bold text-white flex items-center gap-1.5">
              <span>Create Your Space</span>
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="relative z-10 w-full py-6 sm:py-8 px-4 sm:px-6 lg:px-8 mt-auto">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zono-muted">
          <div className="flex items-center gap-2">
            <Logo size="sm" href="/" showText={false} />
            <span>© 2026 ZONO. Private Couple Messaging.</span>
          </div>
          <div className="flex items-center gap-6">
            <Link href="/login" className="hover:text-zono-ink transition-colors">Login</Link>
            <Link href="/register" className="hover:text-zono-ink transition-colors">Sign Up</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
