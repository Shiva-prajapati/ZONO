'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Home,
  Phone,
  CircleDot,
  Search,
  User,
  Settings,
  LogOut,
  Crown,
} from 'lucide-react';
import { OurUniverseHeartIcon } from '@/components/universe/UniverseIcons';
import { Logo } from '@/components/ui/Logo';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';
import { InstallAppButton } from '@/components/pwa/InstallAppButton';
import { useAuth } from '@/lib/auth-context';
import { useConversations } from '@/lib/use-chat-queries';

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { currentUser, logout } = useAuth();
  const { data: conversations = [] } = useConversations(currentUser?.id);
  const totalUnread = conversations.reduce((sum, c) => sum + (c.unread_count || 0), 0);

  const navItems = [
    { label: 'Home', href: '/dashboard', icon: Home, badge: totalUnread },
    { label: 'Calls', href: '/calls', icon: Phone },
    { label: 'Our Universe', href: '/couple', icon: OurUniverseHeartIcon },
    { label: 'Moments', href: '/moments', icon: CircleDot },
    { label: 'Search People', href: '/search', icon: Search },
    { label: 'My Profile', href: '/profile', icon: User },
    { label: 'Settings', href: '/settings', icon: Settings },
  ];

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  return (
    <aside className="hidden lg:flex flex-col w-64 h-screen sticky top-0 bg-zono-surface/90 backdrop-blur-xl border-r border-zono-border p-5 select-none z-30">
      <div className="mb-7 pt-2 px-2">
        <Logo size="md" href="/dashboard" />
      </div>

      <nav className="flex-1 space-y-1.5 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href));

          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={true}
              className={`flex items-center justify-between px-4 py-3 rounded-2xl font-medium text-sm transition-colors group ${
                isActive
                  ? 'bg-[var(--zono-active-nav-bg)] text-zono-royalViolet font-bold'
                  : 'text-zono-muted hover:text-zono-ink hover:bg-zono-cardHover'
              }`}
            >
              <div className="flex items-center gap-3.5">
                <Icon
                  className={`w-5 h-5 transition-colors ${
                    isActive
                      ? 'text-zono-royalViolet'
                      : 'text-zono-muted group-hover:text-zono-neonPink'
                  }`}
                />
                <span>{item.label}</span>
              </div>
              {item.badge && item.badge > 0 ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--zono-primary-green)] text-[var(--zono-primary-green-ink)]">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              ) : null}
            </Link>
          );
        })}

        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-3.5 px-4 py-3 rounded-2xl font-medium text-sm text-zono-muted hover:text-red-500 hover:bg-red-500/10 transition-colors"
        >
          <LogOut className="w-5 h-5" />
          <span>Logout</span>
        </button>
      </nav>

      <div className="space-y-3 pt-3">
        <InstallAppButton variant="soft" label="Install ZONO App" className="w-full" />

        {currentUser && (
          <Link
            href="/profile"
            className="p-3 rounded-2xl bg-zono-card border border-zono-border flex items-center gap-3 hover:border-zono-neonPink/40 transition-colors"
          >
            <ProfileAvatar
              avatarUrl={currentUser.avatar_url}
              name={currentUser.display_name}
              size="sm"
              isOnline={true}
              showOnlineBadge={true}
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-zono-ink truncate">{currentUser.display_name}</div>
              <div className="text-[11px] text-zono-muted font-medium truncate">
                View Profile
              </div>
            </div>
          </Link>
        )}

        <div className="p-3 rounded-2xl bg-zono-surfaceLight/70 border border-zono-border flex items-center gap-3">
          <div className="flex items-center justify-center w-8 h-8 rounded-xl bg-zono-surfaceLight text-zono-royalViolet">
            <Crown className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-bold text-zono-ink">Private & Secure</div>
            <div className="text-[10px] text-zono-muted">Just for Two</div>
          </div>
        </div>
      </div>
    </aside>
  );
}
