'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Heart,
  ArrowRight,
  MessageCircle,
  Search,
  User,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';
import { useAuth } from '@/lib/auth-context';
import { useConversations } from '@/lib/use-chat-queries';

export default function DashboardPage() {
  const router = useRouter();
  const { currentUser } = useAuth();
  const { data: conversations = [] } = useConversations(currentUser?.id);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        {/* Welcome Back Banner */}
        <div className="relative rounded-3xl p-6 sm:p-8 bg-gradient-to-r from-zono-royalViolet/40 via-zono-deepPurple/70 to-zono-card border border-zono-border/80 backdrop-blur-xl overflow-hidden shadow-xl">
          <div className="relative z-10 max-w-xl">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2">
              <span>Welcome Back, {currentUser?.display_name || 'Friend'}!</span>
              <Heart className="w-6 h-6 text-zono-neonPink fill-current animate-pulse" />
            </h1>
            <p className="mt-1 text-sm sm:text-base text-pink-200/80 font-medium">
              Your Space. Your People. Your Moments.
            </p>
          </div>

          {/* Large Glowing Heart Visual on the right */}
          <div className="absolute top-1/2 -translate-y-1/2 right-6 sm:right-12 pointer-events-none opacity-85">
            <svg
              viewBox="0 0 120 120"
              className="w-28 h-28 sm:w-36 sm:h-36 heart-glow text-zono-neonPink"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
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

        {/* Main Grid: Left (Recent Chats & Special Search card), Right (Our Moments & My Profile) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column (5 cols): Recent Chats & Search Card */}
          <div className="lg:col-span-5 space-y-6">
            {/* Recent Chats Card */}
            <div className="rounded-3xl p-5 bg-zono-surface/70 border border-zono-border/70 backdrop-blur-xl shadow-lg">
              <div className="flex items-center justify-between mb-4 px-1">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <span>Recent Chats</span>
                  {conversations.length > 0 && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-zono-card border border-zono-border text-zono-muted">
                      {conversations.length}
                    </span>
                  )}
                </h2>
                <Link
                  href="/chat"
                  className="text-xs font-semibold text-zono-muted hover:text-zono-neonPink flex items-center gap-1 transition-colors"
                >
                  <span>View All</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              {/* Chat List or Real Empty State */}
              <div className="space-y-2">
                {conversations.length > 0 ? (
                  conversations.map((conv) => {
                    const other = conv.other_user;
                    const name = other?.display_name || 'Private Chat';
                    const lastText = conv.last_message?.content || 'Started a conversation';
                    const time = conv.last_message_at
                      ? new Date(conv.last_message_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '';

                    return (
                      <Link
                        key={conv.id}
                        href={`/chat/${conv.id}`}
                        className="flex items-center justify-between p-3 rounded-2xl bg-zono-card/60 hover:bg-zono-cardHover border border-zono-border/50 hover:border-zono-neonPink/30 transition-all group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <ProfileAvatar
                            avatarUrl={other?.avatar_url}
                            name={name}
                            size="md"
                            isOnline={other?.is_online}
                            showOnlineBadge={true}
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-zono-softWhite group-hover:text-zono-neonPink transition-colors truncate">
                              {name}
                            </div>
                            <div className="text-xs text-zono-muted truncate">{lastText}</div>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1 shrink-0 ml-2">
                          <span className="text-[11px] text-zono-muted/80">{time}</span>
                          {conv.unread_count && conv.unread_count > 0 ? (
                            <span className="w-5 h-5 flex items-center justify-center text-[10px] font-bold text-white bg-zono-neonPink rounded-full shadow-sm shadow-zono-neonPink/50">
                              {conv.unread_count}
                            </span>
                          ) : null}
                        </div>
                      </Link>
                    );
                  })
                ) : (
                  <div className="text-center py-8 p-4 rounded-2xl bg-zono-card/30 border border-zono-border/40 space-y-2">
                    <MessageCircle className="w-8 h-8 text-zono-muted mx-auto opacity-60" />
                    <p className="text-xs font-semibold text-white">No active conversations</p>
                    <p className="text-[11px] text-zono-muted">
                      Search for someone by their username to start chatting.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Find Someone Special Search Card */}
            <div className="rounded-3xl p-6 bg-gradient-to-br from-zono-card to-zono-deepPurple border border-zono-border/80 backdrop-blur-xl shadow-lg flex flex-col items-center text-center">
              <div className="w-12 h-12 rounded-2xl bg-zono-neonPink/15 border border-zono-neonPink/30 flex items-center justify-center text-zono-neonPink mb-3">
                <Heart className="w-6 h-6 fill-zono-neonPink/20" />
              </div>
              <h3 className="text-base font-bold text-white mb-1">Find Someone Special</h3>
              <p className="text-xs text-zono-muted mb-4 max-w-xs">
                Search real registered users by username and start a private one-to-one conversation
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

          {/* Right Column (7 cols): My Profile & Quick Actions */}
          <div className="lg:col-span-7 space-y-6">
            {/* My Profile Card */}
            <div className="rounded-3xl p-6 bg-zono-surface/70 border border-zono-border/70 backdrop-blur-xl shadow-lg">
              <div className="flex items-center justify-between mb-4 px-1">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <span>My Profile</span>
                  <User className="w-4 h-4 text-zono-neonPink" />
                </h2>
                <Link
                  href="/profile/edit"
                  className="px-3.5 py-1.5 rounded-full text-xs font-semibold text-white bg-zono-royalViolet hover:bg-zono-royalViolet/80 transition-colors"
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
                  <div className="text-base font-bold text-white truncate">
                    {currentUser?.display_name || 'My Profile'}
                  </div>
                  <div className="text-xs font-semibold text-zono-neonPink truncate">
                    @{currentUser?.username}
                  </div>
                  <div className="text-[11px] text-zono-muted">
                    Gender: <span className="text-white">{currentUser?.gender || 'Prefer not to say'}</span>
                  </div>
                  {currentUser?.bio ? (
                    <p className="text-xs text-zono-muted italic pt-1 truncate">
                      &ldquo;{currentUser.bio}&rdquo;
                    </p>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Quick Messaging Tips & Privacy Card */}
            <div className="rounded-3xl p-6 bg-gradient-to-br from-zono-card/90 to-zono-surface/90 border border-zono-border/80 backdrop-blur-xl shadow-lg space-y-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-zono-neonPink" />
                <span>Private One-to-One Messaging</span>
              </h3>
              <p className="text-xs text-zono-muted leading-relaxed">
                Connect instantly with real registered users. Photos, messages, and typing statuses are updated in real-time. Full-screen WhatsApp-style conversations ensure focused and private communication.
              </p>
              <div className="pt-2 flex flex-wrap gap-2.5">
                <Link
                  href="/search"
                  className="px-4 py-2 rounded-xl bg-zono-surface hover:bg-zono-cardHover text-xs font-semibold text-white border border-zono-border/80 flex items-center gap-1.5 transition-colors"
                >
                  <Search className="w-3.5 h-3.5 text-zono-neonPink" />
                  <span>Find People</span>
                </Link>
                <Link
                  href="/chat"
                  className="px-4 py-2 rounded-xl neon-btn-primary text-xs font-semibold text-white flex items-center gap-1.5 shadow-md"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Open Chats</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
