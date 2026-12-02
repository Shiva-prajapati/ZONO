'use client';

let ringAudio: HTMLAudioElement | null = null;
let ringbackInterval: ReturnType<typeof setInterval> | null = null;
let vibrateInterval: ReturnType<typeof setInterval> | null = null;
let toneCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as any).webkitAudioContext;
  if (!Ctx) return null;
  if (!toneCtx) toneCtx = new Ctx();
  if (toneCtx.state === 'suspended') {
    toneCtx.resume().catch(() => {});
  }
  return toneCtx;
}

export function unlockCallAudio() {
  if (typeof window === 'undefined') return;
  try {
    getCtx();
    if (!ringAudio && typeof Audio !== 'undefined') {
      ringAudio = new Audio('/sounds/zono-ringtone.wav');
      ringAudio.preload = 'auto';
    }
  } catch {}
}

function playSynthPhrase() {
  const ctx = getCtx();
  if (!ctx || ctx.state !== 'running') return;
  const now = ctx.currentTime;
  const notes = [
    { f: 1046.5, s: 0.0, l: 0.2 },
    { f: 1318.5, s: 0.16, l: 0.2 },
    { f: 1567.98, s: 0.32, l: 0.24 },
    { f: 1975.53, s: 0.5, l: 0.34 },
  ];
  for (const n of notes) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(n.f, now + n.s);
    g.gain.setValueAtTime(0.0001, now + n.s);
    g.gain.exponentialRampToValueAtTime(0.08, now + n.s + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + n.s + n.l);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now + n.s);
    osc.stop(now + n.s + n.l);
  }
}

export function startIncomingRingtone(options?: { soundEnabled?: boolean; vibrationEnabled?: boolean }) {
  stopCallTones();

  if (options?.vibrationEnabled !== false && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    const pulse = () => {
      try {
        navigator.vibrate([260, 160, 260]);
      } catch {}
    };
    pulse();
    vibrateInterval = setInterval(pulse, 2200);
  }

  if (options?.soundEnabled === false || typeof window === 'undefined') return;

  try {
    if (typeof Audio !== 'undefined') {
      if (!ringAudio) {
        ringAudio = new Audio('/sounds/zono-ringtone.wav');
      }
      ringAudio.loop = true;
      ringAudio.volume = 0.85;
      ringAudio.currentTime = 0;
      ringAudio.play().catch(() => {
        playSynthPhrase();
        ringbackInterval = setInterval(playSynthPhrase, 2400);
      });
      return;
    }
  } catch {}

  playSynthPhrase();
  ringbackInterval = setInterval(playSynthPhrase, 2400);
}

export function startOutgoingRingback(soundEnabled = true) {
  stopCallTones();
  if (!soundEnabled || typeof window === 'undefined') return;

  const playDialBurst = () => {
    try {
      const ctx = getCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.035, now + 0.03);
      gain.gain.setValueAtTime(0.035, now + 0.72);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.82);
    } catch {}
  };

  playDialBurst();
  ringbackInterval = setInterval(playDialBurst, 2800);
}

export function playCallEndTone(soundEnabled = true) {
  stopCallTones();
  if (!soundEnabled || typeof window === 'undefined') return;
  try {
    const ctx = getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.22);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  } catch {}
}

export function stopCallTones() {
  if (ringbackInterval) {
    clearInterval(ringbackInterval);
    ringbackInterval = null;
  }
  if (vibrateInterval) {
    clearInterval(vibrateInterval);
    vibrateInterval = null;
  }
  if (ringAudio) {
    try {
      ringAudio.pause();
      ringAudio.currentTime = 0;
    } catch {}
  }
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(0);
    } catch {}
  }
}
