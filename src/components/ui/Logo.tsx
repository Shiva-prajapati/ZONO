import React from 'react';
import Link from 'next/link';

interface LogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
  className?: string;
  textClassName?: string;
  href?: string;
}

const ICON_CONFIG = {
  sm: { px: 28, className: 'w-7 h-7', sizes: '28px', text: 'text-xl tracking-wide' },
  md: { px: 32, className: 'w-8 h-8', sizes: '32px', text: 'text-2xl tracking-wide' },
  lg: { px: 44, className: 'w-11 h-11', sizes: '44px', text: 'text-3xl tracking-wide' },
  xl: { px: 56, className: 'w-14 h-14', sizes: '56px', text: 'text-4xl tracking-wide' },
} as const;

export function Logo({
  size = 'md',
  showText = true,
  className = '',
  textClassName = '',
  href = '/',
}: LogoProps) {
  const cfg = ICON_CONFIG[size];
  const fallbackSrc = cfg.px <= 32 ? '/images/zono-brand-64.png' : '/images/zono-brand-128.png';

  const content = (
    <div className={`flex items-center gap-2 select-none ${className}`}>
      <picture className="shrink-0 flex items-center">
        <source
          type="image/webp"
          srcSet="/images/zono-brand-32.webp 32w, /images/zono-brand-56.webp 56w, /images/zono-brand-64.webp 64w, /images/zono-brand-112.webp 112w, /images/zono-brand-128.webp 128w"
          sizes={cfg.sizes}
        />
        <img
          src={fallbackSrc}
          srcSet="/images/zono-brand-32.png 32w, /images/zono-brand-56.png 56w, /images/zono-brand-64.png 64w, /images/zono-brand-112.png 112w, /images/zono-brand-128.png 128w"
          sizes={cfg.sizes}
          width={cfg.px}
          height={cfg.px}
          alt="ZONO"
          draggable={false}
          decoding="async"
          className={`object-contain shrink-0 select-none ${cfg.className}`}
        />
      </picture>

      {showText && (
        <span className={`font-black text-zono-ink ${cfg.text} ${textClassName}`}>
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
