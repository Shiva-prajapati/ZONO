'use client';

import React, { useState, useRef } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  Heart,
  Calendar,
  Sparkles,
  Plus,
  Pin,
  Trash2,
  Camera,
  Gift,
  Star,
  Edit3,
  MessageCircle,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';
import { useAuth } from '@/lib/auth-context';
import { useCoupleSpace } from '@/lib/use-chat-queries';
import { authFetch } from '@/lib/api-fetch';
import { uploadMediaFile } from '@/lib/storage';

const ImageViewerModal = dynamic(
  () => import('@/components/ui/ImageViewerModal').then((m) => m.ImageViewerModal),
  { ssr: false }
);

function getDaysTogether(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const start = new Date(dateStr);
  if (Number.isNaN(start.getTime())) return null;
  return Math.max(1, Math.floor((Date.now() - start.getTime()) / 86400000) + 1);
}

function getDaysUntilNext(dateStr: string, isYearly = true): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const src = new Date(dateStr);
  if (Number.isNaN(src.getTime())) return 0;

  let next = new Date(src);
  next.setHours(0, 0, 0, 0);
  if (isYearly) {
    next.setFullYear(today.getFullYear());
    if (next < today) next.setFullYear(today.getFullYear() + 1);
  }
  return Math.round((next.getTime() - today.getTime()) / 86400000);
}

export default function CoupleSpacePage() {
  const { currentUser } = useAuth();
  const queryClient = useQueryClient();
  const { data, isLoading } = useCoupleSpace(currentUser?.id);

  const couple = data?.couple;
  const notes = data?.notes || [];
  const dates = data?.dates || [];
  const moments = data?.moments || [];
  const migrationPending = data?.migrationPending;

  const [editingDetails, setEditingDetails] = useState(false);
  const [titleInput, setTitleInput] = useState('');
  const [anniversaryInput, setAnniversaryInput] = useState('');
  const [nicknameInput, setNicknameInput] = useState('');
  const [welcomeInput, setWelcomeInput] = useState('');

  const [noteText, setNoteText] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteMood, setNoteMood] = useState('romantic');

  const [dateTitle, setDateTitle] = useState('');
  const [dateValue, setDateValue] = useState('');
  const [dateCategory, setDateCategory] = useState<'anniversary' | 'birthday' | 'first_date' | 'trip' | 'milestone'>('milestone');

  const [momentCaption, setMomentCaption] = useState('');
  const [uploadingMoment, setUploadingMoment] = useState(false);
  const [selectedMomentImg, setSelectedMomentImg] = useState<{ url: string; caption?: string; id?: string; fav?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');

  const momentFileRef = useRef<HTMLInputElement | null>(null);

  const refreshCouple = () => {
    queryClient.invalidateQueries({ queryKey: ['couple'] });
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  };

  const partnerNickname =
    couple && currentUser
      ? couple.user1_id === currentUser.id
        ? couple.nickname_for_user2
        : couple.nickname_for_user1
      : '';

  const daysTogether = getDaysTogether(couple?.anniversary_date);
  const nextAnniversaryDays = couple?.anniversary_date
    ? getDaysUntilNext(couple.anniversary_date, true)
    : null;

  const startEditDetails = () => {
    setTitleInput(couple?.couple_title || 'Our Little World');
    setAnniversaryInput(couple?.anniversary_date || '');
    setNicknameInput(partnerNickname || '');
    setWelcomeInput(couple?.welcome_note || '');
    setEditingDetails(true);
  };

  const saveCoupleDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couple) return;
    setSaving(true);
    await authFetch('/api/couple', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_space',
        coupleId: couple.id,
        couple_title: titleInput,
        anniversary_date: anniversaryInput || null,
        partner_nickname: nicknameInput,
        welcome_note: welcomeInput,
      }),
    });
    setSaving(false);
    setEditingDetails(false);
    refreshCouple();
    showToast('Couple settings updated ❤️');
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couple || !noteText.trim()) return;
    setSaving(true);
    await authFetch('/api/couple', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_note',
        coupleId: couple.id,
        title: noteTitle,
        content: noteText,
        mood: noteMood,
      }),
    });
    setNoteTitle('');
    setNoteText('');
    setSaving(false);
    refreshCouple();
    showToast('Love note shared 💕');
  };

  const handleAddDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couple || !dateTitle.trim() || !dateValue) return;
    setSaving(true);
    await authFetch('/api/couple', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_date',
        coupleId: couple.id,
        title: dateTitle,
        event_date: dateValue,
        category: dateCategory,
        is_yearly: true,
      }),
    });
    setDateTitle('');
    setDateValue('');
    setSaving(false);
    refreshCouple();
    showToast('Special date saved 📅');
  };

  const handleUploadMoment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !couple) return;
    setUploadingMoment(true);
    const up = await uploadMediaFile(file, 'moments');
    if (up.url) {
      await authFetch('/api/couple', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add_moment',
          coupleId: couple.id,
          image_url: up.url,
          caption: momentCaption,
        }),
      });
      setMomentCaption('');
      refreshCouple();
      showToast('Memory saved to your couple gallery ✨');
    } else {
      showToast(up.error || 'Could not upload photo');
    }
    setUploadingMoment(false);
    if (momentFileRef.current) momentFileRef.current.value = '';
  };

  return (
    <DashboardLayout>
      <div className="max-w-5xl mx-auto space-y-6">
        {toast && (
          <div className="fixed top-20 right-4 z-50 px-4 py-2.5 rounded-2xl neon-btn-primary text-xs font-bold text-white shadow-xl flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{toast}</span>
          </div>
        )}

        {isLoading ? (
          <div className="py-20 flex justify-center">
            <Loader2 className="w-8 h-8 text-zono-neonPink animate-spin" />
          </div>
        ) : migrationPending ? (
          <div className="rounded-3xl p-8 bg-zono-surface border border-zono-border text-center space-y-3">
            <Heart className="w-10 h-10 text-zono-neonPink mx-auto" />
            <h2 className="text-lg font-bold text-zono-ink">Couple Space Tables Pending Migration</h2>
            <p className="text-xs text-zono-muted max-w-md mx-auto">
              Run <code className="text-zono-neonPink">supabase/schema_v2.sql</code> in Supabase SQL Editor to enable Couple Spaces, Love Notes, and Special Date Countdowns.
            </p>
          </div>
        ) : !couple ? (
          <div className="rounded-3xl p-8 sm:p-12 bg-zono-surface border border-zono-border text-center space-y-4 shadow-xl">
            <div className="w-16 h-16 rounded-full neon-btn-primary mx-auto flex items-center justify-center heart-glow">
              <Heart className="w-8 h-8 text-white fill-current" />
            </div>
            <h1 className="text-xl font-bold text-zono-ink">Start Your Private Couple World</h1>
            <p className="text-xs sm:text-sm text-zono-muted max-w-md mx-auto">
              Start a private conversation with your partner first — your shared Couple Space, anniversary counter, love notes, and private memories automatically unlock together.
            </p>
            <Link
              href="/search"
              className="inline-flex items-center gap-2 neon-btn-primary px-6 py-3 rounded-full text-xs font-bold text-white shadow"
            >
              <span>Find Your Partner</span>
            </Link>
          </div>
        ) : (
          <>
            {/* Couple Hero Card */}
            <div className="rounded-3xl p-6 sm:p-8 bg-gradient-to-br from-zono-surface via-zono-card to-zono-deepPurple border border-zono-border shadow-xl relative overflow-hidden">
              <div className="flex flex-col md:flex-row items-center justify-between gap-6">
                <div className="flex flex-col sm:flex-row items-center gap-5 text-center sm:text-left">
                  <div className="flex items-center -space-x-3">
                    <ProfileAvatar avatarUrl={currentUser?.avatar_url} name={currentUser?.display_name} size="xl" />
                    <div className="w-9 h-9 rounded-full neon-btn-primary flex items-center justify-center z-10 ring-4 ring-zono-surface heart-glow">
                      <Heart className="w-4 h-4 text-white fill-current" />
                    </div>
                    <ProfileAvatar avatarUrl={couple.partner?.avatar_url} name={partnerNickname || couple.partner?.display_name} size="xl" />
                  </div>

                  <div className="space-y-1">
                    <h1 className="text-2xl font-extrabold text-zono-ink">{couple.couple_title}</h1>
                    <p className="text-xs font-semibold text-zono-neonPink">
                      {currentUser?.display_name} &amp; {partnerNickname || couple.partner?.display_name}
                      {partnerNickname && couple.partner?.display_name ? (
                        <span className="text-zono-muted font-normal"> ({couple.partner.display_name})</span>
                      ) : null}
                    </p>
                    {couple.welcome_note && (
                      <p className="text-xs italic text-zono-muted pt-1">&ldquo;{couple.welcome_note}&rdquo;</p>
                    )}
                  </div>
                </div>

                {/* Days Counter & Actions */}
                <div className="flex flex-wrap items-center justify-center gap-3">
                  {daysTogether && (
                    <div className="px-4 py-2.5 rounded-2xl bg-zono-midnight/80 border border-zono-neonPink/30 text-center">
                      <div className="text-2xl font-black gradient-text-pink">{daysTogether}</div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-zono-muted">
                        Days Together
                      </div>
                    </div>
                  )}
                  {nextAnniversaryDays !== null && (
                    <div className="px-4 py-2.5 rounded-2xl bg-zono-midnight/80 border border-zono-border text-center">
                      <div className="text-2xl font-black text-zono-ink">{nextAnniversaryDays}</div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-zono-muted">
                        Days to Anniversary
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={startEditDetails}
                      className="px-4 py-2 rounded-xl bg-zono-card hover:bg-zono-cardHover border border-zono-border text-xs font-semibold text-zono-ink flex items-center gap-1.5"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-zono-neonPink" />
                      <span>Customize</span>
                    </button>
                    {couple.conversation_id && (
                      <Link
                        href={`/chat/${couple.conversation_id}`}
                        className="px-4 py-2 rounded-xl neon-btn-primary text-xs font-bold text-white flex items-center gap-1.5"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Open Chat</span>
                      </Link>
                    )}
                  </div>
                </div>
              </div>

              {/* Edit Details Drawer */}
              {editingDetails && (
                <form onSubmit={saveCoupleDetails} className="mt-6 pt-6 border-t border-zono-border grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-zono-muted mb-1">Couple Space Title</label>
                    <input
                      type="text"
                      value={titleInput}
                      onChange={(e) => setTitleInput(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-zono-card border border-zono-border text-xs text-zono-ink focus:outline-none focus:border-zono-neonPink"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-zono-muted mb-1">Anniversary Date</label>
                    <input
                      type="date"
                      value={anniversaryInput}
                      onChange={(e) => setAnniversaryInput(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-zono-card border border-zono-border text-xs text-zono-ink focus:outline-none focus:border-zono-neonPink"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-zono-muted mb-1">Partner Nickname</label>
                    <input
                      type="text"
                      value={nicknameInput}
                      onChange={(e) => setNicknameInput(e.target.value)}
                      placeholder="e.g. My Sunshine, Babe"
                      className="w-full px-3.5 py-2 rounded-xl bg-zono-card border border-zono-border text-xs text-zono-ink focus:outline-none focus:border-zono-neonPink"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-zono-muted mb-1">Romantic Welcome Message</label>
                    <input
                      type="text"
                      value={welcomeInput}
                      onChange={(e) => setWelcomeInput(e.target.value)}
                      placeholder="A sweet greeting shown on your dashboard..."
                      className="w-full px-3.5 py-2 rounded-xl bg-zono-card border border-zono-border text-xs text-zono-ink focus:outline-none focus:border-zono-neonPink"
                    />
                  </div>
                  <div className="sm:col-span-2 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingDetails(false)}
                      className="px-4 py-2 rounded-xl bg-zono-card border border-zono-border text-xs text-zono-muted"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="neon-btn-primary px-5 py-2 rounded-xl text-xs font-bold text-white"
                    >
                      {saving ? 'Saving...' : 'Save Couple Details'}
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Grid: Love Notes + Special Dates */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Love Notes */}
              <div className="rounded-3xl p-5 sm:p-6 bg-zono-surface border border-zono-border shadow-lg space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-zono-ink flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-zono-neonPink" />
                    <span>Private Love Notes</span>
                  </h2>
                  <span className="text-xs text-zono-muted">{notes.length} notes</span>
                </div>

                <form onSubmit={handleAddNote} className="space-y-2.5 p-3.5 rounded-2xl bg-zono-surfaceLight/70 border border-zono-border">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={noteTitle}
                      onChange={(e) => setNoteTitle(e.target.value)}
                      placeholder="Title (optional)"
                      className="flex-1 px-3 py-1.5 rounded-xl bg-zono-card border border-zono-border text-xs text-zono-ink focus:outline-none focus:border-zono-neonPink"
                    />
                    <select
                      value={noteMood}
                      onChange={(e) => setNoteMood(e.target.value)}
                      className="px-2.5 py-1.5 rounded-xl bg-zono-card border border-zono-border text-xs text-zono-ink"
                    >
                      <option value="romantic">❤️ Romantic</option>
                      <option value="sweet">🥰 Sweet</option>
                      <option value="missing">🥺 Missing You</option>
                      <option value="grateful">✨ Grateful</option>
                    </select>
                  </div>
                  <textarea
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    rows={2}
                    placeholder="Write a private love note for your partner..."
                    className="w-full px-3 py-2 rounded-xl bg-zono-card border border-zono-border text-xs text-zono-ink focus:outline-none focus:border-zono-neonPink resize-none"
                    required
                  />
                  <button
                    type="submit"
                    disabled={saving || !noteText.trim()}
                    className="w-full neon-btn-primary py-2 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Pin Love Note</span>
                  </button>
                </form>

                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                  {notes.length === 0 ? (
                    <p className="text-center py-6 text-xs text-zono-muted">No love notes yet — leave the first one!</p>
                  ) : (
                    notes.map((n) => (
                      <div key={n.id} className="p-3.5 rounded-2xl bg-zono-card border border-zono-border space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            {n.title && <div className="text-xs font-bold text-zono-ink">{n.title}</div>}
                            <div className="text-[10px] text-zono-neonPink font-semibold">
                              {n.author_id === currentUser?.id ? 'From You' : `From ${partnerNickname || couple.partner?.display_name}`} • {new Date(n.created_at).toLocaleDateString()}
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={async () => {
                                await authFetch('/api/couple', {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({ action: 'toggle_pin_note', coupleId: couple.id, noteId: n.id }),
                                });
                                refreshCouple();
                              }}
                              className={`p-1.5 rounded-lg ${n.is_pinned ? 'text-zono-neonPink bg-zono-surfaceLight' : 'text-zono-muted hover:text-zono-ink'}`}
                              title="Pin note"
                            >
                              <Pin className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await authFetch('/api/couple', {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({ action: 'delete_note', coupleId: couple.id, noteId: n.id }),
                                });
                                refreshCouple();
                              }}
                              className="p-1.5 rounded-lg text-zono-muted hover:text-red-500"
                              title="Delete note"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <p className="text-xs text-zono-softWhite whitespace-pre-wrap leading-relaxed">{n.content}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Special Dates & Birthday/Anniversary Reminders */}
              <div className="rounded-3xl p-5 sm:p-6 bg-zono-surface border border-zono-border shadow-lg space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-zono-ink flex items-center gap-2">
                    <Gift className="w-4 h-4 text-zono-royalViolet" />
                    <span>Special Dates &amp; Reminders</span>
                  </h2>
                  <span className="text-xs text-zono-muted">{dates.length} saved</span>
                </div>

                <form onSubmit={handleAddDate} className="space-y-2.5 p-3.5 rounded-2xl bg-zono-surfaceLight/70 border border-zono-border">
                  <input
                    type="text"
                    value={dateTitle}
                    onChange={(e) => setDateTitle(e.target.value)}
                    placeholder="Event (e.g. Partner's Birthday, First Coffee)..."
                    className="w-full px-3 py-2 rounded-xl bg-zono-card border border-zono-border text-xs text-zono-ink focus:outline-none focus:border-zono-neonPink"
                    required
                  />
                  <div className="flex gap-2">
                    <input
                      type="date"
                      value={dateValue}
                      onChange={(e) => setDateValue(e.target.value)}
                      className="flex-1 px-3 py-1.5 rounded-xl bg-zono-card border border-zono-border text-xs text-zono-ink"
                      required
                    />
                    <select
                      value={dateCategory}
                      onChange={(e) => setDateCategory(e.target.value as any)}
                      className="px-2.5 py-1.5 rounded-xl bg-zono-card border border-zono-border text-xs text-zono-ink"
                    >
                      <option value="anniversary">Anniversary</option>
                      <option value="birthday">Birthday</option>
                      <option value="first_date">First Date</option>
                      <option value="trip">Trip</option>
                      <option value="milestone">Milestone</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={saving || !dateTitle.trim() || !dateValue}
                    className="w-full neon-btn-primary py-2 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-1.5"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Add Reminder</span>
                  </button>
                </form>

                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                  {dates.length === 0 ? (
                    <p className="text-center py-6 text-xs text-zono-muted">Add birthdays, anniversaries &amp; special milestones!</p>
                  ) : (
                    dates.map((d) => {
                      const daysLeft = getDaysUntilNext(d.event_date, d.is_yearly);
                      return (
                        <div key={d.id} className="flex items-center justify-between p-3 rounded-2xl bg-zono-card border border-zono-border">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-zono-ink truncate">{d.title}</div>
                            <div className="text-[11px] text-zono-muted">
                              {new Date(d.event_date).toLocaleDateString()} • {d.category.replace('_', ' ')}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="px-2.5 py-1 rounded-full bg-zono-surfaceLight border border-zono-neonPink/30 text-[11px] font-bold text-zono-neonPink">
                              {daysLeft === 0 ? 'Today! 🎉' : `In ${daysLeft}d`}
                            </span>
                            <button
                              type="button"
                              onClick={async () => {
                                await authFetch('/api/couple', {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({ action: 'delete_date', coupleId: couple.id, dateId: d.id }),
                                });
                                refreshCouple();
                              }}
                              className="p-1 text-zono-muted hover:text-red-500"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Shared Moments Private Gallery */}
            <div className="rounded-3xl p-5 sm:p-6 bg-zono-surface border border-zono-border shadow-lg space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-zono-ink flex items-center gap-2">
                    <Camera className="w-4 h-4 text-zono-neonPink" />
                    <span>Shared Moments Gallery</span>
                  </h2>
                  <p className="text-xs text-zono-muted">Private memories shared only between you two</p>
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto">
                  <input
                    type="text"
                    value={momentCaption}
                    onChange={(e) => setMomentCaption(e.target.value)}
                    placeholder="Caption..."
                    className="px-3 py-2 rounded-xl bg-zono-card border border-zono-border text-xs text-zono-ink flex-1 min-w-0 sm:w-52"
                  />
                  <input
                    type="file"
                    ref={momentFileRef}
                    accept="image/*"
                    onChange={handleUploadMoment}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => momentFileRef.current?.click()}
                    disabled={uploadingMoment}
                    className="neon-btn-primary px-4 py-2 rounded-xl text-xs font-bold text-white flex items-center gap-1.5 shrink-0"
                  >
                    {uploadingMoment ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                    <span>Add Memory</span>
                  </button>
                </div>
              </div>

              {moments.length === 0 ? (
                <div className="text-center py-10 rounded-2xl bg-zono-surfaceLight/50 border border-zono-border text-xs text-zono-muted">
                  No shared photos yet — upload your favorite photo together!
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {moments.map((m) => (
                    <div
                      key={m.id}
                      onClick={() =>
                        setSelectedMomentImg({
                          url: m.image_url,
                          caption: m.caption || undefined,
                          id: m.id,
                          fav: m.is_favorite,
                        })
                      }
                      className="relative group aspect-square rounded-2xl overflow-hidden border border-zono-border bg-zono-card cursor-pointer shadow-sm"
                    >
                      <img src={m.image_url} alt={m.caption || 'Memory'} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" loading="lazy" />
                      {m.is_favorite && (
                        <span className="absolute top-2 right-2 p-1.5 rounded-full bg-black/50 text-zono-neonPink">
                          <Star className="w-3.5 h-3.5 fill-current" />
                        </span>
                      )}
                      {m.caption && (
                        <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/80 to-transparent text-[11px] text-white truncate">
                          {m.caption}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <ImageViewerModal
        isOpen={!!selectedMomentImg}
        imageUrl={selectedMomentImg?.url || ''}
        caption={selectedMomentImg?.caption}
        isFavorite={selectedMomentImg?.fav}
        onToggleFavorite={
          selectedMomentImg?.id && couple
            ? async () => {
                await authFetch('/api/couple', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    action: 'toggle_moment_fav',
                    coupleId: couple.id,
                    momentId: selectedMomentImg.id,
                  }),
                });
                setSelectedMomentImg((prev) => (prev ? { ...prev, fav: !prev.fav } : null));
                refreshCouple();
              }
            : undefined
        }
        onClose={() => setSelectedMomentImg(null)}
      />
    </DashboardLayout>
  );
}
