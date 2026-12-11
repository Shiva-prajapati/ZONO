'use client';

import { useEffect, useRef, RefObject } from 'react';

type CloseHandler = () => void;

const openMenus = new Map<string, CloseHandler>();
let pendingClickBlockerTimer: ReturnType<typeof setTimeout> | null = null;
let pendingClickBlockerFn: ((e: MouseEvent) => void) | null = null;

/**
 * Notify all other registered open menus to close immediately so only one menu
 * or popup is active at a time across the entire application.
 */
export function closeAllDismissibleMenus(exceptMenuId?: string) {
  openMenus.forEach((closeFn, id) => {
    if (id !== exceptMenuId) {
      try {
        closeFn();
      } catch {}
    }
  });
}

function armUnderlyingClickBlocker() {
  if (typeof window === 'undefined') return;
  if (pendingClickBlockerFn) {
    window.removeEventListener('click', pendingClickBlockerFn, true);
    pendingClickBlockerFn = null;
  }
  if (pendingClickBlockerTimer) {
    clearTimeout(pendingClickBlockerTimer);
    pendingClickBlockerTimer = null;
  }

  const blocker = (clickEvent: MouseEvent) => {
    const target = clickEvent.target as HTMLElement | null;
    // Allow direct switching to another dismissible menu trigger without losing a tap
    if (target?.closest('[data-dismiss-trigger]')) {
      cleanup();
      return;
    }
    clickEvent.preventDefault();
    clickEvent.stopPropagation();
    if (typeof (clickEvent as any).stopImmediatePropagation === 'function') {
      (clickEvent as any).stopImmediatePropagation();
    }
    cleanup();
  };

  const cleanup = () => {
    window.removeEventListener('click', blocker, true);
    if (pendingClickBlockerTimer) {
      clearTimeout(pendingClickBlockerTimer);
      pendingClickBlockerTimer = null;
    }
    if (pendingClickBlockerFn === blocker) {
      pendingClickBlockerFn = null;
    }
  };

  pendingClickBlockerFn = blocker;
  window.addEventListener('click', blocker, true);
  pendingClickBlockerTimer = setTimeout(cleanup, 380);
}

interface UseDismissibleMenuOptions {
  menuId: string;
  isOpen: boolean;
  onClose: () => void;
  containerRef: RefObject<HTMLElement | null>;
  triggerRef?: RefObject<HTMLElement | null>;
  /** Set true for drawers/inline panels where underlying controls should remain clickable immediately after dismissal. */
  allowUnderlyingClick?: boolean;
}

/**
 * Reusable global menu/popover dismissal coordinator:
 * - Closes automatically on outside touch/mouse pointerdown
 * - Prevents accidental activation of underlying buttons when dismissing overlays
 * - Enforces mutual exclusion across all app menus (opening one closes others)
 * - Closes cleanly on Escape key press and browser back navigation (popstate)
 */
export function useDismissibleMenu({
  menuId,
  isOpen,
  onClose,
  containerRef,
  triggerRef,
  allowUnderlyingClick = false,
}: UseDismissibleMenuOptions) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) {
      openMenus.delete(menuId);
      return;
    }

    // Close any previously open menu before registering this one
    closeAllDismissibleMenus(menuId);
    openMenus.set(menuId, () => onCloseRef.current());

    let dragStart: { x: number; y: number } | null = null;
    let dismissedGesture = false;

    const isInsideMenuOrTrigger = (target: Node | null): boolean => {
      if (!target) return false;
      if (containerRef.current && containerRef.current.contains(target)) return true;
      if (triggerRef?.current && triggerRef.current.contains(target)) return true;
      return false;
    };

    const dismissFromOutside = (target: Node | null, x: number, y: number) => {
      if (target instanceof Element && target.closest('[data-profile-photo-dialog]')) return;
      if (dismissedGesture) return;
      if (isInsideMenuOrTrigger(target)) return;

      dragStart = { x, y };
      dismissedGesture = true;

      const targetEl = target as HTMLElement | null;
      const isAnotherTrigger = Boolean(targetEl?.closest('[data-dismiss-trigger]'));
      if (!allowUnderlyingClick && !isAnotherTrigger) {
        armUnderlyingClickBlocker();
      }
      onCloseRef.current();
    };

    const clearBlockerIfDragged = (x: number, y: number) => {
      if (!dragStart || !dismissedGesture) return;
      if (Math.abs(x - dragStart.x) > 10 || Math.abs(y - dragStart.y) > 10) {
        if (pendingClickBlockerFn && typeof window !== 'undefined') {
          window.removeEventListener('click', pendingClickBlockerFn, true);
          pendingClickBlockerFn = null;
        }
        dragStart = null;
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      dismissFromOutside(e.target as Node | null, e.clientX, e.clientY);
    };

    const handlePointerMove = (e: PointerEvent) => {
      clearBlockerIfDragged(e.clientX, e.clientY);
    };

    const handleTouchStartFallback = (e: TouchEvent) => {
      const touch = e.touches[0];
      dismissFromOutside(e.target as Node | null, touch?.clientX || 0, touch?.clientY || 0);
    };

    const handleTouchMoveFallback = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (touch) clearBlockerIfDragged(touch.clientX, touch.clientY);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest('[data-profile-photo-dialog]')) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };

    const handlePopState = () => {
      onCloseRef.current();
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('touchstart', handleTouchStartFallback, { capture: true, passive: true });
    document.addEventListener('touchmove', handleTouchMoveFallback, { passive: true });
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('popstate', handlePopState);

    return () => {
      openMenus.delete(menuId);
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('touchstart', handleTouchStartFallback, true);
      document.removeEventListener('touchmove', handleTouchMoveFallback);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [menuId, isOpen, containerRef, triggerRef, allowUnderlyingClick]);
}
