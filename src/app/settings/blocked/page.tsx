'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Ban, Shield, CheckCircle } from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { useAuth } from '@/lib/auth-context';
import { chatService } from '@/lib/chat-service';
import { Profile } from '@/types/database';

export default function BlockedUsersPage() {
  const router = useRouter();
  const { blockedUserIds, unblockUser } = useAuth();
  const [blockedProfiles, setBlockedProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchBlocked = async () => {
      setLoading(true);
      const list: Profile[] = [];
      for (const id of blockedUserIds) {
        const p = await chatService.getProfileById(id);
        if (p) list.push(p);
      }
      setBlockedProfiles(list);
      setLoading(false);
    };
    fetchBlocked();
  }, [blockedUserIds]);

  const handleUnblock = async (userId: string) => {
    await unblockUser(userId);
  };

  return (
    <DashboardLayout>
      <div className="max-w-2xl mx-auto space-y-6">
        <button
          onClick={() => router.back()}
          className="inline-flex items-center gap-1.5 text-xs text-zono-muted hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to settings</span>
        </button>

        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <span>Blocked Contacts</span>
            <Ban className="w-5 h-5 text-red-400" />
          </h1>
          <p className="text-xs text-zono-muted">
            Blocked contacts cannot send you messages or view your online status.
          </p>
        </div>

        {loading ? (
          <div className="py-12 flex justify-center">
            <div className="w-8 h-8 rounded-full border-2 border-zono-neonPink border-t-transparent animate-spin" />
          </div>
        ) : blockedProfiles.length === 0 ? (
          <div className="text-center py-16 p-8 rounded-3xl bg-zono-surface/60 border border-zono-border/60 space-y-3">
            <div className="w-12 h-12 mx-auto rounded-full bg-zono-card flex items-center justify-center text-zono-muted">
              <Shield className="w-6 h-6 text-emerald-400" />
            </div>
            <h3 className="text-base font-bold text-white">No blocked users</h3>
            <p className="text-xs text-zono-muted max-w-sm mx-auto">
              You haven't blocked any accounts. Any users you block from chats or profiles will show up here.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {blockedProfiles.map((user) => (
              <div
                key={user.id}
                className="flex items-center justify-between p-4 rounded-2xl bg-zono-surface/80 border border-zono-border/70 shadow-md"
              >
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full overflow-hidden border border-zono-border">
                    <img
                      src={
                        user.avatar_url ||
                        'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&auto=format&fit=crop&q=80'
                      }
                      alt={user.display_name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div>
                    <div className="font-bold text-sm text-white">{user.display_name}</div>
                    <div className="text-xs text-zono-neonPink">@{user.username}</div>
                  </div>
                </div>

                <button
                  onClick={() => handleUnblock(user.id)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-zono-card hover:bg-zono-cardHover border border-zono-border text-zono-softWhite transition-colors"
                >
                  Unblock
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
