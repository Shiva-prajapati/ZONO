'use client';

import { useState } from 'react';
import { Heart, Share2 } from 'lucide-react';

const appUrl = 'https://zono-eight.vercel.app';
const shareTitle = '❤️ ZONO — A Private World For Two';
const shareText = `${shareTitle}

A little world for your conversations, calls and beautiful memories.

Stay close, share moments and create your own private world with someone special. 💕

✨ Explore ZONO:`;

export function ShareZono() {
  const [feedback, setFeedback] = useState<'idle' | 'copied' | 'manual'>('idle');

  async function share() {
    setFeedback('idle');
    if (navigator.share) {
      try {
        await navigator.share({ title: shareTitle, text: shareText, url: appUrl });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(appUrl);
      setFeedback('copied');
    } catch {
      setFeedback('manual');
    }
  }

  return (
    <section className="profile-share" aria-labelledby="profile-share-title">
      <h2 id="profile-share-title">Share ZONO <Heart aria-hidden="true" /></h2>
      <p>Invite your partner or friends<br />to join your private world.</p>
      <button type="button" onClick={share}><Share2 size={17} /> Share App</button>
      <div role="status">
        {feedback === 'copied' && 'Link copied'}
        {feedback === 'manual' && <input aria-label="Select and copy the ZONO link"
          value={appUrl} readOnly onFocus={event => event.target.select()} autoFocus />}
      </div>
    </section>
  );
}
