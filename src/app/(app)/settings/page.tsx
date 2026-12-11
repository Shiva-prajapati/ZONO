'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Shield,
  User,
  Ban,
  Bell,
  Lock,
  ChevronRight,
  Heart,
  LogOut,
  ImageIcon,
  Moon,
  Download,
  RefreshCw,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ThemeSelector } from '@/components/ui/ThemeSelector';
import { InstallAppButton } from '@/components/pwa/InstallAppButton';
import { useAuth } from '@/lib/auth-context';
import { usePWA } from '@/lib/pwa-context';

export default function SettingsPage() {
  const router = useRouter();
  const { logout } = useAuth();
  const { updateAvailable, checkingUpdate, checkForUpdate, applyUpdateNow } = usePWA();

  const settingSections = [
    {
      title: 'Our Universe & Privacy Lock',
      description: 'Partner connection, Together For date, and 6-digit partner chat lock',
      href: '/couple',
      icon: Heart,
      color: 'text-zono-neonPink bg-zono-neonPink/10',
    },
    {
      title: 'Chat Wallpapers',
      description: 'Preview 12 backdrops or upload your own custom wallpaper',
      href: '/chat/wallpapers',
      icon: ImageIcon,
      color: 'text-zono-royalViolet bg-zono-surfaceLight',
    },
    {
      title: 'Notifications & Sounds',
      description: 'Web Push alerts, in-app chimes, vibration, and preview privacy',
      href: '/settings/notifications',
      icon: Bell,
      color: 'text-amber-500 bg-amber-500/10',
    },
    {
      title: 'Privacy & Visibility',
      description: 'Search discoverability, online status, last seen, and read receipts',
      href: '/settings/privacy',
      icon: Shield,
      color: 'text-emerald-500 bg-emerald-500/10',
    },
    {
      title: 'Edit Profile Information',
      description: 'Change full name, gender, bio, and profile picture',
      href: '/profile/edit',
      icon: User,
      color: 'text-zono-royalViolet bg-zono-royalViolet/10',
    },
    {
      title: 'Blocked Contacts',
      description: 'Review and manage blocked users',
      href: '/settings/blocked',
      icon: Ban,
      color: 'text-red-500 bg-red-500/10',
    },
    {
      title: 'Account & Security',
      description: 'Change password, active devices, and permanent account deletion',
      href: '/settings/account',
      icon: Lock,
      color: 'text-zono-royalViolet bg-zono-royalViolet/10',
    },
  ];

  const card = 'flex items-center gap-3 rounded-[20px] border border-zono-border bg-zono-surface px-3 py-2.5 sm:px-4';
  const iconTile = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-[14px]';
  const roseTile = `${iconTile} bg-zono-royalViolet/10 text-zono-royalViolet`;
  const title = 'text-sm font-semibold leading-tight text-zono-ink';
  const description = 'mt-0.5 text-xs leading-snug text-zono-muted';

  return (
    <DashboardLayout>
      <section aria-label="Settings" className="mx-auto max-w-2xl py-1">
        <div className={`${card} mb-3.5`}>
          <span className={roseTile}><Moon size={21} aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <h1 className={title}>Theme Mode</h1>
            <p className={description}>Switch between Light &amp; Dark</p>
          </div>
          <ThemeSelector segmented />
        </div>

        <div className="space-y-2">
          {settingSections.map(({ href, title: label, description: detail, icon: Icon, color }) => (
            <Link key={href} href={href} className={`${card} transition-colors hover:border-zono-neonPink/50 hover:bg-zono-cardHover`}>
              <span className={`${iconTile} ${color}`}><Icon size={20} aria-hidden="true" /></span>
              <div className="min-w-0 flex-1">
                <h2 className={title}>{label}</h2>
                <p className={description}>{detail}</p>
              </div>
              <ChevronRight size={17} aria-hidden="true" className="shrink-0 text-zono-muted" />
            </Link>
          ))}

          <div className={card}>
            <span className={roseTile}><Download size={20} aria-hidden="true" /></span>
            <div className="min-w-0 flex-1">
              <h2 className={title}>App Installation &amp; Updates</h2>
              <p className={description}>Keep ZONO up to date automatically</p>
              <InstallAppButton variant="compact" label="Install App" className="mt-1.5" />
            </div>
            <button
              type="button"
              onClick={updateAvailable ? applyUpdateNow : checkForUpdate}
              disabled={!updateAvailable && checkingUpdate}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-zono-neonPink/60 px-2 py-2 text-[11px] font-semibold text-zono-royalViolet transition-colors hover:bg-zono-cardHover disabled:opacity-70 sm:px-3 sm:text-xs"
            >
              <RefreshCw size={14} aria-hidden="true" className={checkingUpdate ? 'animate-spin' : ''} />
              {updateAvailable ? 'Update Now' : checkingUpdate ? 'Checking...' : 'Check for Updates'}
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={async () => {
            await logout();
            router.push('/login');
          }}
          className="mt-6 flex min-h-11 w-full items-center justify-center gap-2.5 rounded-full border border-zono-neonPink/50 bg-zono-royalViolet/10 px-4 py-2.5 text-sm font-semibold text-zono-royalViolet transition-colors hover:bg-zono-royalViolet/20"
        >
          <LogOut size={18} aria-hidden="true" />
          Sign Out
        </button>
      </section>
    </DashboardLayout>
  );
}
