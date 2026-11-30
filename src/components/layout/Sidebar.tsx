'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Home,
  Search,
  MessageCircle,
  User,
  Settings,
  LogOut,
  Crown,
} from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';
import { useAuth } from '@/lib/auth-context';

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { currentUser, logout } = useAuth();

  const navItems = [
    { label: 'Home', href: '/dashboard', icon: Home },
    { label: 'Search People', href: '/search', icon: Search },
    { label: 'My Chats', href: '/chat', icon: MessageCircle },
    { label: 'My Profile', href: '/profile', icon: User },
    { label: 'Settings', href: '/settings', icon: Settings },
  ];

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  return (
    <aside className="hidden lg:flex flex-col w-64 h-screen sticky top-0 bg-zono-midnight/90 backdrop-blur-xl border-r border-zono-border/50 p-5 select-none z-30">
      {/* Brand Logo */}
      <div className="mb-8 pt-2 px-2">
        <Logo size="md" href="/dashboard" />
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 space-y-1.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href));

          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={true}
              className={`flex items-center justify-between px-4 py-3 rounded-2xl font-medium text-sm transition-all duration-200 group ${
                isActive
                  ? 'bg-gradient-to-r from-zono-royalViolet to-zono-deepPurple text-white shadow-lg shadow-zono-royalViolet/25 border border-zono-neonPink/30'
                  : 'text-zono-muted hover:text-zono-softWhite hover:bg-zono-surface/60'
              }`}
            >
              <div className="flex items-center gap-3.5">
                <Icon
                  className={`w-5 h-5 transition-colors ${
                    isActive ? 'text-zono-softWhite' : 'text-zono-muted group-hover:text-zono-neonPink'
                  }`}
                />
                <span>{item.label}</span>
              </div>
            </Link>
          );
        })}

        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-3.5 px-4 py-3 rounded-2xl font-medium text-sm text-zono-muted hover:text-red-400 hover:bg-red-500/10 transition-colors"
        >
          <LogOut className="w-5 h-5" />
          <span>Logout</span>
        </button>
      </nav>

      {/* User Status Card */}
      {currentUser && (
        <div className="mb-4 p-3 rounded-2xl bg-zono-surface/80 border border-zono-border/60 flex items-center gap-3">
          <ProfileAvatar
            avatarUrl={currentUser.avatar_url}
            name={currentUser.display_name}
            size="sm"
            isOnline={true}
            showOnlineBadge={true}
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-white truncate">{currentUser.display_name}</div>
            <div className="text-[11px] text-zono-neonPink font-medium truncate">@{currentUser.username}</div>
          </div>
        </div>
      )}

      {/* Bottom Premium Card */}
      <div className="p-3.5 rounded-2xl bg-gradient-to-br from-zono-card to-zono-deepPurple border border-zono-border/80 shadow-inner flex items-center gap-3">
        <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400">
          <Crown className="w-5 h-5" />
        </div>
        <div>
          <div className="text-xs font-bold text-white">Premium</div>
          <div className="text-[11px] text-zono-muted">Privacy First</div>
        </div>
      </div>
    </aside>
  );
}
