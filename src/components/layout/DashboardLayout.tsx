'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  Search,
  MessageCircle,
  User,
} from 'lucide-react';
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
import { useAuth } from '@/lib/auth-context';

export function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { isLoading } = useAuth();
  const pathname = usePathname();

  const mobileNavItems = [
    { label: 'Home', href: '/dashboard', icon: Home },
    { label: 'Search', href: '/search', icon: Search },
    { label: 'Chats', href: '/chat', icon: MessageCircle },
    { label: 'Profile', href: '/profile', icon: User },
  ];

  // Hide mobile bottom navigation bar when inside an active chat conversation
  const isInActiveChat = pathname.startsWith('/chat/') && pathname !== '/chat';

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-zono-midnight text-zono-softWhite">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-full border-2 border-zono-neonPink border-t-transparent animate-spin" />
          <div className="text-xs font-medium text-zono-muted tracking-wider">Loading your space...</div>
        </div>
      </div>
    );
  }

  const isChatRoute = pathname.startsWith('/chat');

  return (
    <div className="flex h-screen w-screen bg-zono-midnight text-zono-softWhite overflow-hidden">
      {/* Desktop Sidebar (hidden on mobile, visible lg+) */}
      <Sidebar />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Only show global header on non-chat pages */}
        {!isChatRoute && <Header />}

        <main
          className={`flex-1 min-w-0 ${
            isChatRoute
              ? 'p-0 m-0 w-full h-full overflow-hidden'
              : 'p-3 sm:p-5 md:p-6 lg:p-8 max-w-7xl mx-auto w-full overflow-y-auto pb-20 lg:pb-8'
          }`}
        >
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (hidden on desktop, and HIDDEN when inside an active conversation) */}
      {!isInActiveChat && (
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-zono-midnight/95 backdrop-blur-xl border-t border-zono-border/70 px-2 py-1.5 flex items-center justify-around shadow-2xl safe-bottom">
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href));

            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                className={`flex flex-col items-center justify-center py-1.5 px-3 rounded-2xl transition-all duration-200 ${
                  isActive
                    ? 'text-zono-neonPink font-bold scale-105'
                    : 'text-zono-muted hover:text-white font-medium'
                }`}
              >
                <div className="relative">
                  <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.5]' : 'stroke-[1.75]'}`} />
                  {isActive && (
                    <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-zono-neonPink shadow-[0_0_8px_#F02C9B]" />
                  )}
                </div>
                <span className="text-[10px] mt-1">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
