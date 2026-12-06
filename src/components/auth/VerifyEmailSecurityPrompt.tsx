'use client';

import React, { useState } from 'react';
import { ShieldCheck, Mail, Lock, X, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { authFetch } from '@/lib/api-fetch';
import { validateEmailAddressFormat } from '@/lib/email-validation';
import { OtpVerificationCard } from './OtpVerificationCard';

interface VerifyEmailSecurityPromptProps {
  open: boolean;
  onDismiss: () => void;
  onVerified: (verifiedEmail: string) => void;
}

export function VerifyEmailSecurityPrompt({
  open,
  onDismiss,
  onVerified,
}: VerifyEmailSecurityPromptProps) {
  const [step, setStep] = useState<'form' | 'otp'>('form');
  const [email, setEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  const [challengeId, setChallengeId] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [resendAvailableAt, setResendAvailableAt] = useState<string | undefined>(undefined);

  if (!open) return null;

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuggestion(null);

    const check = validateEmailAddressFormat(email);
    if (!check.valid) {
      setError(check.error || 'Please enter a valid email address.');
      if (check.suggestion) setSuggestion(check.suggestion);
      return;
    }

    if (!currentPassword) {
      setError('Please enter your current password to add a recovery email.');
      return;
    }

    setSending(true);
    try {
      const res = await authFetch('/api/account/email/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: check.normalized, currentPassword }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Unable to send verification OTP.');
        if (json.suggestion) setSuggestion(json.suggestion);
        return;
      }

      setChallengeId(json.challengeId);
      setMaskedEmail(json.maskedEmail);
      setResendAvailableAt(json.resendAvailableAt);
      setStep('otp');
    } catch {
      setError('Network error while contacting server.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-3xl p-5 sm:p-7 bg-zono-surface border border-zono-border shadow-2xl relative space-y-4">
        <button
          type="button"
          onClick={onDismiss}
          className="absolute top-4 right-4 p-1.5 rounded-full text-zono-muted hover:text-zono-ink hover:bg-zono-cardHover"
          aria-label="Remind Me Later"
        >
          <X className="w-4 h-4" />
        </button>

        {step === 'otp' ? (
          <OtpVerificationCard
            compact={true}
            title="Verify Your Email"
            maskedEmail={maskedEmail}
            resendAvailableAt={resendAvailableAt}
            allowChangeEmail={true}
            onVerifyOtp={async (otp) => {
              const res = await authFetch('/api/account/email/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ challengeId, otp }),
              });
              const json = await res.json();
              if (!res.ok) return { ok: false, error: json.error || 'Verification failed.' };
              setTimeout(() => onVerified(json.email), 600);
              return { ok: true };
            }}
            onResendOtp={async (newEmail) => {
              const res = await authFetch('/api/account/email/resend', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  challengeId,
                  ...(newEmail ? { newEmail } : {}),
                }),
              });
              const json = await res.json();
              if (!res.ok) {
                return { ok: false, error: json.error, suggestion: json.suggestion };
              }
              return {
                ok: true,
                maskedEmail: json.maskedEmail,
                resendAvailableAt: json.resendAvailableAt,
              };
            }}
            onCancelOrBack={() => setStep('form')}
            backLabel="Edit Email or Password"
          />
        ) : (
          <>
            <div className="text-center space-y-1.5 pr-4">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-zono-surfaceLight flex items-center justify-center text-zono-royalViolet">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <h2 className="text-lg font-bold text-zono-ink">Secure Your Account</h2>
              <p className="text-xs text-zono-muted leading-relaxed">
                Add and verify your email address to recover your account if you forget your password.
              </p>
            </div>

            {error && (
              <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 text-xs text-center">
                {error}
              </div>
            )}

            <form onSubmit={handleSendOtp} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-zono-muted mb-1 ml-1">
                  Add Email Address
                </label>
                <div className="relative flex items-center">
                  <Mail className="absolute left-3.5 w-4 h-4 text-zono-muted" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setError('');
                      setSuggestion(null);
                    }}
                    placeholder="you@example.com"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-2xl bg-zono-card border border-zono-border text-sm text-zono-ink focus:outline-none focus:border-[#743B50] dark:focus:border-[#B76E79]"
                    required
                  />
                </div>
                {suggestion && (
                  <button
                    type="button"
                    onClick={() => {
                      setEmail(suggestion);
                      setSuggestion(null);
                      setError('');
                    }}
                    className="mt-1.5 text-xs font-semibold text-zono-royalViolet hover:underline"
                  >
                    Did you mean {suggestion}? Tap to fix
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-zono-muted mb-1 ml-1">
                  Confirm Current Password
                </label>
                <div className="relative flex items-center">
                  <Lock className="absolute left-3.5 w-4 h-4 text-zono-muted" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter your ZONO password"
                    className="w-full pl-10 pr-9 py-2.5 rounded-2xl bg-zono-card border border-zono-border text-sm text-zono-ink focus:outline-none focus:border-[#743B50] dark:focus:border-[#B76E79]"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-3 text-zono-muted hover:text-zono-ink"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={sending}
                className="w-full neon-btn-primary py-2.5 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <span>{sending ? 'Sending Verification OTP...' : 'Send Verification OTP'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onDismiss}
                className="w-full py-2 text-xs font-semibold text-zono-muted hover:text-zono-ink"
              >
                Remind Me Later
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
