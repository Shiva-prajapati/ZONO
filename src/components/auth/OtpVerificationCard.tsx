'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { MailCheck, RefreshCw, CheckCircle2, Loader2, Edit3, AlertCircle } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { validateEmailAddressFormat } from '@/lib/email-validation';

interface OtpVerificationCardProps {
  title?: string;
  subtitle?: string;
  maskedEmail: string;
  resendAvailableAt?: string;
  allowChangeEmail?: boolean;
  onVerifyOtp: (otp: string) => Promise<{ ok: boolean; error?: string }>;
  onResendOtp: (newEmail?: string) => Promise<{
    ok: boolean;
    maskedEmail?: string;
    resendAvailableAt?: string;
    error?: string;
    suggestion?: string | null;
  }>;
  onVerifiedSuccess?: () => void;
  onCancelOrBack?: () => void;
  backLabel?: string;
  compact?: boolean;
}

function secondsRemaining(iso?: string): number {
  if (!iso) return 60;
  const ms = new Date(iso).getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / 1000));
}

export function OtpVerificationCard({
  title = 'Verify Your Email',
  subtitle,
  maskedEmail: initialMaskedEmail,
  resendAvailableAt: initialResendAt,
  allowChangeEmail = false,
  onVerifyOtp,
  onResendOtp,
  onVerifiedSuccess,
  onCancelOrBack,
  backLabel = 'Go back',
  compact = false,
}: OtpVerificationCardProps) {
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [maskedEmail, setMaskedEmail] = useState(initialMaskedEmail);
  const [cooldown, setCooldown] = useState<number>(() => secondsRemaining(initialResendAt));
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [verifiedOk, setVerifiedOk] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  // Inline Change Email Address state (registration & account email flows)
  const [editingEmail, setEditingEmail] = useState(false);
  const [newEmailInput, setNewEmailInput] = useState('');
  const [emailSuggestion, setEmailSuggestion] = useState<string | null>(null);

  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const submittingRef = useRef(false);
  const lastAutoSubmittedCodeRef = useRef('');

  useEffect(() => {
    setMaskedEmail(initialMaskedEmail);
  }, [initialMaskedEmail]);

  useEffect(() => {
    setCooldown(secondsRemaining(initialResendAt));
  }, [initialResendAt]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => {
      setCooldown((c) => Math.max(0, c - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  useEffect(() => {
    inputRefs.current[0]?.focus();
  }, []);

  const submitCode = useCallback(
    async (code: string) => {
      if (submittingRef.current || verifiedOk) return;
      if (code.length !== 6) {
        setError('Please enter all 6 digits of your verification code.');
        return;
      }

      submittingRef.current = true;
      setVerifying(true);
      setError('');
      setInfoMsg('');

      try {
        const res = await onVerifyOtp(code);
        if (res.ok) {
          setVerifiedOk(true);
          onVerifiedSuccess?.();
        } else {
          setError(res.error || 'Verification failed. Please check the code and try again.');
        }
      } catch {
        setError('Network error while verifying code. Please try again.');
      } finally {
        setVerifying(false);
        submittingRef.current = false;
      }
    },
    [onVerifyOtp, onVerifiedSuccess, verifiedOk]
  );

  // Automatic submit once all 6 numeric digits are filled (guarded against duplicate calls)
  useEffect(() => {
    const joined = digits.join('');
    if (joined.length === 6 && lastAutoSubmittedCodeRef.current !== joined) {
      lastAutoSubmittedCodeRef.current = joined;
      submitCode(joined);
    } else if (joined.length < 6) {
      lastAutoSubmittedCodeRef.current = '';
    }
  }, [digits, submitCode]);

  const handleDigitChange = (index: number, raw: string) => {
    if (verifiedOk || verifying) return;
    const clean = raw.replace(/\D/g, '');
    setError('');

    if (!clean) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    // Handle multi-digit paste or SMS autofill inside any box
    if (clean.length > 1) {
      const pasted = clean.slice(0, 6).split('');
      const next = ['', '', '', '', '', ''];
      pasted.forEach((ch, idx) => {
        if (idx < 6) next[idx] = ch;
      });
      setDigits(next);
      const focusIdx = Math.min(5, pasted.length);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    setDigits((prev) => {
      const next = [...prev];
      next[index] = clean;
      return next;
    });
    if (index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
    if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
    if (e.key === 'ArrowRight' && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const text = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!text) return;
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < text.length; i++) next[i] = text[i];
    setDigits(next);
    setError('');
    inputRefs.current[Math.min(5, text.length)]?.focus();
  };

  const handleResend = async () => {
    if (resending || cooldown > 0 || verifiedOk) return;
    setResending(true);
    setError('');
    setInfoMsg('');
    try {
      const res = await onResendOtp();
      if (res.ok) {
        if (res.maskedEmail) setMaskedEmail(res.maskedEmail);
        setCooldown(secondsRemaining(res.resendAvailableAt));
        setDigits(['', '', '', '', '', '']);
        lastAutoSubmittedCodeRef.current = '';
        setInfoMsg('A new 6-digit verification code has been sent.');
        inputRefs.current[0]?.focus();
      } else {
        setError(res.error || 'Could not resend OTP right now.');
      }
    } finally {
      setResending(false);
    }
  };

  const handleApplyNewEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setEmailSuggestion(null);
    const check = validateEmailAddressFormat(newEmailInput);
    if (!check.valid) {
      setError(check.error || 'Invalid email address.');
      if (check.suggestion) setEmailSuggestion(check.suggestion);
      return;
    }

    setResending(true);
    try {
      const res = await onResendOtp(check.normalized);
      if (res.ok) {
        if (res.maskedEmail) setMaskedEmail(res.maskedEmail);
        setCooldown(secondsRemaining(res.resendAvailableAt));
        setDigits(['', '', '', '', '', '']);
        lastAutoSubmittedCodeRef.current = '';
        setEditingEmail(false);
        setNewEmailInput('');
        setInfoMsg('Email updated! Enter the new 6-digit code sent to your inbox.');
        inputRefs.current[0]?.focus();
      } else {
        setError(res.error || 'Unable to update email address.');
        if (res.suggestion) setEmailSuggestion(res.suggestion);
      }
    } finally {
      setResending(false);
    }
  };

  return (
    <div
      className={`w-full ${
        compact ? '' : 'max-w-md rounded-3xl p-5 sm:p-8 bg-zono-surface border border-zono-border shadow-xl glow-card'
      } text-zono-ink`}
    >
      {!compact && (
        <div className="flex justify-center mb-4">
          <Logo size="md" href="" />
        </div>
      )}

      <div className="text-center space-y-1.5 mb-5">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-[#DCEFE1] dark:bg-[#103D30] flex items-center justify-center text-[#075E54] dark:text-[#21C063]">
          {verifiedOk ? <CheckCircle2 className="w-6 h-6" /> : <MailCheck className="w-6 h-6" />}
        </div>
        <h2 className="text-xl font-bold text-zono-ink">{title}</h2>
        <p className="text-xs text-zono-muted leading-relaxed">
          {subtitle || (
            <>
              Enter the 6-digit verification code sent to{' '}
              <span className="font-semibold text-zono-ink">{maskedEmail}</span>
            </>
          )}
        </p>
      </div>

      {verifiedOk ? (
        <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-center space-y-1.5">
          <CheckCircle2 className="w-7 h-7 text-[#21C063] mx-auto" />
          <p className="text-sm font-bold text-zono-ink">Email Verified!</p>
          <p className="text-xs text-zono-muted">Completing setup...</p>
        </div>
      ) : editingEmail ? (
        <form onSubmit={handleApplyNewEmail} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-zono-muted mb-1 ml-1">
              Enter Correct Email Address
            </label>
            <input
              type="email"
              value={newEmailInput}
              onChange={(e) => {
                setNewEmailInput(e.target.value);
                setError('');
                setEmailSuggestion(null);
              }}
              placeholder="name@example.com"
              className="w-full px-3.5 py-2.5 bg-zono-card text-zono-ink text-sm rounded-2xl border border-zono-border focus:outline-none focus:border-[#21C063]"
              autoFocus
              required
            />
          </div>

          {emailSuggestion && (
            <button
              type="button"
              onClick={() => {
                setNewEmailInput(emailSuggestion);
                setEmailSuggestion(null);
                setError('');
              }}
              className="w-full text-left px-3 py-2 rounded-xl bg-[#DCEFE1] dark:bg-[#103D30] text-xs font-semibold text-[#075E54] dark:text-[#21C063]"
            >
              Use suggested: {emailSuggestion}
            </button>
          )}

          {error && (
            <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setEditingEmail(false);
                setError('');
              }}
              className="flex-1 py-2.5 rounded-2xl bg-zono-card border border-zono-border text-xs font-semibold text-zono-muted hover:text-zono-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={resending}
              className="flex-1 neon-btn-primary py-2.5 rounded-2xl text-xs font-bold disabled:opacity-50"
            >
              {resending ? 'Sending...' : 'Send New Code'}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          {/* 6 Separate OTP Boxes */}
          <div className="grid grid-cols-6 gap-2 sm:gap-2.5" onPaste={handlePaste}>
            {digits.map((digit, idx) => (
              <input
                key={idx}
                ref={(el) => {
                  inputRefs.current[idx] = el;
                }}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                maxLength={6}
                value={digit}
                onChange={(e) => handleDigitChange(idx, e.target.value)}
                onKeyDown={(e) => handleKeyDown(idx, e)}
                aria-label={`Verification digit ${idx + 1}`}
                className="w-full aspect-square max-h-14 text-center text-lg sm:text-xl font-extrabold rounded-2xl bg-zono-card text-zono-ink border border-zono-border focus:outline-none focus:border-[#21C063] focus:ring-2 focus:ring-[#21C063]/30 transition-colors tabular-nums"
              />
            ))}
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {infoMsg && (
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs text-center font-medium">
              {infoMsg}
            </div>
          )}

          <button
            type="button"
            disabled={verifying || digits.join('').length !== 6}
            onClick={() => submitCode(digits.join(''))}
            className="w-full neon-btn-primary py-3 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {verifying ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Verifying...</span>
              </>
            ) : (
              <span>Verify Email</span>
            )}
          </button>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-2 text-xs pt-1">
            <button
              type="button"
              disabled={resending || cooldown > 0}
              onClick={handleResend}
              className="inline-flex items-center gap-1.5 font-semibold text-[#075E54] dark:text-[#21C063] hover:underline disabled:opacity-50 disabled:no-underline"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
              <span>
                {cooldown > 0 ? `Resend OTP in ${cooldown}s` : resending ? 'Sending...' : 'Resend OTP'}
              </span>
            </button>

            {allowChangeEmail && (
              <button
                type="button"
                onClick={() => {
                  setEditingEmail(true);
                  setError('');
                }}
                className="inline-flex items-center gap-1 text-zono-muted hover:text-zono-ink font-medium"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Change Email Address</span>
              </button>
            )}
          </div>

          {onCancelOrBack && (
            <div className="text-center pt-1">
              <button
                type="button"
                onClick={onCancelOrBack}
                className="text-xs text-zono-muted hover:text-zono-ink underline"
              >
                {backLabel}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
