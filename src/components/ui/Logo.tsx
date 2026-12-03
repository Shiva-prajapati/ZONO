'use client';

import React from 'react';
import Link from 'next/link';

interface LogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
  className?: string;
  textClassName?: string;
  href?: string;
}

export function Logo({
  size = 'md',
  showText = true,
  className = '',
  textClassName = '',
  href = '/',
}: LogoProps) {
  const iconSizes = {
    sm: 'w-7 h-7',
    md: 'w-8 h-8',
    lg: 'w-11 h-11',
    xl: 'w-14 h-14',
  };

  const textSizes = {
    sm: 'text-xl tracking-wide',
    md: 'text-2xl tracking-wide',
    lg: 'text-3xl tracking-wide',
    xl: 'text-4xl tracking-wide',
  };

  const content = (
    <div className={`flex items-center gap-2 select-none ${className}`}>
      {/* Original ZONO Purple Brand Mark */}
      <div className={`relative flex items-center justify-center shrink-0 ${iconSizes[size]}`}>
        <svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full">
          <defs>
            <linearGradient id="zonoBrandPurple" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#9E22C0" />
              <stop offset="100%" stopColor="#B52BD4" />
            </linearGradient>
          </defs>
          <path
            d="M8 12C8 9.79086 9.79086 8 12 8H38C39.6569 8 41 9.34315 41 11C41 11.8906 40.6033 12.7356 39.9192 13.3056L17.5 32H38C39.6569 32 41 33.3431 41 35C41 36.6569 39.6569 38 38 38H10C8.34315 38 7 36.6569 7 35C7 34.1094 7.39667 33.2644 8.08082 32.6944L30.5 14H12C9.79086 14 8 12.2091 8 10Z"
            fill="url(#zonoBrandPurple)"
          />
          <path
            d="M13 11H37L11 35H35"
            stroke="#FFFFFF"
            strokeWidth="1.25"
            strokeLinecap="round"
            strokeOpacity="0.28"
          />
        </svg>
      </div>

      {showText && (
        <span className={`font-black text-zono-ink ${textSizes[size]} ${textClassName}`}>
          ZONO
        </span>
      )}
    </div>
  );

  if (href) {
    return <Link href={href}>{content}</Link>;
  }

  return content;
}
