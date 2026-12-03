'use client';

import React from 'react';
import { ShieldCheck, X } from 'lucide-react';

export type InfoSheetTopic = 'security' | 'help' | 'privacy' | 'terms';

const INFO_CONTENT: Record<InfoSheetTopic, { title: string; points: string[] }> = {
  security: {
    title: 'Security & Private Access',
    points: [
      'Every conversation on ZONO is protected by Supabase Row Level Security (RLS), ensuring only the two participants can access their messages and media.',
      'Media uploads are stored in access-controlled buckets with short-lived signed URLs.',
      'You can block contacts, customize read receipts, and permanently delete your account from Settings at any time.',
    ],
  },
  help: {
    title: 'Help & Getting Started',
    points: [
      'Tap Open ZONO to sign in or create your account using your mobile number.',
      'Use Search People inside the app to find your partner by their name and start a private chat.',
      'Tap Download App to install ZONO directly onto your Android, iPhone (via Safari Share → Add to Home Screen), or desktop.',
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    points: [
      'ZONO displays zero third-party advertisements and never sells or shares your personal messages.',
      'Custom chat wallpapers are private to your own account and never alter your partner’s screen.',
      'Notification message previews can be turned off under Settings → Notifications & Sounds.',
    ],
  },
  terms: {
    title: 'Terms of Use',
    points: [
      'ZONO is designed for respectful, private one-to-one communication.',
      'You remain the owner of the photos, notes, and messages you share.',
      'Accounts found abusing spam, harassment, or automated scraping protections may be restricted.',
    ],
  },
};

export function LandingInfoModal({
  topic,
  onClose,
}: {
  topic: InfoSheetTopic;
  onClose: () => void;
}) {
  const info = INFO_CONTENT[topic];
  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-md rounded-3xl bg-zono-surface border border-zono-border p-6 space-y-4 shadow-2xl text-zono-ink"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#DCF3E3] dark:bg-[#0B4D3B] text-[#073D2E] dark:text-[#00D563] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold">{info.title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-zono-muted hover:text-zono-ink hover:bg-zono-cardHover"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <ul className="space-y-2.5 text-xs sm:text-sm text-zono-muted leading-relaxed">
          {info.points.map((pt, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#00D563] mt-2 shrink-0" />
              <span>{pt}</span>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-full bg-[#00D563] hover:bg-[#00BE57] text-[#062B22] font-bold text-xs sm:text-sm transition-colors"
        >
          Got it
        </button>
      </div>
    </div>
  );
}
