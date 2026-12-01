'use client';

import React from 'react';
import Link from 'next/link';

interface LogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
  className?: string;
  href?: string;
}

export function Logo({ size = 'md', showText = true, className = '', href = '/' }: LogoProps) {
  const iconSizes = {
    sm: 'w-7 h-7',
    md: 'w-9 h-9',
    lg: 'w-12 h-12',
    xl: 'w-16 h-16',
  };

  const textSizes = {
    sm: 'text-xl tracking-wider',
    md: 'text-2xl tracking-widest',
    lg: 'text-3xl tracking-widest',
    xl: 'text-5xl tracking-widest',
  };

  const content = (
    <div className={`flex items-center gap-2.5 select-none ${className}`}>
      {/* Stylized Neon Gradient Z Logo */}
      <div className={`relative flex items-center justify-center ${iconSizes[size]}`}>
        <svg
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full drop-shadow-[0_0_12px_rgba(240,44,155,0.65)]"
        >
          <defs>
            <linearGradient id="zonoGradient" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#8B2BE2" />
              <stop offset="60%" stopColor="#C929BD" />
              <stop offset="100%" stopColor="#F02C9B" />
            </linearGradient>
            <filter id="glowFilter" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          {/* Top segment */}
          <path
            d="M8 12C8 9.79086 9.79086 8 12 8H38C39.6569 8 41 9.34315 41 11C41 11.8906 40.6033 12.7356 39.9192 13.3056L17.5 32H38C39.6569 32 41 33.3431 41 35C41 36.6569 39.6569 38 38 38H10C8.34315 38 7 36.6569 7 35C7 34.1094 7.39667 33.2644 8.08082 32.6944L30.5 14H12C9.79086 14 8 12.2091 8 10Z"
            fill="url(#zonoGradient)"
          />
          {/* Subtle interior neon slash line */}
          <path
            d="M13 11H37L11 35H35"
            stroke="#FFFFFF"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeOpacity="0.45"
          />
        </svg>
      </div>

      {showText && (
        <span className={`font-black text-zono-ink ${textSizes[size]}`}>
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
