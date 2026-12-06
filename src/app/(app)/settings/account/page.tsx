'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Lock,
  Smartphone,
  Laptop,
  Trash2,
  AlertTriangle,
  KeyRound,
  CheckCircle2,
  Mail,
  ShieldCheck,
  Eye,
  EyeOff,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { OtpVerificationCard } from '@/components/auth/OtpVerificationCard';
import { useAuth } from '@/lib/auth-context';
import { authFetch } from '@/lib/api-fetch';
import { validateEmailAddressFormat, validateUserPassword } from '@/lib/email-validation';

export default function AccountManagementPage() {
  const router = useRouter();
  const {
    userEmail,
    emailVerified,
    markEmailVerified,
    deleteAccount,
  } = useAuth();

  // Registered Email Verification / Change State
  const [emailSectionMode, setEmailSectionMode] = useState<'view' | 'form' | 'otp'>('view');
  const [emailInput, setEmailInput] = useState('');
  const [emailCurrentPw, setEmailCurrentPw] = useState('');
  const [emailSuggestion, setEmailSuggestion] = useState<string | null>(null);
  const [emailError, setEmailError] = useState('');
  const [emailSuccess, setEmailSuccess] = useState('');
  const [emailLoading, setEmailLoading] = useState(false);
  const [challengeId, setChallengeId] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [resendAvailableAt, setResendAvailableAt] = useState<string | undefined>(undefined);

  // Change Password (Single New Password + Current Password reauth — no Confirm Password)
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passMsg, setPassMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [changingPass, setChangingPass] = useState(false);

  // Delete modal
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  const [clientInfo, setClientInfo] = useState({
    device: 'Current Browser',
    browser: 'Web',
    isMobile: false,
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const ua = navigator.userAgent;
      const isMobile = /Android|iPhone|iPad|iPod/i.test(ua);
      const browser = /Chrome/i.test(ua)
        ? 'Chrome'
        : /Safari/i.test(ua)
        ? 'Safari'
        : /Firefox/i.test(ua)
        ? 'Firefox'
        : /Edge/i.test(ua)
        ? 'Edge'
        : 'Web Browser';

      setClientInfo({
        device: isMobile ? 'Mobile Device' : 'Desktop Device',
        browser,
        isMobile,
      });
    }
  }, []);

  const openEmailEditor = () => {
    setEmailInput(userEmail || '');
    setEmailCurrentPw('');
    setEmailSuggestion(null);
    setEmailError('');
    setEmailSuccess('');
    setEmailSectionMode('form');
  };

  const handleStartEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError('');
    setEmailSuggestion(null);

    const check = validateEmailAddressFormat(emailInput);
    if (!check.valid) {
      setEmailError(check.error || 'Please enter a valid email address.');
      if (check.suggestion) setEmailSuggestion(check.suggestion);
      return;
    }

    if (!emailCurrentPw) {
      setEmailError('Please enter your current password to verify this change.');
      return;
    }

    setEmailLoading(true);
    try {
      const res = await authFetch('/api/account/email/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: check.normalized,
          currentPassword: emailCurrentPw,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setEmailError(json.error || 'Failed to send verification code.');
        if (json.suggestion) setEmailSuggestion(json.suggestion);
        return;
      }

      setChallengeId(json.challengeId);
      setMaskedEmail(json.maskedEmail);
      setResendAvailableAt(json.resendAvailableAt);
      setEmailSectionMode('otp');
    } catch {
      setEmailError('Network error while starting verification.');
    } finally {
      setEmailLoading(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassMsg(null);

    if (!currentPassword) {
      setPassMsg({ type: 'err', text: 'Please enter your current password.' });
      return;
    }

    const pwErr = validateUserPassword(newPassword);
    if (pwErr) {
      setPassMsg({ type: 'err', text: pwErr });
      return;
    }

    setChangingPass(true);
    try {
      const res = await authFetch('/api/account/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const json = await res.json();
      if (res.ok) {
        setCurrentPassword('');
        setNewPassword('');
        setPassMsg({ type: 'ok', text: 'Password updated successfully!' });
      } else {
        setPassMsg({ type: 'err', text: json.error || 'Could not update password.' });
      }
    } catch {
      setPassMsg({ type: 'err', text: 'Network error while updating password.' });
    } finally {
      setChangingPass(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (confirmText.toLowerCase() !== 'delete') return;
    await deleteAccount();
    router.push('/');
  };

  return (
    <DashboardLayout>
      <div className="max-w-2xl mx-auto space-y-6">
        <button
          type="button"
          onClick={() => router.back()}
          className="inline-flex items-center gap-1.5 text-xs text-zono-muted hover:text-zono-ink transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to settings</span>
        </button>

        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-zono-ink flex items-center gap-2">
            <span>Account &amp; Security</span>
            <Lock className="w-5 h-5 text-zono-royalViolet" />
          </h1>
          <p className="text-xs text-zono-muted">
            Manage your verified email address, password, active devices, or delete your account.
          </p>
        </div>

        {/* Registered Email Address Section */}
        <div className="rounded-3xl p-5 sm:p-6 bg-zono-surface border border-zono-border shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-zono-ink flex items-center gap-2">
              <Mail className="w-4 h-4 text-zono-royalViolet" />
              <span>Email Address</span>
            </h2>
            {emailVerified ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-zono-surfaceLight text-zono-royalViolet">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Verified</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-500 border border-amber-500/30">
                <span>Unverified</span>
              </span>
            )}
          </div>

          {emailSuccess && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{emailSuccess}</span>
            </div>
          )}

          {emailSectionMode === 'otp' ? (
            <OtpVerificationCard
              compact={true}
              title="Verify Your New Email"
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
                markEmailVerified(json.email);
                setTimeout(() => {
                  setEmailSectionMode('view');
                  setEmailSuccess(`Verified email updated to ${json.email}`);
                }, 500);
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
                if (!res.ok) return { ok: false, error: json.error, suggestion: json.suggestion };
                return {
                  ok: true,
                  maskedEmail: json.maskedEmail,
                  resendAvailableAt: json.resendAvailableAt,
                };
              }}
              onCancelOrBack={() => setEmailSectionMode('form')}
              backLabel="Back to edit email"
            />
          ) : emailSectionMode === 'form' ? (
            <form onSubmit={handleStartEmailOtp} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-zono-muted mb-1 ml-1">
                  {emailVerified ? 'New Email Address' : 'Email Address'}
                </label>
                <input
                  type="email"
                  value={emailInput}
                  onChange={(e) => {
                    setEmailInput(e.target.value);
                    setEmailError('');
                    setEmailSuggestion(null);
                  }}
                  placeholder="name@example.com"
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-zono-card border border-zono-border text-sm text-zono-ink focus:outline-none focus:border-[#743B50] dark:focus:border-[#B76E79]"
                  required
                />
                {emailSuggestion && (
                  <button
                    type="button"
                    onClick={() => {
                      setEmailInput(emailSuggestion);
                      setEmailSuggestion(null);
                      setEmailError('');
                    }}
                    className="mt-1.5 text-xs font-semibold text-zono-royalViolet hover:underline"
                  >
                    Did you mean {emailSuggestion}? Tap to fix
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-zono-muted mb-1 ml-1">
                  Current Password (Required)
                </label>
                <input
                  type="password"
                  value={emailCurrentPw}
                  onChange={(e) => setEmailCurrentPw(e.target.value)}
                  placeholder="Enter current password"
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-zono-card border border-zono-border text-sm text-zono-ink focus:outline-none focus:border-[#743B50] dark:focus:border-[#B76E79]"
                  required
                />
              </div>

              {emailError && (
                <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 text-xs">
                  {emailError}
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEmailSectionMode('view')}
                  className="px-4 py-2 rounded-xl bg-zono-card border border-zono-border text-xs font-semibold text-zono-muted hover:text-zono-ink"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={emailLoading}
                  className="neon-btn-primary px-5 py-2 rounded-xl text-xs font-bold disabled:opacity-50"
                >
                  {emailLoading ? 'Sending OTP...' : 'Send Verification OTP'}
                </button>
              </div>
            </form>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-zono-card border border-zono-border">
              <div className="min-w-0">
                <p className="text-xs font-medium text-zono-muted">Registered Email Address</p>
                <p className="text-sm font-semibold text-zono-ink truncate">
                  {userEmail || 'No recovery email linked yet'}
                </p>
              </div>
              <button
                type="button"
                onClick={openEmailEditor}
                className="neon-btn-primary px-4 py-2 rounded-xl text-xs font-bold shrink-0"
              >
                {emailVerified
                  ? 'Change Email Address'
                  : userEmail
                    ? 'Verify Email'
                    : 'Add & Verify Email'}
              </button>
            </div>
          )}
        </div>

        {/* Change Password */}
        <form
          onSubmit={handlePasswordChange}
          className="rounded-3xl p-5 sm:p-6 bg-zono-surface border border-zono-border shadow-xl space-y-4"
        >
          <h2 className="text-sm font-bold text-zono-ink flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-zono-royalViolet" />
            <span>Change Password</span>
          </h2>
          {passMsg && (
            <div
              className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                passMsg.type === 'ok'
                  ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/30'
                  : 'bg-red-500/10 text-red-500 border border-red-500/30'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{passMsg.text}</span>
            </div>
          )}

          <div className="space-y-3">
            <input
              type={showPasswords ? 'text' : 'password'}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Current password"
              required
              className="w-full px-4 py-2.5 rounded-xl bg-zono-card border border-zono-border text-xs text-zono-ink focus:outline-none focus:border-[#743B50] dark:focus:border-[#B76E79]"
            />

            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1 flex items-center">
                <input
                  type={showPasswords ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (min 8 characters)"
                  minLength={8}
                  required
                  className="w-full pl-4 pr-10 py-2.5 rounded-xl bg-zono-card border border-zono-border text-xs text-zono-ink focus:outline-none focus:border-[#743B50] dark:focus:border-[#B76E79]"
                />
                <button
                  type="button"
                  onClick={() => setShowPasswords((v) => !v)}
                  className="absolute right-3 text-zono-muted hover:text-zono-ink"
                  aria-label="Toggle password visibility"
                >
                  {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <button
                type="submit"
                disabled={changingPass || newPassword.length < 8 || !currentPassword}
                className="neon-btn-primary px-5 py-2.5 rounded-xl text-xs font-bold disabled:opacity-50"
              >
                {changingPass ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </div>
        </form>

        {/* Active Session */}
        <div className="rounded-3xl p-5 sm:p-6 bg-zono-surface border border-zono-border shadow-xl space-y-4">
          <h2 className="text-sm font-bold text-zono-ink flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-zono-royalViolet" />
            <span>Current Active Session</span>
          </h2>

          <div className="p-4 rounded-2xl bg-zono-card border border-zono-border flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-zono-surfaceLight border border-zono-border flex items-center justify-center text-zono-royalViolet">
                {clientInfo.isMobile ? <Smartphone className="w-5 h-5" /> : <Laptop className="w-5 h-5" />}
              </div>
              <div>
                <div className="font-semibold text-xs text-zono-ink flex items-center gap-2">
                  <span>{clientInfo.device}</span>
                  <span className="px-2 py-0.5 text-[10px] font-bold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 rounded-full">
                    Active Now
                  </span>
                </div>
                <div className="text-[11px] text-zono-muted">
                  {clientInfo.browser} • Authenticated via Supabase Auth
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Danger Zone */}
        <div className="rounded-3xl p-5 sm:p-6 bg-red-500/5 border border-red-500/30 shadow-xl space-y-3">
          <div className="flex items-center gap-2 text-red-500 font-bold text-sm">
            <AlertTriangle className="w-5 h-5" />
            <span>Danger Zone</span>
          </div>
          <p className="text-xs text-zono-muted leading-relaxed">
            Deleting your account permanently wipes your profile, messages, couple notes, and media. This cannot be reversed.
          </p>
          <button
            type="button"
            onClick={() => setDeleteModalOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-red-500 hover:bg-red-600 font-bold text-xs text-white shadow-md flex items-center gap-1.5 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            <span>Delete My Account Permanently</span>
          </button>
        </div>
      </div>

      {deleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4">
          <div className="w-full max-w-md rounded-3xl p-6 bg-zono-surface border border-red-500/40 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-zono-ink flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-red-500" />
              <span>Confirm Account Deletion</span>
            </h3>
            <p className="text-xs text-zono-muted">
              Type <span className="font-bold text-zono-ink">DELETE</span> to permanently erase your account.
            </p>
            <input
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="Type DELETE"
              className="w-full p-3 rounded-xl bg-zono-card border border-zono-border text-xs text-zono-ink focus:outline-none focus:border-red-500"
            />
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-zono-card border border-zono-border text-xs text-zono-muted hover:text-zono-ink"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteAccount}
                disabled={confirmText.toLowerCase() !== 'delete'}
                className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-40 text-xs font-bold text-white shadow-lg"
              >
                Erase Account
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
