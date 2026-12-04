import React from 'react';

export function OurUniverseHeartIcon({
  className = 'w-6 h-6',
  strokeWidth = 1.75,
}: {
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      viewBox="0 0 28 24"
      fill="none"
      className={className}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M14 21C14 21 3.5 14.4 3.5 7.9C3.5 4.9 5.9 2.8 8.6 2.8C10.5 2.8 12.2 3.8 13.2 5.2" />
      <path d="M14 21C14 21 24.5 14.4 24.5 7.9C24.5 4.9 22.1 2.8 19.4 2.8C16.7 2.8 14 5.4 14 8.3C14 5.4 11.3 2.8 8.6 2.8" />
    </svg>
  );
}
