'use client';

import React, { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import {
  MessageCircle,
  Shield,
  Heart,
  Calendar,
  Lock,
  ArrowLeft,
  AlertTriangle,
  Ban,
  CheckCircle,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';
import { useAuth } from '@/lib/auth-context';
import { usePresence } from '@/lib/presence-context';
import { chatService } from '@/lib/chat-service';
import { useUserProfile } from '@/lib/use-chat-queries';
import { Profile } from '@/types/database';

export default function ProfilePreviewPage() {
  const router = useRouter();
  const params = useParams();
  const userId = params.id as string;

  const { currentUser, blockUser, reportUser, blockedUserIds } = useAuth();
  const { isUserOnline } = usePresence();
  const { data: profile, isLoading: loading } = useUserProfile(userId);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Harassment or Spam');
  const [reportSuccess, setReportSuccess] = useState(false);

  const handleStartChat = async () => {
    if (!currentUser) {
      router.push('/login');
      return;
    }
    if (!profile) return;
    try {
      const conv = await chatService.getOrCreateConversation(currentUser.id, profile.id);
      router.push(`/chat/${conv.id}`);
    } catch {
      router.push(`/chat?with=${profile.id}`);
    }
  };

  const handleBlock = async () => {
    if (!profile) return;
    await blockUser(profile.id);
  };

  const isBlocked = profile ? blockedUserIds.includes(profile.id) : false;

  return (
    <DashboardLayout>
      <div className="max-w-xl mx-auto space-y-6">
        <button
          onClick={() => router.back()}
          className="inline-flex items-center gap-2 text-xs text-zono-muted hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3">
            <div className="w-8 h-8 rounded-full border-2 border-zono-neonPink border-t-transparent animate-spin" />
            <span className="text-xs text-zono-muted">Loading profile preview...</span>
          </div>
        ) : !profile ? (
          <div className="text-center py-12 p-8 rounded-3xl bg-zono-surface/50 border border-zono-border">
            <h3 className="text-lg font-bold text-zono-ink mb-2">Profile Not Found</h3>
            <p className="text-xs text-zono-muted mb-4">
              This profile doesn't exist or has restricted privacy settings.
            </p>
            <button
              onClick={() => router.push('/search')}
              className="neon-btn-primary px-5 py-2 rounded-xl text-xs font-semibold text-white"
            >
              Back to Search
            </button>
          </div>
        ) : (
          <div className="rounded-3xl p-6 sm:p-8 bg-zono-surface/80 border border-zono-border/80 backdrop-blur-xl shadow-2xl relative overflow-hidden space-y-6">
            {/* Top decorative gradient glow */}
            <div className="absolute top-0 left-0 right-0 h-32 bg-gradient-to-b from-zono-royalViolet/30 via-zono-deepPurple/20 to-transparent pointer-events-none" />

            <div className="relative flex flex-col items-center text-center space-y-4 pt-4">
              {/* Profile Avatar */}
              <ProfileAvatar
                avatarUrl={profile.avatar_url}
                name={profile.display_name}
                size="2xl"
                isOnline={isUserOnline(profile.id, profile.show_online_status, profile.is_online)}
                showOnlineBadge={true}
                className="shadow-2xl shadow-zono-neonPink/25"
              />

              {/* Names & Tag */}
              <div className="space-y-1">
                <h2 className="text-2xl font-bold text-zono-ink flex items-center justify-center gap-2">
                  <span>{profile.display_name}</span>
                  <Heart className="w-5 h-5 text-zono-neonPink fill-current" />
                </h2>
                <p className="text-sm font-semibold text-zono-neonPink">@{profile.username}</p>
                {isUserOnline(profile.id, profile.show_online_status, profile.is_online) ? (
                  <p className="text-xs text-emerald-500 font-medium">🟢 Online now</p>
                ) : profile.last_seen_at && profile.show_last_seen !== false ? (
                  <p className="text-xs text-zono-muted">
                    Last seen {new Date(profile.last_seen_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                  </p>
                ) : (
                  <p className="text-xs text-zono-muted">Offline</p>
                )}
              </div>

              {/* Bio */}
              {profile.bio && (
                <div className="max-w-md px-4 py-2.5 rounded-2xl bg-zono-card/60 border border-zono-border/60 text-xs sm:text-sm text-zono-softWhite/90 italic">
                  "{profile.bio}"
                </div>
              )}

              {/* Joined Date */}
              <div className="flex items-center gap-2 text-xs text-zono-muted">
                <Calendar className="w-3.5 h-3.5" />
                <span>Member since {new Date(profile.created_at).toLocaleDateString()}</span>
              </div>

              {/* Action Buttons */}
              <div className="w-full pt-4 flex flex-col sm:flex-row gap-3 justify-center">
                <button
                  onClick={handleStartChat}
                  disabled={isBlocked}
                  className="neon-btn-primary flex-1 py-3 px-6 rounded-2xl font-bold text-sm text-white flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Send Message</span>
                </button>

                <button
                  onClick={handleBlock}
                  className={`px-4 py-3 rounded-2xl text-xs font-semibold border transition-colors flex items-center justify-center gap-1.5 ${
                    isBlocked
                      ? 'bg-red-500/20 text-red-300 border-red-500/40'
                      : 'bg-zono-card text-zono-muted hover:text-white border-zono-border hover:border-red-500/40'
                  }`}
                >
                  <Ban className="w-4 h-4 text-red-400" />
                  <span>{isBlocked ? 'Blocked' : 'Block User'}</span>
                </button>

                <button
                  onClick={() => setReportModalOpen(true)}
                  className="px-4 py-3 rounded-2xl text-xs font-semibold text-zono-muted hover:text-amber-300 bg-zono-card border border-zono-border hover:border-amber-400/40 transition-colors flex items-center justify-center gap-1.5"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                  <span>Report</span>
                </button>
              </div>

              {/* Security guarantee note */}
              <div className="flex items-center gap-2 text-[11px] text-zono-muted/80 pt-2">
                <Shield className="w-3.5 h-3.5 text-zono-neonPink" />
                <span>Protected by ZONO Row Level Security & strict privacy rules</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Report Modal */}
      {reportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
          <div className="w-full max-w-sm rounded-3xl p-6 bg-zono-surface border border-zono-border shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400" />
              <span>Report User</span>
            </h3>
            <p className="text-xs text-zono-muted">
              Select the reason for reporting this account. Our security team reviews all flags.
            </p>

            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="w-full p-2.5 rounded-xl bg-zono-card border border-zono-border text-xs text-white focus:outline-none focus:border-zono-neonPink"
            >
              <option value="Harassment or Spam">Harassment or Spam</option>
              <option value="Impersonation">Impersonation</option>
              <option value="Inappropriate Content">Inappropriate Content</option>
              <option value="Other">Other Violation</option>
            </select>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setReportModalOpen(false)}
                className="flex-1 py-2 rounded-xl bg-zono-card text-xs text-zono-muted hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  if (profile) {
                    await reportUser(profile.id, reportReason);
                    setReportSuccess(true);
                    setTimeout(() => {
                      setReportSuccess(false);
                      setReportModalOpen(false);
                    }, 1500);
                  }
                }}
                className="flex-1 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-xs font-bold text-black"
              >
                {reportSuccess ? 'Submitted!' : 'Submit Report'}
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
