'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';

export type AdminThemePref = 'dark' | 'light' | 'system';

const ADMIN_THEME_KEY = 'zono_admin_theme';

interface AdminThemeContextType {
  theme: AdminThemePref;
  resolvedTheme: 'dark' | 'light';
  setAdminTheme: (next: AdminThemePref) => void;
  hydrateAdminTheme: (serverPref?: AdminThemePref) => void;
}

const AdminThemeContext = createContext<AdminThemeContextType | undefined>(undefined);

function resolvePref(pref: AdminThemePref): 'dark' | 'light' {
  if (pref === 'dark') return 'dark';
  if (pref === 'light') return 'light';
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'dark';
}

export function AdminThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<AdminThemePref>('dark');
  const [resolvedTheme, setResolvedTheme] = useState<'dark' | 'light'>('dark');

  useEffect(() => {
    const saved = localStorage.getItem(ADMIN_THEME_KEY);
    if (saved === 'dark' || saved === 'light' || saved === 'system') {
      setThemeState(saved);
      setResolvedTheme(resolvePref(saved));
    }
  }, []);

  useEffect(() => {
    if (theme !== 'system' || typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setResolvedTheme(mq.matches ? 'dark' : 'light');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [theme]);

  const setAdminTheme = useCallback((next: AdminThemePref) => {
    setThemeState(next);
    setResolvedTheme(resolvePref(next));
    if (typeof window !== 'undefined') {
      localStorage.setItem(ADMIN_THEME_KEY, next);
    }
  }, []);

  const hydrateAdminTheme = useCallback((serverPref?: AdminThemePref) => {
    if (!serverPref || !['dark', 'light', 'system'].includes(serverPref)) return;
    setThemeState(serverPref);
    setResolvedTheme(resolvePref(serverPref));
    if (typeof window !== 'undefined') {
      localStorage.setItem(ADMIN_THEME_KEY, serverPref);
    }
  }, []);

  return (
    <AdminThemeContext.Provider
      value={{ theme, resolvedTheme, setAdminTheme, hydrateAdminTheme }}
    >
      <div
        suppressHydrationWarning
        className={`admin-scope ${resolvedTheme === 'dark' ? 'admin-dark' : 'admin-light'} min-h-[100dvh] w-full max-w-full overflow-x-clip`}
        style={{
          backgroundColor: 'var(--adm-bg)',
          color: 'var(--adm-text)',
        }}
      >
        {children}
      </div>
    </AdminThemeContext.Provider>
  );
}

export function useAdminTheme() {
  const ctx = useContext(AdminThemeContext);
  if (!ctx) throw new Error('useAdminTheme must be used inside AdminThemeProvider');
  return ctx;
}
