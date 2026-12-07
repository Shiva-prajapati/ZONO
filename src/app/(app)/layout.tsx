import React from 'react';
import dynamic from 'next/dynamic';
import './app.css';
import { AuthProvider } from '@/lib/auth-context';
import { ReactQueryProvider } from '@/lib/query-provider';
import { PresenceProvider } from '@/lib/presence-context';
import { CallProvider } from '@/lib/call-context';

const AppCallOverlay = dynamic(
  () => import('@/components/call/AppCallOverlay').then((m) => m.AppCallOverlay),
  { ssr: false }
);

export default function AppGroupLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ReactQueryProvider>
      <AuthProvider>
        <PresenceProvider>
          <CallProvider>
            {children}
            <AppCallOverlay />
          </CallProvider>
        </PresenceProvider>
      </AuthProvider>
    </ReactQueryProvider>
  );
}
