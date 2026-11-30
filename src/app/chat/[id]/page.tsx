'use client';

import React, { Suspense } from 'react';
import { useParams } from 'next/navigation';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ChatView } from '@/components/chat/ChatView';

export default function DirectChatPage() {
  const params = useParams();
  const conversationId = params.id as string;

  return (
    <DashboardLayout>
      <Suspense
        fallback={
          <div className="py-20 flex justify-center items-center">
            <div className="w-8 h-8 rounded-full border-2 border-zono-neonPink border-t-transparent animate-spin" />
          </div>
        }
      >
        <ChatView conversationId={conversationId} />
      </Suspense>
    </DashboardLayout>
  );
}
