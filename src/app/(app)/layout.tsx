import React from 'react';
import './app.css';
import { AuthProvider } from '@/lib/auth-context';
import { ReactQueryProvider } from '@/lib/query-provider';
import { PresenceProvider } from '@/lib/presence-context';
import { CallProvider } from '@/lib/call-context';
import { AppCallOverlay } from '@/components/call/AppCallOverlay';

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
