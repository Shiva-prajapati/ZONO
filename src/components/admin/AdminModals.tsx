'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  ShieldAlert,
  Trash2,
  Ban,
  CheckCircle2,
  LogOut,
  Eye,
  EyeOff,
  Lock,
  Phone,
  Mail,
  Calendar,
  Clock,
  ShieldCheck,
  Bell,
} from 'lucide-react';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';

export interface AdminUserItem {
  id: string;
  username: string;
  display_name: string;
  phone: string;
  email: string | null;
  email_verified: boolean;
  email_verified_at: string | null;
  avatar_url: string | null;
  bio: string;
  gender: string;
  created_at: string;
  last_seen_at: string | null;
  last_sign_in_at: string | null;
  is_online: boolean;
  status: 'active' | 'suspended';
  suspended_at: string | null;
  suspended_reason: string | null;
  last_force_logout_at: string | null;
  discoverable: boolean;
  push_enabled?: boolean;
}

export function formatAdminDate(iso?: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatPhoneDisplay(phone?: string): string {
  if (!phone) return '—';
  const clean = phone.trim();
  if (clean.startsWith('+91') && clean.length === 13) {
    return `+91 ${clean.slice(3, 8)} ${clean.slice(8)}`;
  }
  return clean;
}

/* ============================================================================
   1. VIEW USER ACCOUNT MODAL (Account Metadata ONLY — Zero Chat Privacy Exposure)
   ============================================================================ */
export function ViewAccountModal({
  user,
  onClose,
  onSuspendToggle,
  onForceLogout,
  onDeleteRequest,
  busyId,
}: {
  user: AdminUserItem | null;
  onClose: () => void;
  onSuspendToggle: (u: AdminUserItem) => void;
  onForceLogout: (u: AdminUserItem) => void;
  onDeleteRequest: (u: AdminUserItem) => void;
  busyId: string | null;
}) {
  if (!user) return null;
  const isBusy = busyId === user.id;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border p-5 sm:p-6 shadow-2xl"
        style={{
          backgroundColor: 'var(--adm-card)',
          borderColor: 'var(--adm-border)',
          color: 'var(--adm-text)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-3 min-w-0">
            <ProfileAvatar
              avatarUrl={user.avatar_url}
              name={user.display_name}
              size="lg"
              showOnlineBadge={user.status === 'active'}
              isOnline={user.is_online}
            />
            <div className="min-w-0">
              <h3 className="text-lg font-bold truncate">{user.display_name}</h3>
              <p className="text-xs truncate" style={{ color: 'var(--adm-muted)' }}>
                {formatPhoneDisplay(user.phone)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg border transition-opacity hover:opacity-80"
            style={{ borderColor: 'var(--adm-border)', color: 'var(--adm-muted)' }}
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          className="rounded-xl border px-3 py-2 mb-4 flex items-center gap-2 text-xs"
          style={{
            backgroundColor: 'var(--adm-input)',
            borderColor: 'var(--adm-border)',
            color: 'var(--adm-muted)',
          }}
        >
          <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: 'var(--adm-accent)' }} />
          <span>Privacy mode: Private chats, media, notes & call history are hidden.</span>
        </div>

        <div className="space-y-2.5 text-sm">
          <InfoRow icon={<Phone className="w-4 h-4" />} label="Mobile Number" value={formatPhoneDisplay(user.phone)} />
          <InfoRow
            icon={<Mail className="w-4 h-4" />}
            label="Email Address"
            value={user.email || 'Not added'}
          />
          <InfoRow
            icon={<ShieldCheck className="w-4 h-4" />}
            label="Email Status"
            value={user.email_verified ? 'Verified' : user.email ? 'Unverified' : 'Not verified'}
          />
          <InfoRow
            icon={<ShieldAlert className="w-4 h-4" />}
            label="Account Status"
            value={
              user.status === 'suspended'
                ? 'Suspended'
                : user.is_online
                  ? 'Active (Online)'
                  : 'Active (Offline)'
            }
          />
          <InfoRow icon={<Calendar className="w-4 h-4" />} label="Joined Date" value={formatAdminDate(user.created_at)} />
          <InfoRow icon={<Clock className="w-4 h-4" />} label="Last Active" value={formatAdminDate(user.last_seen_at)} />
          <InfoRow icon={<Lock className="w-4 h-4" />} label="Last Sign-In" value={formatAdminDate(user.last_sign_in_at)} />
          <InfoRow
            icon={<Bell className="w-4 h-4" />}
            label="Push Notifications"
            value={user.push_enabled ? 'Subscribed' : 'Not subscribed'}
          />
          <div className="pt-1">
            <p className="text-xs mb-1" style={{ color: 'var(--adm-muted)' }}>
              User ID
            </p>
            <p
              className="text-xs font-mono px-2.5 py-1.5 rounded-lg border break-all select-all"
              style={{ backgroundColor: 'var(--adm-input)', borderColor: 'var(--adm-border)' }}
            >
              {user.id}
            </p>
          </div>
          {user.status === 'suspended' && user.suspended_reason && (
            <div
              className="rounded-xl border p-2.5 text-xs"
              style={{
                borderColor: 'rgba(220, 53, 69, 0.35)',
                backgroundColor: 'rgba(220, 53, 69, 0.08)',
              }}
            >
              <span className="font-semibold">Suspension Reason: </span>
              {user.suspended_reason}
            </div>
          )}
        </div>

        <div className="mt-5 pt-4 border-t grid grid-cols-1 sm:grid-cols-3 gap-2" style={{ borderColor: 'var(--adm-border)' }}>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onForceLogout(user)}
            className="px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-opacity hover:opacity-85 disabled:opacity-50"
            style={{
              backgroundColor: 'var(--adm-input)',
              borderColor: 'var(--adm-border)',
            }}
          >
            <LogOut className="w-3.5 h-3.5" />
            Force Logout
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => onSuspendToggle(user)}
            className="px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-opacity hover:opacity-85 disabled:opacity-50"
            style={{
              backgroundColor:
                user.status === 'suspended' ? 'var(--adm-nav-active)' : 'var(--adm-input)',
              borderColor:
                user.status === 'suspended' ? 'var(--adm-accent)' : 'var(--adm-border)',
              color: user.status === 'suspended' ? 'var(--adm-accent)' : 'var(--adm-text)',
            }}
          >
            {user.status === 'suspended' ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" />
                Reactivate
              </>
            ) : (
              <>
                <Ban className="w-3.5 h-3.5" />
                Suspend
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => onDeleteRequest(user)}
            className="px-3 py-2 rounded-xl text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition-opacity hover:opacity-90 disabled:opacity-50"
            style={{ backgroundColor: 'var(--adm-danger)' }}
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete User
          </button>
        </div>
      </div>
    </div>
  );
}

function InfoRow({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div
      className="flex items-center justify-between gap-3 py-1.5 border-b last:border-b-0"
      style={{ borderColor: 'var(--adm-border)' }}
    >
      <span className="flex items-center gap-2 text-xs shrink-0" style={{ color: 'var(--adm-muted)' }}>
        {icon}
        {label}
      </span>
      <span className="text-xs font-semibold text-right truncate">{value}</span>
    </div>
  );
}

/* ============================================================================
   2. SUSPEND USER MODAL
   ============================================================================ */
export function SuspendAccountModal({
  user,
  onClose,
  onConfirm,
  loading,
}: {
  user: AdminUserItem | null;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
  loading: boolean;
}) {
  const [reason, setReason] = useState('');

  useEffect(() => {
    setReason('');
  }, [user?.id]);

  if (!user) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border p-5 sm:p-6 shadow-2xl"
        style={{
          backgroundColor: 'var(--adm-card)',
          borderColor: 'var(--adm-border)',
          color: 'var(--adm-text)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-amber-500/15 text-amber-400">
              <Ban className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold">Suspend Account</h3>
              <p className="text-xs" style={{ color: 'var(--adm-muted)' }}>
                {user.display_name} · {formatPhoneDisplay(user.phone)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg"
            style={{ color: 'var(--adm-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs mb-3 leading-relaxed" style={{ color: 'var(--adm-muted)' }}>
          The user will be immediately logged out and prevented from signing in while their data
          remains intact. You can reactivate this account later.
        </p>

        <label className="block text-xs font-semibold mb-1.5">Reason (optional)</label>
        <input
          type="text"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Policy review or temporary lock"
          className="w-full rounded-xl border px-3 py-2 text-sm outline-none focus:ring-2"
          style={{
            backgroundColor: 'var(--adm-input)',
            borderColor: 'var(--adm-border)',
            color: 'var(--adm-text)',
          }}
        />

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border text-xs font-semibold"
            style={{ borderColor: 'var(--adm-border)' }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => onConfirm(reason)}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-50"
          >
            {loading ? 'Suspending...' : 'Confirm Suspend'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   3. PERMANENT DELETE USER CONFIRMATION MODAL (Step-Up Admin Password Check)
   ============================================================================ */
export function DeleteAccountModal({
  user,
  onClose,
  onConfirm,
  loading,
  error,
}: {
  user: AdminUserItem | null;
  onClose: () => void;
  onConfirm: (password: string, reason: string) => Promise<void>;
  loading: boolean;
  error: string;
}) {
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [reason, setReason] = useState('');

  useEffect(() => {
    setPassword('');
    setReason('');
    setShowPass(false);
  }, [user?.id]);

  if (!user) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border p-5 sm:p-6 shadow-2xl"
        style={{
          backgroundColor: 'var(--adm-card)',
          borderColor: 'rgba(220, 53, 69, 0.45)',
          color: 'var(--adm-text)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0"
              style={{ backgroundColor: 'var(--adm-danger)' }}
            >
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold">Permanently Delete User</h3>
              <p className="text-xs font-semibold text-red-400">
                This action is permanent and cannot be undone
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg"
            style={{ color: 'var(--adm-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          className="rounded-xl border p-3 mb-4 text-xs space-y-1"
          style={{
            backgroundColor: 'rgba(220, 53, 69, 0.08)',
            borderColor: 'rgba(220, 53, 69, 0.3)',
          }}
        >
          <p>
            <span style={{ color: 'var(--adm-muted)' }}>Full Name: </span>
            <span className="font-bold">{user.display_name}</span>
          </p>
          <p>
            <span style={{ color: 'var(--adm-muted)' }}>Email: </span>
            <span className="font-semibold">{user.email || 'Not linked'}</span>
          </p>
          <p>
            <span style={{ color: 'var(--adm-muted)' }}>Mobile: </span>
            <span className="font-semibold">{formatPhoneDisplay(user.phone)}</span>
          </p>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Deletion Reason (optional)</label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Optional audit note"
              className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
              style={{
                backgroundColor: 'var(--adm-input)',
                borderColor: 'var(--adm-border)',
                color: 'var(--adm-text)',
              }}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">
              Enter Super Admin Password to Confirm
            </label>
            <div className="relative">
              <input
                type={showPass ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Your administrator password"
                autoComplete="current-password"
                className="w-full rounded-xl border px-3 py-2 pr-10 text-sm outline-none"
                style={{
                  backgroundColor: 'var(--adm-input)',
                  borderColor: 'var(--adm-border)',
                  color: 'var(--adm-text)',
                }}
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1"
                style={{ color: 'var(--adm-muted)' }}
                aria-label="Toggle password visibility"
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <p className="text-xs font-semibold text-red-400">{error}</p>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border text-xs font-semibold"
            style={{ borderColor: 'var(--adm-border)' }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading || !password}
            onClick={() => onConfirm(password, reason)}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-45"
            style={{ backgroundColor: 'var(--adm-danger)' }}
          >
            {loading ? 'Deleting...' : 'Delete Permanently'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   4. FIRST-LOGIN FORCED STRONG PASSWORD CHANGE GATE
   ============================================================================ */
export function FirstLoginPasswordModal({
  open,
  onSuccess,
  onLogout,
  changePasswordApi,
}: {
  open: boolean;
  onSuccess: () => void;
  onLogout: () => void;
  changePasswordApi: (currentPassword: string, newPassword: string) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!currentPassword || !newPassword) {
      setError('Please enter your initial password and a new strong password.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    setLoading(true);
    const res = await changePasswordApi(currentPassword, newPassword);
    setLoading(false);
    if (!res.ok) {
      setError(res.error || 'Could not update password.');
      return;
    }
    onSuccess();
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border p-6 shadow-2xl"
        style={{
          backgroundColor: 'var(--adm-card)',
          borderColor: 'var(--adm-accent)',
          color: 'var(--adm-text)',
        }}
      >
        <div className="flex items-center gap-3 mb-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center"
            style={{ backgroundColor: 'var(--adm-nav-active)', color: 'var(--adm-accent)' }}
          >
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold">Secure Your Super Admin Account</h2>
            <p className="text-xs" style={{ color: 'var(--adm-muted)' }}>
              Required before entering the ZONO management dashboard
            </p>
          </div>
        </div>

        <p className="text-xs mb-4 leading-relaxed" style={{ color: 'var(--adm-muted)' }}>
          Please replace the initial password with a strong custom password (minimum 10 characters,
          with uppercase, lowercase, number, and symbol).
        </p>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Current Initial Password</label>
            <input
              type={showPass ? 'text' : 'password'}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Enter current password"
              className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
              style={{
                backgroundColor: 'var(--adm-input)',
                borderColor: 'var(--adm-border)',
                color: 'var(--adm-text)',
              }}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">New Strong Password</label>
            <input
              type={showPass ? 'text' : 'password'}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="At least 10 chars, mixed case, digit, symbol"
              className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
              style={{
                backgroundColor: 'var(--adm-input)',
                borderColor: 'var(--adm-border)',
                color: 'var(--adm-text)',
              }}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Confirm New Password</label>
            <input
              type={showPass ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
              style={{
                backgroundColor: 'var(--adm-input)',
                borderColor: 'var(--adm-border)',
                color: 'var(--adm-text)',
              }}
            />
          </div>

          <button
            type="button"
            onClick={() => setShowPass((v) => !v)}
            className="text-xs font-medium inline-flex items-center gap-1"
            style={{ color: 'var(--adm-muted)' }}
          >
            {showPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {showPass ? 'Hide passwords' : 'Show passwords'}
          </button>

          {error && <p className="text-xs font-semibold text-red-400">{error}</p>}
        </div>

        <div className="mt-5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onLogout}
            className="px-3.5 py-2 rounded-xl border text-xs font-semibold"
            style={{ borderColor: 'var(--adm-border)', color: 'var(--adm-muted)' }}
          >
            Sign Out
          </button>
          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2 rounded-xl text-xs font-bold disabled:opacity-50"
            style={{ backgroundColor: 'var(--adm-btn-bg)', color: 'var(--adm-btn-fg)' }}
          >
            {loading ? 'Updating...' : 'Save & Continue'}
          </button>
        </div>
      </form>
    </div>
  );
}

/* ============================================================================
   5. INACTIVITY AUTO-LOCK OVERLAY
   ============================================================================ */
export function AdminLockOverlay({
  locked,
  onUnlock,
  onLogout,
  verifyUnlockPassword,
}: {
  locked: boolean;
  onUnlock: () => void;
  onLogout: () => void;
  verifyUnlockPassword: (password: string) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!locked) return null;

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!password) return;
    setLoading(true);
    const res = await verifyUnlockPassword(password);
    setLoading(false);
    if (res.ok) {
      setPassword('');
      onUnlock();
    } else {
      setError(res.error || 'Incorrect password.');
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/85 backdrop-blur-xl">
      <form
        onSubmit={handleUnlock}
        className="w-full max-w-sm rounded-2xl border p-6 shadow-2xl text-center"
        style={{
          backgroundColor: 'var(--adm-card)',
          borderColor: 'var(--adm-border)',
          color: 'var(--adm-text)',
        }}
      >
        <div
          className="w-12 h-12 rounded-2xl mx-auto mb-3 flex items-center justify-center"
          style={{ backgroundColor: 'var(--adm-nav-active)', color: 'var(--adm-accent)' }}
        >
          <Lock className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-bold">Session Locked</h3>
        <p className="text-xs mt-1 mb-4" style={{ color: 'var(--adm-muted)' }}>
          Enter your administrator password to resume management access.
        </p>

        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Administrator password"
          autoFocus
          className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none mb-2"
          style={{
            backgroundColor: 'var(--adm-input)',
            borderColor: 'var(--adm-border)',
            color: 'var(--adm-text)',
          }}
        />
        {error && <p className="text-xs font-semibold text-red-400 mb-2">{error}</p>}

        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={onLogout}
            className="flex-1 py-2.5 rounded-xl border text-xs font-semibold"
            style={{ borderColor: 'var(--adm-border)', color: 'var(--adm-muted)' }}
          >
            Logout
          </button>
          <button
            type="submit"
            disabled={loading || !password}
            className="flex-1 py-2.5 rounded-xl text-xs font-bold disabled:opacity-50"
            style={{ backgroundColor: 'var(--adm-btn-bg)', color: 'var(--adm-btn-fg)' }}
          >
            {loading ? 'Verifying...' : 'Unlock'}
          </button>
        </div>
      </form>
    </div>
  );
}
