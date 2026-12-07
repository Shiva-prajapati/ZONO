'use client';

import React, { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import {
  History,
  Activity,
  Settings,
  Shield,
  Sun,
  Moon,
  Monitor,
  KeyRound,
  Smartphone,
  LogOut,
  CheckCircle2,
  Lock,
  QrCode,
  Mail,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAdminTheme, AdminThemePref } from './AdminThemeContext';
import { formatAdminDate, formatPhoneDisplay } from './AdminModals';

const AdminCommunicationCenter = dynamic(
  () => import('./AdminCommunicationCenter').then((m) => m.AdminCommunicationCenter),
  { ssr: false }
);

export interface DeletedAccountItem {
  id: string;
  original_user_id: string;
  username: string;
  display_name: string | null;
  phone: string | null;
  action_type?: 'admin_permanent_delete' | 'user_self_delete';
  status?: 'permanently_deleted';
  reason: string | null;
  deleted_at: string;
}

export interface AuditLogItem {
  id: string;
  admin_id: string | null;
  action: string;
  target_user_id?: string | null;
  target_label?: string | null;
  details?: Record<string, any>;
  ip_address?: string | null;
  created_at: string;
}

export interface AdminAccountSummary {
  id: string;
  displayName: string;
  username: string;
  phone: string;
  role: string;
  lastSignInAt: string | null;
  passwordChangedAt: string | null;
  createdAt: string | null;
}

/* ============================================================================
   1. DELETED ACCOUNTS HISTORY VIEW
   ============================================================================ */
export function DeletedAccountsView({
  records,
  loading,
}: {
  records: DeletedAccountItem[];
  loading: boolean;
}) {
  return (
    <div
      className="rounded-2xl border p-4 sm:p-5"
      style={{ backgroundColor: 'var(--adm-card)', borderColor: 'var(--adm-border)' }}
    >
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center"
            style={{ backgroundColor: 'rgba(220, 53, 69, 0.14)', color: 'var(--adm-danger)' }}
          >
            <History className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold">Deleted Accounts History</h2>
            <p className="text-xs" style={{ color: 'var(--adm-muted)' }}>
              Permanently removed user accounts (audit summary only — private chats excluded)
            </p>
          </div>
        </div>
        <span
          className="px-2.5 py-1 rounded-full text-xs font-bold tabular-nums"
          style={{ backgroundColor: 'var(--adm-input)', color: 'var(--adm-text)' }}
        >
          {records.length}
        </span>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm" style={{ color: 'var(--adm-muted)' }}>
          Loading deleted account records...
        </div>
      ) : records.length === 0 ? (
        <div className="py-12 text-center text-sm" style={{ color: 'var(--adm-muted)' }}>
          No accounts have been permanently deleted.
        </div>
      ) : (
        <div className="space-y-2.5">
          {records.map((rec) => (
            <div
              key={rec.id}
              className="rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              style={{ backgroundColor: 'var(--adm-input)', borderColor: 'var(--adm-border)' }}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold truncate">
                    {rec.display_name || 'ZONO User'}
                  </p>
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider"
                    style={{ backgroundColor: 'rgba(220, 53, 69, 0.16)', color: '#F87171' }}
                  >
                    {rec.status === 'permanently_deleted' ? 'Permanently Deleted' : 'Deleted'}
                  </span>
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                    style={{ backgroundColor: 'var(--adm-card)', color: 'var(--adm-muted)' }}
                  >
                    {rec.action_type === 'user_self_delete' ? 'User Self-Delete' : 'Super Admin Delete'}
                  </span>
                </div>
                <p className="text-xs mt-1" style={{ color: 'var(--adm-muted)' }}>
                  {formatPhoneDisplay(rec.phone || '')} · ID: {rec.original_user_id.slice(0, 8)}…
                </p>
                {rec.reason && (
                  <p className="text-xs mt-1" style={{ color: 'var(--adm-text)' }}>
                    Reason: {rec.reason}
                  </p>
                )}
              </div>
              <span className="text-xs shrink-0 tabular-nums" style={{ color: 'var(--adm-muted)' }}>
                {formatAdminDate(rec.deleted_at)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   2. ACTIVITY / AUDIT LOGS VIEW
   ============================================================================ */
export function ActivityLogsView({
  logs,
  loading,
}: {
  logs: AuditLogItem[];
  loading: boolean;
}) {
  const [filterAction, setFilterAction] = useState('');

  const visibleLogs = filterAction
    ? logs.filter((l) => l.action === filterAction)
    : logs;

  const badgeStyle = (action: string) => {
    if (action.includes('DELETE') || action.includes('FAILED')) {
      return { backgroundColor: 'rgba(220, 53, 69, 0.14)', color: '#F87171' };
    }
    if (action.includes('SUSPEND')) {
      return { backgroundColor: 'rgba(245, 158, 11, 0.16)', color: '#FBBF24' };
    }
    return { backgroundColor: 'var(--adm-nav-active)', color: 'var(--adm-accent)' };
  };

  return (
    <div
      className="rounded-2xl border p-4 sm:p-5"
      style={{ backgroundColor: 'var(--adm-card)', borderColor: 'var(--adm-border)' }}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center"
            style={{ backgroundColor: 'var(--adm-nav-active)', color: 'var(--adm-accent)' }}
          >
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold">Security & Activity Logs</h2>
            <p className="text-xs" style={{ color: 'var(--adm-muted)' }}>
              Administrator sign-ins, moderation events & system changes
            </p>
          </div>
        </div>

        <select
          value={filterAction}
          onChange={(e) => setFilterAction(e.target.value)}
          className="rounded-xl border px-3 py-2 text-xs font-semibold outline-none"
          style={{
            backgroundColor: 'var(--adm-input)',
            borderColor: 'var(--adm-border)',
            color: 'var(--adm-text)',
          }}
        >
          <option value="">All Actions</option>
          <option value="ADMIN_LOGIN">Admin Login</option>
          <option value="FAILED_ADMIN_LOGIN">Failed Admin Sign-In</option>
          <option value="SUSPEND_USER">Suspend Account</option>
          <option value="REACTIVATE_USER">Reactivate Account</option>
          <option value="FORCE_LOGOUT_USER">Force Logout User</option>
          <option value="DELETE_USER">Permanent Deletion</option>
          <option value="ADMIN_PASSWORD_CHANGED">Password Updated</option>
        </select>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm" style={{ color: 'var(--adm-muted)' }}>
          Loading security audit trail...
        </div>
      ) : visibleLogs.length === 0 ? (
        <div className="py-12 text-center text-sm" style={{ color: 'var(--adm-muted)' }}>
          No activity recorded yet.
        </div>
      ) : (
        <div className="space-y-2">
          {visibleLogs.map((log) => (
            <div
              key={log.id}
              className="rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              style={{ backgroundColor: 'var(--adm-input)', borderColor: 'var(--adm-border)' }}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="px-2 py-0.5 rounded-md text-[11px] font-bold"
                    style={badgeStyle(log.action)}
                  >
                    {log.action.replace(/_/g, ' ')}
                  </span>
                  {log.target_label && (
                    <span className="text-xs font-semibold truncate">{log.target_label}</span>
                  )}
                </div>
                <p className="text-[11px] mt-1" style={{ color: 'var(--adm-muted)' }}>
                  IP: {log.ip_address || 'unknown'}
                  {log.details?.reason ? ` · ${log.details.reason}` : ''}
                </p>
              </div>
              <span className="text-xs shrink-0 tabular-nums" style={{ color: 'var(--adm-muted)' }}>
                {formatAdminDate(log.created_at)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   3. ADMIN SETTINGS & SECURITY VIEW (Appearance, Password, 2FA, Sessions, Account)
   ============================================================================ */
export function AdminSettingsView({
  account,
  autoLockMinutes,
  onSavePreferences,
  onChangePassword,
  onLockConsole,
  onRevokeOtherSessions,
}: {
  account: AdminAccountSummary | null;
  autoLockMinutes: number;
  onSavePreferences: (updates: {
    theme?: AdminThemePref;
    auto_lock_minutes?: number;
    displayName?: string;
  }) => Promise<void>;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  onLockConsole: () => void;
  onRevokeOtherSessions: () => Promise<void>;
}) {
  const { theme, setAdminTheme } = useAdminTheme();
  const [settingsSubTab, setSettingsSubTab] = useState<'security' | 'communication'>('security');

  const [displayName, setDisplayName] = useState(account?.displayName || 'ZONO Super Admin');
  const [nameSaved, setNameSaved] = useState(false);

  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [passMsg, setPassMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [passLoading, setPassLoading] = useState(false);

  // Supabase TOTP 2FA state
  const [mfaFactors, setMfaFactors] = useState<any[]>([]);
  const [mfaEnrollData, setMfaEnrollData] = useState<{
    id: string;
    qrCode: string;
    secret: string;
  } | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaMsg, setMfaMsg] = useState('');

  useEffect(() => {
    if (account?.displayName) setDisplayName(account.displayName);
  }, [account?.displayName]);

  const loadMfaFactors = async () => {
    try {
      const { data } = await supabase.auth.mfa.listFactors();
      setMfaFactors((data?.totp || []).filter((f) => f.status === 'verified'));
    } catch {}
  };

  useEffect(() => {
    loadMfaFactors();
  }, []);

  const handleThemePick = async (next: AdminThemePref) => {
    setAdminTheme(next);
    await onSavePreferences({ theme: next });
  };

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassMsg(null);
    if (newPass !== confirmPass) {
      setPassMsg({ type: 'err', text: 'Confirmation password does not match.' });
      return;
    }
    setPassLoading(true);
    const res = await onChangePassword(curPass, newPass);
    setPassLoading(false);
    if (res.ok) {
      setCurPass('');
      setNewPass('');
      setConfirmPass('');
      setPassMsg({ type: 'ok', text: 'Super Admin password updated successfully.' });
    } else {
      setPassMsg({ type: 'err', text: res.error || 'Failed to update password.' });
    }
  };

  const startTotpEnroll = async () => {
    setMfaMsg('');
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: 'ZONO Super Admin Authenticator',
    });
    if (error || !data) {
      setMfaMsg(error?.message || 'Unable to start 2FA setup.');
      return;
    }
    setMfaEnrollData({
      id: data.id,
      qrCode: data.totp.qr_code,
      secret: data.totp.secret,
    });
  };

  const verifyTotpEnroll = async () => {
    if (!mfaEnrollData || !mfaCode.trim()) return;
    setMfaMsg('');
    const { data: challenge, error: chErr } = await supabase.auth.mfa.challenge({
      factorId: mfaEnrollData.id,
    });
    if (chErr || !challenge) {
      setMfaMsg(chErr?.message || 'Challenge failed.');
      return;
    }
    const { error: verErr } = await supabase.auth.mfa.verify({
      factorId: mfaEnrollData.id,
      challengeId: challenge.id,
      code: mfaCode.trim(),
    });
    if (verErr) {
      setMfaMsg(verErr.message || 'Invalid 6-digit code.');
      return;
    }
    setMfaEnrollData(null);
    setMfaCode('');
    setMfaMsg('Two-factor authentication enabled.');
    await loadMfaFactors();
  };

  const disableTotp = async (factorId: string) => {
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    if (error) {
      setMfaMsg(error.message);
      return;
    }
    setMfaMsg('Two-factor factor removed.');
    await loadMfaFactors();
  };

  return (
    <div className="space-y-4">
      {/* Settings Sub-Navigation: Security & Appearance vs Communication Center */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSettingsSubTab('security')}
          className="px-4 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-2 transition-colors"
          style={{
            backgroundColor: settingsSubTab === 'security' ? 'var(--adm-btn-bg)' : 'var(--adm-card)',
            borderColor: settingsSubTab === 'security' ? 'var(--adm-btn-bg)' : 'var(--adm-border)',
            color: settingsSubTab === 'security' ? 'var(--adm-btn-fg)' : 'var(--adm-text)',
          }}
        >
          <Settings className="w-3.5 h-3.5" />
          <span>Security &amp; Appearance</span>
        </button>

        <button
          type="button"
          onClick={() => setSettingsSubTab('communication')}
          className="px-4 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-2 transition-colors"
          style={{
            backgroundColor: settingsSubTab === 'communication' ? 'var(--adm-btn-bg)' : 'var(--adm-card)',
            borderColor: settingsSubTab === 'communication' ? 'var(--adm-btn-bg)' : 'var(--adm-border)',
            color: settingsSubTab === 'communication' ? 'var(--adm-btn-fg)' : 'var(--adm-text)',
          }}
        >
          <Mail className="w-3.5 h-3.5" />
          <span>Communication Center</span>
        </button>
      </div>

      {settingsSubTab === 'communication' ? (
        <AdminCommunicationCenter />
      ) : (
        <>
          {/* Appearance Customization (Independent from Messaging App Theme) */}
      <section
        className="rounded-2xl border p-4 sm:p-5"
        style={{ backgroundColor: 'var(--adm-card)', borderColor: 'var(--adm-border)' }}
      >
        <div className="flex items-center gap-2.5 mb-3">
          <Settings className="w-5 h-5" style={{ color: 'var(--adm-accent)' }} />
          <div>
            <h3 className="text-base font-bold">Dashboard Appearance</h3>
            <p className="text-xs" style={{ color: 'var(--adm-muted)' }}>
              Stored separately from the messaging app theme
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-3">
          {(
            [
              { id: 'dark', label: 'Charcoal Rose Dark', sub: '#141216', icon: Moon },
              { id: 'light', label: 'Warm Ivory Light', sub: '#FDF7F2', icon: Sun },
              { id: 'system', label: 'System Default', sub: 'Auto match OS', icon: Monitor },
            ] as const
          ).map((opt) => {
            const Icon = opt.icon;
            const active = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleThemePick(opt.id)}
                className="rounded-xl border p-3 text-left flex items-center gap-3 transition-all"
                style={{
                  backgroundColor: active ? 'var(--adm-nav-active)' : 'var(--adm-input)',
                  borderColor: active ? 'var(--adm-accent)' : 'var(--adm-border)',
                }}
              >
                <Icon
                  className="w-5 h-5 shrink-0"
                  style={{ color: active ? 'var(--adm-accent)' : 'var(--adm-muted)' }}
                />
                <div>
                  <p className="text-sm font-bold">{opt.label}</p>
                  <p className="text-[11px]" style={{ color: 'var(--adm-muted)' }}>
                    {opt.sub}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-4 pt-4 border-t flex flex-wrap items-center justify-between gap-3" style={{ borderColor: 'var(--adm-border)' }}>
          <div>
            <p className="text-xs font-bold">Inactivity Auto-Lock</p>
            <p className="text-[11px]" style={{ color: 'var(--adm-muted)' }}>
              Automatically lock management console when idle
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={autoLockMinutes}
              onChange={(e) => onSavePreferences({ auto_lock_minutes: Number(e.target.value) })}
              className="rounded-xl border px-3 py-1.5 text-xs font-semibold outline-none"
              style={{
                backgroundColor: 'var(--adm-input)',
                borderColor: 'var(--adm-border)',
                color: 'var(--adm-text)',
              }}
            >
              <option value={5}>5 minutes</option>
              <option value={10}>10 minutes</option>
              <option value={15}>15 minutes</option>
              <option value={30}>30 minutes</option>
              <option value={60}>60 minutes</option>
            </select>
            <button
              type="button"
              onClick={onLockConsole}
              className="px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5"
              style={{ borderColor: 'var(--adm-border)', backgroundColor: 'var(--adm-input)' }}
            >
              <Lock className="w-3.5 h-3.5" />
              Lock Now
            </button>
          </div>
        </div>
      </section>

      {/* Admin Security: Change Password + 2FA TOTP */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section
          className="rounded-2xl border p-4 sm:p-5"
          style={{ backgroundColor: 'var(--adm-card)', borderColor: 'var(--adm-border)' }}
        >
          <div className="flex items-center gap-2.5 mb-3">
            <KeyRound className="w-5 h-5" style={{ color: 'var(--adm-accent)' }} />
            <div>
              <h3 className="text-base font-bold">Update Admin Password</h3>
              <p className="text-xs" style={{ color: 'var(--adm-muted)' }}>
                Requires current password + strong complexity
              </p>
            </div>
          </div>

          <form onSubmit={handlePasswordUpdate} className="space-y-2.5">
            <input
              type="password"
              value={curPass}
              onChange={(e) => setCurPass(e.target.value)}
              placeholder="Current password"
              className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
              style={{
                backgroundColor: 'var(--adm-input)',
                borderColor: 'var(--adm-border)',
                color: 'var(--adm-text)',
              }}
            />
            <input
              type="password"
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              placeholder="New password (10+ chars, Aa1!)"
              className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
              style={{
                backgroundColor: 'var(--adm-input)',
                borderColor: 'var(--adm-border)',
                color: 'var(--adm-text)',
              }}
            />
            <input
              type="password"
              value={confirmPass}
              onChange={(e) => setConfirmPass(e.target.value)}
              placeholder="Confirm new password"
              className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
              style={{
                backgroundColor: 'var(--adm-input)',
                borderColor: 'var(--adm-border)',
                color: 'var(--adm-text)',
              }}
            />
            {passMsg && (
              <p
                className={`text-xs font-semibold ${
                  passMsg.type === 'ok' ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {passMsg.text}
              </p>
            )}
            <button
              type="submit"
              disabled={passLoading || !curPass || !newPass}
              className="px-4 py-2 rounded-xl text-xs font-bold disabled:opacity-50"
              style={{ backgroundColor: 'var(--adm-btn-bg)', color: 'var(--adm-btn-fg)' }}
            >
              {passLoading ? 'Updating...' : 'Change Password'}
            </button>
          </form>
        </section>

        <section
          className="rounded-2xl border p-4 sm:p-5"
          style={{ backgroundColor: 'var(--adm-card)', borderColor: 'var(--adm-border)' }}
        >
          <div className="flex items-center gap-2.5 mb-3">
            <QrCode className="w-5 h-5" style={{ color: 'var(--adm-accent)' }} />
            <div>
              <h3 className="text-base font-bold">Two-Factor Authentication (2FA)</h3>
              <p className="text-xs" style={{ color: 'var(--adm-muted)' }}>
                Authenticator app protection (Google Authenticator / Authy)
              </p>
            </div>
          </div>

          {mfaFactors.length > 0 ? (
            <div className="space-y-3">
              <div
                className="rounded-xl border p-3 flex items-center justify-between gap-2"
                style={{ backgroundColor: 'var(--adm-nav-active)', borderColor: 'var(--adm-accent)' }}
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" style={{ color: 'var(--adm-accent)' }} />
                  <span className="text-xs font-bold">Authenticator App Active</span>
                </div>
                <button
                  type="button"
                  onClick={() => disableTotp(mfaFactors[0].id)}
                  className="text-xs font-semibold text-red-400 hover:underline"
                >
                  Disable
                </button>
              </div>
            </div>
          ) : mfaEnrollData ? (
            <div className="space-y-3">
              <div className="bg-white p-2 rounded-xl inline-block">
                <img src={mfaEnrollData.qrCode} alt="2FA QR Code" className="w-32 h-32" />
              </div>
              <p className="text-[11px] font-mono break-all" style={{ color: 'var(--adm-muted)' }}>
                Secret: {mfaEnrollData.secret}
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="6-digit code"
                  className="flex-1 rounded-xl border px-3 py-2 text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--adm-input)',
                    borderColor: 'var(--adm-border)',
                    color: 'var(--adm-text)',
                  }}
                />
                <button
                  type="button"
                  onClick={verifyTotpEnroll}
                  className="px-4 py-2 rounded-xl text-xs font-bold"
                  style={{ backgroundColor: 'var(--adm-btn-bg)', color: 'var(--adm-btn-fg)' }}
                >
                  Verify
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={startTotpEnroll}
              className="px-4 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5"
              style={{
                backgroundColor: 'var(--adm-input)',
                borderColor: 'var(--adm-border)',
              }}
            >
              <Smartphone className="w-4 h-4" />
              Enable TOTP 2FA
            </button>
          )}

          {mfaMsg && <p className="text-xs mt-2.5" style={{ color: 'var(--adm-muted)' }}>{mfaMsg}</p>}
        </section>
      </div>

      {/* Admin Account Details & Session Revocation */}
      <section
        className="rounded-2xl border p-4 sm:p-5"
        style={{ backgroundColor: 'var(--adm-card)', borderColor: 'var(--adm-border)' }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5" style={{ color: 'var(--adm-accent)' }} />
            <div>
              <h3 className="text-base font-bold">Administrator Account</h3>
              <p className="text-xs" style={{ color: 'var(--adm-muted)' }}>
                Role: {account?.role || 'Super Admin'} · Mobile: {formatPhoneDisplay(account?.phone)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onRevokeOtherSessions}
            className="px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5"
            style={{
              backgroundColor: 'var(--adm-input)',
              borderColor: 'var(--adm-border)',
            }}
          >
            <LogOut className="w-3.5 h-3.5" />
            Revoke All Active Admin Sessions
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="flex-1 rounded-xl border px-3 py-2 text-sm outline-none"
            style={{
              backgroundColor: 'var(--adm-input)',
              borderColor: 'var(--adm-border)',
              color: 'var(--adm-text)',
            }}
          />
          <button
            type="button"
            onClick={async () => {
              await onSavePreferences({ displayName });
              setNameSaved(true);
              setTimeout(() => setNameSaved(false), 2000);
            }}
            className="px-4 py-2 rounded-xl text-xs font-bold"
            style={{ backgroundColor: 'var(--adm-btn-bg)', color: 'var(--adm-btn-fg)' }}
          >
            {nameSaved ? 'Saved' : 'Save Name'}
          </button>
        </div>

        <p className="text-[11px] mt-3" style={{ color: 'var(--adm-muted)' }}>
          Last Sign-In: {formatAdminDate(account?.lastSignInAt)}
        </p>
      </section>
        </>
      )}
    </div>
  );
}
