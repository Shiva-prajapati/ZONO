'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { useAuth } from '@/lib/auth-context';
import { chatService, PresenceEntry } from '@/lib/chat-service';

interface PresenceContextType {
  onlineUsers: Map<string, PresenceEntry[]>;
  isUserOnline: (userId?: string, showOnlineStatus?: boolean, fallbackOnline?: boolean) => boolean;
  getUserActivity: (userId?: string, conversationId?: string) => 'idle' | 'typing' | 'recording_audio';
}

const PresenceContext = createContext<PresenceContextType | undefined>(undefined);

export function PresenceProvider({ children }: { children: React.ReactNode }) {
  const { currentUser } = useAuth();
  const [onlineUsers, setOnlineUsers] = useState<Map<string, PresenceEntry[]>>(new Map());

  useEffect(() => {
    if (!currentUser?.id) {
      setOnlineUsers(new Map());
      return;
    }

    const leave = chatService.joinGlobalPresence(currentUser.id, (map) => {
      setOnlineUsers(new Map(map));
    });

    return () => {
      leave();
    };
  }, [currentUser?.id]);

  const isUserOnline = useCallback(
    (userId?: string, showOnlineStatus = true, fallbackOnline = false) => {
      if (!userId || showOnlineStatus === false) return false;
      const entries = onlineUsers.get(userId);
      if (entries && entries.length > 0) return true;
      return Boolean(fallbackOnline);
    },
    [onlineUsers]
  );

  const getUserActivity = useCallback(
    (userId?: string, conversationId?: string): 'idle' | 'typing' | 'recording_audio' => {
      if (!userId) return 'idle';
      const entries = onlineUsers.get(userId) || [];
      for (const e of entries) {
        if (conversationId && e.conversationId && e.conversationId !== conversationId) continue;
        if (e.activity === 'recording_audio') return 'recording_audio';
        if (e.activity === 'typing') return 'typing';
      }
      return 'idle';
    },
    [onlineUsers]
  );

  return (
    <PresenceContext.Provider value={{ onlineUsers, isUserOnline, getUserActivity }}>
      {children}
    </PresenceContext.Provider>
  );
}

export function usePresence() {
  const ctx = useContext(PresenceContext);
  if (!ctx) throw new Error('usePresence must be used within PresenceProvider');
  return ctx;
}
