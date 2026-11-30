'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Lock, Eye, EyeOff, ArrowRight, Heart, Shield } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { useAuth } from '@/lib/auth-context';

export default function LoginPage() {
  const router = useRouter();
  const { loginWithPassword } = useAuth();

  const [phoneDigits, setPhoneDigits] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // 10 digits only
  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const numeric = raw.replace(/\D/g, '').slice(0, 10);
    setPhoneDigits(numeric);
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
    <div className="min-h-screen bg-zono-midnight text-zono-softWhite flex flex-col justify-center items-center p-4 relative overflow-hidden">
      {/* Glow ambient background circles */}
      <div className="absolute top-1/4 -left-20 w-80 h-80 bg-zono-royalViolet/25 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -right-20 w-80 h-80 bg-zono-neonPink/25 rounded-full blur-3xl pointer-events-none" />

      {/* Brand logo header */}
      <div className="mb-8 text-center z-10">
        <Logo size="lg" href="/" />
        <p className="mt-2 text-xs text-zono-muted tracking-widest uppercase">
          A little world, just for two.
        </p>
      </div>

      {/* Auth Card matching reference image */}
      <div className="w-full max-w-md rounded-3xl p-6 sm:p-8 bg-zono-surface/85 border border-zono-border/80 backdrop-blur-xl shadow-2xl glow-card relative z-10">
        {/* Login / Sign Up Tabs */}
        <div className="flex rounded-2xl bg-zono-midnight/70 p-1 mb-6 border border-zono-border/50">
          <button
            type="button"
            className="flex-1 py-2 text-sm font-semibold rounded-xl bg-gradient-to-r from-zono-royalViolet to-zono-deepPurple text-white shadow-md"
          >
            Login
          </button>
          <Link
            href="/register"
            className="flex-1 py-2 text-sm font-semibold rounded-xl text-zono-muted hover:text-white text-center transition-colors"
          >
            Sign Up
          </Link>
        </div>

        {/* Card Header */}
        <div className="text-center space-y-1 mb-6">
          <h2 className="text-xl font-bold text-white flex items-center justify-center gap-1.5">
            <span>Welcome Back</span>
            <Heart className="w-4 h-4 text-zono-neonPink fill-current" />
          </h2>
          <p className="text-xs text-zono-muted">Login with your mobile number and password</p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs text-center">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Mobile Number (+91 separated, strictly 10 digits) */}
          <div>
            <label className="block text-xs font-medium text-zono-muted mb-1.5 ml-1">
              Mobile Number
            </label>
            <div className="flex gap-2">
              <div className="flex items-center justify-center px-3.5 bg-zono-surface border border-zono-border/80 rounded-2xl text-xs font-bold text-white select-none">
                +91
              </div>
              <div className="relative flex-1 flex items-center">
                <input
                  type="tel"
                  inputMode="numeric"
                  value={phoneDigits}
                  onChange={handlePhoneChange}
                  onKeyDown={handlePhoneKeyDown}
                  placeholder="10-digit mobile number"
                  maxLength={10}
                  className="w-full px-4 py-3 bg-zono-card text-zono-softWhite text-sm rounded-2xl border border-zono-border/80 focus:outline-none focus:border-zono-neonPink tracking-wider transition-all"
                  autoFocus
                  required
                />
              </div>
            </div>
          </div>

          {/* Password */}
          <div>
            <div className="flex items-center justify-between mb-1.5 ml-1">
              <label className="text-xs font-medium text-zono-muted">
                Password
              </label>
              <Link
                href="/forgot-password"
                className="text-[11px] text-zono-neonPink hover:underline"
              >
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
                className="w-full pl-10 pr-10 py-3 bg-zono-card text-zono-softWhite text-sm rounded-2xl border border-zono-border/80 focus:outline-none focus:border-zono-neonPink transition-all"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3.5 text-zono-muted hover:text-white"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Remember Me */}
          <div className="flex items-center justify-between px-1 text-xs">
            <label className="flex items-center gap-2 cursor-pointer text-zono-muted hover:text-white">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 rounded border-zono-border bg-zono-card accent-zono-neonPink"
              />
              <span>Remember me</span>
            </label>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full neon-btn-primary py-3.5 rounded-2xl font-bold text-sm text-white flex items-center justify-center gap-2 shadow-lg disabled:opacity-50 mt-2"
          >
            <span>{loading ? 'Logging in...' : 'Sign In'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        {/* Card Footer Privacy Note */}
        <div className="mt-6 text-center text-xs text-zono-muted flex items-center justify-center gap-1">
          <Shield className="w-3.5 h-3.5 text-zono-neonPink" />
          <span>Your privacy is our priority</span>
          <Heart className="w-3.5 h-3.5 text-zono-neonPink" />
        </div>
      </div>
    </div>
  );
}
