'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Fingerprint, Heart, Sparkles } from 'lucide-react';
import '@/styles/universe.css';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { UniverseSubpageShell } from '@/components/universe/UniverseSubpageHeader';
import { useAuth } from '@/lib/auth-context';
import { authFetch } from '@/lib/api-fetch';
import { supabase } from '@/lib/supabase';

const MOODS = [
  { id: 'happy', label: 'Happy', emoji: '😊' },
  { id: 'missing_you', label: 'Missing You', emoji: '🥺' },
  { id: 'thinking_of_you', label: 'Thinking of You', emoji: '💭' },
  { id: 'feeling_low', label: 'Feeling Low', emoji: '🌧️' },
  { id: 'need_a_hug', label: 'Need a Hug', emoji: '🫂' },
  { id: 'sending_love', label: 'Sending Love', emoji: '💚' },
] as const;

export default function FeelYouPage() {
  const { currentUser } = useAuth();
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(true);
  const [coupleId, setCoupleId] = useState<string | null>(null);
  const [partnerId, setPartnerId] = useState<string | null>(null);
  const [moods, setMoods] = useState<Record<string, { mood: string; note?: string; updatedAt: string }>>({});
  const [heartbeatStatus, setHeartbeatStatus] = useState('');
  const [heartPulse, setHeartPulse] = useState(false);

  const [myTouching, setMyTouching] = useState(false);
  const [partnerTouching, setPartnerTouching] = useState(false);
  const touchChannelRef = useRef<any>(null);

  const loadState = async () => {
    try {
      const res = await authFetch('/api/universe/feel-you', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setConnected(Boolean(json.connected));
        setCoupleId(json.coupleId || null);
        setPartnerId(json.partnerId || null);
        setMoods(json.state?.moods || {});
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadState();
  }, []);

  // Temporary Realtime presence for "Touch to Connect"
  useEffect(() => {
    if (!coupleId || !currentUser?.id || !partnerId) return;
    const ch = supabase.channel(`universe_touch_${coupleId}`, {
      config: { presence: { key: currentUser.id } },
    });

    const syncTouchState = () => {
      const state = ch.presenceState();
      const partnerEntries = (state[partnerId] as any[]) || [];
      const active = partnerEntries.some((p) => p?.touching === true);
      setPartnerTouching(active);
    };

    ch.on('presence', { event: 'sync' }, syncTouchState)
      .on('presence', { event: 'join' }, syncTouchState)
      .on('presence', { event: 'leave' }, syncTouchState)
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await ch.track({ touching: false, at: Date.now() }).catch(() => {});
        }
      });

    touchChannelRef.current = ch;
    const userCh = supabase
      .channel(`user_${currentUser.id}_feelyou`)
      .on('broadcast', { event: 'couple_updated' }, () => loadState())
      .subscribe();

    const releaseOnHide = () => {
      setMyTouching(false);
      setPartnerTouching(false);
      ch.track({ touching: false, at: Date.now() }).catch(() => {});
    };

    window.addEventListener('blur', releaseOnHide);
    window.addEventListener('pagehide', releaseOnHide);

    return () => {
      window.removeEventListener('blur', releaseOnHide);
      window.removeEventListener('pagehide', releaseOnHide);
      supabase.removeChannel(ch);
      supabase.removeChannel(userCh);
    };
  }, [coupleId, currentUser?.id, partnerId]);

  const togetherConnected = myTouching && partnerTouching;

  useEffect(() => {
    if (togetherConnected && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([70, 40, 120]);
      } catch {}
    }
  }, [togetherConnected]);

  const handleSelectMood = async (moodId: string) => {
    if (currentUser?.id) {
      setMoods((prev) => ({
        ...prev,
        [currentUser.id]: { mood: moodId, updatedAt: new Date().toISOString() },
      }));
    }
    const res = await authFetch('/api/universe/feel-you', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'set_mood', mood: moodId }),
    });
    if (res.ok) {
      const json = await res.json();
      setMoods(json.state?.moods || {});
    }
  };

  const handleSendHeartbeat = async () => {
    setHeartPulse(true);
    setTimeout(() => setHeartPulse(false), 900);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([60, 50, 100]);
      } catch {}
    }
    const res = await authFetch('/api/universe/feel-you', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'send_heartbeat' }),
    });
    const json = await res.json();
    setHeartbeatStatus(res.ok ? 'Heartbeat sent 💚' : json.error || 'Wait a moment');
    setTimeout(() => setHeartbeatStatus(''), 2500);
  };

  const setTouchActive = (active: boolean) => {
    setMyTouching(active);
    touchChannelRef.current?.track({ touching: active, at: Date.now() }).catch(() => {});
  };

  const myMood = currentUser?.id ? moods[currentUser.id]?.mood : null;
  const partnerMoodObj = partnerId ? moods[partnerId] : null;
  const partnerMoodMeta = MOODS.find((m) => m.id === partnerMoodObj?.mood);

  return (
    <DashboardLayout>
      <UniverseSubpageShell
        title="Feel You"
        subtitle="Share live moods, send a heartbeat, or touch simultaneously"
        connected={connected}
        loading={loading}
      >
        {/* Partner Live Mood Banner */}
        <div className="rounded-3xl p-5 uni-counter-pill flex items-center justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-[var(--uni-muted)]">Partner’s Current Mood</div>
            <div className="font-serif text-xl font-semibold text-[var(--uni-text)] mt-0.5">
              {partnerMoodMeta ? `${partnerMoodMeta.emoji} ${partnerMoodMeta.label}` : 'No mood shared yet'}
            </div>
            {partnerMoodObj?.updatedAt && (
              <div className="text-[11px] text-[var(--uni-muted)] mt-0.5">
                Updated {new Date(partnerMoodObj.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={handleSendHeartbeat}
            className={`px-4 py-3 rounded-2xl uni-btn-sage text-xs font-bold flex items-center gap-2 shrink-0 ${
              heartPulse ? 'scale-105' : ''
            }`}
          >
            <Heart className={`w-4 h-4 ${heartPulse ? 'fill-current animate-ping' : 'fill-current'}`} />
            <span>Send Heartbeat</span>
          </button>
        </div>

        {heartbeatStatus && (
          <div className="text-center text-xs font-semibold text-[var(--uni-sage-deep)]">{heartbeatStatus}</div>
        )}

        {/* Mood Selector Grid */}
        <div className="rounded-3xl p-5 uni-card space-y-3">
          <h2 className="text-sm font-bold text-[var(--uni-text)]">How are you feeling right now?</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {MOODS.map((m) => {
              const active = myMood === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleSelectMood(m.id)}
                  className={`p-3.5 rounded-2xl border text-left flex items-center gap-2.5 active:scale-95 transition-transform ${
                    active
                      ? 'bg-[#743B50] text-[#FDF7F2] border-[#743B50] font-bold'
                      : 'bg-[var(--uni-bg)] border-[var(--uni-border)] text-[var(--uni-text)]'
                  }`}
                >
                  <span className="text-lg">{m.emoji}</span>
                  <span className="text-xs font-semibold">{m.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Touch to Connect Simultaneous Hold */}
        <div className="rounded-3xl p-6 uni-card text-center space-y-4">
          <div className="space-y-1">
            <h2 className="font-serif text-xl font-semibold text-[var(--uni-text)]">Touch to Connect</h2>
            <p className="text-xs text-[var(--uni-muted)]">
              Hold together simultaneously on both devices for a shared heartbeat moment
            </p>
          </div>

          <div className="flex justify-center py-2">
            <button
              type="button"
              onPointerDown={() => setTouchActive(true)}
              onPointerUp={() => setTouchActive(false)}
              onPointerLeave={() => setTouchActive(false)}
              onPointerCancel={() => setTouchActive(false)}
              className={`w-28 h-28 rounded-full flex flex-col items-center justify-center gap-1.5 border-2 select-none transition-all duration-200 ${
                togetherConnected
                  ? 'bg-[#743B50] text-[#FDF7F2] border-[#B76E79] scale-110 shadow-xl'
                  : myTouching
                  ? 'bg-[#B76E79]/35 text-[var(--uni-text)] border-[#743B50] scale-95'
                  : 'bg-[var(--uni-pill)] text-[var(--uni-sage-deep)] border-[var(--uni-sage)]/60'
              }`}
            >
              {togetherConnected ? (
                <Sparkles className="w-8 h-8 animate-pulse" />
              ) : (
                <Fingerprint className="w-8 h-8" />
              )}
              <span className="text-[11px] font-bold">
                {togetherConnected ? 'Connected' : myTouching ? 'Holding...' : 'Hold Here'}
              </span>
            </button>
          </div>

          <p className="text-xs font-semibold text-[var(--uni-sage-deep)] min-h-[18px]">
            {togetherConnected
              ? 'Connected, even miles apart.'
              : partnerTouching
              ? 'Your partner is holding right now — press & hold!'
              : myTouching
              ? 'Waiting for your partner to touch...'
              : 'Presence syncs only while both screens are actively holding.'}
          </p>
        </div>
      </UniverseSubpageShell>
    </DashboardLayout>
  );
}
