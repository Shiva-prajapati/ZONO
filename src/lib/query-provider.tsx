'use client';

import React, { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

export function ReactQueryProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 1000 * 30, // 30 seconds fresh
            gcTime: 1000 * 60 * 10, // 10 minutes cache
            refetchOnWindowFocus: true,
            refetchOnReconnect: true,
            retry: 2,
            retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 10000),
          },
        },
      })
  );

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

// Global query keys definitions for type-safe caching & invalidation
export const queryKeys = {
  conversations: (userId: string) => ['conversations', userId] as const,
  conversation: (convId: string) => ['conversation', convId] as const,
  messages: (convId: string) => ['messages', convId] as const,
  profile: (userId: string) => ['profile', userId] as const,
  userSearch: (query: string, currentUserId?: string) => ['userSearch', query, currentUserId || ''] as const,
  blockedUsers: (userId: string) => ['blockedUsers', userId] as const,
};
