'use client';

import React, { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';

export interface ConfirmDialogAction {
  label: string;
  variant?: 'danger' | 'primary' | 'secondary';
  onClick: () => void | Promise<void>;
}

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description?: string;
  actions: ConfirmDialogAction[];
  onClose: () => void;
}

export function ConfirmDialog({
  isOpen,
  title,
  description,
  actions,
  onClose,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div
        className="w-full max-w-sm rounded-3xl bg-zono-surface border border-zono-border shadow-2xl p-5 space-y-4 text-zono-ink"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-red-500/12 text-red-500 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <h3 id="confirm-dialog-title" className="text-sm font-bold leading-snug">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-zono-muted hover:text-zono-ink hover:bg-zono-cardHover shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {description && (
          <p className="text-xs text-zono-muted leading-relaxed">{description}</p>
        )}

        <div className="flex flex-col gap-2 pt-1">
          {actions.map((action, idx) => {
            const variant = action.variant || 'secondary';
            const cls =
              variant === 'danger'
                ? 'bg-red-500 hover:bg-red-600 text-white font-bold shadow-sm'
                : variant === 'primary'
                ? 'neon-btn-primary text-white font-bold'
                : 'bg-zono-card hover:bg-zono-cardHover border border-zono-border text-zono-ink font-semibold';

            return (
              <button
                key={idx}
                type="button"
                onClick={async () => {
                  await action.onClick();
                  onClose();
                }}
                className={`w-full py-2.5 px-4 rounded-xl text-xs transition-colors ${cls}`}
              >
                {action.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
