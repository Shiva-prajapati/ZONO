'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Lock, Eye, EyeOff, CheckCircle, ArrowRight, Sun, Moon } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme-context';
import { validateUserPassword } from '@/lib/email-validation';

export default function ResetPasswordPage() {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const pwErr = validateUserPassword(newPassword);
    if (pwErr) {
      setError(pwErr);
      return;
    }

    setLoading(true);
    try {
      const { error: resetError } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (resetError) {
        setError(resetError.message);
      } else {
        setSuccess(true);
        setTimeout(() => {
          router.push('/login');
        }, 2000);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to update password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full max-w-full overflow-x-clip bg-zono-midnight text-zono-softWhite flex flex-col justify-center items-center p-4 relative safe-top safe-bottom">
      <button
        type="button"
        onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
        className="fixed top-3.5 right-3.5 sm:top-4 sm:right-4 z-20 p-2.5 rounded-full bg-zono-card border border-zono-border text-zono-muted hover:text-zono-royalViolet shadow-md"
        aria-label="Toggle theme"
      >
        {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
      </button>

      <div className="mb-8 text-center z-10">
        <Logo size="lg" href="/" />
        <p className="mt-2 text-xs text-zono-muted tracking-widest uppercase">
          A little world, just for two.
        </p>
      </div>

      <div className="w-full max-w-md rounded-3xl p-6 sm:p-8 bg-zono-surface border border-zono-border shadow-xl glow-card relative z-10">
        <div className="text-center space-y-1 mb-6">
          <h2 className="text-xl font-bold text-zono-ink">Create New Password</h2>
          <p className="text-xs text-zono-muted">Enter your new secure password</p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 text-xs text-center">
            {error}
          </div>
        )}

        {success ? (
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-center space-y-2">
            <CheckCircle className="w-8 h-8 text-[#21C063] mx-auto" />
            <h3 className="text-sm font-bold text-zono-ink">Password Updated</h3>
            <p className="text-xs text-zono-muted">
              Your password has been reset successfully. Redirecting to login...
            </p>
            <div className="pt-1">
              <Link href="/login" className="text-xs font-semibold text-zono-royalViolet hover:underline">
                Go to Login
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-zono-muted mb-1 ml-1">
                New Password (min 8 chars)
              </label>
              <div className="relative flex items-center">
                <Lock className="absolute left-3.5 w-4 h-4 text-zono-muted" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new password"
                  className="w-full pl-10 pr-10 py-2.5 bg-zono-card text-zono-ink text-sm rounded-2xl border border-zono-border focus:outline-none focus:border-[#743B50] dark:focus:border-[#B76E79]"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 text-zono-muted hover:text-zono-ink"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || newPassword.length < 8}
              className="w-full neon-btn-primary py-3 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 shadow-sm disabled:opacity-50"
            >
              <span>{loading ? 'Updating...' : 'Update Password'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
