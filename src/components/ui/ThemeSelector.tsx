'use client';

import React from 'react';
import { Sun, Moon, Monitor } from 'lucide-react';
import { useTheme } from '@/lib/theme-context';
import { useAuth } from '@/lib/auth-context';
import { ThemePreference } from '@/types/database';

interface ThemeSelectorProps {
  compact?: boolean;
  segmented?: boolean;
}

export function ThemeSelector({ compact = false, segmented = false }: ThemeSelectorProps) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const { currentUser, updateSettings } = useAuth();

  const handleSelect = async (next: ThemePreference) => {
    setTheme(next);
    if (currentUser) {
      await updateSettings({ theme: next });
    }
  };

  if (segmented) {
    return (
      <div role="group" aria-label="Theme mode" className="flex shrink-0 rounded-full border border-zono-neonPink/50 bg-zono-midnight">
        {(['dark', 'light'] as const).map(mode => {
          const Icon = mode === 'dark' ? Moon : Sun;
          return (
            <button key={mode} type="button" aria-pressed={resolvedTheme === mode}
              onClick={() => handleSelect(mode)}
              className="flex items-center justify-center gap-1 rounded-full px-2.5 py-2 text-xs font-semibold text-zono-ink aria-pressed:bg-zono-rosewood aria-pressed:text-zono-ivory">
              <Icon aria-hidden="true" size={15} />
              {mode === 'dark' ? 'Dark' : 'Light'}
            </button>
          );
        })}
      </div>
    );
  }

  const options: { id: ThemePreference; label: string; sub: string; icon: any }[] = [
    { id: 'light', label: 'Light Mode', sub: 'Warm Ivory & Rosewood', icon: Sun },
    { id: 'dark', label: 'Dark Mode', sub: 'Charcoal & Muted Rose', icon: Moon },
    { id: 'system', label: 'System Default', sub: 'Match Device', icon: Monitor },
  ];

  if (compact) {
    return (
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zono-midnight/70 border border-zono-border/70">
        {options.map((opt) => {
          const Icon = opt.icon;
          const active = theme === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleSelect(opt.id)}
              className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-lg text-[10px] font-semibold transition-all ${
                active
                  ? 'neon-btn-primary font-bold shadow-sm'
                  : 'text-zono-muted hover:text-zono-ink hover:bg-zono-cardHover'
              }`}
            >
              <Icon className="w-3.5 h-3.5 mb-0.5" />
              <span>{opt.id === 'system' ? 'Auto' : opt.id === 'light' ? 'Light' : 'Dark'}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      {options.map((opt) => {
        const Icon = opt.icon;
        const active = theme === opt.id;
        return (
          <button
            key={opt.id}
            aria-pressed={active}
            type="button"
            onClick={() => handleSelect(opt.id)}
            className={`p-3.5 rounded-2xl border text-left transition-all flex items-center gap-3 ${
              active
                ? 'border-[#743B50] dark:border-[#B76E79] bg-zono-surfaceLight shadow-sm'
                : 'border-zono-border bg-zono-card hover:bg-zono-cardHover'
            }`}
          >
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                active
                  ? 'neon-btn-primary'
                  : 'bg-zono-surfaceLight text-zono-royalViolet'
              }`}
            >
              <Icon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-zono-ink">{opt.label}</div>
              <div className="text-[11px] text-zono-muted">{opt.sub}</div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
