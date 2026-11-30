'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  User,
  Edit3,
  Shield,
  Calendar,
  Lock,
  Heart,
  Image as ImageIcon,
  Phone,
  CheckCircle2,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';
import { useAuth } from '@/lib/auth-context';

export default function MyProfilePage() {
  const router = useRouter();
  const { currentUser } = useAuth();

  return (
    <DashboardLayout>
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <span>My Profile</span>
            <Heart className="w-5 h-5 text-zono-neonPink fill-current" />
          </h1>
          <Link
            href="/profile/edit"
            className="neon-btn-primary px-4 py-2 rounded-xl text-xs font-bold text-white flex items-center gap-1.5 shadow-md"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Edit Profile</span>
          </Link>
        </div>

        {/* Profile Details Card */}
        <div className="rounded-3xl p-6 sm:p-8 bg-zono-surface/80 border border-zono-border/80 backdrop-blur-xl shadow-2xl relative overflow-hidden space-y-6">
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
                  <h2 className="text-xl font-bold text-white">
                    {currentUser?.display_name || 'My Name'}
                  </h2>
                  <p className="text-xs font-bold text-zono-neonPink">
                    @{currentUser?.username}
                  </p>
                </div>
                <div className="flex items-center gap-1 text-xs text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/20 w-fit mx-auto sm:mx-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  <span>Online</span>
                </div>
              </div>

              {currentUser?.bio && (
                <p className="text-xs sm:text-sm text-zono-softWhite/90 italic pt-1">
                  "{currentUser.bio}"
                </p>
              )}

              <div className="flex flex-wrap items-center gap-4 text-xs text-zono-muted pt-2">
                <div className="flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-zono-neonPink" />
                  <span>
                    Joined {new Date(currentUser?.created_at || Date.now()).toLocaleDateString()}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-zono-royalViolet" />
                  <span>{currentUser?.phone} (Private)</span>
                </div>
                <div className="flex items-center gap-1">
                  <User className="w-3.5 h-3.5 text-purple-400" />
                  <span>Gender: {currentUser?.gender || 'Prefer not to say'}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-zono-border/60 pt-4 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-2xl bg-zono-card/60 border border-zono-border/50">
              <div className="text-zono-muted mb-0.5">Discoverable</div>
              <div className="font-semibold text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{currentUser?.discoverable ? 'Enabled' : 'Hidden'}</span>
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-zono-card/60 border border-zono-border/50">
              <div className="text-zono-muted mb-0.5">Online Status</div>
              <div className="font-semibold text-white">
                {currentUser?.show_online_status ? 'Visible' : 'Hidden'}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-zono-card/60 border border-zono-border/50 col-span-2 sm:col-span-1">
              <div className="text-zono-muted mb-0.5">Read Receipts</div>
              <div className="font-semibold text-pink-300">
                {currentUser?.show_read_receipts ? 'Enabled (✔✔)' : 'Disabled'}
              </div>
            </div>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row gap-3">
            <Link
              href="/chat"
              className="flex-1 p-3 rounded-2xl bg-zono-card hover:bg-zono-cardHover border border-zono-border/60 text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors"
            >
              <Heart className="w-4 h-4 text-zono-neonPink" />
              <span>Open My Chats</span>
            </Link>
            <Link
              href="/settings/privacy"
              className="flex-1 p-3 rounded-2xl bg-zono-card hover:bg-zono-cardHover border border-zono-border/60 text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors"
            >
              <Shield className="w-4 h-4 text-zono-royalViolet" />
              <span>Manage Privacy Settings</span>
            </Link>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
