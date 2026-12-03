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
  Palette,
  RefreshCw,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Logo } from '@/components/ui/Logo';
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
      title: 'Couple Space & Nicknames',
      description: 'Customize partner nickname, anniversary date, and love notes',
      href: '/couple',
      icon: Heart,
      color: 'text-zono-neonPink bg-zono-neonPink/10',
    },
    {
      title: 'Chat Wallpapers',
      description: 'Preview 12 backdrops or upload your own custom wallpaper',
      href: '/chat/wallpapers',
      icon: Palette,
      color: 'text-[#073D2E] dark:text-[#00D563] bg-[#DCF3E3] dark:bg-[#0B4D3B]',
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
      description: 'Change display name, username, gender, bio, and profile picture',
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

  return (
    <DashboardLayout>
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold text-zono-ink flex items-center gap-2.5">
              <Logo size="sm" showText={false} href="" />
              <span>Settings</span>
            </h1>
            <p className="text-xs text-zono-muted">
              Personalize your light or dark green theme, notifications, privacy, and app installation.
            </p>
          </div>
        </div>

        {/* Theme Switcher Card */}
        <div className="rounded-3xl p-5 bg-zono-surface border border-zono-border shadow-md space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-zono-ink">
            <Palette className="w-4 h-4 text-zono-neonPink" />
            <span>Appearance Theme</span>
          </div>
          <ThemeSelector />
        </div>

        {/* Setting Links */}
        <div className="space-y-3">
          {settingSections.map((section) => {
            const Icon = section.icon;
            return (
              <Link
                key={section.href}
                href={section.href}
                className="flex items-center justify-between p-4 rounded-2xl bg-zono-surface border border-zono-border hover:border-zono-neonPink/50 transition-all shadow-sm group"
              >
                <div className="flex items-center gap-4">
                  <div className={`w-11 h-11 rounded-2xl flex items-center justify-center ${section.color}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-zono-ink group-hover:text-zono-neonPink transition-colors">
                      {section.title}
                    </h3>
                    <p className="text-xs text-zono-muted">{section.description}</p>
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-zono-muted group-hover:text-zono-ink group-hover:translate-x-0.5 transition-all" />
              </Link>
            );
          })}
        </div>

        {/* PWA Install & Update Controls */}
        <div className="rounded-3xl p-5 bg-zono-surface border border-zono-border shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-bold text-zono-ink">App Installation &amp; Updates</div>
            <div className="text-xs text-zono-muted">Keep ZONO up to date automatically</div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <InstallAppButton variant="soft" label="Install App" />
            {updateAvailable ? (
              <button
                type="button"
                onClick={applyUpdateNow}
                className="neon-btn-primary px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Update Now</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={checkForUpdate}
                disabled={checkingUpdate}
                className="px-4 py-2.5 rounded-2xl bg-zono-card hover:bg-zono-cardHover border border-zono-border text-xs font-semibold text-zono-ink flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
                <span>{checkingUpdate ? 'Checking...' : 'Check for Updates'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Logout */}
        <div className="pt-2">
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.push('/login');
            }}
            className="w-full p-4 rounded-2xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-500 font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </DashboardLayout>
  );
}
