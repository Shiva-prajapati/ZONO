'use client';

import { useEffect } from 'react';

/**
 * Locks the document & shell strictly to the active visual viewport height on chat routes
 * so scrolling past conversation boundaries or opening mobile virtual keyboards never shifts
 * the entire page upward or creates blank space beneath the message composer.
 */
export function useViewportLock(enabled: boolean) {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const root = document.documentElement;

    if (!enabled) {
      root.classList.remove('zono-chat-locked');
      root.style.removeProperty('--zono-app-height');
      return;
    }

    root.classList.add('zono-chat-locked');

    const syncViewportHeight = () => {
      const vv = window.visualViewport;
      const height = vv ? Math.round(vv.height) : window.innerHeight;
      if (height > 120) {
        root.style.setProperty('--zono-app-height', `${height}px`);
      }
      // Keep document scroll pinned at (0, 0) so iOS/Android never pushes the header off-screen
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0);
      }
    };

    syncViewportHeight();

    const vv = window.visualViewport;
    vv?.addEventListener('resize', syncViewportHeight);
    vv?.addEventListener('scroll', syncViewportHeight);
    window.addEventListener('resize', syncViewportHeight);
    window.addEventListener('orientationchange', syncViewportHeight);

    return () => {
      root.classList.remove('zono-chat-locked');
      root.style.removeProperty('--zono-app-height');
      vv?.removeEventListener('resize', syncViewportHeight);
      vv?.removeEventListener('scroll', syncViewportHeight);
      window.removeEventListener('resize', syncViewportHeight);
      window.removeEventListener('orientationchange', syncViewportHeight);
    };
  }, [enabled]);
}
