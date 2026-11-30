'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Shield,
  User,
  Ban,
  Bell,
  Lock,
  ChevronRight,
  Heart,
  Smartphone,
  LogOut,
  Trash2,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { useAuth } from '@/lib/auth-context';

export default function SettingsPage() {
  const router = useRouter();
  const { logout } = useAuth();

  const settingSections = [
    {
      title: 'Privacy & Visibility',
      description: 'Manage discoverability, online status, and read receipts',
      href: '/settings/privacy',
      icon: Shield,
      color: 'text-zono-neonPink bg-zono-neonPink/10',
    },
    {
      title: 'Blocked Contacts',
      description: 'Review and manage blocked users',
      href: '/settings/blocked',
      icon: Ban,
      color: 'text-red-400 bg-red-500/10',
    },
    {
      title: 'Account & Security',
      description: 'Active sessions, credentials, and account deletion',
      href: '/settings/account',
      icon: Lock,
      color: 'text-zono-royalViolet bg-zono-royalViolet/10',
    },
    {
      title: 'Edit Profile Information',
      description: 'Change name, username, bio, and profile picture',
      href: '/profile/edit',
      icon: User,
      color: 'text-purple-300 bg-purple-500/10',
    },
  ];

  return (
    <DashboardLayout>
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <span>Settings</span>
            <Heart className="w-5 h-5 text-zono-neonPink" />
          </h1>
          <p className="text-xs text-zono-muted">
            Configure your privacy, account protection, and messaging preferences.
          </p>
        </div>

        {/* Setting Links */}
        <div className="space-y-3">
          {settingSections.map((section) => {
            const Icon = section.icon;
            return (
              <Link
                key={section.href}
                href={section.href}
                className="flex items-center justify-between p-4 rounded-2xl bg-zono-surface/80 border border-zono-border/70 hover:border-zono-neonPink/40 transition-all shadow-md group"
              >
                <div className="flex items-center gap-4">
                  <div className={`w-11 h-11 rounded-2xl flex items-center justify-center ${section.color}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-white group-hover:text-zono-neonPink transition-colors">
                      {section.title}
                    </h3>
                    <p className="text-xs text-zono-muted">{section.description}</p>
                  </div>
                </div>

                <ChevronRight className="w-5 h-5 text-zono-muted group-hover:text-white group-hover:translate-x-0.5 transition-all" />
              </Link>
            );
          })}
        </div>

        {/* Quick Logout Button */}
        <div className="pt-4">
          <button
            onClick={async () => {
              await logout();
              router.push('/login');
            }}
            className="w-full p-4 rounded-2xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out of All Sessions</span>
          </button>
        </div>
      </div>
    </DashboardLayout>
  );
}
