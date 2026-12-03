import React from 'react';

interface HighlightTextProps {
  text?: string | null;
  query?: string | null;
}

export function HighlightText({ text, query }: HighlightTextProps) {
  const value = text || '';
  const clean = (query || '').replace(/\s+/g, ' ').trim().replace(/^@+/, '').trim();
  if (!value || !clean) {
    return <>{value}</>;
  }

  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'ig');
  const parts = value.split(regex);

  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === clean.toLowerCase() ? (
          <mark
            key={i}
            className="bg-[#21C063]/25 text-[#075E54] dark:text-[#21C063] font-semibold rounded px-0.5"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </>
  );
}
