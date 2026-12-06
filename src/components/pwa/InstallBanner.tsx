'use client';

import React from 'react';
import { Download, Heart, X } from 'lucide-react';
import { usePWA } from '@/lib/pwa-context';

export function InstallBanner() {
  const { isStandalone, bannerDismissed, triggerInstall, dismissBanner } = usePWA();

  if (isStandalone || bannerDismissed) return null;

  return (
    <div className="w-full rounded-2xl p-3 sm:px-5 bg-zono-surface border border-zono-border shadow-sm flex items-center justify-between gap-2.5">
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl neon-btn-primary flex items-center justify-center shrink-0">
          <Heart className="w-4 h-4 sm:w-5 sm:h-5 text-[var(--zono-primary-green-ink)] fill-current" />
        </div>
        <div className="min-w-0">
          <div className="text-xs sm:text-sm font-bold text-zono-ink truncate">
            Install ZONO App
          </div>
          <div className="text-[11px] sm:text-xs text-zono-muted truncate">
            Install our app for a faster, private chatting experience.
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={() => triggerInstall()}
          className="neon-btn-primary px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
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
