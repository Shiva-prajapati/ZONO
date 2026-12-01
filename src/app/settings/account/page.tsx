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
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { useAuth } from '@/lib/auth-context';

export default function AccountManagementPage() {
  const router = useRouter();
  const { changePassword, deleteAccount } = useAuth();
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passMsg, setPassMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [changingPass, setChangingPass] = useState(false);
  const [clientInfo, setClientInfo] = useState({ device: 'Current Browser', browser: 'Web', isMobile: false });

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

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassMsg(null);
    setChangingPass(true);
    const res = await changePassword(newPassword);
    setChangingPass(false);
    if (res.success) {
      setNewPassword('');
      setPassMsg({ type: 'ok', text: 'Password updated successfully!' });
    } else {
      setPassMsg({ type: 'err', text: res.error || 'Could not update password' });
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
            <Lock className="w-5 h-5 text-zono-neonPink" />
          </h1>
          <p className="text-xs text-zono-muted">
            Change your password, check active device access, or delete your account.
          </p>
        </div>

        {/* Change Password */}
        <form onSubmit={handlePasswordChange} className="rounded-3xl p-6 bg-zono-surface border border-zono-border shadow-xl space-y-4">
          <h2 className="text-sm font-bold text-zono-ink flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-zono-neonPink" />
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
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (min 8 characters)"
              minLength={8}
              required
              className="flex-1 px-4 py-2.5 rounded-xl bg-zono-card border border-zono-border text-xs text-zono-ink focus:outline-none focus:border-zono-neonPink"
            />
            <button
              type="submit"
              disabled={changingPass || newPassword.length < 8}
              className="neon-btn-primary px-5 py-2.5 rounded-xl text-xs font-bold text-white disabled:opacity-50"
            >
              {changingPass ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>

        {/* Active Session */}
        <div className="rounded-3xl p-6 bg-zono-surface border border-zono-border shadow-xl space-y-4">
          <h2 className="text-sm font-bold text-zono-ink flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-zono-royalViolet" />
            <span>Current Active Session</span>
          </h2>

          <div className="p-4 rounded-2xl bg-zono-card border border-zono-border flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-zono-surfaceLight border border-zono-border flex items-center justify-center text-zono-neonPink">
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
        <div className="rounded-3xl p-6 bg-red-500/5 border border-red-500/30 shadow-xl space-y-3">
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
