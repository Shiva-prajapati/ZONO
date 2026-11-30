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
  CheckCircle,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { useAuth } from '@/lib/auth-context';

export default function AccountManagementPage() {
  const router = useRouter();
  const { currentUser, deleteAccount } = useAuth();
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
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

  const handleDeleteAccount = async () => {
    if (confirmText.toLowerCase() !== 'delete') return;
    await deleteAccount();
    router.push('/');
  };

  return (
    <DashboardLayout>
      <div className="max-w-2xl mx-auto space-y-6">
        <button
          onClick={() => router.back()}
          className="inline-flex items-center gap-1.5 text-xs text-zono-muted hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to settings</span>
        </button>

        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <span>Account & Security</span>
            <Lock className="w-5 h-5 text-zono-neonPink" />
          </h1>
          <p className="text-xs text-zono-muted">
            Manage your connected device session and permanent account credentials.
          </p>
        </div>

        {/* Active Session Card */}
        <div className="rounded-3xl p-6 bg-zono-surface/80 border border-zono-border/80 backdrop-blur-xl shadow-xl space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-zono-royalViolet" />
              <span>Current Active Session</span>
            </h2>
          </div>

          <div className="p-4 rounded-2xl bg-zono-card/60 border border-zono-border/60 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-zono-surface border border-zono-border flex items-center justify-center text-zono-neonPink">
                {clientInfo.isMobile ? <Smartphone className="w-5 h-5" /> : <Laptop className="w-5 h-5" />}
              </div>
              <div>
                <div className="font-semibold text-xs text-white flex items-center gap-2">
                  <span>{clientInfo.device}</span>
                  <span className="px-2 py-0.5 text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded-full">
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

        {/* Danger Zone: Permanent Account Deletion */}
        <div className="rounded-3xl p-6 bg-red-950/20 border border-red-500/30 backdrop-blur-xl shadow-xl space-y-3">
          <div className="flex items-center gap-2 text-red-400 font-bold text-sm">
            <AlertTriangle className="w-5 h-5" />
            <span>Danger Zone</span>
          </div>
          <p className="text-xs text-zono-muted leading-relaxed">
            Deleting your account will permanently wipe your profile record, conversation history, and shared moments from the database. This action cannot be reversed.
          </p>
          <div className="pt-2">
            <button
              onClick={() => setDeleteModalOpen(true)}
              className="px-4 py-2.5 rounded-xl bg-red-500 hover:bg-red-600 font-bold text-xs text-white shadow-md flex items-center gap-1.5 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete My Account Permanently</span>
            </button>
          </div>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {deleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
          <div className="w-full max-w-md rounded-3xl p-6 bg-zono-surface border border-red-500/40 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-red-400" />
              <span>Confirm Account Deletion</span>
            </h3>
            <p className="text-xs text-zono-muted">
              Please type <span className="font-bold text-white">DELETE</span> to confirm that you want to permanently erase your account.
            </p>
            <input
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="Type DELETE"
              className="w-full p-3 rounded-xl bg-zono-card border border-zono-border text-xs text-white focus:outline-none focus:border-red-500"
            />
            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setDeleteModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-zono-card text-xs text-zono-muted hover:text-white"
              >
                Cancel
              </button>
              <button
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
