'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Calendar, Edit3, ImagePlus, Loader2, Play, Plus, Trash2, X } from 'lucide-react';
import '@/styles/universe.css';
import { useQueryClient } from '@tanstack/react-query';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { UniverseSubpageShell } from '@/components/universe/UniverseSubpageHeader';
import { useAuth } from '@/lib/auth-context';
import { authFetch } from '@/lib/api-fetch';

interface MemoryItem {
  id: string;
  authorId: string;
  title: string;
  description: string;
  memoryDate: string;
  mediaPath: string;
  mediaType: 'image' | 'video';
  signedUrl?: string | null;
  source?: string;
}

export default function UniverseMemoriesPage() {
  const { currentUser } = useAuth();
  const queryClient = useQueryClient();

  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(true);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [memoryDate, setMemoryDate] = useState(new Date().toISOString().slice(0, 10));
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [viewing, setViewing] = useState<MemoryItem | null>(null);
  const [editing, setEditing] = useState<MemoryItem | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const loadMemories = async () => {
    try {
      const res = await authFetch('/api/universe/memories', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setConnected(Boolean(json.connected));
        setMemories(json.memories || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMemories();
  }, []);

  const handlePickFile = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
      setError('Please choose an image or video file.');
      return;
    }
    setError('');
    setSelectedFile(file);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSaveNew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please select a photo or video.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      fd.append('bucket', 'moments');
      fd.append('universeScope', 'universe');

      const upRes = await authFetch('/api/media/upload', { method: 'POST', body: fd });
      const upJson = await upRes.json();
      if (!upRes.ok || !upJson.path) {
        setError(upJson.error || 'Media upload failed.');
        return;
      }

      const res = await authFetch('/api/universe/memories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim() || 'Our Moment',
          description,
          memoryDate,
          mediaPath: upJson.path,
          mediaType: selectedFile.type.startsWith('video/') ? 'video' : 'image',
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Failed to save memory.');
        return;
      }
      setMemories((prev) => [json.memory, ...prev]);
      setTitle('');
      setDescription('');
      setSelectedFile(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      setShowAdd(false);
      queryClient.invalidateQueries({ queryKey: ['couple'] });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSubmitting(true);
    try {
      const res = await authFetch('/api/universe/memories', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memoryId: editing.id,
          title: editing.title,
          description: editing.description,
          memoryDate: editing.memoryDate,
        }),
      });
      if (res.ok) {
        const json = await res.json();
        setMemories((prev) => prev.map((m) => (m.id === editing.id ? json.memory : m)));
        setEditing(null);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    setMemories((prev) => prev.filter((m) => m.id !== id));
    setViewing(null);
    await authFetch(`/api/universe/memories?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    queryClient.invalidateQueries({ queryKey: ['couple'] });
  };

  return (
    <DashboardLayout>
      <UniverseSubpageShell
        title="Memories"
        subtitle="Our private shared gallery & timeline"
        connected={connected}
        loading={loading}
        rightAction={
          connected ? (
            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="px-4 py-2 rounded-full uni-btn-sage text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Add Memory</span>
            </button>
          ) : null
        }
      >
        {showAdd && (
          <form onSubmit={handleSaveNew} className="rounded-3xl p-5 uni-card space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[var(--uni-text)]">Save a Shared Memory</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="p-1 text-[var(--uni-muted)]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*,video/*"
              className="hidden"
              onChange={(e) => handlePickFile(e.target.files?.[0] || null)}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full py-5 rounded-2xl border-2 border-dashed border-[var(--uni-sage)] bg-[var(--uni-bg)] flex flex-col items-center justify-center gap-2 text-xs font-semibold text-[var(--uni-sage-deep)] active:scale-[0.99]"
            >
              <ImagePlus className="w-6 h-6" />
              <span>{selectedFile ? selectedFile.name : 'Choose Photo or Video (Private)'}</span>
            </button>

            {previewUrl && selectedFile?.type.startsWith('image/') && (
              <img src={previewUrl} alt="Preview" className="w-full max-h-56 object-cover rounded-2xl" />
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Memory title..."
                maxLength={120}
                className="px-3.5 py-2.5 rounded-xl bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)]"
              />
              <input
                type="date"
                value={memoryDate}
                onChange={(e) => setMemoryDate(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)]"
              />
            </div>

            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="Write a short story or feeling about this moment..."
              maxLength={1000}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)]"
            />

            {error && <p className="text-xs font-semibold text-red-600 dark:text-red-400">{error}</p>}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-full uni-btn-sage text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{submitting ? 'Uploading Privately...' : 'Save Memory'}</span>
            </button>
          </form>
        )}

        {memories.length === 0 ? (
          <div className="rounded-3xl p-10 uni-card text-center space-y-3">
            <ImagePlus className="w-10 h-10 text-[var(--uni-sage)] mx-auto" />
            <h2 className="font-serif text-xl font-semibold text-[var(--uni-text)]">No Memories Saved Yet</h2>
            <p className="text-xs text-[var(--uni-muted)] max-w-sm mx-auto leading-relaxed">
              Capture your favourite photos, videos, and stories together in private signed storage.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {memories.map((m) => (
              <div
                key={m.id}
                onClick={() => setViewing(m)}
                className="rounded-3xl overflow-hidden uni-card cursor-pointer hover:border-[var(--uni-sage)] active:scale-[0.99] transition-transform"
              >
                <div className="relative h-52 bg-[var(--uni-pill)] flex items-center justify-center overflow-hidden">
                  {m.signedUrl ? (
                    m.mediaType === 'video' ? (
                      <>
                        <video src={m.signedUrl} className="w-full h-full object-cover" muted playsInline />
                        <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
                          <Play className="w-9 h-9 text-white fill-white/80" />
                        </div>
                      </>
                    ) : (
                      <img src={m.signedUrl} alt={m.title} loading="lazy" className="w-full h-full object-cover" />
                    )
                  ) : (
                    <ImagePlus className="w-8 h-8 text-[var(--uni-muted)]" />
                  )}
                </div>
                <div className="p-4 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[var(--uni-text)] truncate">{m.title}</h3>
                    <span className="text-[11px] text-[var(--uni-muted)] flex items-center gap-1 shrink-0">
                      <Calendar className="w-3 h-3" />
                      {m.memoryDate}
                    </span>
                  </div>
                  {m.description && (
                    <p className="text-xs text-[var(--uni-muted)] line-clamp-2">{m.description}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {viewing && (
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setViewing(null)}
          >
            <div
              className="universe-scope w-full max-w-lg rounded-3xl overflow-hidden uni-card shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bg-black flex items-center justify-center max-h-[60dvh]">
                {viewing.signedUrl &&
                  (viewing.mediaType === 'video' ? (
                    <video src={viewing.signedUrl} controls playsInline className="w-full max-h-[60dvh]" />
                  ) : (
                    <img src={viewing.signedUrl} alt={viewing.title} className="w-full max-h-[60dvh] object-contain" />
                  ))}
              </div>
              <div className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-serif text-xl font-semibold text-[var(--uni-text)]">{viewing.title}</h3>
                    <p className="text-xs text-[var(--uni-muted)]">{viewing.memoryDate}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {viewing.authorId === currentUser?.id && viewing.source !== 'legacy_moment' && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(viewing);
                          setViewing(null);
                        }}
                        className="p-2 rounded-full bg-[var(--uni-pill)] text-[var(--uni-text)]"
                        aria-label="Edit memory"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    )}
                    {viewing.authorId === currentUser?.id && (
                      <button
                        type="button"
                        onClick={() => handleDelete(viewing.id)}
                        className="p-2 rounded-full bg-red-500/15 text-red-600 dark:text-red-400"
                        aria-label="Delete memory"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                    <button type="button" onClick={() => setViewing(null)} className="p-2 rounded-full text-[var(--uni-muted)]">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                {viewing.description && <p className="text-sm text-[var(--uni-text)] leading-relaxed">{viewing.description}</p>}
              </div>
            </div>
          </div>
        )}

        {editing && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setEditing(null)}>
            <form onSubmit={handleSaveEdit} onClick={(e) => e.stopPropagation()} className="universe-scope w-full max-w-md rounded-3xl p-6 uni-card space-y-3">
              <h3 className="font-serif text-xl font-semibold text-[var(--uni-text)]">Edit Memory</h3>
              <input
                type="text"
                value={editing.title}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)]"
              />
              <input
                type="date"
                value={editing.memoryDate}
                onChange={(e) => setEditing({ ...editing, memoryDate: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)]"
              />
              <textarea
                rows={3}
                value={editing.description}
                onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)]"
              />
              <div className="flex gap-2">
                <button type="button" onClick={() => setEditing(null)} className="flex-1 py-2.5 rounded-xl border border-[var(--uni-border)] text-xs font-semibold">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="flex-1 py-2.5 rounded-xl uni-btn-sage text-xs font-bold">
                  {submitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        )}
      </UniverseSubpageShell>
    </DashboardLayout>
  );
}
