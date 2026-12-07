'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Bell, Volume2, Smartphone, EyeOff, CheckCircle, AlertCircle, RefreshCw, Mail } from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { useAuth } from '@/lib/auth-context';
import { authFetch } from '@/lib/api-fetch';
import {
  getWebPushSupport,
  PushSupportState,
  subscribeToWebPush,
  syncGrantedPushSubscription,
  unsubscribeFromWebPush,
  sendTestWebPush,
} from '@/lib/push-client';
import { playIncomingMessageFeedback } from '@/lib/notification-sound';

export default function NotificationSettingsPage() {
  const router = useRouter();
  const { settings, updateSettings } = useAuth();
  const [pushStatus, setPushStatus] = useState<string>('default');
  const [supportState, setSupportState] = useState<PushSupportState>('supported');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [subscribing, setSubscribing] = useState(false);
  const [emailAnnouncements, setEmailAnnouncements] = useState(true);

  useEffect(() => {
    authFetch('/api/account/communication-preferences')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && typeof d.announcements === 'boolean') {
          setEmailAnnouncements(d.announcements);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let permStatusObj: PermissionStatus | null = null;

    const refreshPermission = async () => {
      setSupportState(getWebPushSupport());
      if (typeof window !== 'undefined' && 'Notification' in window) {
        const perm = Notification.permission;
        setPushStatus(perm);
        if (perm === 'granted') {
          const synced = await syncGrantedPushSubscription();
          if (synced.synced) {
            await updateSettings({ notifications_enabled: true });
            setNotice((prev) =>
              prev?.type === 'err' ? { type: 'ok', text: 'Push notifications enabled for this device!' } : prev
            );
          }
        }
      }
    };

    refreshPermission().catch(() => {});

    if (typeof navigator !== 'undefined' && 'permissions' in navigator && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'notifications' as PermissionName })
        .then((status) => {
          permStatusObj = status;
          status.onchange = () => {
            refreshPermission().catch(() => {});
          };
        })
        .catch(() => {});
    }

    const onWake = () => {
      if (document.visibilityState === 'visible') {
        refreshPermission().catch(() => {});
      }
    };
    window.addEventListener('focus', onWake);
    document.addEventListener('visibilitychange', onWake);

    return () => {
      if (permStatusObj) permStatusObj.onchange = null;
      window.removeEventListener('focus', onWake);
      document.removeEventListener('visibilitychange', onWake);
    };
  }, []);

  const handleTogglePush = async (enabled: boolean) => {
    setNotice(null);
    if (enabled) {
      setSubscribing(true);
      const res = await subscribeToWebPush();
      setSubscribing(false);
      setPushStatus(res.permission);
      if (res.success) {
        await updateSettings({ notifications_enabled: true });
        setNotice({ type: 'ok', text: 'Push notifications enabled for this device!' });
      } else {
        setNotice({ type: 'err', text: res.error || 'Could not enable push notifications' });
      }
    } else {
      await unsubscribeFromWebPush();
      await updateSettings({ notifications_enabled: false });
      setNotice({ type: 'ok', text: 'Push notifications disabled.' });
    }
  };

  const handleSendTestPush = async () => {
    setNotice(null);
    setSubscribing(true);
    const subRes = await subscribeToWebPush();
    setPushStatus(subRes.permission);
    if (!subRes.success) {
      setSubscribing(false);
      setNotice({ type: 'err', text: subRes.error || 'Could not verify push subscription on this device.' });
      return;
    }
    const res = await sendTestWebPush();
    setSubscribing(false);
    if (res.success) {
      setNotice({ type: 'ok', text: `Test notification sent to ${res.sent} device(s)!` });
    } else {
      setNotice({
        type: 'err',
        text: res.error || res.skippedReason || 'Notification delivery failed — check device permissions.',
      });
    }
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
            <span>Notifications &amp; Sounds</span>
            <Bell className="w-5 h-5 text-zono-neonPink" />
          </h1>
          <p className="text-xs text-zono-muted">
            Manage Web Push alerts, lock-screen message privacy, in-app chimes, and vibration.
          </p>
        </div>

        {notice && (
          <div
            className={`p-3.5 rounded-2xl border text-xs flex items-center gap-2 ${
              notice.type === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
                : 'bg-red-500/10 border-red-500/30 text-red-500'
            }`}
          >
            {notice.type === 'ok' ? <CheckCircle className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            <span>{notice.text}</span>
          </div>
        )}

        {supportState === 'in-app-browser' && (
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-zono-ink space-y-1">
            <div className="font-bold">Open in Chrome / Safari Required</div>
            <p className="text-zono-muted">
              You opened ZONO inside an in-app browser (like WhatsApp or Instagram), which blocks push notifications. Tap the <strong>⋮ menu → Open in Chrome / Safari</strong>.
            </p>
          </div>
        )}

        {supportState === 'ios-needs-install' && (
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-zono-ink space-y-1">
            <div className="font-bold">iPhone / iPad Push Requirement</div>
            <p className="text-zono-muted">
              On iOS, Safari only allows background push notifications after installing ZONO via{' '}
              <strong>Share → Add to Home Screen</strong>.
            </p>
          </div>
        )}

        {pushStatus === 'denied' && supportState === 'supported' && (
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-zono-ink space-y-2">
            <div className="font-bold">Browser Notification Permission Is Blocked</div>
            <p className="text-zono-muted leading-relaxed">
              Your browser previously blocked notifications for ZONO, so browsers hide the popup automatically. To allow it:
            </p>
            <ul className="list-disc pl-4 space-y-1 text-zono-muted">
              <li>
                <strong>Chrome / Edge:</strong> Tap the lock or tune icon beside the URL → <strong>Permissions / Site settings</strong> → set <strong>Notifications</strong> to <strong>Allow</strong>.
              </li>
              <li>
                <strong>Installed ZONO App (Android):</strong> Open phone <strong>Settings → Apps → ZONO → Notifications</strong> and turn them ON.
              </li>
            </ul>
            <button
              type="button"
              onClick={() => handleTogglePush(true)}
              disabled={subscribing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--zono-primary-green)] text-[var(--zono-primary-green-ink)] font-bold text-xs shadow-sm"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${subscribing ? 'animate-spin' : ''}`} />
              <span>I Allowed It — Check Again</span>
            </button>
          </div>
        )}

        <div className="rounded-3xl p-4 sm:p-6 bg-zono-surface border border-zono-border shadow-xl space-y-6 divide-y divide-zono-border">
          {/* Enable Web Push */}
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="font-bold text-sm text-zono-ink flex items-center gap-2">
                <Bell className="w-4 h-4 text-zono-neonPink" />
                <span>Background Push Notifications</span>
              </div>
              <p className="text-xs text-zono-muted">
                Receive alerts when a message arrives even when ZONO is closed (Permission: <strong>{pushStatus}</strong>).
              </p>
              <button
                type="button"
                disabled={subscribing}
                onClick={handleSendTestPush}
                className="text-[11px] font-semibold text-zono-neonPink hover:underline pt-1 disabled:opacity-50"
              >
                {subscribing ? 'Sending test alert...' : 'Send test notification'}
              </button>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={settings.notifications_enabled && pushStatus === 'granted'}
                disabled={subscribing}
                onChange={(e) => handleTogglePush(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-[#EACFC2] dark:bg-[#383039] rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#743B50] dark:peer-checked:bg-[#B76E79]"></div>
            </label>
          </div>

          {/* Hide / Show Preview */}
          <div className="flex items-center justify-between gap-4 pt-6">
            <div className="space-y-0.5">
              <div className="font-bold text-sm text-zono-ink flex items-center gap-2">
                <EyeOff className="w-4 h-4 text-zono-royalViolet" />
                <span>Show Message Previews in Notifications</span>
              </div>
              <p className="text-xs text-zono-muted">
                When turned off (private mode), notifications display &ldquo;New private message ❤️&rdquo; without revealing text.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={settings.preview_notifications}
                onChange={(e) => updateSettings({ preview_notifications: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-[#EACFC2] dark:bg-[#383039] rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#743B50] dark:peer-checked:bg-[#B76E79]"></div>
            </label>
          </div>

          {/* In-App Chime */}
          <div className="flex items-center justify-between gap-4 pt-6">
            <div className="space-y-0.5">
              <div className="font-bold text-sm text-zono-ink flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-zono-neonPink" />
                <span>In-App Notification Sounds</span>
              </div>
              <p className="text-xs text-zono-muted">
                Play a gentle chime when new messages arrive while ZONO is open. (Background OS sounds follow your device settings.)
              </p>
              <button
                type="button"
                onClick={() => playIncomingMessageFeedback({ soundEnabled: true, vibrationEnabled: false, forcePreview: true })}
                className="text-[11px] font-semibold text-zono-neonPink hover:underline pt-1"
              >
                Test in-app chime
              </button>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={settings.sound_enabled}
                onChange={(e) => updateSettings({ sound_enabled: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-[#EACFC2] dark:bg-[#383039] rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#743B50] dark:peer-checked:bg-[#B76E79]"></div>
            </label>
          </div>

          {/* Vibration */}
          <div className="flex items-center justify-between gap-4 pt-6">
            <div className="space-y-0.5">
              <div className="font-bold text-sm text-zono-ink flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-zono-royalViolet" />
                <span>Vibration Feedback</span>
              </div>
              <p className="text-xs text-zono-muted">
                Subtle haptic pulse on incoming messages (where supported by your device).
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={settings.vibration_enabled}
                onChange={(e) => updateSettings({ vibration_enabled: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-[#EACFC2] dark:bg-[#383039] rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#743B50] dark:peer-checked:bg-[#B76E79]"></div>
            </label>
          </div>

          {/* Product Announcements & Official Updates Opt-In */}
          <div className="flex items-center justify-between gap-4 pt-6">
            <div className="space-y-0.5">
              <div className="font-bold text-sm text-zono-ink flex items-center gap-2">
                <Mail className="w-4 h-4 text-zono-neonPink" />
                <span>Product Updates &amp; Announcements</span>
              </div>
              <p className="text-xs text-zono-muted">
                Receive occasional ZONO feature updates and Our Universe announcements by email. Essential security &amp; OTP emails remain active.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={emailAnnouncements}
                onChange={async (e) => {
                  const next = e.target.checked;
                  setEmailAnnouncements(next);
                  await authFetch('/api/account/communication-preferences', {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ announcements: next }),
                  }).catch(() => {});
                }}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-[#EACFC2] dark:bg-[#383039] rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#743B50] dark:peer-checked:bg-[#B76E79]"></div>
            </label>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
