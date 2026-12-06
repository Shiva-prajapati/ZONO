'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Clock, Gift, Hourglass, ImagePlus, Lock, Plus, Trash2, X } from 'lucide-react';
import '@/styles/universe.css';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { UniverseSubpageShell } from '@/components/universe/UniverseSubpageHeader';
import { authFetch } from '@/lib/api-fetch';

function formatCountdown(unlockAt: string, nowMs: number): string {
  const diff = Math.max(0, new Date(unlockAt).getTime() - nowMs);
  if (diff <= 0) return 'Ready to open';
  const days = Math.floor(diff / 86_400_000);
  const hrs = Math.floor((diff % 86_400_000) / 3_600_000);
  const mins = Math.floor((diff % 3_600_000) / 60_000);
  const secs = Math.floor((diff % 60_000) / 1000);
  if (days > 0) return `${days}d ${hrs}h ${mins}m`;
  return `${hrs}h ${mins}m ${secs}s`;
}

export default function TimeCapsulePage() {
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(true);
  const [capsules, setCapsules] = useState<any[]>([]);
  const [nowMs, setNowMs] = useState(Date.now());
  const [showCreate, setShowCreate] = useState(false);

  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [unlockAt, setUnlockAt] = useState('');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [openedCapsule, setOpenedCapsule] = useState<any | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const loadCapsules = async () => {
    try {
      const res = await authFetch('/api/universe/capsules', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setConnected(Boolean(json.connected));
        setCapsules(json.capsules || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCapsules();
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!title.trim() || !message.trim() || !unlockAt) {
      setError('Title, message, and unlock date/time are required.');
      return;
    }
    const targetIso = new Date(unlockAt).toISOString();
    if (new Date(targetIso).getTime() <= Date.now() + 30_000) {
      setError('Choose a date & time in the future.');
      return;
    }

    setSaving(true);
    try {
      let mediaPath: string | null = null;
      let mediaType: 'image' | 'video' | null = null;
      let mediaName: string | null = null;

      if (mediaFile) {
        const fd = new FormData();
        fd.append('file', mediaFile);
        fd.append('bucket', 'moments');
        fd.append('universeScope', 'universe');
        const upRes = await authFetch('/api/media/upload', { method: 'POST', body: fd });
        const upJson = await upRes.json();
        if (!upRes.ok) {
          setError(upJson.error || 'Media upload failed.');
          return;
        }
        mediaPath = upJson.path;
        mediaType = mediaFile.type.startsWith('video/') ? 'video' : 'image';
        mediaName = mediaFile.name;
      }

      const res = await authFetch('/api/universe/capsules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          message,
          unlockAt: targetIso,
          mediaPath,
          mediaType,
          mediaName,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Failed sealing capsule.');
        return;
      }
      setTitle('');
      setMessage('');
      setUnlockAt('');
      setMediaFile(null);
      setShowCreate(false);
      await loadCapsules();
    } finally {
      setSaving(false);
    }
  };

  const handleOpenCapsule = async (capsuleId: string) => {
    const res = await authFetch('/api/universe/capsules', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ capsuleId }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || 'Capsule is still sealed.');
      return;
    }
    setOpenedCapsule(json.capsule);
    loadCapsules();
  };

  const handleDelete = async (id: string) => {
    await authFetch(`/api/universe/capsules?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    loadCapsules();
  };

  return (
    <DashboardLayout>
      <UniverseSubpageShell
        title="Time Capsule"
        subtitle="Sealed surprises locked by server clock until future unlock"
        connected={connected}
        loading={loading}
        rightAction={
          connected ? (
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="px-4 py-2 rounded-full uni-btn-sage text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Create Capsule</span>
            </button>
          ) : null
        }
      >
        {error && (
          <div className="rounded-2xl p-3 bg-red-500/10 border border-red-500/30 text-xs font-semibold text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        {showCreate && (
          <form onSubmit={handleCreate} className="rounded-3xl p-5 uni-card space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[var(--uni-text)]">Seal a Future Surprise</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="p-1 text-[var(--uni-muted)]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Capsule title (e.g. Read on our 1st Anniversary)"
              maxLength={140}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)]"
            />
            <textarea
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write your secret letter for the future..."
              maxLength={4000}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)]"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[var(--uni-muted)] mb-1">
                  Unlock Date &amp; Time
                </label>
                <input
                  type="datetime-local"
                  value={unlockAt}
                  onChange={(e) => setUnlockAt(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)]"
                />
              </div>
              <div className="flex items-end">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*,video/*"
                  className="hidden"
                  onChange={(e) => setMediaFile(e.target.files?.[0] || null)}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="w-full py-2.5 px-3 rounded-xl border border-dashed border-[var(--uni-sage)] text-xs font-semibold text-[var(--uni-sage-deep)] flex items-center justify-center gap-2 truncate"
                >
                  <ImagePlus className="w-4 h-4 shrink-0" />
                  <span className="truncate">{mediaFile ? mediaFile.name : 'Optional Photo/Video'}</span>
                </button>
              </div>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-full uni-btn-sage text-xs font-bold disabled:opacity-60"
            >
              {saving ? 'Sealing Capsule...' : 'Save & Seal Capsule'}
            </button>
          </form>
        )}

        {capsules.length === 0 ? (
          <div className="rounded-3xl p-10 uni-card text-center space-y-3">
            <Hourglass className="w-10 h-10 text-[var(--uni-sage)] mx-auto" />
            <h2 className="font-serif text-xl font-semibold text-[var(--uni-text)]">No Time Capsules Yet</h2>
            <p className="text-xs text-[var(--uni-muted)] max-w-sm mx-auto leading-relaxed">
              Send a private message or photo sealed until a future moment. Changing the device clock cannot bypass the server unlock time.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {capsules.map((c) => {
              const countdown = formatCountdown(c.unlockAt, nowMs);
              return (
                <div key={c.id} className="rounded-3xl p-5 uni-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-[var(--uni-icon-bg)] text-[var(--uni-sage-deep)] flex items-center justify-center shrink-0">
                      {c.isUnlocked ? <Gift className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-[var(--uni-text)] truncate">{c.title}</h3>
                        <span className="px-2 py-0.5 rounded-full bg-[var(--uni-pill)] text-[10px] font-semibold text-[var(--uni-sage-deep)]">
                          {c.isCreator ? 'Created by You' : 'For You'}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--uni-muted)] flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        <span>
                          {c.isUnlocked
                            ? `Unlocked (${new Date(c.unlockAt).toLocaleString()})`
                            : `Opens in ${countdown} • ${new Date(c.unlockAt).toLocaleString()}`}
                        </span>
                      </p>
                      {!c.isCreator && !c.isUnlocked && (
                        <p className="text-[11px] text-[var(--uni-muted)] italic">
                          Content remains sealed on the server until unlock time.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {(c.isUnlocked || c.isCreator) && (
                      <button
                        type="button"
                        onClick={() => (c.isUnlocked ? handleOpenCapsule(c.id) : setOpenedCapsule(c))}
                        className="px-4 py-2 rounded-full uni-btn-sage text-xs font-bold"
                      >
                        {c.isUnlocked ? 'Open Capsule' : 'Preview (Creator)'}
                      </button>
                    )}
                    {c.isCreator && !c.openedAt && (
                      <button
                        type="button"
                        onClick={() => handleDelete(c.id)}
                        className="p-2 rounded-full bg-red-500/10 text-red-600 dark:text-red-400"
                        title="Cancel capsule"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {openedCapsule && (
          <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setOpenedCapsule(null)}>
            <div
              className="universe-scope w-full max-w-md rounded-3xl p-6 uni-card space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-200"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Gift className="w-5 h-5 text-[var(--uni-sage-deep)]" />
                  <h3 className="font-serif text-xl font-semibold text-[var(--uni-text)]">{openedCapsule.title}</h3>
                </div>
                <button type="button" onClick={() => setOpenedCapsule(null)} className="p-1 text-[var(--uni-muted)]">
                  <X className="w-4 h-4" />
                </button>
              </div>
              {openedCapsule.signedUrl &&
                (openedCapsule.mediaType === 'video' ? (
                  <video src={openedCapsule.signedUrl} controls className="w-full max-h-60 rounded-2xl bg-black" />
                ) : (
                  <img src={openedCapsule.signedUrl} alt={openedCapsule.title} className="w-full max-h-64 object-cover rounded-2xl" />
                ))}
              <div className="rounded-2xl p-4 bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)] whitespace-pre-wrap leading-relaxed">
                {openedCapsule.message}
              </div>
            </div>
          </div>
        )}
      </UniverseSubpageShell>
    </DashboardLayout>
  );
}
