'use client';

import React, { Suspense, lazy, useEffect, useState } from 'react';
import { RefreshCw, Sparkles } from 'lucide-react';
import { usePWA } from '@/lib/pwa-context';

const LazyInstallGuideModal = lazy(() =>
  import('@/components/pwa/InstallAppButton').then((m) => ({ default: m.InstallGuideModal }))
);

export function UpdateBanner() {
  const { updateAvailable, showInstallGuide, applyUpdateNow } = usePWA();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || (!updateAvailable && !showInstallGuide)) {
    return null;
  }

  return (
    <>
      {updateAvailable && (
        <div className="fixed top-16 sm:top-4 right-3 left-3 sm:left-auto sm:w-80 z-50 rounded-2xl p-3 bg-zono-surface/95 backdrop-blur-xl border border-zono-border shadow-xl flex items-center justify-between gap-2.5 safe-top">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl neon-btn-primary flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-[var(--zono-primary-green-ink)]" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-zono-ink">New update available</div>
              <div className="text-[11px] text-zono-muted truncate">Fresh features ready safely</div>
            </div>
          </div>

          <button
            type="button"
            onClick={applyUpdateNow}
            className="neon-btn-primary px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 shrink-0"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Update Now</span>
          </button>
        </div>
      )}
      {showInstallGuide && (
        <Suspense fallback={null}>
          <LazyInstallGuideModal />
        </Suspense>
      )}
    </>
  );
}
