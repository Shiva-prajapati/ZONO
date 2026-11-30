'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Shield,
  Eye,
  CheckCheck,
  Bell,
  CheckCircle,
  Lock,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { useAuth } from '@/lib/auth-context';

export default function PrivacySettingsPage() {
  const router = useRouter();
  const { currentUser, updateProfile, settings, updateSettings } = useAuth();

  const [discoverable, setDiscoverable] = useState(currentUser?.discoverable ?? true);
  const [showOnline, setShowOnline] = useState(currentUser?.show_online_status ?? true);
  const [readReceipts, setReadReceipts] = useState(currentUser?.show_read_receipts ?? true);
  const [previewNotifs, setPreviewNotifs] = useState(settings?.preview_notifications ?? false);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleToggle = async (key: string, value: boolean) => {
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);

    if (key === 'discoverable') {
      setDiscoverable(value);
      await updateProfile({ discoverable: value });
    } else if (key === 'showOnline') {
      setShowOnline(value);
      await updateProfile({ show_online_status: value });
    } else if (key === 'readReceipts') {
      setReadReceipts(value);
      await updateProfile({ show_read_receipts: value });
    } else if (key === 'previewNotifs') {
      setPreviewNotifs(value);
      await updateSettings({ preview_notifications: value });
    }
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
            <span>Privacy & Visibility</span>
            <Shield className="w-5 h-5 text-zono-neonPink" />
          </h1>
          <p className="text-xs text-zono-muted">
            Control what other users can see about your presence and activity.
          </p>
        </div>

        {savedNotice && (
          <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-400" />
            <span>Privacy preference saved!</span>
          </div>
        )}

        <div className="rounded-3xl p-6 bg-zono-surface/80 border border-zono-border/80 backdrop-blur-xl shadow-xl space-y-6 divide-y divide-zono-border/50">
          {/* Profile Discoverability */}
          <div className="flex items-center justify-between gap-4 pt-1">
            <div className="space-y-0.5">
              <div className="font-bold text-sm text-white flex items-center gap-2">
                <span>Search Discoverability</span>
              </div>
              <p className="text-xs text-zono-muted">
                When enabled, other people can find you by typing your exact username in search.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={discoverable}
                onChange={(e) => handleToggle('discoverable', e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-zono-card peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-zono-neonPink"></div>
            </label>
          </div>

          {/* Online Status */}
          <div className="flex items-center justify-between gap-4 pt-6">
            <div className="space-y-0.5">
              <div className="font-bold text-sm text-white flex items-center gap-2">
                <span>Online Indicator</span>
              </div>
              <p className="text-xs text-zono-muted">
                Show when you are currently online in your private chats.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={showOnline}
                onChange={(e) => handleToggle('showOnline', e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-zono-card peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-zono-neonPink"></div>
            </label>
          </div>

          {/* Read Receipts */}
          <div className="flex items-center justify-between gap-4 pt-6">
            <div className="space-y-0.5">
              <div className="font-bold text-sm text-white flex items-center gap-2">
                <span>Read Receipts</span>
              </div>
              <p className="text-xs text-zono-muted">
                If turned off, neither you nor the other participant will see double colored read checkmarks.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={readReceipts}
                onChange={(e) => handleToggle('readReceipts', e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-zono-card peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-zono-neonPink"></div>
            </label>
          </div>

          {/* Private Notifications Preview */}
          <div className="flex items-center justify-between gap-4 pt-6">
            <div className="space-y-0.5">
              <div className="font-bold text-sm text-white flex items-center gap-2">
                <span>Private Notifications Preview</span>
              </div>
              <p className="text-xs text-zono-muted">
                Hide message content in lock screen or desktop push notification banners.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={previewNotifs}
                onChange={(e) => handleToggle('previewNotifs', e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-zono-card peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-zono-neonPink"></div>
            </label>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
