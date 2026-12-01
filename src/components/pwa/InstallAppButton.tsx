'use client';

import React from 'react';
import { Download, Smartphone, Share, PlusSquare, X, CheckCircle2, Sparkles } from 'lucide-react';
import { usePWA } from '@/lib/pwa-context';

interface InstallAppButtonProps {
  label?: string;
  variant?: 'primary' | 'soft' | 'compact' | 'menu';
  className?: string;
  onClickComplete?: () => void;
}

export function InstallAppButton({
  label = 'Install App',
  variant = 'soft',
  className = '',
  onClickComplete,
}: InstallAppButtonProps) {
  const { isStandalone, triggerInstall } = usePWA();

  if (isStandalone) return null;

  const handleClick = async () => {
    await triggerInstall();
    onClickComplete?.();
  };

  if (variant === 'menu') {
    return (
      <button
        type="button"
        onClick={handleClick}
        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-zono-ink hover:bg-zono-cardHover transition-colors ${className}`}
      >
        <Download className="w-4 h-4 text-zono-neonPink shrink-0" />
        <span>{label}</span>
      </button>
    );
  }

  if (variant === 'compact') {
    return (
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-zono-surface/90 hover:bg-zono-cardHover text-zono-ink border border-zono-border hover:border-zono-neonPink/50 transition-all shadow-sm ${className}`}
        title="Your private space, just one tap away."
      >
        <Download className="w-3.5 h-3.5 text-zono-neonPink" />
        <span>{label}</span>
      </button>
    );
  }

  if (variant === 'primary') {
    return (
      <button
        type="button"
        onClick={handleClick}
        className={`neon-btn-primary px-5 py-2.5 rounded-full text-sm font-semibold text-white inline-flex items-center gap-2 shadow-md ${className}`}
      >
        <Smartphone className="w-4 h-4" />
        <span>{label}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-semibold bg-zono-card hover:bg-zono-cardHover text-zono-ink border border-zono-border hover:border-zono-neonPink/50 transition-all shadow-sm ${className}`}
    >
      <Download className="w-4 h-4 text-zono-neonPink" />
      <span>{label}</span>
    </button>
  );
}

export function InstallGuideModal() {
  const { showInstallGuide, setShowInstallGuide, isIOS, canPromptInstall, triggerInstall } = usePWA();

  if (!showInstallGuide) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4">
      <div className="w-full max-w-md rounded-3xl p-6 bg-zono-surface border border-zono-border shadow-2xl space-y-5 relative">
        <button
          type="button"
          onClick={() => setShowInstallGuide(false)}
          className="absolute top-4 right-4 p-1.5 rounded-full text-zono-muted hover:text-zono-ink hover:bg-zono-cardHover"
          aria-label="Close installation guide"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl neon-btn-primary flex items-center justify-center shrink-0 shadow-md">
            <Smartphone className="w-6 h-6 text-white" />
          </div>
          <div>
            <h3 className="text-base font-bold text-zono-ink flex items-center gap-1.5">
              <span>Take Love With You</span>
              <Sparkles className="w-4 h-4 text-zono-neonPink" />
            </h3>
            <p className="text-xs text-zono-muted">Your private space, just one tap away.</p>
          </div>
        </div>

        {isIOS ? (
          <div className="space-y-3 rounded-2xl p-4 bg-zono-card border border-zono-border/80 text-xs text-zono-softWhite">
            <p className="font-semibold text-zono-ink">Install ZONO on iPhone / iPad (Safari):</p>
            <ol className="space-y-2.5 text-zono-muted">
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-zono-neonPink/15 text-zono-neonPink font-bold flex items-center justify-center shrink-0">1</span>
                <span>Open this page in <strong className="text-zono-ink">Safari</strong> and tap the <Share className="w-3.5 h-3.5 inline text-zono-neonPink mx-0.5" /> <strong className="text-zono-ink">Share</strong> button at the bottom bar.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-zono-neonPink/15 text-zono-neonPink font-bold flex items-center justify-center shrink-0">2</span>
                <span>Scroll down and tap <PlusSquare className="w-3.5 h-3.5 inline text-zono-royalViolet mx-0.5" /> <strong className="text-zono-ink">Add to Home Screen</strong>.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-zono-neonPink/15 text-zono-neonPink font-bold flex items-center justify-center shrink-0">3</span>
                <span>Tap <strong className="text-zono-ink">Add</strong> — ZONO will launch full-screen with push notifications enabled.</span>
              </li>
            </ol>
          </div>
        ) : (
          <div className="space-y-3 rounded-2xl p-4 bg-zono-card border border-zono-border/80 text-xs text-zono-softWhite">
            <p className="font-semibold text-zono-ink">Install ZONO directly on Android or Desktop:</p>
            <ul className="space-y-2 text-zono-muted">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>In <strong className="text-zono-ink">Chrome / Edge / Brave</strong>, click the browser menu (<strong className="text-zono-ink">⋮</strong>) or install icon in the address bar and choose <strong className="text-zono-ink">Install app / Add to Home screen</strong>.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>No App Store or Play Store required — updates install automatically.</span>
              </li>
            </ul>
            {canPromptInstall && (
              <button
                type="button"
                onClick={triggerInstall}
                className="w-full neon-btn-primary py-2.5 rounded-xl font-bold text-xs text-white mt-2"
              >
                Open Native Installer
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
