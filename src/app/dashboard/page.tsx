'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import {
  Heart,
  ArrowRight,
  MessageCircle,
  Search,
  User,
  Calendar,
  Sparkles,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';
import { InstallBanner } from '@/components/pwa/InstallBanner';
import { useAuth } from '@/lib/auth-context';
import { usePresence } from '@/lib/presence-context';
import { useConversations, useCoupleSpace } from '@/lib/use-chat-queries';

function calcDaysBetween(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const start = new Date(dateStr);
  if (Number.isNaN(start.getTime())) return null;
  const diff = Date.now() - start.getTime();
  return Math.max(1, Math.floor(diff / (1000 * 60 * 60 * 24)) + 1);
}

export default function DashboardPage() {
  const { currentUser, settings } = useAuth();
  const { isUserOnline } = usePresence();
  const { data: conversations = [] } = useConversations(currentUser?.id, {
    soundEnabled: settings.sound_enabled,
    vibrationEnabled: settings.vibration_enabled,
  });
  const { data: coupleData } = useCoupleSpace(currentUser?.id);

  const couple = coupleData?.couple;
  const daysTogether = useMemo(() => calcDaysBetween(couple?.anniversary_date), [couple?.anniversary_date]);
  const partnerName = useMemo(() => {
    if (!couple || !currentUser) return null;
    const nick =
      couple.user1_id === currentUser.id ? couple.nickname_for_user2 : couple.nickname_for_user1;
    return nick || couple.partner?.display_name || null;
  }, [couple, currentUser]);

  return (
    <DashboardLayout>
      <div className="space-y-5">
        {/* Compact Dismissible PWA Install Banner */}
        <InstallBanner />

        {/* Welcome Back Romantic Banner */}
        <div className="relative rounded-3xl p-6 sm:p-8 bg-gradient-to-r from-zono-deepPurple via-zono-surface to-zono-card border border-zono-border backdrop-blur-xl overflow-hidden shadow-lg">
          <div className="relative z-10 max-w-xl space-y-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-zono-ink flex flex-wrap items-center gap-2">
              <span>Welcome Back, {currentUser?.display_name || 'Friend'}!</span>
              <Heart className="w-6 h-6 text-zono-neonPink fill-current animate-pulse" />
            </h1>
            <p className="text-sm sm:text-base text-zono-neonPink font-semibold">
              {couple?.welcome_note || 'Your Space. Your People. Your Moments.'}
            </p>
            {daysTogether && partnerName && (
              <Link
                href="/couple"
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-zono-card/90 border border-zono-neonPink/30 text-xs font-bold text-zono-ink shadow-sm hover:border-zono-neonPink transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-zono-neonPink" />
                <span>
                  {daysTogether} {daysTogether === 1 ? 'Day' : 'Days'} with {partnerName} ❤️
                </span>
              </Link>
            )}
          </div>

          <div className="hidden sm:block absolute top-1/2 -translate-y-1/2 right-6 sm:right-12 pointer-events-none opacity-85">
            <svg viewBox="0 0 120 120" className="w-28 h-28 sm:w-32 sm:h-32 heart-glow" fill="none">
              <path
                d="M60 100C60 100 15 70 15 37.5C15 20 28 10 45 15C54 18 60 27 60 27C60 27 66 18 75 15C92 10 105 20 105 37.5C105 70 60 100 60 100Z"
                stroke="url(#bannerHeartGrad)"
                strokeWidth="4"
                strokeLinecap="round"
              />
              <defs>
                <linearGradient id="bannerHeartGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#8B2BE2" />
                  <stop offset="50%" stopColor="#F02C9B" />
                  <stop offset="100%" stopColor="#FF66C4" />
                </linearGradient>
              </defs>
            </svg>
          </div>
        </div>

        {/* Main Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column (5 cols) */}
          <div className="lg:col-span-5 space-y-6">
            {/* Recent Chats */}
            <div className="rounded-3xl p-5 bg-zono-surface border border-zono-border backdrop-blur-xl shadow-lg">
              <div className="flex items-center justify-between mb-4 px-1">
                <h2 className="text-base font-bold text-zono-ink flex items-center gap-2">
                  <span>Recent Chats</span>
                  {conversations.length > 0 && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-zono-surfaceLight border border-zono-border text-zono-muted">
                      {conversations.length}
                    </span>
                  )}
                </h2>
                <Link
                  href="/chat"
                  className="text-xs font-semibold text-zono-neonPink hover:underline flex items-center gap-1"
                >
                  <span>View All</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="space-y-2">
                {conversations.length > 0 ? (
                  conversations.map((conv) => {
                    const other = conv.other_user;
                    const name = conv.partner_nickname || other?.display_name || 'Private Chat';
                    const lastText = conv.last_message?.content || 'Started a conversation';
                    const time = conv.last_message_at
                      ? new Date(conv.last_message_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '';
                    const online = isUserOnline(other?.id, other?.show_online_status, other?.is_online);

                    return (
                      <Link
                        key={conv.id}
                        href={`/chat/${conv.id}`}
                        className="flex items-center justify-between p-3 rounded-2xl bg-zono-card hover:bg-zono-cardHover border border-zono-border hover:border-zono-neonPink/40 transition-all group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <ProfileAvatar
                            avatarUrl={other?.avatar_url}
                            name={name}
                            size="md"
                            isOnline={online}
                            showOnlineBadge={true}
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-zono-ink group-hover:text-zono-neonPink transition-colors truncate">
                              {name}
                            </div>
                            <div className="text-xs text-zono-muted truncate">{lastText}</div>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1 shrink-0 ml-2">
                          <span className="text-[11px] text-zono-muted">{time}</span>
                          {conv.unread_count && conv.unread_count > 0 ? (
                            <span className="w-5 h-5 flex items-center justify-center text-[10px] font-bold text-white bg-zono-neonPink rounded-full shadow">
                              {conv.unread_count}
                            </span>
                          ) : null}
                        </div>
                      </Link>
                    );
                  })
                ) : (
                  <div className="text-center py-8 p-4 rounded-2xl bg-zono-surfaceLight/60 border border-zono-border space-y-2">
                    <MessageCircle className="w-8 h-8 text-zono-muted mx-auto opacity-60" />
                    <p className="text-xs font-semibold text-zono-ink">No active conversations</p>
                    <p className="text-[11px] text-zono-muted">
                      Search for your partner by username to start chatting.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Find Someone Special */}
            <div className="rounded-3xl p-6 bg-gradient-to-br from-zono-card to-zono-deepPurple border border-zono-border backdrop-blur-xl shadow-lg flex flex-col items-center text-center">
              <div className="w-12 h-12 rounded-2xl bg-zono-neonPink/15 border border-zono-neonPink/30 flex items-center justify-center text-zono-neonPink mb-3">
                <Heart className="w-6 h-6 fill-zono-neonPink/20" />
              </div>
              <h3 className="text-base font-bold text-zono-ink mb-1">Find Someone Special</h3>
              <p className="text-xs text-zono-muted mb-4 max-w-xs">
                Search registered users by username and start your private space together
              </p>
              <Link
                href="/search"
                className="neon-btn-primary px-6 py-2.5 rounded-full text-xs font-bold text-white flex items-center gap-1.5 shadow-md"
              >
                <span>Search People</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {/* Right Column (7 cols): Couple Space Widget & My Profile */}
          <div className="lg:col-span-7 space-y-6">
            {/* Couple Space Card */}
            <div className="rounded-3xl p-6 bg-gradient-to-br from-zono-surface via-zono-card to-zono-surfaceLight border border-zono-border shadow-lg space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-zono-ink flex items-center gap-2">
                  <Heart className="w-4 h-4 text-zono-neonPink fill-current" />
                  <span>{couple?.couple_title || 'Our Couple Space'}</span>
                </h2>
                <Link
                  href="/couple"
                  className="px-3.5 py-1.5 rounded-full text-xs font-semibold neon-btn-primary text-white shadow"
                >
                  Open Space
                </Link>
              </div>

              {couple?.partner ? (
                <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-2xl bg-zono-midnight/70 border border-zono-border">
                  <div className="flex items-center -space-x-3">
                    <ProfileAvatar avatarUrl={currentUser?.avatar_url} name={currentUser?.display_name} size="lg" />
                    <div className="w-7 h-7 rounded-full neon-btn-primary flex items-center justify-center z-10 ring-2 ring-zono-surface">
                      <Heart className="w-3.5 h-3.5 text-white fill-current" />
                    </div>
                    <ProfileAvatar avatarUrl={couple.partner.avatar_url} name={partnerName || couple.partner.display_name} size="lg" />
                  </div>
                  <div className="flex-1 text-center sm:text-left">
                    <div className="text-sm font-bold text-zono-ink">
                      {currentUser?.display_name} &amp; {partnerName || couple.partner.display_name}
                    </div>
                    <div className="text-xs text-zono-muted mt-0.5 flex flex-wrap items-center justify-center sm:justify-start gap-3">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-zono-neonPink" />
                        {daysTogether ? `${daysTogether} days together` : 'Set your anniversary date'}
                      </span>
                      <span>• {coupleData?.notes?.length || 0} love notes</span>
                      <span>• {coupleData?.moments?.length || 0} moments</span>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-zono-muted">
                  Connect with your partner in chat, then unlock your shared couple timeline, love notes, anniversary countdown, and private photo gallery.
                </p>
              )}
            </div>

            {/* My Profile Card */}
            <div className="rounded-3xl p-6 bg-zono-surface border border-zono-border backdrop-blur-xl shadow-lg">
              <div className="flex items-center justify-between mb-4 px-1">
                <h2 className="text-base font-bold text-zono-ink flex items-center gap-2">
                  <span>My Profile</span>
                  <User className="w-4 h-4 text-zono-neonPink" />
                </h2>
                <Link
                  href="/profile/edit"
                  className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-zono-royalViolet text-white hover:opacity-90 transition-opacity"
                >
                  Edit Profile
                </Link>
              </div>

              <div className="flex items-center gap-4 p-2">
                <ProfileAvatar
                  avatarUrl={currentUser?.avatar_url}
                  name={currentUser?.display_name || 'My Profile'}
                  size="xl"
                  isOnline={true}
                  showOnlineBadge={true}
                  className="shadow-md shrink-0"
                />

                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="text-base font-bold text-zono-ink truncate">
                    {currentUser?.display_name || 'My Profile'}
                  </div>
                  <div className="text-xs font-semibold text-zono-neonPink truncate">
                    @{currentUser?.username}
                  </div>
                  <div className="text-[11px] text-zono-muted">
                    Gender: <span className="text-zono-ink font-medium">{currentUser?.gender || 'Prefer not to say'}</span>
                  </div>
                  {currentUser?.bio ? (
                    <p className="text-xs text-zono-muted italic pt-1 truncate">
                      &ldquo;{currentUser.bio}&rdquo;
                    </p>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
