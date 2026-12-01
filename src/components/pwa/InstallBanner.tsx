'use client';

import React from 'react';
import { Download, Heart, X } from 'lucide-react';
import { usePWA } from '@/lib/pwa-context';

export function InstallBanner() {
  const { isStandalone, bannerDismissed, triggerInstall, dismissBanner } = usePWA();

  if (isStandalone || bannerDismissed) return null;

  return (
    <div className="rounded-2xl p-3.5 sm:px-5 bg-gradient-to-r from-zono-surfaceLight via-zono-card to-zono-deepPurple/60 border border-zono-neonPink/30 shadow-md flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-2xl neon-btn-primary flex items-center justify-center shrink-0">
          <Heart className="w-5 h-5 text-white fill-current" />
        </div>
        <div className="min-w-0">
          <div className="text-xs sm:text-sm font-bold text-zono-ink truncate">
            Take Love With You ❤️
          </div>
          <div className="text-[11px] sm:text-xs text-zono-muted truncate">
            Install our app for a better private chatting experience.
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => triggerInstall()}
          className="neon-btn-primary px-3.5 py-2 rounded-xl text-xs font-bold text-white flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Install Now</span>
        </button>

        <button
          type="button"
          onClick={dismissBanner}
          className="p-1.5 rounded-full text-zono-muted hover:text-zono-ink hover:bg-zono-cardHover transition-colors"
          aria-label="Dismiss install banner"
          title="Dismiss"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
