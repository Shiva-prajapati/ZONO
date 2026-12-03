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
      <img
        src="/images/zono-logo.png"
        alt="ZONO"
        draggable={false}
        className={`object-contain shrink-0 select-none ${iconSizes[size]}`}
      />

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
