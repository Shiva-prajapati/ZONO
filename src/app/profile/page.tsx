'use client';

import React from 'react';
import Link from 'next/link';
import {
  User,
  Edit3,
  Shield,
  Calendar,
  Heart,
  Phone,
  CheckCircle2,
  Palette,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';
import { ThemeSelector } from '@/components/ui/ThemeSelector';
import { InstallAppButton } from '@/components/pwa/InstallAppButton';
import { useAuth } from '@/lib/auth-context';

export default function MyProfilePage() {
  const { currentUser } = useAuth();

  return (
    <DashboardLayout>
      <div className="max-w-2xl mx-auto space-y-5 sm:space-y-6 w-full min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl sm:text-2xl font-bold text-zono-ink flex items-center gap-2">
            <span>My Profile</span>
            <Heart className="w-5 h-5 text-zono-neonPink fill-current" />
          </h1>
          <Link
            href="/profile/edit"
            className="neon-btn-primary px-3.5 sm:px-4 py-2 rounded-xl text-xs font-bold text-white flex items-center gap-1.5 shadow-md shrink-0"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Edit Profile</span>
          </Link>
        </div>

        <div className="rounded-3xl p-4 sm:p-8 bg-zono-surface border border-zono-border shadow-xl space-y-6">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 text-center sm:text-left">
            <ProfileAvatar
              avatarUrl={currentUser?.avatar_url}
              name={currentUser?.display_name || 'My Name'}
              size="2xl"
              isOnline={true}
              showOnlineBadge={true}
              className="shadow-xl shrink-0"
            />

            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-xl font-bold text-zono-ink">
                    {currentUser?.display_name || 'My Name'}
                  </h2>
                  <p className="text-xs font-bold text-zono-neonPink">
                    @{currentUser?.username}
                  </p>
                </div>
                <div className="flex items-center gap-1 text-xs text-emerald-500 bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/20 w-fit mx-auto sm:mx-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  <span>Online</span>
                </div>
              </div>

              {currentUser?.bio && (
                <p className="text-xs sm:text-sm text-zono-softWhite italic pt-1">
                  &ldquo;{currentUser.bio}&rdquo;
                </p>
              )}

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-4 text-xs text-zono-muted pt-2">
                <div className="flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-zono-neonPink" />
                  <span>Joined {new Date(currentUser?.created_at || Date.now()).toLocaleDateString()}</span>
                </div>
                <div className="flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-zono-royalViolet" />
                  <span>{currentUser?.phone} (Private)</span>
                </div>
                <div className="flex items-center gap-1">
                  <User className="w-3.5 h-3.5 text-zono-neonPink" />
                  <span>Gender: {currentUser?.gender || 'Prefer not to say'}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-zono-border pt-4 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-2xl bg-zono-card border border-zono-border">
              <div className="text-zono-muted mb-0.5">Discoverable</div>
              <div className="font-semibold text-emerald-500 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{currentUser?.discoverable ? 'Enabled' : 'Hidden'}</span>
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-zono-card border border-zono-border">
              <div className="text-zono-muted mb-0.5">Online Status</div>
              <div className="font-semibold text-zono-ink">
                {currentUser?.show_online_status ? 'Visible' : 'Hidden'}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-zono-card border border-zono-border col-span-2 sm:col-span-1">
              <div className="text-zono-muted mb-0.5">Read Receipts</div>
              <div className="font-semibold text-zono-neonPink">
                {currentUser?.show_read_receipts ? 'Enabled (✔✔)' : 'Disabled'}
              </div>
            </div>
          </div>

          {/* Theme Selector inside Profile */}
          <div className="border-t border-zono-border pt-4 space-y-2.5">
            <div className="text-xs font-bold text-zono-ink flex items-center gap-2">
              <Palette className="w-4 h-4 text-zono-neonPink" />
              <span>Theme Preference</span>
            </div>
            <ThemeSelector />
          </div>

          <div className="pt-2 flex flex-col sm:flex-row gap-3">
            <Link
              href="/couple"
              className="flex-1 p-3 rounded-2xl neon-btn-primary text-xs font-bold text-white flex items-center justify-center gap-2"
            >
              <Heart className="w-4 h-4 fill-current" />
              <span>Our Couple Space</span>
            </Link>
            <Link
              href="/settings/privacy"
              className="flex-1 p-3 rounded-2xl bg-zono-card hover:bg-zono-cardHover border border-zono-border text-xs font-semibold text-zono-ink flex items-center justify-center gap-2 transition-colors"
            >
              <Shield className="w-4 h-4 text-zono-royalViolet" />
              <span>Privacy Settings</span>
            </Link>
          </div>

          <InstallAppButton variant="soft" label="Install ZONO App on Device" className="w-full" />
        </div>
      </div>
    </DashboardLayout>
  );
}
