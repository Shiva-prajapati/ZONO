'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Mail, ArrowLeft, ArrowRight, ShieldCheck, Heart } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { useAuth } from '@/lib/auth-context';

export default function ForgotPasswordPage() {
  const router = useRouter();
  const { sendPasswordReset } = useAuth();

  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid recovery email address');
      return;
    }

    setLoading(true);
    const res = await sendPasswordReset(email.trim());
    setLoading(false);

    if (res.success) {
      setSuccess(true);
    } else {
      setError(res.error || 'Failed to send recovery link. Please try again.');
    }
  };

  return (
    <div className="min-h-screen bg-zono-midnight text-zono-softWhite flex flex-col justify-center items-center p-4 relative overflow-hidden">
      <div className="mb-8 text-center z-10">
        <Logo size="lg" href="/" />
        <p className="mt-2 text-xs text-zono-muted tracking-widest uppercase">
          A little world, just for two.
        </p>
      </div>

      <div className="w-full max-w-md rounded-3xl p-6 sm:p-8 bg-zono-surface border border-zono-border shadow-xl glow-card relative z-10">
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 text-xs text-zono-muted hover:text-zono-ink mb-4 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Login</span>
        </Link>

        <div className="text-center space-y-1 mb-6">
          <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-[#DCF3E3] dark:bg-[#0B4D3B] flex items-center justify-center text-[#073D2E] dark:text-[#00D563]">
            <Mail className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-zono-ink">Reset Password</h2>
          <p className="text-xs text-zono-muted">
            Enter the recovery email address associated with your ZONO account
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 text-xs text-center">
            {error}
          </div>
        )}

        {success ? (
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-center space-y-2">
            <ShieldCheck className="w-8 h-8 text-emerald-500 mx-auto" />
            <h3 className="text-sm font-bold text-zono-ink">Recovery Link Sent</h3>
            <p className="text-xs text-zono-muted leading-relaxed">
              If an account is associated with <span className="font-semibold text-zono-ink">{email}</span>, you will receive password reset instructions.
            </p>
            <div className="pt-2">
              <Link
                href="/login"
                className="inline-block px-4 py-2 rounded-xl text-xs font-semibold neon-btn-primary"
              >
                Return to Login
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-zono-muted mb-1.5 ml-1">
                Verified Recovery Email
              </label>
              <div className="relative flex items-center">
                <Mail className="absolute left-3.5 w-4 h-4 text-zono-muted" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full pl-10 pr-4 py-3 bg-zono-card text-zono-softWhite text-sm rounded-2xl border border-zono-border focus:outline-none focus:border-zono-neonPink transition-all"
                  autoFocus
                  required
                />
              </div>
              <p className="mt-1 text-[11px] text-zono-muted/80 ml-1">
                For security reasons, password recovery requires an email link rather than unverified mobile resets.
              </p>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full neon-btn-primary py-3.5 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 shadow-sm disabled:opacity-50 mt-2"
            >
              <span>{loading ? 'Sending Link...' : 'Send Recovery Link'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
