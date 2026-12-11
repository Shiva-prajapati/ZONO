'use client';

import Link from 'next/link';
import { Calendar, Camera, CheckCheck, ChevronRight, CircleDot, Edit3, Heart, Palette, Phone, Radio, Shield, User } from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';
import { ThemeSelector } from '@/components/ui/ThemeSelector';
import { InstallAppButton } from '@/components/pwa/InstallAppButton';
import { useAuth } from '@/lib/auth-context';
import { usePresence } from '@/lib/presence-context';
import './profile.css';

export default function MyProfilePage() {
  const { currentUser } = useAuth();
  const { isUserOnline } = usePresence();
  const online = isUserOnline(currentUser?.id, currentUser?.show_online_status, currentUser?.is_online, currentUser?.last_seen_at);
  const joined = currentUser?.created_at && new Date(currentUser.created_at);
  const details = [
    { icon: Calendar, label: 'Joined', value: joined && Number.isFinite(joined.getTime()) ? joined.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—' },
    { icon: Phone, label: 'Private phone', value: currentUser?.phone || '—' },
    { icon: User, label: 'Gender', value: currentUser?.gender || 'Prefer not to say' },
  ];
  const visibility = [
    { icon: Radio, label: 'Discoverable', value: currentUser?.discoverable ? 'Enabled' : 'Hidden' },
    { icon: CircleDot, label: 'Online status', value: currentUser?.show_online_status ? 'Visible' : 'Hidden' },
    { icon: CheckCheck, label: 'Read receipts', value: currentUser?.show_read_receipts ? 'Enabled' : 'Disabled' },
  ];

  return (
    <DashboardLayout>
      <article className="profile-scene">
        <div className="profile-content">
          <header className="profile-identity">
            <div className="profile-portrait">
              <ProfileAvatar avatarUrl={currentUser?.avatar_url} name={currentUser?.display_name}
                size="2xl" borderGradient={false} isOnline={online} showOnlineBadge />
              <Link href="/profile/edit" aria-label="Change profile photo" className="profile-camera"><Camera size={17} /></Link>
            </div>
            <h1>{currentUser?.display_name}</h1>
            {currentUser?.bio && <p className="profile-bio">{currentUser.bio}</p>}
            <span className="profile-presence" data-online={online}>
              {currentUser?.show_online_status === false ? 'Status hidden' : online ? 'Online' : 'Offline'}
            </span>
          </header>
          <div className="profile-divider" aria-hidden="true"><Heart size={16} /></div>
          <dl className="profile-details">
            {details.map(({ icon: Icon, label, value }) => <div key={label}>
              <dt><Icon size={17} />{label}</dt><dd>{value}</dd>
            </div>)}
          </dl>
          <dl className="profile-visibility">
            {visibility.map(({ icon: Icon, label, value }) => <div key={label}>
              <dt><Icon size={21} />{label}</dt><dd>{value}</dd>
            </div>)}
          </dl>
          <section className="profile-themes" aria-labelledby="theme-heading">
            <h2 id="theme-heading"><Palette size={18} />Theme Preference</h2>
            <ThemeSelector />
          </section>
          <div className="profile-links">
            <Link href="/couple" className="profile-universe">
              <Heart /><span><strong>Our Universe</strong><small>Your private space together</small></span><ChevronRight />
            </Link>
            <Link href="/settings/privacy">
              <Shield /><span><strong>Privacy Settings</strong><small>Control your data and visibility</small></span><ChevronRight />
            </Link>
          </div>
          <div className="profile-actions">
            <Link href="/profile/edit" className="neon-btn-primary"><Edit3 size={16} />Edit Profile</Link>
            <InstallAppButton variant="soft" label="Install ZONO App on Device" />
          </div>
        </div>
      </article>
    </DashboardLayout>
  );
}
