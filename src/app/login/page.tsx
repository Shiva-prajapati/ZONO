'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Lock, Eye, EyeOff, ArrowRight, Heart, Shield, Sun, Moon } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { InstallAppButton } from '@/components/pwa/InstallAppButton';
import { useAuth } from '@/lib/auth-context';
import { useTheme } from '@/lib/theme-context';

export default function LoginPage() {
  const router = useRouter();
  const { loginWithPassword } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();

  const [phoneDigits, setPhoneDigits] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhoneDigits(e.target.value.replace(/\D/g, '').slice(0, 10));
  };

  const handlePhoneKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (
      phoneDigits.length >= 10 &&
      !['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.key) &&
      !e.ctrlKey &&
      !e.metaKey
    ) {
      e.preventDefault();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (phoneDigits.length !== 10) {
      setError('Please enter a valid 10-digit mobile number');
      return;
    }
    if (!password) {
      setError('Please enter your password');
      return;
    }
    setLoading(true);
    const res = await loginWithPassword(phoneDigits, password);
    setLoading(false);
    if (res.success) {
      router.push('/dashboard');
    } else {
      setError(res.error || 'Invalid mobile number or password.');
    }
  };

  return (
    <div className="min-h-[100dvh] w-full max-w-full overflow-x-clip bg-zono-midnight text-zono-softWhite flex flex-col justify-center items-center p-3 sm:p-4 py-8 relative safe-top safe-bottom">
      <button
        type="button"
        onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
        className="fixed top-3.5 right-3.5 sm:top-4 sm:right-4 z-20 p-2.5 rounded-full bg-zono-card border border-zono-border text-zono-muted hover:text-zono-neonPink shadow-md"
        aria-label="Toggle theme"
      >
        {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
      </button>

      <div className="fixed inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
        <div className="absolute top-1/4 -left-20 w-72 sm:w-80 h-72 sm:h-80 bg-zono-royalViolet/20 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 -right-20 w-72 sm:w-80 h-72 sm:h-80 bg-zono-neonPink/20 rounded-full blur-3xl" />
      </div>

      <div className="mb-5 text-center z-10 max-w-full px-2">
        <Logo size="lg" href="/" />
        <p className="mt-2 text-xs text-zono-muted tracking-widest uppercase">
          A little world, just for two.
        </p>
      </div>

      <div className="w-full max-w-md rounded-3xl p-5 sm:p-8 bg-zono-surface/90 border border-zono-border backdrop-blur-xl shadow-2xl glow-card relative z-10">
        <div className="flex rounded-2xl bg-zono-midnight p-1 mb-6 border border-zono-border/70">
          <button
            type="button"
            className="flex-1 py-2 text-sm font-semibold rounded-xl neon-btn-primary text-white shadow-sm"
          >
            Login
          </button>
          <Link
            href="/register"
            className="flex-1 py-2 text-sm font-semibold rounded-xl text-zono-muted hover:text-zono-ink text-center transition-colors"
          >
            Sign Up
          </Link>
        </div>

        <div className="text-center space-y-1 mb-6">
          <h2 className="text-xl font-bold text-zono-ink flex items-center justify-center gap-1.5">
            <span>Welcome Back</span>
            <Heart className="w-4 h-4 text-zono-neonPink fill-current" />
          </h2>
          <p className="text-xs text-zono-muted">Login with your mobile number and password</p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 text-xs text-center font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-zono-muted mb-1.5 ml-1">Mobile Number</label>
            <div className="flex gap-2">
              <div className="flex items-center justify-center px-3.5 bg-zono-surfaceLight border border-zono-border rounded-2xl text-xs font-bold text-zono-ink select-none">
                +91
              </div>
              <input
                type="tel"
                inputMode="numeric"
                value={phoneDigits}
                onChange={handlePhoneChange}
                onKeyDown={handlePhoneKeyDown}
                placeholder="10-digit mobile number"
                maxLength={10}
                className="flex-1 min-w-0 w-full px-3.5 sm:px-4 py-3 bg-zono-card text-zono-softWhite text-sm rounded-2xl border border-zono-border focus:outline-none focus:border-zono-neonPink tracking-wider transition-all"
                autoFocus
                required
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5 ml-1">
              <label className="text-xs font-medium text-zono-muted">Password</label>
              <Link href="/forgot-password" className="text-[11px] text-zono-neonPink hover:underline font-medium">
                Forgot Password?
              </Link>
            </div>
            <div className="relative flex items-center">
              <Lock className="absolute left-3.5 w-4 h-4 text-zono-muted" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full pl-10 pr-10 py-3 bg-zono-card text-zono-softWhite text-sm rounded-2xl border border-zono-border focus:outline-none focus:border-zono-neonPink transition-all"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3.5 text-zono-muted hover:text-zono-ink"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between px-1 text-xs">
            <label className="flex items-center gap-2 cursor-pointer text-zono-muted hover:text-zono-ink">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 rounded border-zono-border bg-zono-card accent-zono-neonPink"
              />
              <span>Remember me</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full neon-btn-primary py-3.5 rounded-2xl font-bold text-sm text-white flex items-center justify-center gap-2 shadow-lg disabled:opacity-50 mt-2"
          >
            <span>{loading ? 'Logging in...' : 'Sign In'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="mt-6 text-center text-xs text-zono-muted flex items-center justify-center gap-1">
          <Shield className="w-3.5 h-3.5 text-zono-neonPink" />
          <span>Your privacy is our priority</span>
          <Heart className="w-3.5 h-3.5 text-zono-neonPink" />
        </div>
      </div>

      {/* Subtle Install App Option Before Login */}
      <div className="mt-5 z-10 text-center space-y-1.5">
        <InstallAppButton variant="soft" label="Install App • Take Love With You" />
        <p className="text-[11px] text-zono-muted">Your private space, just one tap away.</p>
      </div>
    </div>
  );
}
