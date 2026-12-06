'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Delete, KeyRound, Lock, ShieldCheck, X } from 'lucide-react';
import { authFetch } from '@/lib/api-fetch';

interface PinPadGateProps {
  title: string;
  subtitle?: string;
  mode?: 'verify' | 'create_confirm';
  errorText?: string;
  busy?: boolean;
  onSubmitPin: (pin: string) => Promise<void> | void;
  onCancel?: () => void;
  onForgotPin?: () => void;
}

/**
 * Shared 6-digit tactile keypad component styled cleanly in Sage & Ivory tones.
 * Supports keyboard input on desktop and instant responsive keypad taps on mobile.
 */
export function SixDigitPinPad({
  title,
  subtitle = 'Enter your 6-digit personal PIN',
  mode = 'verify',
  errorText = '',
  busy = false,
  onSubmitPin,
  onCancel,
  onForgotPin,
}: PinPadGateProps) {
  const [step, setStep] = useState<'enter' | 'confirm'>('enter');
  const [firstPin, setFirstPin] = useState('');
  const [digits, setDigits] = useState('');
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    setLocalError(errorText);
    if (errorText && mode === 'verify') {
      setDigits('');
    }
  }, [errorText, mode]);

  const handleDigit = useCallback(
    async (d: string) => {
      if (busy) return;
      setLocalError('');
      if (digits.length >= 6) return;
      const next = digits + d;
      setDigits(next);

      if (next.length === 6) {
        if (mode === 'create_confirm' && step === 'enter') {
          setTimeout(() => {
            setFirstPin(next);
            setDigits('');
            setStep('confirm');
          }, 120);
          return;
        }
        if (mode === 'create_confirm' && step === 'confirm') {
          if (next !== firstPin) {
            setLocalError('PINs do not match. Try creating again.');
            setDigits('');
            setFirstPin('');
            setStep('enter');
            return;
          }
        }
        await onSubmitPin(next);
      }
    },
    [busy, digits, mode, step, firstPin, onSubmitPin]
  );

  const handleBackspace = useCallback(() => {
    if (busy || digits.length === 0) return;
    setDigits((p) => p.slice(0, -1));
  }, [busy, digits.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (/^[0-9]$/.test(e.key)) {
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        handleBackspace();
      } else if (e.key === 'Escape' && onCancel) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleDigit, handleBackspace, onCancel]);

  const activeTitle =
    mode === 'create_confirm' && step === 'confirm' ? 'Confirm 6-Digit PIN' : title;
  const activeSubtitle =
    mode === 'create_confirm' && step === 'confirm'
      ? 'Re-enter the exact same 6 digits to confirm'
      : subtitle;

  return (
    <div className="w-full max-w-sm mx-auto rounded-3xl p-6 sm:p-7 uni-card select-none">
      <div className="flex items-center justify-between mb-4">
        <div className="w-10 h-10 rounded-2xl flex items-center justify-center bg-[var(--uni-icon-bg)] text-[var(--uni-sage-deep)]">
          <Lock className="w-5 h-5" />
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="p-2 rounded-full text-[var(--uni-muted)] hover:bg-[var(--uni-pill)] active:scale-95 transition-transform"
            aria-label="Close PIN entry"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="text-center space-y-1.5 mb-6">
        <h2 className="text-xl font-bold tracking-tight text-[var(--uni-text)]">{activeTitle}</h2>
        <p className="text-xs text-[var(--uni-muted)]">{activeSubtitle}</p>
      </div>

      {/* Six individual masked PIN dots */}
      <div className="flex items-center justify-center gap-3 mb-4" aria-label="6-digit PIN indicators">
        {[0, 1, 2, 3, 4, 5].map((i) => {
          const filled = i < digits.length;
          return (
            <div
              key={i}
              className={`w-4 h-4 rounded-full border-2 transition-all duration-100 ${
                filled
                  ? 'bg-[#743B50] dark:bg-[#B76E79] border-[#743B50] dark:border-[#B76E79] scale-110'
                  : 'bg-transparent border-[var(--uni-sage)]/60'
              }`}
            />
          );
        })}
      </div>

      <div className="min-h-[24px] text-center mb-4">
        {localError ? (
          <p className="text-xs font-semibold text-red-600 dark:text-red-400">{localError}</p>
        ) : busy ? (
          <p className="text-xs font-medium text-[var(--uni-sage-deep)]">Verifying...</p>
        ) : null}
      </div>

      {/* Numeric Keypad */}
      <div className="grid grid-cols-3 gap-2.5 max-w-[260px] mx-auto">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((num) => (
          <button
            key={num}
            type="button"
            disabled={busy}
            onClick={() => handleDigit(num)}
            className="h-14 rounded-2xl text-lg font-bold bg-[var(--uni-pill)] hover:bg-[var(--uni-eucalyptus)]/45 dark:hover:bg-[#383039] text-[var(--uni-text)] active:scale-95 transition-transform tabular-nums"
          >
            {num}
          </button>
        ))}
        <div />
        <button
          type="button"
          disabled={busy}
          onClick={() => handleDigit('0')}
          className="h-14 rounded-2xl text-lg font-bold bg-[var(--uni-pill)] hover:bg-[#DFE5C8] dark:hover:bg-[#293B2F] text-[var(--uni-text)] active:scale-95 transition-transform tabular-nums"
        >
          0
        </button>
        <button
          type="button"
          disabled={busy || digits.length === 0}
          onClick={handleBackspace}
          aria-label="Backspace"
          className="h-14 rounded-2xl flex items-center justify-center bg-[var(--uni-pill)]/70 hover:bg-[var(--uni-pill)] text-[var(--uni-muted)] active:scale-95 transition-transform disabled:opacity-40"
        >
          <Delete className="w-5 h-5" />
        </button>
      </div>

      {onForgotPin && (
        <div className="mt-5 text-center">
          <button
            type="button"
            onClick={onForgotPin}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--uni-sage-deep)] hover:underline"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Forgot PIN? Reset via account password</span>
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Shared Forgot-PIN Account Password Reauthentication + Reset Modal.
 */
export function ForgotPinResetModal({
  apiEndpoint,
  resetActionName,
  title = 'Reset 6-Digit PIN',
  onSuccess,
  onClose,
}: {
  apiEndpoint: string;
  resetActionName: string;
  title?: string;
  onSuccess: (payload: any) => void;
  onClose: () => void;
}) {
  const [accountPassword, setAccountPassword] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!accountPassword) {
      setError('Enter your ZONO account password to verify ownership.');
      return;
    }
    if (!/^\d{6}$/.test(newPin)) {
      setError('New PIN must be exactly 6 digits.');
      return;
    }
    if (newPin !== confirmPin) {
      setError('Confirmation PIN does not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await authFetch(apiEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: resetActionName,
          accountPassword,
          newPin,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Reset failed.');
        return;
      }
      onSuccess(json);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="universe-scope w-full max-w-md rounded-3xl p-6 uni-card space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--uni-icon-bg)] text-[var(--uni-sage-deep)] flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[var(--uni-text)]">{title}</h3>
              <p className="text-[11px] text-[var(--uni-muted)]">
                Verify your account password to configure a new PIN
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-full text-[var(--uni-muted)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-[var(--uni-muted)] mb-1">
              ZONO Account Password
            </label>
            <input
              type="password"
              value={accountPassword}
              onChange={(e) => setAccountPassword(e.target.value)}
              placeholder="Enter your login password"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--uni-muted)] mb-1">
                New 6-Digit PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••••"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-center tracking-[0.35em] text-[var(--uni-text)]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--uni-muted)] mb-1">
                Confirm PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••••"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-center tracking-[0.35em] text-[var(--uni-text)]"
              />
            </div>
          </div>
        </div>

        {error && <p className="text-xs font-semibold text-red-600 dark:text-red-400">{error}</p>}

        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-[var(--uni-border)] text-xs font-semibold text-[var(--uni-text)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="flex-1 py-2.5 rounded-xl uni-btn-sage text-xs font-bold disabled:opacity-60"
          >
            {submitting ? 'Updating...' : 'Reset PIN'}
          </button>
        </div>
      </form>
    </div>
  );
}
