'use client';

let audioCtx: AudioContext | null = null;
let fallbackAudio: HTMLAudioElement | null = null;
let unlockBound = false;
let lastPlayedAt = 0;
const playedMessageIds = new Set<string>();

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as any).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  return audioCtx;
}

function getFallbackAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!fallbackAudio) {
    fallbackAudio = new Audio('/sounds/zono-tone.wav');
    fallbackAudio.preload = 'auto';
    fallbackAudio.volume = 0.65;
  }
  return fallbackAudio;
}

/**
 * Unlocks browser audio smoothly on first user interaction so incoming ZONO message tones play reliably on mobile & desktop.
 */
export function unlockZonoAudio() {
  if (typeof window === 'undefined') return;
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    getFallbackAudio();
  } catch {}
}

export function bindAudioUnlockOnce() {
  if (typeof window === 'undefined' || unlockBound) return;
  unlockBound = true;
  const unlock = () => {
    unlockZonoAudio();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock, { passive: true, once: true });
  window.addEventListener('keydown', unlock, { passive: true, once: true });
}

function rememberMessagePlayed(messageId: string): boolean {
  if (playedMessageIds.has(messageId)) return false;
  playedMessageIds.add(messageId);
  if (playedMessageIds.size > 150) {
    const oldest = playedMessageIds.values().next().value;
    if (oldest) playedMessageIds.delete(oldest);
  }
  return true;
}

/**
 * Plays the signature short ZONO chime (E6 -> G#6 -> B6 warm harmonic bloom)
 * with deduplication across concurrent Realtime listeners and vibration fallback.
 */
export function playIncomingMessageFeedback(options: {
  soundEnabled?: boolean;
  vibrationEnabled?: boolean;
  messageId?: string;
  forcePreview?: boolean;
}) {
  if (typeof window === 'undefined') return;

  if (!options.forcePreview) {
    if (options.messageId && !rememberMessagePlayed(options.messageId)) {
      return;
    }
    const nowMs = Date.now();
    if (nowMs - lastPlayedAt < 250) {
      return;
    }
    lastPlayedAt = nowMs;
  }

  if (options.vibrationEnabled && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate([65, 35, 95]);
    } catch {}
  }

  if (!options.soundEnabled) return;

  try {
    const ctx = getAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      if (ctx.state === 'running') {
        const now = ctx.currentTime;
        const playTone = (freq: number, startOffset: number, duration: number, peakGain: number) => {
          const osc = ctx.createOscillator();
          const harmonic = ctx.createOscillator();
          const gain = ctx.createGain();
          const harmonicGain = ctx.createGain();

          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + startOffset);
          harmonic.type = 'triangle';
          harmonic.frequency.setValueAtTime(freq * 2, now + startOffset);

          gain.gain.setValueAtTime(0.0001, now + startOffset);
          gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);

          harmonicGain.gain.setValueAtTime(0.0001, now + startOffset);
          harmonicGain.gain.exponentialRampToValueAtTime(peakGain * 0.2, now + startOffset + 0.012);
          harmonicGain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration * 0.6);

          osc.connect(gain);
          harmonic.connect(harmonicGain);
          gain.connect(ctx.destination);
          harmonicGain.connect(ctx.destination);

          osc.start(now + startOffset);
          harmonic.start(now + startOffset);
          osc.stop(now + startOffset + duration);
          harmonic.stop(now + startOffset + duration);
        };

        // Original 3-note ZONO signature chime (E6 -> G#6 -> B6)
        playTone(1318.51, 0.0, 0.16, 0.09);
        playTone(1661.22, 0.085, 0.2, 0.085);
        playTone(1975.53, 0.175, 0.3, 0.08);
        return;
      }
    }

    const audio = getFallbackAudio();
    if (audio) {
      audio.currentTime = 0;
      audio.play().catch(() => {});
    }
  } catch {}
}
