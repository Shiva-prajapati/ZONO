'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Mail,
  Bell,
  MessageSquare,
  Send,
  Users,
  MailCheck,
  MailWarning,
  Smartphone,
  CheckCircle2,
  XCircle,
  Clock,
  FileEdit,
  Eye,
  Monitor,
  History,
  ShieldAlert,
  Sparkles,
  RefreshCw,
  Trash2,
  FlaskConical,
  AlertTriangle,
  Copy,
} from 'lucide-react';
import { authFetch } from '@/lib/api-fetch';

type ChannelMode = 'email' | 'notification' | 'sms' | 'history';
type TargetSegment =
  | 'all_verified'
  | 'opted_in_announcements'
  | 'unverified_reminders'
  | 'push_eligible'
  | 'selected';

const NOTIF_CATEGORIES = [
  { id: 'new_version', label: 'New Version Releases', defaultTitle: 'A Beautiful New ZONO Update Is Live ♡', defaultMsg: 'Explore the latest ZONO design, smoother calling, and refined Our Universe moments.', defaultPath: '/dashboard' },
  { id: 'new_feature', label: 'New Feature Announcements', defaultTitle: 'Discover New Features in ZONO ✨', defaultMsg: 'Open ZONO to enjoy new messaging enhancements and privacy updates.', defaultPath: '/dashboard' },
  { id: 'universe', label: 'Our Universe Updates', defaultTitle: 'Explore Our Universe Together ♡', defaultMsg: 'Visit Our Universe for Memories, Time Capsules, Daily Connection, and Secret Vault.', defaultPath: '/couple' },
  { id: 'account_reminder', label: 'Important Account Reminders', defaultTitle: 'Important ZONO Account Reminder', defaultMsg: 'Review your account recovery and privacy settings inside ZONO Settings.', defaultPath: '/settings/account' },
  { id: 'verify_email', label: 'Email Verification Reminders', defaultTitle: 'Verify Your Email Address ♡', defaultMsg: 'Your little world on ZONO is waiting! Verify your email to protect password recovery.', defaultPath: '/settings/account' },
  { id: 'maintenance', label: 'Maintenance Announcements', defaultTitle: 'Scheduled ZONO Maintenance Notice', defaultMsg: 'A brief upgrade window will occur shortly. Your private chats remain safe and encrypted.', defaultPath: '/dashboard' },
  { id: 'general', label: 'General ZONO Announcements', defaultTitle: 'Official Update from ZONO ♡', defaultMsg: 'Thank you for using ZONO as your private world for two.', defaultPath: '/dashboard' },
];

export function AdminCommunicationCenter() {
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<any>(null);
  const [channel, setChannel] = useState<ChannelMode>('email');
  const [statusBanner, setStatusBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Recipients & segmentation
  const [targetSegment, setTargetSegment] = useState<TargetSegment>('opted_in_announcements');
  const [recipientSearch, setRecipientSearch] = useState('');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);

  // Email Composer State
  const [selectedTemplateId, setSelectedTemplateId] = useState('new_version');
  const [emailSubject, setEmailSubject] = useState('A Beautiful New ZONO Experience Is Waiting for You ♡');
  const [emailBodyHtml, setEmailBodyHtml] = useState('');
  const [emailCtaText, setEmailCtaText] = useState("Explore What's New");
  const [emailCtaUrl, setEmailCtaUrl] = useState('/dashboard');
  const [isPromotional, setIsPromotional] = useState(true);

  // Preview + Test + Drafts
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('mobile');
  const [previewHtml, setPreviewHtml] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [testEmailAddr, setTestEmailAddr] = useState('');
  const [sendingTest, setSendingTest] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);

  // Notification Composer State
  const [notifCategory, setNotifCategory] = useState('new_version');
  const [notifTitle, setNotifTitle] = useState('A Beautiful New ZONO Update Is Live ♡');
  const [notifBody, setNotifBody] = useState(
    'Explore the latest ZONO design, smoother calling, and refined Our Universe moments.'
  );
  const [notifDestPath, setNotifDestPath] = useState('/dashboard');
  const [sendInApp, setSendInApp] = useState(true);
  const [sendWebPush, setSendWebPush] = useState(true);

  // SMS Composer State
  const [smsBody, setSmsBody] = useState(
    'Your little world on ZONO is waiting for you! Verify your email in Account Settings.'
  );

  // Confirm modal + active send progress
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmPaidSmsCheck, setConfirmPaidSmsCheck] = useState(false);
  const [sendingCampaign, setSendingCampaign] = useState(false);
  const [showAuthDetails, setShowAuthDetails] = useState(false);

  const loadOverview = useCallback(async (searchArg?: string) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (searchArg) qs.set('search', searchArg);
      const res = await authFetch(`/api/admin/communication?${qs.toString()}`);
      if (!res.ok) throw new Error('Failed loading Communication Center');
      const data = await res.json();
      setOverview(data);

      // Initialize default template content once on first load
      setEmailBodyHtml((prev) => {
        if (prev) return prev;
        const tpl = data.templates?.find((t: any) => t.id === 'new_version') || data.templates?.[0];
        if (tpl) {
          setSelectedTemplateId(tpl.id);
          setEmailSubject(tpl.subject);
          setEmailCtaText(tpl.ctaText || '');
          setEmailCtaUrl(tpl.ctaPath || '/dashboard');
          setIsPromotional(Boolean(tpl.isPromotional));
          return tpl.bodyHtml;
        }
        return prev;
      });
    } catch (err: any) {
      setStatusBanner({ type: 'err', text: err?.message || 'Unable to load Communication Center data.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const templates: any[] = overview?.templates || [];
  const allRecipients: any[] = overview?.recipients || [];
  const stats = overview?.stats || {};
  const emailReadiness = overview?.emailReadiness || {};
  const smsStatus = overview?.smsStatus || { configured: false, statusText: 'SMS Not Configured' };
  const campaigns: any[] = overview?.campaigns || [];
  const drafts: any[] = overview?.drafts || [];

  const visibleRecipients = useMemo(() => {
    const q = recipientSearch.trim().toLowerCase();
    return allRecipients.filter((r) => {
      if (targetSegment === 'all_verified' && (!r.emailVerified || !r.email)) return false;
      if (targetSegment === 'opted_in_announcements' && (!r.emailVerified || !r.promotionalOptIn || r.suppressed)) {
        return false;
      }
      if (targetSegment === 'unverified_reminders' && r.emailVerified) return false;
      if (targetSegment === 'push_eligible' && !r.pushEligible) return false;
      if (!q) return true;
      return (
        r.displayName.toLowerCase().includes(q) ||
        (r.email || '').toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q)
      );
    });
  }, [allRecipients, targetSegment, recipientSearch]);

  const matchedCount = useMemo(() => {
    if (targetSegment === 'selected') {
      const selSet = new Set(selectedUserIds);
      const list = allRecipients.filter((r) => selSet.has(r.id));
      if (channel === 'email') return list.filter((r) => r.emailVerified && r.email && (!isPromotional || (r.promotionalOptIn && !r.suppressed))).length;
      if (channel === 'sms') return list.filter((r) => Boolean(r.phone)).length;
      return list.length;
    }
    if (channel === 'email') {
      return visibleRecipients.filter((r) => r.emailVerified && r.email && (!isPromotional || (r.promotionalOptIn && !r.suppressed))).length;
    }
    if (channel === 'sms') {
      return visibleRecipients.filter((r) => Boolean(r.phone)).length;
    }
    return visibleRecipients.length;
  }, [targetSegment, selectedUserIds, allRecipients, visibleRecipients, channel, isPromotional]);

  const refreshPreview = useCallback(async () => {
    if (!emailSubject.trim() && !emailBodyHtml.trim()) return;
    setPreviewLoading(true);
    try {
      const res = await authFetch('/api/admin/communication', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'preview',
          subject: emailSubject,
          bodyHtml: emailBodyHtml,
          ctaText: emailCtaText,
          ctaUrl: emailCtaUrl,
          isPromotional,
          previewName: 'Priya',
        }),
      });
      if (res.ok) {
        const json = await res.json();
        setPreviewHtml(json.html || '');
      }
    } finally {
      setPreviewLoading(false);
    }
  }, [emailSubject, emailBodyHtml, emailCtaText, emailCtaUrl, isPromotional]);

  useEffect(() => {
    if (channel === 'email' && (emailSubject || emailBodyHtml)) {
      const t = setTimeout(() => {
        refreshPreview();
      }, 280);
      return () => clearTimeout(t);
    }
  }, [channel, emailSubject, emailBodyHtml, emailCtaText, emailCtaUrl, isPromotional, refreshPreview]);

  const applyTemplate = (tplId: string) => {
    setSelectedTemplateId(tplId);
    const tpl = templates.find((t) => t.id === tplId);
    if (!tpl) return;
    setEmailSubject(tpl.subject);
    setEmailBodyHtml(tpl.bodyHtml);
    setEmailCtaText(tpl.ctaText || '');
    setEmailCtaUrl(tpl.ctaPath || '/dashboard');
    setIsPromotional(Boolean(tpl.isPromotional));
    if (tplId === 'email_verification_reminder') {
      setTargetSegment('unverified_reminders');
    }
  };

  const insertSnippet = (snippet: string) => {
    setEmailBodyHtml((prev) => `${prev}${prev.endsWith('\n') || !prev ? '' : '\n'}${snippet}`);
  };

  const handleSaveDraft = async () => {
    setSavingDraft(true);
    setStatusBanner(null);
    try {
      const res = await authFetch('/api/admin/communication', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_draft',
          channel: channel === 'history' ? 'email' : channel,
          templateId: selectedTemplateId,
          subject: channel === 'notification' ? notifTitle : emailSubject,
          bodyHtml: channel === 'notification' ? notifBody : channel === 'sms' ? smsBody : emailBodyHtml,
          ctaText: emailCtaText,
          ctaUrl: channel === 'notification' ? notifDestPath : emailCtaUrl,
          isPromotional,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save draft');
      setStatusBanner({ type: 'ok', text: 'Draft saved securely.' });
      await loadOverview();
    } catch (err: any) {
      setStatusBanner({ type: 'err', text: err?.message || 'Save draft failed.' });
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSendTestEmail = async () => {
    if (!testEmailAddr.trim()) {
      setStatusBanner({ type: 'err', text: 'Enter a test email address first.' });
      return;
    }
    setSendingTest(true);
    setStatusBanner(null);
    try {
      const res = await authFetch('/api/admin/communication', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_test',
          testEmail: testEmailAddr.trim(),
          subject: emailSubject,
          bodyHtml: emailBodyHtml,
          ctaText: emailCtaText,
          ctaUrl: emailCtaUrl,
          isPromotional,
          previewName: 'Admin Tester',
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Test email delivery failed.');
      setStatusBanner({ type: 'ok', text: `Test email sent cleanly to ${testEmailAddr.trim()}.` });
      await loadOverview();
    } catch (err: any) {
      setStatusBanner({ type: 'err', text: err?.message || 'Test send error.' });
    } finally {
      setSendingTest(false);
    }
  };

  const processRemainingBatches = async (campaignId: string) => {
    let pending = 1;
    let guard = 0;
    while (pending > 0 && guard < 25) {
      guard++;
      const res = await authFetch(`/api/admin/communication/campaigns/${campaignId}/process`, {
        method: 'POST',
      });
      if (!res.ok) break;
      const json = await res.json();
      pending = json.campaign?.pendingCount || 0;
    }
  };

  const handleExecuteSend = async () => {
    if (channel === 'sms' && (!smsStatus.configured || !confirmPaidSmsCheck)) return;
    setSendingCampaign(true);
    setStatusBanner(null);
    try {
      const sendChannel = channel === 'history' ? 'email' : channel;
      const payload = {
        channel: sendChannel,
        category: sendChannel === 'notification' ? notifCategory : selectedTemplateId,
        targetSegment,
        selectedUserIds,
        subject:
          sendChannel === 'email'
            ? emailSubject
            : sendChannel === 'notification'
            ? notifTitle
            : 'ZONO Account SMS Reminder',
        bodyHtml:
          sendChannel === 'email' ? emailBodyHtml : sendChannel === 'notification' ? notifBody : smsBody,
        ctaText: sendChannel === 'email' ? emailCtaText : '',
        ctaUrl: sendChannel === 'email' ? emailCtaUrl : notifDestPath,
        isPromotional: sendChannel === 'email' ? isPromotional : false,
        confirmPaidSms: sendChannel === 'sms' ? confirmPaidSmsCheck : false,
        notificationChannels: { inApp: sendInApp, push: sendWebPush },
        confirmed: true,
      };
      const res = await authFetch('/api/admin/communication/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Campaign dispatch failed.');

      const camp = json.campaign;
      if (camp?.pendingCount > 0) {
        await processRemainingBatches(camp.id);
      }

      setConfirmOpen(false);
      setConfirmPaidSmsCheck(false);
      setStatusBanner({
        type: 'ok',
        text: `Campaign queued & processed (${camp.sentCount} sent, ${camp.failedCount} failed).`,
      });
      await loadOverview();
    } catch (err: any) {
      setStatusBanner({ type: 'err', text: err?.message || 'Failed sending campaign.' });
    } finally {
      setSendingCampaign(false);
    }
  };

  const toggleUserSelection = (id: string) => {
    setTargetSegment('selected');
    setSelectedUserIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  if (loading && !overview) {
    return (
      <div
        className="rounded-2xl border p-8 text-center text-xs"
        style={{ backgroundColor: 'var(--adm-card)', borderColor: 'var(--adm-border)', color: 'var(--adm-muted)' }}
      >
        Loading Communication Center...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {statusBanner && (
        <div
          className="rounded-xl border px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2"
          style={{
            backgroundColor: statusBanner.type === 'ok' ? 'var(--adm-nav-active)' : 'rgba(220, 53, 69, 0.14)',
            borderColor: statusBanner.type === 'ok' ? 'var(--adm-accent)' : 'var(--adm-danger)',
            color: statusBanner.type === 'ok' ? 'var(--adm-accent)' : '#ef4444',
          }}
        >
          <span>{statusBanner.text}</span>
          <button type="button" onClick={() => setStatusBanner(null)} className="opacity-70 hover:opacity-100">
            ×
          </button>
        </div>
      )}

      {/* 1. Real Database & Delivery Metrics Grid */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { label: 'Total Users', value: stats.totalUsers ?? 0, icon: Users },
          { label: 'Verified Emails', value: stats.verifiedEmailUsers ?? 0, icon: MailCheck },
          { label: 'Unverified Emails', value: stats.unverifiedEmailUsers ?? 0, icon: MailWarning },
          { label: 'Verified Mobiles', value: stats.verifiedMobileUsers ?? 0, icon: Smartphone },
          { label: 'Push Eligible', value: stats.pushEligibleUsers ?? 0, icon: Bell },
          { label: 'Emails Sent', value: stats.totalEmailsSent ?? 0, icon: Mail },
          { label: 'Successful', value: stats.successfulDeliveries ?? 0, icon: CheckCircle2 },
          { label: 'Failed', value: stats.failedDeliveries ?? 0, icon: XCircle },
          { label: 'Pending', value: stats.pendingMessages ?? 0, icon: Clock },
          { label: 'Campaigns', value: stats.totalCampaigns ?? 0, icon: History },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border p-3.5 flex items-center gap-3"
              style={{ backgroundColor: 'var(--adm-card)', borderColor: 'var(--adm-border)' }}
            >
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'var(--adm-nav-active)', color: 'var(--adm-accent)' }}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-lg font-extrabold leading-tight tabular-nums">{card.value}</p>
                <p className="text-[11px] truncate" style={{ color: 'var(--adm-muted)' }}>
                  {card.label}
                </p>
              </div>
            </div>
          );
        })}
      </section>

      {/* 2. Email Authentication / Gmail Inbox BIMI & SMS Configuration Readout */}
      <section
        className="rounded-2xl border p-4 space-y-3"
        style={{ backgroundColor: 'var(--adm-card)', borderColor: 'var(--adm-border)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4" style={{ color: 'var(--adm-accent)' }} />
            <h3 className="text-sm font-bold">Sender Authentication, Gmail Inbox Logo (BIMI) &amp; SMS Gateway</h3>
          </div>
          <button
            type="button"
            onClick={() => setShowAuthDetails((v) => !v)}
            className="text-xs font-semibold px-3 py-1 rounded-lg border"
            style={{ backgroundColor: 'var(--adm-input)', borderColor: 'var(--adm-border)' }}
          >
            {showAuthDetails ? 'Hide DNS Guide' : 'View DNS & BIMI Setup'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border p-3 space-y-1" style={{ borderColor: 'var(--adm-border)', backgroundColor: 'var(--adm-input)' }}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold">Sender: {emailReadiness.senderName || 'ZONO'} &lt;{emailReadiness.senderEmail}&gt;</span>
              <span
                className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                style={{
                  backgroundColor: emailReadiness.canDisplayGmailAvatar ? 'rgba(33,192,99,0.16)' : 'rgba(245,158,11,0.16)',
                  color: emailReadiness.canDisplayGmailAvatar ? '#21C063' : '#f59e0b',
                }}
              >
                {emailReadiness.canDisplayGmailAvatar ? 'BIMI Active' : 'Custom Domain Required for Avatar'}
              </span>
            </div>
            <p className="text-[11px] leading-relaxed" style={{ color: 'var(--adm-muted)' }}>
              {emailReadiness.limitationReason}
            </p>
          </div>

          <div className="rounded-xl border p-3 space-y-1" style={{ borderColor: 'var(--adm-border)', backgroundColor: 'var(--adm-input)' }}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold">SMS Provider: {smsStatus.provider}</span>
              <span
                className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                style={{
                  backgroundColor: smsStatus.configured ? 'rgba(33,192,99,0.16)' : 'rgba(239,68,68,0.14)',
                  color: smsStatus.configured ? '#21C063' : '#f87171',
                }}
              >
                {smsStatus.statusText}
              </span>
            </div>
            <p className="text-[11px] leading-relaxed" style={{ color: 'var(--adm-muted)' }}>
              {smsStatus.requirementsNotice}
            </p>
          </div>
        </div>

        {showAuthDetails && (
          <div
            className="rounded-xl border p-3.5 text-[11px] space-y-2"
            style={{ borderColor: 'var(--adm-border)', backgroundColor: 'var(--adm-bg)' }}
          >
            <p className="font-bold">Required External Setup for Gmail Inbox Sender Avatar (BIMI):</p>
            <ol className="list-decimal ml-4 space-y-1" style={{ color: 'var(--adm-muted)' }}>
              <li>Verify a custom sending domain (e.g. <code>mail.yourdomain.com</code>) inside Brevo instead of <code>@gmail.com</code>, then set <code>BREVO_SENDER_EMAIL</code>.</li>
              <li>Publish Brevo SPF (<code>{emailReadiness.recommendedDnsRecords?.spf}</code>) and Brevo DKIM DNS records.</li>
              <li>Enforce DMARC policy (<code>{emailReadiness.recommendedDnsRecords?.dmarc}</code>) — <code>p=none</code> does not qualify for Gmail BIMI.</li>
              <li>Publish BIMI TXT record pointing to the compliant SVG Tiny PS logo (<code>{emailReadiness.bimiSvgUrl}</code>) alongside an issued VMC or CMC certificate URL (<code>BIMI_VMC_CERT_URL</code>).</li>
            </ol>
            <div className="flex items-center gap-2 pt-1">
              <code className="px-2 py-1 rounded border text-[10px] truncate flex-1" style={{ borderColor: 'var(--adm-border)' }}>
                {emailReadiness.recommendedDnsRecords?.bimi}
              </code>
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(emailReadiness.recommendedDnsRecords?.bimi || '')}
                className="px-2.5 py-1 rounded border text-[10px] font-semibold inline-flex items-center gap-1"
                style={{ borderColor: 'var(--adm-border)' }}
              >
                <Copy className="w-3 h-3" /> Copy
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 3. Channel Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'email', label: 'Official Emails', icon: Mail },
            { id: 'notification', label: 'Official Notifications', icon: Bell },
            { id: 'sms', label: 'SMS Reminders (Unverified)', icon: MessageSquare },
            { id: 'history', label: `Campaigns & Drafts (${campaigns.length})`, icon: History },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = channel === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setChannel(tab.id)}
              className="px-3.5 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-2 transition-colors"
              style={{
                backgroundColor: active ? 'var(--adm-btn-bg)' : 'var(--adm-card)',
                borderColor: active ? 'var(--adm-btn-bg)' : 'var(--adm-border)',
                color: active ? 'var(--adm-btn-fg)' : 'var(--adm-text)',
              }}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {channel === 'history' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Campaign History */}
          <section
            className="rounded-2xl border p-4 space-y-3"
            style={{ backgroundColor: 'var(--adm-card)', borderColor: 'var(--adm-border)' }}
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold">Sent Campaigns</h4>
              <button
                type="button"
                onClick={() => loadOverview()}
                className="text-xs inline-flex items-center gap-1 opacity-80 hover:opacity-100"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Refresh
              </button>
            </div>
            {campaigns.length === 0 ? (
              <p className="text-xs py-6 text-center" style={{ color: 'var(--adm-muted)' }}>
                No official communication campaigns sent yet.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {campaigns.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border p-3 text-xs space-y-1.5"
                    style={{ borderColor: 'var(--adm-border)', backgroundColor: 'var(--adm-input)' }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold truncate">{c.subject}</span>
                      <span className="uppercase text-[10px] font-extrabold px-2 py-0.5 rounded-full" style={{ backgroundColor: 'var(--adm-nav-active)', color: 'var(--adm-accent)' }}>
                        {c.channel} · {c.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-3 text-[11px]" style={{ color: 'var(--adm-muted)' }}>
                      <span>Target: {c.totalRecipients}</span>
                      <span className="text-emerald-500 font-semibold">Sent: {c.sentCount}</span>
                      <span className="text-red-400 font-semibold">Failed: {c.failedCount}</span>
                      <span>Pending: {c.pendingCount}</span>
                    </div>
                    {c.pendingCount > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          await processRemainingBatches(c.id);
                          await loadOverview();
                        }}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-bold"
                        style={{ backgroundColor: 'var(--adm-btn-bg)', color: 'var(--adm-btn-fg)' }}
                      >
                        Resume Pending Batch
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Saved Drafts */}
          <section
            className="rounded-2xl border p-4 space-y-3"
            style={{ backgroundColor: 'var(--adm-card)', borderColor: 'var(--adm-border)' }}
          >
            <h4 className="text-sm font-bold">Saved Drafts ({drafts.length})</h4>
            {drafts.length === 0 ? (
              <p className="text-xs py-6 text-center" style={{ color: 'var(--adm-muted)' }}>
                No saved drafts yet.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {drafts.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-xl border p-3 text-xs space-y-2"
                    style={{ borderColor: 'var(--adm-border)', backgroundColor: 'var(--adm-input)' }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold truncate">{d.subject || 'Untitled Draft'}</span>
                      <span className="text-[10px] uppercase" style={{ color: 'var(--adm-muted)' }}>{d.channel}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (d.channel === 'notification') {
                            setChannel('notification');
                            setNotifTitle(d.subject);
                            setNotifBody(d.bodyHtml.replace(/<[^>]+>/g, ''));
                            setNotifDestPath(d.ctaUrl || '/dashboard');
                          } else if (d.channel === 'sms') {
                            setChannel('sms');
                            setSmsBody(d.bodyHtml.replace(/<[^>]+>/g, ''));
                          } else {
                            setChannel('email');
                            setEmailSubject(d.subject);
                            setEmailBodyHtml(d.bodyHtml);
                            setEmailCtaText(d.ctaText || '');
                            setEmailCtaUrl(d.ctaUrl || '/dashboard');
                            setIsPromotional(Boolean(d.isPromotional));
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-bold"
                        style={{ backgroundColor: 'var(--adm-btn-bg)', color: 'var(--adm-btn-fg)' }}
                      >
                        Load into Composer
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await authFetch('/api/admin/communication', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ action: 'delete_draft', id: d.id }),
                          });
                          await loadOverview();
                        }}
                        className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/10"
                        aria-label="Delete draft"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* LEFT COLUMN: Recipient Selection */}
          <section
            className="xl:col-span-4 rounded-2xl border p-4 space-y-3 flex flex-col"
            style={{ backgroundColor: 'var(--adm-card)', borderColor: 'var(--adm-border)' }}
          >
            <div>
              <h4 className="text-sm font-bold">1. Recipient Eligibility &amp; Segment</h4>
              <p className="text-[11px]" style={{ color: 'var(--adm-muted)' }}>
                Matched eligible recipients: <strong>{matchedCount}</strong>
              </p>
            </div>

            <select
              value={targetSegment}
              onChange={(e) => setTargetSegment(e.target.value as TargetSegment)}
              className="w-full rounded-xl border px-3 py-2 text-xs font-semibold outline-none"
              style={{ backgroundColor: 'var(--adm-input)', borderColor: 'var(--adm-border)', color: 'var(--adm-text)' }}
            >
              <option value="opted_in_announcements">Opted-In Product Announcements</option>
              <option value="all_verified">All Verified Email Users</option>
              <option value="unverified_reminders">Unverified Email Users (Reminders)</option>
              <option value="push_eligible">Push Notification Eligible Users</option>
              <option value="selected">Selected / Individual Users ({selectedUserIds.length})</option>
            </select>

            <input
              type="text"
              value={recipientSearch}
              onChange={(e) => setRecipientSearch(e.target.value)}
              placeholder="Search name, email, or mobile..."
              className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
              style={{ backgroundColor: 'var(--adm-input)', borderColor: 'var(--adm-border)', color: 'var(--adm-text)' }}
            />

            <div className="flex items-center justify-between text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setTargetSegment('selected');
                  setSelectedUserIds(visibleRecipients.map((r) => r.id));
                }}
                className="font-semibold hover:underline"
                style={{ color: 'var(--adm-accent)' }}
              >
                Select All Visible ({visibleRecipients.length})
              </button>
              {selectedUserIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedUserIds([])}
                  className="hover:underline"
                  style={{ color: 'var(--adm-muted)' }}
                >
                  Clear ({selectedUserIds.length})
                </button>
              )}
            </div>

            <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-1 flex-1">
              {visibleRecipients.map((u) => {
                const checked = selectedUserIds.includes(u.id);
                return (
                  <label
                    key={u.id}
                    className="flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer text-xs"
                    style={{
                      backgroundColor: checked ? 'var(--adm-nav-active)' : 'var(--adm-input)',
                      borderColor: checked ? 'var(--adm-accent)' : 'var(--adm-border)',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={targetSegment === 'selected' ? checked : true}
                      onChange={() => toggleUserSelection(u.id)}
                      className="mt-0.5 accent-[#8E2C4D]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-bold truncate">{u.displayName}</div>
                      <div className="text-[11px] truncate" style={{ color: 'var(--adm-muted)' }}>
                        {u.email || 'No email'} · {u.phone}
                      </div>
                      <div className="flex flex-wrap gap-1 mt-1">
                        <span
                          className="text-[9.5px] px-1.5 py-0.5 rounded font-semibold"
                          style={{
                            backgroundColor: u.emailVerified ? 'rgba(33,192,99,0.15)' : 'rgba(245,158,11,0.15)',
                            color: u.emailVerified ? '#21C063' : '#f59e0b',
                          }}
                        >
                          {u.emailVerified ? 'Email Verified' : 'Unverified'}
                        </span>
                        {u.pushEligible && (
                          <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400 font-semibold">
                            Push Ready
                          </span>
                        )}
                        {u.suppressed && (
                          <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-red-500/15 text-red-400 font-semibold">
                            {u.suppressionReason || 'Suppressed'}
                          </span>
                        )}
                      </div>
                    </div>
                  </label>
                );
              })}
              {visibleRecipients.length === 0 && (
                <p className="text-xs text-center py-6" style={{ color: 'var(--adm-muted)' }}>
                  No active users match this filter.
                </p>
              )}
            </div>
          </section>

          {/* RIGHT COLUMN: Channel Composer & Preview */}
          <section
            className="xl:col-span-8 rounded-2xl border p-4 space-y-4"
            style={{ backgroundColor: 'var(--adm-card)', borderColor: 'var(--adm-border)' }}
          >
            {channel === 'email' && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-bold">2. Official Email Composer &amp; Live Rosewood Preview</h4>
                  <select
                    value={selectedTemplateId}
                    onChange={(e) => applyTemplate(e.target.value)}
                    className="rounded-xl border px-3 py-1.5 text-xs font-semibold outline-none"
                    style={{ backgroundColor: 'var(--adm-input)', borderColor: 'var(--adm-border)', color: 'var(--adm-text)' }}
                  >
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--adm-muted)' }}>
                        Subject
                      </label>
                      <input
                        type="text"
                        value={emailSubject}
                        onChange={(e) => setEmailSubject(e.target.value)}
                        className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                        style={{ backgroundColor: 'var(--adm-input)', borderColor: 'var(--adm-border)', color: 'var(--adm-text)' }}
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-bold" style={{ color: 'var(--adm-muted)' }}>
                          Rich Message Editor
                        </label>
                        <div className="flex gap-1 text-[10px]">
                          {[
                            ['+Name', '{{first_name}}'],
                            ['B', '<strong>text</strong>'],
                            ['P', '<p></p>'],
                            ['BR', '<br/>'],
                          ].map(([lbl, code]) => (
                            <button
                              key={lbl}
                              type="button"
                              onClick={() => insertSnippet(code)}
                              className="px-2 py-0.5 rounded border font-semibold"
                              style={{ borderColor: 'var(--adm-border)', backgroundColor: 'var(--adm-input)' }}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                      <textarea
                        rows={8}
                        value={emailBodyHtml}
                        onChange={(e) => setEmailBodyHtml(e.target.value)}
                        className="w-full rounded-xl border p-3 text-xs font-mono outline-none resize-y"
                        style={{ backgroundColor: 'var(--adm-input)', borderColor: 'var(--adm-border)', color: 'var(--adm-text)' }}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--adm-muted)' }}>
                          CTA Button Text
                        </label>
                        <input
                          type="text"
                          value={emailCtaText}
                          onChange={(e) => setEmailCtaText(e.target.value)}
                          placeholder="e.g. Explore ZONO"
                          className="w-full rounded-xl border px-3 py-1.5 text-xs outline-none"
                          style={{ backgroundColor: 'var(--adm-input)', borderColor: 'var(--adm-border)', color: 'var(--adm-text)' }}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--adm-muted)' }}>
                          CTA URL / Path
                        </label>
                        <input
                          type="text"
                          value={emailCtaUrl}
                          onChange={(e) => setEmailCtaUrl(e.target.value)}
                          placeholder="/dashboard"
                          className="w-full rounded-xl border px-3 py-1.5 text-xs outline-none"
                          style={{ backgroundColor: 'var(--adm-input)', borderColor: 'var(--adm-border)', color: 'var(--adm-text)' }}
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isPromotional}
                        onChange={(e) => setIsPromotional(e.target.checked)}
                        className="accent-[#8E2C4D]"
                      />
                      <span>Promotional / Announcement (enforces unsubscribe preference &amp; footer link)</span>
                    </label>
                  </div>

                  {/* Live Email Preview */}
                  <div className="space-y-2 flex flex-col">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold inline-flex items-center gap-1" style={{ color: 'var(--adm-muted)' }}>
                        <Eye className="w-3.5 h-3.5" /> Live Branded Preview
                      </span>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => setPreviewMode('mobile')}
                          className="px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1"
                          style={{
                            backgroundColor: previewMode === 'mobile' ? 'var(--adm-nav-active)' : 'var(--adm-input)',
                            borderColor: previewMode === 'mobile' ? 'var(--adm-accent)' : 'var(--adm-border)',
                          }}
                        >
                          <Smartphone className="w-3 h-3" /> Mobile
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewMode('desktop')}
                          className="px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1"
                          style={{
                            backgroundColor: previewMode === 'desktop' ? 'var(--adm-nav-active)' : 'var(--adm-input)',
                            borderColor: previewMode === 'desktop' ? 'var(--adm-accent)' : 'var(--adm-border)',
                          }}
                        >
                          <Monitor className="w-3 h-3" /> Desktop
                        </button>
                      </div>
                    </div>

                    <div
                      className="flex-1 rounded-xl border overflow-hidden flex justify-center bg-[#FDF7F2] min-h-[340px]"
                      style={{ borderColor: 'var(--adm-border)' }}
                    >
                      {previewLoading && !previewHtml ? (
                        <div className="p-6 text-xs text-neutral-500">Rendering preview...</div>
                      ) : (
                        <iframe
                          title="ZONO Email Preview"
                          sandbox=""
                          srcDoc={previewHtml}
                          className={`h-[360px] border-0 transition-all ${
                            previewMode === 'mobile' ? 'w-[360px]' : 'w-full'
                          }`}
                        />
                      )}
                    </div>
                  </div>
                </div>

                {/* Test Email + Save Draft + Bulk Send */}
                <div className="pt-3 border-t flex flex-wrap items-center justify-between gap-3" style={{ borderColor: 'var(--adm-border)' }}>
                  <div className="flex items-center gap-2 flex-1 min-w-[230px]">
                    <input
                      type="email"
                      value={testEmailAddr}
                      onChange={(e) => setTestEmailAddr(e.target.value)}
                      placeholder="Test recipient email..."
                      className="flex-1 rounded-xl border px-3 py-2 text-xs outline-none"
                      style={{ backgroundColor: 'var(--adm-input)', borderColor: 'var(--adm-border)', color: 'var(--adm-text)' }}
                    />
                    <button
                      type="button"
                      onClick={handleSendTestEmail}
                      disabled={sendingTest}
                      className="px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5"
                      style={{ backgroundColor: 'var(--adm-input)', borderColor: 'var(--adm-border)' }}
                    >
                      <FlaskConical className="w-3.5 h-3.5" />
                      {sendingTest ? 'Sending...' : 'Send Test'}
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSaveDraft}
                      disabled={savingDraft}
                      className="px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5"
                      style={{ backgroundColor: 'var(--adm-input)', borderColor: 'var(--adm-border)' }}
                    >
                      <FileEdit className="w-3.5 h-3.5" />
                      {savingDraft ? 'Saving...' : 'Save Draft'}
                    </button>
                    <button
                      type="button"
                      disabled={matchedCount === 0}
                      onClick={() => setConfirmOpen(true)}
                      className="px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45"
                      style={{ backgroundColor: 'var(--adm-btn-bg)', color: 'var(--adm-btn-fg)' }}
                    >
                      <Send className="w-3.5 h-3.5" />
                      Review &amp; Send ({matchedCount})
                    </button>
                  </div>
                </div>
              </>
            )}

            {channel === 'notification' && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-bold">2. Official ZONO Notification Composer</h4>
                  <select
                    value={notifCategory}
                    onChange={(e) => {
                      const cat = NOTIF_CATEGORIES.find((c) => c.id === e.target.value);
                      setNotifCategory(e.target.value);
                      if (cat) {
                        setNotifTitle(cat.defaultTitle);
                        setNotifBody(cat.defaultMsg);
                        setNotifDestPath(cat.defaultPath);
                        if (cat.id === 'verify_email') setTargetSegment('unverified_reminders');
                      }
                    }}
                    className="rounded-xl border px-3 py-1.5 text-xs font-semibold outline-none"
                    style={{ backgroundColor: 'var(--adm-input)', borderColor: 'var(--adm-border)', color: 'var(--adm-text)' }}
                  >
                    {NOTIF_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--adm-muted)' }}>
                        Notification Title
                      </label>
                      <input
                        type="text"
                        value={notifTitle}
                        onChange={(e) => setNotifTitle(e.target.value)}
                        className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                        style={{ backgroundColor: 'var(--adm-input)', borderColor: 'var(--adm-border)', color: 'var(--adm-text)' }}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--adm-muted)' }}>
                        Notification Message
                      </label>
                      <textarea
                        rows={4}
                        value={notifBody}
                        onChange={(e) => setNotifBody(e.target.value)}
                        className="w-full rounded-xl border p-3 text-xs outline-none"
                        style={{ backgroundColor: 'var(--adm-input)', borderColor: 'var(--adm-border)', color: 'var(--adm-text)' }}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--adm-muted)' }}>
                        Destination Page (when tapped)
                      </label>
                      <select
                        value={notifDestPath}
                        onChange={(e) => setNotifDestPath(e.target.value)}
                        className="w-full rounded-xl border px-3 py-2 text-xs font-semibold outline-none"
                        style={{ backgroundColor: 'var(--adm-input)', borderColor: 'var(--adm-border)', color: 'var(--adm-text)' }}
                      >
                        <option value="/dashboard">Home (/dashboard)</option>
                        <option value="/couple">Our Universe (/couple)</option>
                        <option value="/settings/account">Verify Email / Account (/settings/account)</option>
                        <option value="/settings/notifications">Notification Settings (/settings/notifications)</option>
                        <option value="/chat">Chats (/chat)</option>
                      </select>
                    </div>
                    <div className="flex flex-wrap gap-4 text-xs pt-1">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={sendInApp} onChange={(e) => setSendInApp(e.target.checked)} className="accent-[#8E2C4D]" />
                        <span>In-App Notification</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={sendWebPush} onChange={(e) => setSendWebPush(e.target.checked)} className="accent-[#8E2C4D]" />
                        <span>Web Push Notification</span>
                      </label>
                    </div>
                  </div>

                  {/* Notification Preview */}
                  <div className="rounded-xl border p-4 space-y-3" style={{ borderColor: 'var(--adm-border)', backgroundColor: 'var(--adm-input)' }}>
                    <div className="text-[11px] font-bold" style={{ color: 'var(--adm-muted)' }}>
                      Device Push &amp; In-App Preview
                    </div>
                    <div className="rounded-2xl bg-[#FDF7F2] text-[#30242B] border border-[#EACFC2] p-3.5 shadow-md flex items-start gap-3">
                      <img src="/icon-v2-192.png" alt="ZONO" className="w-10 h-10 rounded-xl shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-extrabold truncate">{notifTitle || 'ZONO'}</div>
                        <div className="text-[11px] text-[#5A434D] mt-0.5 line-clamp-3">
                          {notifBody || 'Notification preview'}
                        </div>
                        <div className="text-[10px] text-[#8E2C4D] font-semibold mt-1">
                          Opens: {notifDestPath}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t flex items-center justify-end gap-2" style={{ borderColor: 'var(--adm-border)' }}>
                  <button
                    type="button"
                    onClick={handleSaveDraft}
                    disabled={savingDraft}
                    className="px-3.5 py-2 rounded-xl border text-xs font-semibold"
                    style={{ backgroundColor: 'var(--adm-input)', borderColor: 'var(--adm-border)' }}
                  >
                    Save Draft
                  </button>
                  <button
                    type="button"
                    disabled={matchedCount === 0 || (!sendInApp && !sendWebPush)}
                    onClick={() => setConfirmOpen(true)}
                    className="px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45"
                    style={{ backgroundColor: 'var(--adm-btn-bg)', color: 'var(--adm-btn-fg)' }}
                  >
                    <Send className="w-3.5 h-3.5" />
                    Review &amp; Send ({matchedCount})
                  </button>
                </div>
              </>
            )}

            {channel === 'sms' && (
              <>
                <h4 className="text-sm font-bold">2. Verified Mobile Account Reminders (MSG91 DLT)</h4>
                {!smsStatus.configured ? (
                  <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 space-y-2 text-xs">
                    <div className="font-bold text-amber-400 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4" />
                      <span>SMS Not Configured</span>
                    </div>
                    <p style={{ color: 'var(--adm-muted)' }}>
                      No paid SMS provider credentials are currently set on the server (`MSG91_AUTH_KEY`, `MSG91_SENDER_ID`, `MSG91_DLT_TE_ID`). ZONO never simulates SMS sending without an authenticated gateway.
                    </p>
                    <p style={{ color: 'var(--adm-muted)' }}>
                      Tip: Switch to <strong>Official Notifications</strong> above and select <strong>Unverified Email Users</strong> to reach them free via Web Push &amp; In-App notifications!
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <textarea
                      rows={4}
                      value={smsBody}
                      onChange={(e) => setSmsBody(e.target.value)}
                      className="w-full rounded-xl border p-3 text-xs outline-none"
                      style={{ backgroundColor: 'var(--adm-input)', borderColor: 'var(--adm-border)', color: 'var(--adm-text)' }}
                    />
                    <div className="text-xs flex items-center justify-between" style={{ color: 'var(--adm-muted)' }}>
                      <span>Verified Indian Mobiles Selected: <strong>{matchedCount}</strong></span>
                      <span>
                        Estimated Cost: <strong>₹{(matchedCount * (smsStatus.estimatedCostPerSmsInr || 0.25)).toFixed(2)}</strong>
                      </span>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={matchedCount === 0}
                        onClick={() => setConfirmOpen(true)}
                        className="px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45"
                        style={{ backgroundColor: 'var(--adm-btn-bg)', color: 'var(--adm-btn-fg)' }}
                      >
                        <Send className="w-3.5 h-3.5" />
                        Review &amp; Confirm Paid SMS ({matchedCount})
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {/* Bulk / Dispatch Confirmation Modal */}
      {confirmOpen && (
        <div className="fixed inset-0 z-[90] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className="w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-2xl"
            style={{ backgroundColor: 'var(--adm-card)', borderColor: 'var(--adm-border)', color: 'var(--adm-text)' }}
          >
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="w-5 h-5" style={{ color: 'var(--adm-accent)' }} />
              <h3 className="text-base font-bold">Confirm Official Campaign Dispatch</h3>
            </div>

            <div className="rounded-xl border p-3.5 space-y-1.5 text-xs" style={{ backgroundColor: 'var(--adm-input)', borderColor: 'var(--adm-border)' }}>
              <div><strong>Channel:</strong> {channel.toUpperCase()}</div>
              <div><strong>Eligible Recipients:</strong> {matchedCount}</div>
              <div>
                <strong>Subject / Title:</strong>{' '}
                {channel === 'email' ? emailSubject : channel === 'notification' ? notifTitle : 'SMS Account Reminder'}
              </div>
              <div className="pt-1 border-t text-[11px]" style={{ borderColor: 'var(--adm-border)', color: 'var(--adm-muted)' }}>
                {(channel === 'email' ? emailBodyHtml : channel === 'notification' ? notifBody : smsBody)
                  .replace(/<[^>]+>/g, ' ')
                  .trim()
                  .slice(0, 160)}
                ...
              </div>
              {channel === 'sms' && (
                <div className="pt-1 font-bold text-amber-400">
                  Estimated Paid SMS Charge: ₹{(matchedCount * (smsStatus.estimatedCostPerSmsInr || 0.25)).toFixed(2)}
                </div>
              )}
            </div>

            {channel === 'sms' && (
              <label className="flex items-start gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmPaidSmsCheck}
                  onChange={(e) => setConfirmPaidSmsCheck(e.target.checked)}
                  className="mt-0.5 accent-[#8E2C4D]"
                />
                <span>I confirm sending paid DLT SMS to {matchedCount} verified Indian mobile numbers.</span>
              </label>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={sendingCampaign}
                onClick={() => {
                  setConfirmOpen(false);
                  setConfirmPaidSmsCheck(false);
                }}
                className="px-4 py-2 rounded-xl border text-xs font-semibold"
                style={{ borderColor: 'var(--adm-border)', backgroundColor: 'var(--adm-input)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sendingCampaign || (channel === 'sms' && !confirmPaidSmsCheck)}
                onClick={handleExecuteSend}
                className="px-4 py-2 rounded-xl text-xs font-bold disabled:opacity-45"
                style={{ backgroundColor: 'var(--adm-btn-bg)', color: 'var(--adm-btn-fg)' }}
              >
                {sendingCampaign ? 'Sending...' : 'Confirm & Send Now'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
