'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Lock, Eye, EyeOff, ArrowRight, Heart, ShieldCheck, Smartphone, ChevronDown } from 'lucide-react';
import { AuthSunsetShell, AuthDownloadAppButton } from '@/components/auth/AuthSunsetShell';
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
      router.push(res.redirectTo || '/dashboard');
    } else {
      setError(res.error || 'Invalid mobile number or password.');
    }
  };

  return (
    <AuthSunsetShell activeTab="login">
      <div className="text-center space-y-1 mb-5">
        <h2 className="text-xl font-bold text-[#351320] dark:text-[#F5EDEF] flex items-center justify-center gap-1.5">
          <span>Welcome Back</span>
          <Heart className="w-4 h-4 text-[#9E2A50] dark:text-[#E2A5B5]" />
        </h2>
        <p className="text-xs text-[#6B4050] dark:text-[#BFAAB5]">
          Login with your mobile number and password
        </p>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-2xl bg-red-500/12 border border-red-500/30 text-red-700 dark:text-red-300 text-xs text-center font-medium">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-[#3B1826] dark:text-[#E5D3DB] mb-1.5 ml-1">
            Mobile Number
          </label>
          <div className="flex items-center gap-2">
            <div className="flex items-center justify-center gap-1 px-3.5 py-3 bg-white/62 dark:bg-[#231D27]/90 border border-white/85 dark:border-white/15 rounded-full text-xs font-bold text-[#351320] dark:text-[#F5EDEF] shadow-[inset_0_1px_2px_rgba(104,35,61,0.06)] select-none shrink-0">
              <span>+91</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-60" />
            </div>
            <div className="relative flex-1 min-w-0 flex items-center">
              <Smartphone className="absolute left-3.5 w-4 h-4 text-[#8E6A77] dark:text-[#B7AAB3] pointer-events-none" />
              <input
                type="tel"
                inputMode="numeric"
                value={phoneDigits}
                onChange={handlePhoneChange}
                onKeyDown={handlePhoneKeyDown}
                placeholder="Enter your mobile number"
                maxLength={10}
                className="w-full pl-9 pr-4 py-3 bg-white/62 dark:bg-[#231D27]/90 text-[#301822] dark:text-[#F5EDEF] placeholder:text-[#8E6A77] dark:placeholder:text-[#9D8E97] text-sm rounded-full border border-white/85 dark:border-white/15 shadow-[inset_0_1px_3px_rgba(104,35,61,0.06)] focus:outline-none focus:bg-white/88 dark:focus:bg-[#2B2330] focus:border-[#9E2A50]/65 dark:focus:border-[#D9A1AC]/65 transition-all"
                autoFocus
                required
              />
            </div>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5 px-1">
            <label className="text-xs font-semibold text-[#3B1826] dark:text-[#E5D3DB]">
              Password
            </label>
            <Link
              href="/forgot-password"
              className="text-[11px] text-[#9E2A50] dark:text-[#E2A5B5] hover:underline font-semibold"
            >
              Forgot Password?
            </Link>
          </div>
          <div className="relative flex items-center">
            <Lock className="absolute left-3.5 w-4 h-4 text-[#8E6A77] dark:text-[#B7AAB3] pointer-events-none" />
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="w-full pl-10 pr-10 py-3 bg-white/62 dark:bg-[#231D27]/90 text-[#301822] dark:text-[#F5EDEF] placeholder:text-[#8E6A77] dark:placeholder:text-[#9D8E97] text-sm rounded-full border border-white/85 dark:border-white/15 shadow-[inset_0_1px_3px_rgba(104,35,61,0.06)] focus:outline-none focus:bg-white/88 dark:focus:bg-[#2B2330] focus:border-[#9E2A50]/65 dark:focus:border-[#D9A1AC]/65 transition-all"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3.5 text-[#8E6A77] dark:text-[#B7AAB3] hover:text-[#351320] dark:hover:text-white"
              aria-label="Toggle password visibility"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between px-1 text-xs">
          <label className="flex items-center gap-2 cursor-pointer text-[#5B2F40] dark:text-[#CDBAC3] hover:text-[#351320] dark:hover:text-white select-none">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="w-4 h-4 rounded border-[#B77788] bg-white/75 accent-[#8B1D41]"
            />
            <span className="font-medium">Remember me</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3.5 rounded-full text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_10px_24px_-4px_rgba(104,19,48,0.48)] hover:brightness-105 active:scale-[0.99] transition-all motion-reduce:transition-none disabled:opacity-50 mt-2"
          style={{ background: 'linear-gradient(180deg, #A32D54 0%, #6D1432 100%)' }}
        >
          <span>{loading ? 'Logging in...' : 'Sign In'}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </form>

      <div className="mt-4 text-center text-xs text-[#6B4050] dark:text-[#BFAAB5] flex items-center justify-center gap-1.5">
        <ShieldCheck className="w-3.5 h-3.5 text-[#9E2A50] dark:text-[#E2A5B5]" />
        <span>Your privacy is our priority</span>
      </div>

      <div className="mt-4">
        <AuthDownloadAppButton />
      </div>
    </AuthSunsetShell>
  );
}
