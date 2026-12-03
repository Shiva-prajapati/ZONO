'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Phone,
  Lock,
  Eye,
  EyeOff,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Sun,
  Moon,
  ShieldCheck,
} from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { OtpVerificationCard } from '@/components/auth/OtpVerificationCard';
import { useTheme } from '@/lib/theme-context';
import { validateUserPassword } from '@/lib/email-validation';

export default function ForgotPasswordPage() {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();

  const [step, setStep] = useState<'phone' | 'otp' | 'reset' | 'done'>('phone');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [resendAvailableAt, setResendAvailableAt] = useState<string | undefined>(undefined);
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhoneDigits(e.target.value.replace(/\D/g, '').slice(0, 10));
    setError('');
  };

  const handleStartReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (phoneDigits.length !== 10) {
      setError('Please enter your 10-digit registered mobile number.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phoneDigits }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not process recovery request.');
        return;
      }

      setChallengeId(json.challengeId);
      setResendAvailableAt(json.resendAvailableAt);
      setInfoMsg(json.message || '');
      setStep('otp');
    } catch {
      setError('Network error while contacting server. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const pwErr = validateUserPassword(newPassword);
    if (pwErr) {
      setError(pwErr);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId, resetToken, newPassword }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Failed to update password.');
        return;
      }

      setStep('done');
      setTimeout(() => {
        router.push('/login');
      }, 2400);
    } catch {
      setError('Network error while resetting password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full max-w-full overflow-x-clip bg-zono-midnight text-zono-softWhite flex flex-col justify-center items-center p-4 py-8 relative safe-top safe-bottom">
      <button
        type="button"
        onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
        className="fixed top-3.5 right-3.5 sm:top-4 sm:right-4 z-20 p-2.5 rounded-full bg-zono-card border border-zono-border text-zono-muted hover:text-[#21C063] shadow-md"
        aria-label="Toggle theme"
      >
        {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
      </button>

      <div className="mb-6 text-center z-10">
        <Logo size="lg" href="/" />
        <p className="mt-2 text-xs text-zono-muted tracking-widest uppercase">
          A little world, just for two.
        </p>
      </div>

      {step === 'otp' ? (
        <div className="relative z-10 w-full flex flex-col items-center gap-3">
          {infoMsg && (
            <div className="w-full max-w-md px-4 py-2.5 rounded-2xl bg-[#DCEFE1] dark:bg-[#103D30] text-[#075E54] dark:text-[#21C063] text-xs font-medium text-center">
              {infoMsg}
            </div>
          )}
          <OtpVerificationCard
            title="Verify Recovery Code"
            subtitle={`Enter the 6-digit code sent to the verified email linked to +91 ••••••${phoneDigits.slice(-4)}`}
            maskedEmail="your verified email address"
            resendAvailableAt={resendAvailableAt}
            allowChangeEmail={false}
            onVerifyOtp={async (otp) => {
              const res = await fetch('/api/auth/forgot-password/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ challengeId, otp }),
              });
              const json = await res.json();
              if (!res.ok || !json.resetToken) {
                return { ok: false, error: json.error || 'Invalid or expired OTP.' };
              }
              setResetToken(json.resetToken);
              setTimeout(() => setStep('reset'), 500);
              return { ok: true };
            }}
            onResendOtp={async () => {
              const res = await fetch('/api/auth/forgot-password/resend', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ challengeId }),
              });
              const json = await res.json();
              if (!res.ok) return { ok: false, error: json.error };
              return { ok: true, resendAvailableAt: json.resendAvailableAt };
            }}
            onCancelOrBack={() => {
              setStep('phone');
              setError('');
            }}
            backLabel="Use another mobile number"
          />
        </div>
      ) : (
        <div className="w-full max-w-md rounded-3xl p-6 sm:p-8 bg-zono-surface border border-zono-border shadow-xl glow-card relative z-10">
          {step !== 'done' && (
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-xs text-zono-muted hover:text-zono-ink mb-4 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Login</span>
            </Link>
          )}

          {step === 'phone' && (
            <>
              <div className="text-center space-y-1 mb-6">
                <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-[#DCEFE1] dark:bg-[#103D30] flex items-center justify-center text-[#075E54] dark:text-[#21C063]">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <h2 className="text-xl font-bold text-zono-ink">Forgot Password</h2>
                <p className="text-xs text-zono-muted">
                  Enter your registered mobile number to receive a verification OTP at your verified email address.
                </p>
              </div>

              {error && (
                <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 text-xs text-center">
                  {error}
                </div>
              )}

              <form onSubmit={handleStartReset} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-zono-muted mb-1.5 ml-1">
                    Registered Mobile Number
                  </label>
                  <div className="flex items-center gap-2 w-full">
                    <div className="px-3 py-3 rounded-2xl bg-zono-card border border-zono-border text-sm font-semibold text-zono-ink shrink-0 flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5 text-zono-muted" />
                      <span>+91</span>
                    </div>
                    <input
                      type="tel"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={phoneDigits}
                      onChange={handlePhoneChange}
                      placeholder="10-digit mobile number"
                      maxLength={10}
                      className="flex-1 min-w-0 w-full px-3.5 py-3 bg-zono-card text-zono-ink text-sm rounded-2xl border border-zono-border focus:outline-none focus:border-[#21C063] tracking-wider transition-all"
                      autoFocus
                      required
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading || phoneDigits.length !== 10}
                  className="w-full neon-btn-primary py-3 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 shadow-sm disabled:opacity-50"
                >
                  <span>{loading ? 'Sending Verification Code...' : 'Send Email OTP'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </>
          )}

          {step === 'reset' && (
            <>
              <div className="text-center space-y-1 mb-6">
                <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-[#DCEFE1] dark:bg-[#103D30] flex items-center justify-center text-[#075E54] dark:text-[#21C063]">
                  <Lock className="w-6 h-6" />
                </div>
                <h2 className="text-xl font-bold text-zono-ink">Set New Password</h2>
                <p className="text-xs text-zono-muted">
                  Enter a new password for your ZONO account
                </p>
              </div>

              {error && (
                <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 text-xs text-center">
                  {error}
                </div>
              )}

              <form onSubmit={handleResetPassword} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-zono-muted mb-1 ml-1">
                    New Password (min 8 characters)
                  </label>
                  <div className="relative flex items-center">
                    <Lock className="absolute left-3.5 w-4 h-4 text-zono-muted" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Enter new password"
                      className="w-full pl-10 pr-10 py-3 bg-zono-card text-zono-ink text-sm rounded-2xl border border-zono-border focus:outline-none focus:border-[#21C063]"
                      autoFocus
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3.5 text-zono-muted hover:text-zono-ink"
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
                  <span>{loading ? 'Updating Password...' : 'Update Password'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </>
          )}

          {step === 'done' && (
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-center space-y-2.5">
              <CheckCircle2 className="w-9 h-9 text-[#21C063] mx-auto" />
              <h3 className="text-base font-bold text-zono-ink">Password Changed Successfully</h3>
              <p className="text-xs text-zono-muted leading-relaxed">
                Your password has been updated and active sessions across devices have been signed out. Redirecting to login...
              </p>
              <div className="pt-1">
                <Link
                  href="/login"
                  className="inline-block px-5 py-2 rounded-xl text-xs font-bold neon-btn-primary"
                >
                  Log In Now
                </Link>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
