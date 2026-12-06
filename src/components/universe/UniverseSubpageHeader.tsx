'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, UserPlus } from 'lucide-react';
import { OurUniverseHeartIcon } from './UniverseIcons';

export function UniverseSubpageShell({
  title,
  subtitle,
  connected,
  loading,
  rightAction,
  children,
}: {
  title: string;
  subtitle: string;
  connected?: boolean;
  loading?: boolean;
  rightAction?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="universe-scope min-h-full w-full px-4 sm:px-6 pt-4 pb-12">
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/couple"
              className="w-9 h-9 rounded-full uni-card flex items-center justify-center text-[var(--uni-text)] hover:opacity-90 active:scale-95 transition-transform shrink-0"
              aria-label="Back to Our Universe"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="min-w-0">
              <h1 className="font-serif text-2xl sm:text-[26px] font-semibold text-[var(--uni-text)] leading-tight truncate">
                {title}
              </h1>
              <p className="text-xs text-[var(--uni-muted)] truncate">{subtitle}</p>
            </div>
          </div>
          {rightAction && <div className="shrink-0">{rightAction}</div>}
        </div>

        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3">
            <div className="w-8 h-8 rounded-full border-2 border-[#743B50] dark:border-[#D9A1AC] border-t-transparent animate-spin" />
            <span className="text-xs font-medium text-[var(--uni-muted)]">Loading Our Universe...</span>
          </div>
        ) : connected === false ? (
          <div className="rounded-3xl p-8 uni-card text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[var(--uni-icon-bg)] text-[var(--uni-sage-deep)] mx-auto flex items-center justify-center">
              <OurUniverseHeartIcon className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-bold text-[var(--uni-text)]">Connect Your Partner First</h2>
              <p className="text-xs text-[var(--uni-muted)] max-w-sm mx-auto leading-relaxed">
                This private space unlocks once your partner accepts an Our Universe invitation.
              </p>
            </div>
            <Link
              href="/couple"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full uni-btn-sage text-xs font-bold"
            >
              <UserPlus className="w-4 h-4" />
              <span>Go to Our Universe</span>
            </Link>
          </div>
        ) : (
          children
        )}
      </div>
    </div>
  );
}
