'use client';

import React, { useState } from 'react';
import { User } from 'lucide-react';

interface ProfileAvatarProps {
  avatarUrl?: string | null;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  isOnline?: boolean;
  showOnlineBadge?: boolean;
  className?: string;
  borderGradient?: boolean;
}

export function ProfileAvatar({
  avatarUrl,
  name = 'User',
  size = 'md',
  isOnline = false,
  showOnlineBadge = false,
  className = '',
  borderGradient = true,
}: ProfileAvatarProps) {
  const [imageError, setImageError] = useState(false);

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
          ? 'p-[1.5px] bg-gradient-to-tr from-zono-royalViolet via-zono-neonPink to-zono-royalViolet'
          : ''
      } ${className}`}
    >
      <div className="w-full h-full rounded-full overflow-hidden bg-zono-card flex items-center justify-center">
        {avatarUrl && !imageError ? (
          <img
            src={avatarUrl}
            alt={name}
            onError={() => setImageError(true)}
            className="w-full h-full object-cover"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-zono-royalViolet/40 to-zono-deepPurple/50 text-white font-bold">
            {initial}
          </div>
        )}
      </div>

      {showOnlineBadge && isOnline && (
        <span
          className={`absolute bottom-0 right-0 rounded-full bg-emerald-500 ring-zono-midnight ${badgeSizes[size]}`}
          title="Active now"
        />
      )}
    </div>
  );
}
