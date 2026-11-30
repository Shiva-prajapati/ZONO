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
} from 'lucide-react';
import { Logo } from '@/components/ui/Logo';

export default function LandingPage() {
  const features = [
    {
      title: 'Ultra Privacy',
      desc: 'Your data is safe with zero tracking or ads',
      icon: Shield,
    },
    {
      title: 'Instant Chat',
      desc: 'Real-time messaging with instant delivery',
      icon: Zap,
    },
    {
      title: 'Share Moments',
      desc: 'Photos & memories kept safe just for two',
      icon: Camera,
    },
    {
      title: 'Secure & Private',
      desc: 'Only you & your partner have access',
      icon: Lock,
    },
    {
      title: 'Premium Experience',
      desc: 'Beautiful & smooth neon aesthetic',
      icon: Sparkles,
    },
  ];

  return (
    <div className="min-h-screen bg-zono-midnight text-zono-softWhite flex flex-col selection:bg-zono-neonPink selection:text-white">
      {/* Top Navigation Bar matching reference */}
      <nav className="w-full max-w-7xl mx-auto px-6 py-6 flex items-center justify-between z-20">
        <Logo size="md" href="/" />

        {/* Desktop Menu */}
        <div className="hidden md:flex items-center gap-8 text-sm font-medium text-zono-muted">
          <Link href="#hero" className="text-white transition-colors">
            Home
          </Link>
          <Link href="#about" className="hover:text-white transition-colors">
            About
          </Link>
          <Link href="#features" className="hover:text-white transition-colors">
            Features
          </Link>
          <Link href="#privacy" className="hover:text-white transition-colors">
            Privacy
          </Link>
        </div>

        {/* CTA Button */}
        <div className="flex items-center gap-4">
          <Link
            href="/login"
            className="text-sm font-medium text-zono-muted hover:text-white transition-colors hidden sm:block"
          >
            Login
          </Link>
          <Link
            href="/register"
            className="neon-btn-primary px-5 py-2.5 rounded-full text-sm font-semibold text-white flex items-center gap-2"
          >
            <span>Get Started</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </nav>

      {/* Hero Section matching screenshot */}
      <section id="hero" className="relative w-full max-w-7xl mx-auto px-6 pt-4 pb-16 flex-1 flex flex-col justify-center">
        {/* Glow ambient background circles */}
        <div className="absolute top-1/4 left-1/3 w-96 h-96 bg-zono-royalViolet/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute top-1/3 right-1/4 w-96 h-96 bg-zono-neonPink/20 rounded-full blur-3xl pointer-events-none" />

        {/* Main Hero Card Container */}
        <div className="relative rounded-3xl overflow-hidden border border-zono-border/70 bg-gradient-to-br from-zono-deepPurple/70 via-zono-midnight to-zono-surface/90 backdrop-blur-xl shadow-2xl p-8 lg:p-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            {/* Left Content */}
            <div className="lg:col-span-7 space-y-6 z-10">
              {/* Brand typography */}
              <div className="space-y-2">
                <h1 className="text-5xl sm:text-7xl font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-purple-400 via-pink-500 to-purple-600 drop-shadow-[0_0_20px_rgba(240,44,155,0.4)]">
                  ZONO
                </h1>
                <h2 className="text-2xl sm:text-4xl font-bold text-white tracking-tight leading-snug">
                  Your Space. Your People.
                  <br />
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-zono-softWhite via-pink-200 to-zono-neonPink">
                    Your Moments.
                  </span>
                </h2>
                <p className="text-sm sm:text-base font-medium text-pink-300/80 tracking-wide pt-1">
                  Chat • Share • Remember
                </p>
              </div>

              <p className="text-zono-muted text-sm sm:text-base max-w-lg leading-relaxed">
                Create your own little world. Connect privately, share pictures and keep your beautiful moments together.
              </p>

              {/* Action buttons */}
              <div className="flex flex-wrap items-center gap-4 pt-2">
                <Link
                  href="/register"
                  className="neon-btn-primary px-7 py-3.5 rounded-full font-bold text-white flex items-center gap-2.5 text-sm sm:text-base"
                >
                  <span>Start Now</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>

                <Link
                  href="#features"
                  className="px-6 py-3.5 rounded-full font-semibold text-zono-softWhite bg-white/5 hover:bg-white/10 border border-white/10 transition-colors flex items-center gap-2 text-sm sm:text-base"
                >
                  <Play className="w-4 h-4 fill-current text-zono-neonPink" />
                  <span>Learn More</span>
                </Link>
              </div>

              {/* Italic caption matching screenshot */}
              <div className="pt-4 flex items-center gap-2 text-xs sm:text-sm italic text-pink-300/70 font-medium">
                <span>Some connections are meant to be private...</span>
                <Heart className="w-4 h-4 text-zono-neonPink fill-zono-neonPink/30 inline" />
              </div>
            </div>

            {/* Right Visual Image matching screenshot */}
            <div className="lg:col-span-5 relative flex justify-center items-center">
              <div className="relative w-full max-w-md aspect-[4/3] rounded-2xl overflow-hidden border border-zono-neonPink/40 shadow-2xl shadow-zono-neonPink/20 group">
                <img
                  src="https://images.unsplash.com/photo-1518199266791-5375a83190b7?w=1000&auto=format&fit=crop&q=85"
                  alt="Couple under purple moonlit sky"
                  className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                />

                {/* Violet/Pink neon overlay */}
                <div className="absolute inset-0 bg-gradient-to-t from-zono-deepPurple/90 via-transparent to-zono-royalViolet/20" />

                {/* Floating Neon Heart Ribbon Graphic */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <svg
                    viewBox="0 0 200 200"
                    className="w-4/5 h-4/5 heart-glow text-zono-neonPink"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                  >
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

                <div className="absolute bottom-4 left-4 right-4 bg-zono-midnight/70 backdrop-blur-md px-4 py-2 rounded-xl border border-white/10 text-center">
                  <span className="text-xs font-semibold text-pink-200">
                    A little world, just for two.
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Cards matching bottom bar in screenshot */}
      <section id="features" className="w-full max-w-7xl mx-auto px-6 py-8">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
          {features.map((feat, idx) => {
            const Icon = feat.icon;
            return (
              <div
                key={idx}
                className="glass-panel glass-panel-hover p-4 rounded-2xl flex flex-col items-center text-center group"
              >
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-zono-royalViolet/30 to-zono-neonPink/30 border border-zono-neonPink/30 flex items-center justify-center text-zono-neonPink mb-3 group-hover:scale-110 transition-transform">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-bold text-white mb-1">{feat.title}</h3>
                <p className="text-xs text-zono-muted">{feat.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Romantic banner strip matching screenshot */}
      <section className="w-full max-w-7xl mx-auto px-6 py-6">
        <div className="relative rounded-2xl bg-gradient-to-r from-zono-deepPurple/80 via-zono-surface to-zono-deepPurple/80 border border-zono-border/70 p-6 flex flex-col md:flex-row items-center justify-between gap-6 overflow-hidden">
          <div className="space-y-1 text-center md:text-left z-10">
            <h4 className="text-lg font-black tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-white via-pink-200 to-zono-neonPink">
              ZONO
            </h4>
            <p className="text-sm text-zono-softWhite/90 font-medium italic">
              More than a chat... It's your private world. ♡
            </p>
          </div>

          <div className="flex items-center gap-4 z-10">
            <Link
              href="/register"
              className="neon-btn-primary px-6 py-2.5 rounded-full text-xs font-bold text-white flex items-center gap-1.5"
            >
              <span>Create Your Space</span>
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="w-full border-t border-zono-border/40 py-8 px-6 mt-auto">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zono-muted">
          <div className="flex items-center gap-2">
            <Logo size="sm" href="/" showText={false} />
            <span>© 2026 ZONO. All rights reserved. Private & Protected.</span>
          </div>
          <div className="flex items-center gap-6">
            <Link href="/privacy" className="hover:text-white transition-colors">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-white transition-colors">
              Terms of Service
            </Link>
            <Link href="/login" className="hover:text-white transition-colors">
              Account Login
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
