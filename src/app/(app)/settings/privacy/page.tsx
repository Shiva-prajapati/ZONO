'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Shield, CheckCircle, Clock } from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { useAuth } from '@/lib/auth-context';

export default function PrivacySettingsPage() {
  const router = useRouter();
  const { currentUser, updateProfile, settings, updateSettings } = useAuth();

  const [discoverable, setDiscoverable] = useState(currentUser?.discoverable ?? true);
  const [showOnline, setShowOnline] = useState(currentUser?.show_online_status ?? true);
  const [showLastSeen, setShowLastSeen] = useState(currentUser?.show_last_seen ?? true);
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
    } else if (key === 'showLastSeen') {
      setShowLastSeen(value);
      await updateProfile({ show_last_seen: value });
    } else if (key === 'readReceipts') {
      setReadReceipts(value);
      await updateProfile({ show_read_receipts: value });
    } else if (key === 'previewNotifs') {
      setPreviewNotifs(value);
      await updateSettings({ preview_notifications: value });
    }
  };

  const toggles = [
    {
      key: 'discoverable',
      title: 'Search Discoverability',
      desc: 'Allow people to find you by typing your name in search.',
      checked: discoverable,
    },
    {
      key: 'showOnline',
      title: 'Online Status Indicator',
      desc: 'Show a green dot and Online status while ZONO is open.',
      checked: showOnline,
    },
    {
      key: 'showLastSeen',
      title: 'Last Seen Date & Time',
      desc: 'Let your chat partner see when you were last active when offline.',
      checked: showLastSeen,
    },
    {
      key: 'readReceipts',
      title: 'Read Receipts (Double Blue Ticks)',
      desc: 'If turned off, blue read ticks will stay grey delivered ticks for both of you.',
      checked: readReceipts,
    },
    {
      key: 'previewNotifs',
      title: 'Show Message Previews in Notifications',
      desc: 'When off, background notifications hide message text for privacy.',
      checked: previewNotifs,
    },
  ];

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
            <span>Privacy &amp; Visibility</span>
            <Shield className="w-5 h-5 text-zono-neonPink" />
          </h1>
          <p className="text-xs text-zono-muted">
            Control who can discover you, see your presence, or read notification previews.
          </p>
        </div>

        {savedNotice && (
          <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs flex items-center gap-2">
            <CheckCircle className="w-4 h-4" />
            <span>Privacy preference saved!</span>
          </div>
        )}

        <div className="rounded-3xl p-6 bg-zono-surface border border-zono-border shadow-xl space-y-6 divide-y divide-zono-border">
          {toggles.map((item, idx) => (
            <div key={item.key} className={`flex items-center justify-between gap-4 ${idx > 0 ? 'pt-6' : ''}`}>
              <div className="space-y-0.5">
                <div className="font-bold text-sm text-zono-ink flex items-center gap-2">
                  {item.key === 'showLastSeen' && <Clock className="w-4 h-4 text-zono-neonPink" />}
                  <span>{item.title}</span>
                </div>
                <p className="text-xs text-zono-muted">{item.desc}</p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={(e) => handleToggle(item.key, e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-[#EACFC2] dark:bg-[#383039] rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#743B50] dark:peer-checked:bg-[#B76E79]"></div>
              </label>
            </div>
          ))}
        </div>
      </div>
    </DashboardLayout>
  );
}
