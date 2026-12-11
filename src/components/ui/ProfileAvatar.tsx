'use client';

import React, { useState } from 'react';
import { ProfilePhoto } from './ProfilePhoto';

interface ProfileAvatarProps {
  ownerId?: string;
  viewDisabled?: boolean;
  avatarUrl?: string | null;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  isOnline?: boolean;
  showOnlineBadge?: boolean;
  className?: string;
  borderGradient?: boolean;
}

export function ProfileAvatar({
  ownerId,
  viewDisabled,
  avatarUrl,
  name = 'User',
  size = 'md',
  isOnline = false,
  showOnlineBadge = false,
  className = '',
  borderGradient = true,
}: ProfileAvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const sizeClasses = {
    xs: 'w-6 h-6 text-[10px]',
    sm: 'w-8 h-8 text-xs',
    md: 'w-10 h-10 text-sm',
    lg: 'w-12 h-12 text-base',
    xl: 'w-16 h-16 text-lg',
    '2xl': 'w-24 h-24 text-2xl',
  };

  const badgeSizes = {
    xs: 'w-1.5 h-1.5 ring-1',
    sm: 'w-2 h-2 ring-1.5',
    md: 'w-2.5 h-2.5 ring-2',
    lg: 'w-3 h-3 ring-2',
    xl: 'w-3.5 h-3.5 ring-2',
    '2xl': 'w-5 h-5 ring-3',
  };

  const initial = (name?.trim()?.charAt(0) || 'U').toUpperCase();

  return (
    <div
      className={`relative rounded-full select-none shrink-0 ${sizeClasses[size]} ${
        borderGradient
          ? 'p-[1.5px] bg-[#743B50] dark:bg-[#B76E79]'
          : ''
      } ${className}`}
    >
      <div className="w-full h-full rounded-full overflow-hidden bg-zono-card flex items-center justify-center">
        {avatarUrl && avatarUrl !== failedUrl ? (
          <ProfilePhoto
            ownerId={ownerId}
            viewDisabled={viewDisabled}
            src={avatarUrl}
            alt={name}
            onError={() => setFailedUrl(avatarUrl)}
            className="w-full h-full object-cover"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-[#743B50] text-[#FDF7F2] font-bold">
            {initial}
          </div>
        )}
      </div>

      {showOnlineBadge && isOnline && (
        <span
          className={`pointer-events-none absolute bottom-0 right-0 rounded-full bg-[#21C063] ring-zono-surface ${badgeSizes[size]}`}
          title="Active now"
        />
      )}
    </div>
  );
}
