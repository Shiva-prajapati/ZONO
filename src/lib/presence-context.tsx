'use client';

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { useAuth } from '@/lib/auth-context';
import { chatService, PresenceEntry } from '@/lib/chat-service';
import { isDbOnlineFresh } from '@/lib/presence-utils';

interface PresenceContextType {
  onlineUsers: Map<string, PresenceEntry[]>;
  presenceSynced: boolean;
  isUserOnline: (
    userId?: string,
    showOnlineStatus?: boolean,
    fallbackOnline?: boolean,
    fallbackLastSeenAt?: string | null
  ) => boolean;
  getUserActivity: (userId?: string, conversationId?: string) => 'idle' | 'typing' | 'recording_audio';
  getLastSeenOverride: (userId?: string) => string | undefined;
}

const PresenceContext = createContext<PresenceContextType | undefined>(undefined);

export function PresenceProvider({ children }: { children: React.ReactNode }) {
  const { currentUser } = useAuth();
  const [onlineUsers, setOnlineUsers] = useState<Map<string, PresenceEntry[]>>(new Map());
  const [presenceSynced, setPresenceSynced] = useState(false);
  const [lastSeenOverrides, setLastSeenOverrides] = useState<Map<string, string>>(new Map());
  const prevOnlineIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!currentUser?.id) {
      setOnlineUsers(new Map());
      setPresenceSynced(false);
      prevOnlineIdsRef.current = new Set();
      return;
    }

    const leave = chatService.joinGlobalPresence(currentUser.id, (map, meta) => {
      const nextMap = new Map(map);
      const nextOnlineIds = new Set<string>();
      nextMap.forEach((entries, uid) => {
        if (entries && entries.length > 0) nextOnlineIds.add(uid);
      });

      // Record immediate offline timestamp whenever any peer leaves foreground presence
      const prevIds = prevOnlineIdsRef.current;
      const justLeft: string[] = [];
      prevIds.forEach((uid) => {
        if (!nextOnlineIds.has(uid)) justLeft.push(uid);
      });
      if (justLeft.length > 0) {
        const nowIso = new Date().toISOString();
        setLastSeenOverrides((prev) => {
          const copy = new Map(prev);
          justLeft.forEach((uid) => copy.set(uid, nowIso));
          return copy;
        });
      }
      prevOnlineIdsRef.current = nextOnlineIds;

      setOnlineUsers((prev) => {
        if (prev.size === nextMap.size) {
          let identical = true;
          nextMap.forEach((nextEntries, uid) => {
            if (!identical) return;
            const prevEntries = prev.get(uid);
            if (!prevEntries || prevEntries.length !== nextEntries.length) {
              identical = false;
              return;
            }
            for (let i = 0; i < nextEntries.length; i++) {
              if (
                prevEntries[i]?.activity !== nextEntries[i]?.activity ||
                prevEntries[i]?.conversationId !== nextEntries[i]?.conversationId ||
                prevEntries[i]?.deviceId !== nextEntries[i]?.deviceId
              ) {
                identical = false;
                break;
              }
            }
          });
          if (identical) return prev;
        }
        return nextMap;
      });
      if (meta?.synced) {
        setPresenceSynced(true);
      } else if (meta?.offlineSelf) {
        setPresenceSynced(false);
      }
    });

    return () => {
      leave();
      setPresenceSynced(false);
    };
  }, [currentUser?.id]);

  const isUserOnline = useCallback(
    (
      userId?: string,
      showOnlineStatus = true,
      fallbackOnline = false,
      fallbackLastSeenAt?: string | null
    ) => {
      if (!userId || showOnlineStatus === false) return false;
      const entries = onlineUsers.get(userId);
      if (entries && entries.length > 0) return true;

      // Once Realtime Presence is synchronized, trust live channel state exclusively
      if (presenceSynced) return false;

      // Before Realtime finishes connecting, honor DB status only if heartbeat is fresh (<45s)
      return isDbOnlineFresh(fallbackOnline, fallbackLastSeenAt, showOnlineStatus);
    },
    [onlineUsers, presenceSynced]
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

  const getLastSeenOverride = useCallback(
    (userId?: string) => (userId ? lastSeenOverrides.get(userId) : undefined),
    [lastSeenOverrides]
  );

  return (
    <PresenceContext.Provider
      value={{ onlineUsers, presenceSynced, isUserOnline, getUserActivity, getLastSeenOverride }}
    >
      {children}
    </PresenceContext.Provider>
  );
}

export function usePresence() {
  const ctx = useContext(PresenceContext);
  if (!ctx) throw new Error('usePresence must be used within PresenceProvider');
  return ctx;
}
