'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileHeart,
  ImagePlus,
  Lock,
  Plus,
  Settings,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import '@/styles/universe.css';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { UniverseSubpageShell } from '@/components/universe/UniverseSubpageHeader';
import { ForgotPinResetModal, SixDigitPinPad } from '@/components/universe/PinPadModal';
import { useAuth } from '@/lib/auth-context';
import { authFetch } from '@/lib/api-fetch';
import {
  clearVaultUnlockToken,
  setVaultUnlockToken,
} from '@/lib/universe-lock-client';

export default function SecretVaultPage() {
  const { currentUser } = useAuth();

  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(true);
  const [coupleId, setCoupleId] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [hasPin, setHasPin] = useState(false);
  const [items, setItems] = useState<any[]>([]);
  const [pinError, setPinError] = useState('');
  const [pinBusy, setPinBusy] = useState(false);

  const [showPinSetup, setShowPinSetup] = useState(false);
  const [showPinManage, setShowPinManage] = useState(false);
  const [pinManageMode, setPinManageMode] = useState<'menu' | 'remove'>('menu');
  const [showForgotPin, setShowForgotPin] = useState(false);

  const [showAdd, setShowAdd] = useState(false);
  const [itemType, setItemType] = useState<'letter' | 'note' | 'photo' | 'video'>('letter');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [viewing, setViewing] = useState<any | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const loadVault = useCallback(async (explicitCoupleId?: string | null) => {
    try {
      const targetCid = explicitCoupleId || coupleId;
      const res = await authFetch('/api/universe/vault', {
        cache: 'no-store',
        coupleId: targetCid || undefined,
      });
      const json = await res.json();
      if (json.coupleId) setCoupleId(json.coupleId);
      setConnected(Boolean(json.connected));
      setHasPin(Boolean(json.hasPin));
      if (res.status === 423 || json.locked) {
        setLocked(true);
        setItems([]);
        return;
      }
      setLocked(false);
      setItems(json.items || []);
    } finally {
      setLoading(false);
    }
  }, [coupleId]);

  useEffect(() => {
    authFetch('/api/couple', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((cj) => {
        const cid = cj?.couple?.id || null;
        if (cid) setCoupleId(cid);
        return loadVault(cid);
      });
  }, []);

  // Relock Secret Vault immediately when leaving or backgrounding if Vault PIN is active
  useEffect(() => {
    if (!coupleId || !hasPin) return;
    const relock = () => {
      clearVaultUnlockToken(coupleId);
      setItems([]);
      setLocked(true);
      setViewing(null);
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') relock();
    };
    window.addEventListener('pagehide', relock);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('pagehide', relock);
      document.removeEventListener('visibilitychange', onVis);
      relock();
    };
  }, [coupleId, hasPin]);

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      let mediaPath: string | null = null;
      let mediaType: 'image' | 'video' | null = null;
      let mediaName: string | null = null;

      if (mediaFile) {
        const fd = new FormData();
        fd.append('file', mediaFile);
        fd.append('bucket', 'moments');
        fd.append('universeScope', 'vault');
        const upRes = await authFetch('/api/media/upload', {
          method: 'POST',
          coupleId: coupleId || undefined,
          body: fd,
        });
        const upJson = await upRes.json();
        if (!upRes.ok) {
          setError(upJson.error || 'Failed uploading media.');
          return;
        }
        mediaPath = upJson.path;
        mediaType = mediaFile.type.startsWith('video/') ? 'video' : 'image';
        mediaName = mediaFile.name;
      }

      const res = await authFetch('/api/universe/vault', {
        method: 'POST',
        coupleId: coupleId || undefined,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add_item',
          itemType,
          title,
          content,
          mediaPath,
          mediaType,
          mediaName,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not save to Secret Vault.');
        return;
      }
      setItems((prev) => [json.item, ...prev]);
      setTitle('');
      setContent('');
      setMediaFile(null);
      setShowAdd(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteItem = async (id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
    setViewing(null);
    await authFetch(`/api/universe/vault?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      coupleId: coupleId || undefined,
    });
  };

  return (
    <DashboardLayout>
      <UniverseSubpageShell
        title="Secret Vault"
        subtitle="Private love letters, sensitive notes & personal vault media"
        connected={connected}
        loading={loading}
        rightAction={
          connected && !locked ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => (hasPin ? (setPinManageMode('menu'), setShowPinManage(true)) : setShowPinSetup(true))}
                className="p-2 rounded-full uni-card text-[var(--uni-sage-deep)]"
                title={hasPin ? 'Vault PIN Settings' : 'Enable Vault PIN'}
                aria-label="Vault PIN Settings"
              >
                {hasPin ? <Settings className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setShowAdd((v) => !v)}
                className="px-4 py-2 rounded-full uni-btn-sage text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Add</span>
              </button>
            </div>
          ) : null
        }
      >
        {locked ? (
          <div className="py-4">
            <SixDigitPinPad
              title="Secret Vault Locked"
              subtitle="Enter your personal 6-digit Vault PIN"
              mode="verify"
              errorText={pinError}
              busy={pinBusy}
              onForgotPin={() => setShowForgotPin(true)}
              onSubmitPin={async (pin) => {
                setPinError('');
                setPinBusy(true);
                try {
                  const res = await authFetch('/api/universe/vault', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'verify_pin', pin }),
                  });
                  const json = await res.json();
                  if (!res.ok || !json.vaultToken) {
                    setPinError(json.error || 'Incorrect Vault PIN.');
                    return;
                  }
                  if (coupleId) setVaultUnlockToken(coupleId, json.vaultToken, json.expiresAt);
                  setLocked(false);
                  await loadVault(coupleId);
                } finally {
                  setPinBusy(false);
                }
              }}
            />
          </div>
        ) : (
          <>
            {!hasPin && (
              <div className="rounded-2xl p-3.5 uni-card flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs">
                  <ShieldCheck className="w-4 h-4 text-[var(--uni-sage-deep)] shrink-0" />
                  <span className="text-[var(--uni-muted)]">
                    Protect Secret Vault with an extra personal 6-digit PIN (separate from chat lock).
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPinSetup(true)}
                  className="px-3.5 py-1.5 rounded-full uni-btn-sage text-[11px] font-bold shrink-0"
                >
                  Set Vault PIN
                </button>
              </div>
            )}

            {showAdd && (
              <form onSubmit={handleCreateItem} className="rounded-3xl p-5 uni-card space-y-3.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[var(--uni-text)]">Save to Secret Vault</h2>
                  <button type="button" onClick={() => setShowAdd(false)} className="p-1 text-[var(--uni-muted)]">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {(['letter', 'note', 'photo', 'video'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setItemType(t)}
                      className={`py-2 rounded-xl text-xs font-semibold capitalize ${
                        itemType === t
                          ? 'bg-[#743B50] text-[#FDF7F2]'
                          : 'bg-[var(--uni-pill)] text-[var(--uni-text)]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Title..."
                  maxLength={140}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)]"
                />
                {(itemType === 'letter' || itemType === 'note') && (
                  <textarea
                    rows={4}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Write your private letter or note..."
                    maxLength={5000}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)]"
                  />
                )}
                {(itemType === 'photo' || itemType === 'video') && (
                  <>
                    <input
                      ref={fileRef}
                      type="file"
                      accept={itemType === 'video' ? 'video/*' : 'image/*'}
                      className="hidden"
                      onChange={(e) => setMediaFile(e.target.files?.[0] || null)}
                    />
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="w-full py-4 rounded-2xl border-2 border-dashed border-[var(--uni-sage)] text-xs font-semibold text-[var(--uni-sage-deep)] flex items-center justify-center gap-2"
                    >
                      <ImagePlus className="w-4 h-4" />
                      <span>{mediaFile ? mediaFile.name : `Choose private ${itemType}`}</span>
                    </button>
                  </>
                )}
                {error && <p className="text-xs font-semibold text-red-600 dark:text-red-400">{error}</p>}
                <button type="submit" disabled={saving} className="w-full py-2.5 rounded-full uni-btn-sage text-xs font-bold">
                  {saving ? 'Saving Privately...' : 'Save to Secret Vault'}
                </button>
              </form>
            )}

            {items.length === 0 ? (
              <div className="rounded-3xl p-10 uni-card text-center space-y-3">
                <FileHeart className="w-10 h-10 text-[var(--uni-sage)] mx-auto" />
                <h2 className="font-serif text-xl font-semibold text-[var(--uni-text)]">Your Secret Vault is Quiet</h2>
                <p className="text-xs text-[var(--uni-muted)] max-w-sm mx-auto">
                  Keep private love letters, heartfelt notes, and sensitive photos separated under your own Vault PIN.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {items.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => setViewing(item)}
                    className="rounded-3xl p-4 uni-card cursor-pointer hover:border-[var(--uni-sage)] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full bg-[var(--uni-pill)] text-[10px] font-bold uppercase text-[var(--uni-sage-deep)]">
                          {item.itemType}
                        </span>
                        <h3 className="text-sm font-bold text-[var(--uni-text)] truncate">{item.title}</h3>
                      </div>
                      {item.content && (
                        <p className="text-xs text-[var(--uni-muted)] line-clamp-2">{item.content}</p>
                      )}
                    </div>
                    {item.authorId === currentUser?.id && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteItem(item.id);
                        }}
                        className="p-2 rounded-full bg-red-500/10 text-red-600 dark:text-red-400 shrink-0"
                        aria-label="Delete item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {viewing && !locked && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setViewing(null)}>
            <div className="universe-scope w-full max-w-md rounded-3xl p-6 uni-card space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-xl font-semibold text-[var(--uni-text)]">{viewing.title}</h3>
                <button type="button" onClick={() => setViewing(null)} className="p-1 text-[var(--uni-muted)]">
                  <X className="w-4 h-4" />
                </button>
              </div>
              {viewing.signedUrl &&
                (viewing.mediaType === 'video' ? (
                  <video src={viewing.signedUrl} controls className="w-full max-h-64 rounded-2xl bg-black" />
                ) : (
                  <img src={viewing.signedUrl} alt={viewing.title} className="w-full max-h-64 object-contain rounded-2xl" />
                ))}
              {viewing.content && (
                <div className="rounded-2xl p-4 bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)] whitespace-pre-wrap leading-relaxed">
                  {viewing.content}
                </div>
              )}
            </div>
          </div>
        )}

        {showPinSetup && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowPinSetup(false)}>
            <div onClick={(e) => e.stopPropagation()} className="universe-scope w-full max-w-sm">
              <SixDigitPinPad
                title="Set Vault 6-Digit PIN"
                subtitle="Create a separate personal PIN for your Secret Vault"
                mode="create_confirm"
                errorText={pinError}
                busy={pinBusy}
                onCancel={() => setShowPinSetup(false)}
                onSubmitPin={async (pin) => {
                  setPinBusy(true);
                  try {
                    const res = await authFetch('/api/universe/vault', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ action: 'setup_pin', pin }),
                    });
                    const json = await res.json();
                    if (!res.ok) {
                      setPinError(json.error || 'Failed setting Vault PIN.');
                      return;
                    }
                    if (coupleId && json.vaultToken) {
                      setVaultUnlockToken(coupleId, json.vaultToken, json.expiresAt);
                    }
                    setHasPin(true);
                    setShowPinSetup(false);
                  } finally {
                    setPinBusy(false);
                  }
                }}
              />
            </div>
          </div>
        )}

        {showPinManage && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowPinManage(false)}>
            <div onClick={(e) => e.stopPropagation()} className="universe-scope w-full max-w-sm">
              {pinManageMode === 'menu' ? (
                <div className="rounded-3xl p-6 uni-card space-y-3 shadow-2xl">
                  <div className="flex items-center justify-between">
                    <h3 className="font-serif text-xl font-semibold text-[var(--uni-text)]">Vault PIN Settings</h3>
                    <button type="button" onClick={() => setShowPinManage(false)} className="p-1 text-[var(--uni-muted)]">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (coupleId) clearVaultUnlockToken(coupleId);
                      setShowPinManage(false);
                      setItems([]);
                      setLocked(true);
                    }}
                    className="w-full py-3 px-4 rounded-2xl bg-[var(--uni-pill)] text-xs font-bold text-left text-[var(--uni-text)]"
                  >
                    Lock Secret Vault Now
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPinManage(false);
                      setShowForgotPin(true);
                    }}
                    className="w-full py-3 px-4 rounded-2xl bg-[var(--uni-pill)] text-xs font-bold text-left text-[var(--uni-text)]"
                  >
                    Change / Reset Vault PIN via Password
                  </button>
                  <button
                    type="button"
                    onClick={() => setPinManageMode('remove')}
                    className="w-full py-3 px-4 rounded-2xl bg-red-500/10 text-xs font-bold text-left text-red-600 dark:text-red-400"
                  >
                    Remove Vault PIN
                  </button>
                </div>
              ) : (
                <SixDigitPinPad
                  title="Enter Vault PIN to Remove"
                  mode="verify"
                  errorText={pinError}
                  busy={pinBusy}
                  onCancel={() => setPinManageMode('menu')}
                  onSubmitPin={async (currentPin) => {
                    setPinBusy(true);
                    try {
                      const res = await authFetch('/api/universe/vault', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ action: 'remove_pin', currentPin }),
                      });
                      const json = await res.json();
                      if (!res.ok) {
                        setPinError(json.error || 'Incorrect PIN.');
                        return;
                      }
                      if (coupleId) clearVaultUnlockToken(coupleId);
                      setHasPin(false);
                      setShowPinManage(false);
                    } finally {
                      setPinBusy(false);
                    }
                  }}
                />
              )}
            </div>
          </div>
        )}

        {showForgotPin && (
          <ForgotPinResetModal
            apiEndpoint="/api/universe/vault"
            resetActionName="reset_pin"
            title="Reset Secret Vault PIN"
            onClose={() => setShowForgotPin(false)}
            onSuccess={(json) => {
              if (coupleId && json.vaultToken) {
                setVaultUnlockToken(coupleId, json.vaultToken, json.expiresAt);
              }
              setShowForgotPin(false);
              setLocked(false);
              loadVault(coupleId);
            }}
          />
        )}
      </UniverseSubpageShell>
    </DashboardLayout>
  );
}
