'use client';

import React from 'react';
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
} from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { InstallAppButton } from '@/components/pwa/InstallAppButton';
import { useTheme } from '@/lib/theme-context';

export default function LandingPage() {
  const { resolvedTheme, setTheme } = useTheme();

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
    <div className="min-h-screen bg-zono-midnight text-zono-softWhite flex flex-col selection:bg-zono-neonPink selection:text-white">
      {/* Top Navigation Bar */}
      <nav className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-5 flex items-center justify-between gap-3 z-20">
        <Logo size="md" href="/" />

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

        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
            className="p-2 rounded-full bg-zono-card border border-zono-border text-zono-muted hover:text-zono-neonPink transition-colors"
            title={resolvedTheme === 'dark' ? 'Switch to Romantic Light' : 'Switch to Dark Mode'}
            aria-label="Toggle theme"
          >
            {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <InstallAppButton variant="compact" label="Install App" />

          <Link
            href="/login"
            className="text-sm font-semibold text-zono-muted hover:text-zono-ink transition-colors hidden sm:block px-2"
          >
            Login
          </Link>
          <Link
            href="/register"
            className="neon-btn-primary px-4 sm:px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold text-white flex items-center gap-1.5"
          >
            <span>Get Started</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </nav>

      {/* Hero Section */}
      <section id="hero" className="relative w-full max-w-7xl mx-auto px-4 sm:px-6 pt-2 pb-12 flex-1 flex flex-col justify-center">
        <div className="absolute top-1/4 left-1/3 w-96 h-96 bg-zono-royalViolet/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute top-1/3 right-1/4 w-96 h-96 bg-zono-neonPink/15 rounded-full blur-3xl pointer-events-none" />

        <div className="relative rounded-3xl overflow-hidden border border-zono-border bg-gradient-to-br from-zono-surface via-zono-card to-zono-deepPurple/60 backdrop-blur-xl shadow-2xl p-6 sm:p-10 lg:p-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-5 z-10">
              <div className="space-y-2">
                <h1 className="text-5xl sm:text-7xl font-black tracking-tight gradient-text-pink">
                  ZONO
                </h1>
                <h2 className="text-2xl sm:text-4xl font-bold text-zono-ink tracking-tight leading-snug">
                  Your Space. Your People.
                  <br />
                  <span className="gradient-text">
                    Your Moments.
                  </span>
                </h2>
                <p className="text-sm sm:text-base font-semibold text-zono-neonPink tracking-wide pt-1">
                  Chat • Love Notes • Memories
                </p>
              </div>

              <p className="text-zono-muted text-sm sm:text-base max-w-lg leading-relaxed">
                Create your own private little world. Connect intimately with real-time chat, voice messages, shared memories, and couples-only moments.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/register"
                  className="neon-btn-primary px-7 py-3.5 rounded-full font-bold text-white flex items-center gap-2 text-sm sm:text-base"
                >
                  <span>Start Now</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>

                <InstallAppButton variant="soft" label="Take Love With You" className="px-5 py-3.5 rounded-full text-sm font-bold" />

                <Link
                  href="#features"
                  className="px-5 py-3.5 rounded-full font-semibold text-zono-ink bg-zono-surfaceLight hover:bg-zono-cardHover border border-zono-border transition-colors flex items-center gap-2 text-sm"
                >
                  <Play className="w-4 h-4 fill-current text-zono-neonPink" />
                  <span>Explore</span>
                </Link>
              </div>

              <p className="text-xs text-zono-muted">
                Your private space, just one tap away — no Play Store or App Store needed.
              </p>

              <div className="pt-1 flex items-center gap-2 text-xs sm:text-sm italic text-zono-neonPink font-medium">
                <span>Some connections are meant to be private...</span>
                <Heart className="w-4 h-4 fill-current inline" />
              </div>
            </div>

            <div className="lg:col-span-5 relative flex justify-center items-center">
              <div className="relative w-full max-w-md aspect-[4/3] rounded-2xl overflow-hidden border border-zono-neonPink/40 shadow-2xl group">
                <img
                  src="https://images.unsplash.com/photo-1518199266791-5375a83190b7?w=1000&auto=format&fit=crop&q=85"
                  alt="Couple under romantic sky"
                  className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#25143F]/85 via-transparent to-[#8B2BE2]/20" />
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <svg viewBox="0 0 200 200" className="w-4/5 h-4/5 heart-glow" fill="none">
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
                <div className="absolute bottom-4 left-4 right-4 bg-[#100D1D]/75 backdrop-blur-md px-4 py-2 rounded-xl border border-white/15 text-center">
                  <span className="text-xs font-semibold text-pink-100">
                    A little world, just for two.
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Cards */}
      <section id="features" className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
          {features.map((feat, idx) => {
            const Icon = feat.icon;
            return (
              <div key={idx} className="glass-panel glass-panel-hover p-4 rounded-2xl flex flex-col items-center text-center group">
                <div className="w-10 h-10 rounded-xl bg-zono-surfaceLight border border-zono-neonPink/30 flex items-center justify-center text-zono-neonPink mb-3 group-hover:scale-110 transition-transform">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-bold text-zono-ink mb-1">{feat.title}</h3>
                <p className="text-xs text-zono-muted">{feat.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Romantic Banner Strip */}
      <section id="about" className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-6">
        <div className="relative rounded-2xl bg-gradient-to-r from-zono-deepPurple via-zono-surface to-zono-deepPurple border border-zono-border p-6 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="space-y-1 text-center md:text-left">
            <h4 className="text-lg font-black tracking-wider gradient-text-pink">ZONO</h4>
            <p className="text-sm text-zono-softWhite font-medium italic">
              More than a chat... It&apos;s your private world. ♡
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <InstallAppButton variant="soft" label="Install App" />
            <Link href="/register" className="neon-btn-primary px-6 py-2.5 rounded-full text-xs font-bold text-white flex items-center gap-1.5">
              <span>Create Your Space</span>
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="w-full border-t border-zono-border py-8 px-4 sm:px-6 mt-auto">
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
