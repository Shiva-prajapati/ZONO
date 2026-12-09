'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Bookmark,
  Calendar,
  Check,
  Clock,
  Heart,
  Loader2,
  Phone,
  Plus,
  ShieldCheck,
  Trash2,
  Unlink,
  Video,
  X,
} from 'lucide-react';
import { authFetch } from '@/lib/api-fetch';
import { AudioPlayer } from '@/components/chat/AudioPlayer';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import type { CallType } from '@/types/database';

export interface UsSpaceInviteDto {
  id: string;
  spaceId: string;
  senderId: string;
  recipientId: string;
  status: 'pending' | 'accepted' | 'declined' | 'expired' | 'revoked';
  expiresAt: string;
  respondedAt?: string | null;
  createdAt: string;
}

export interface UsSpaceDto {
  id: string;
  conversationId: string;
  status: 'pending' | 'accepted' | 'expired' | 'revoked' | 'disconnected';
  epoch: number;
  createdBy: string;
  disconnectedBy?: string | null;
  disconnectedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UsTimelineItemDto {
  id: string;
  spaceId: string;
  sourceMessageId: string;
  itemType: 'text' | 'photo' | 'voice';
  content: string;
  mediaUrl?: string | null;
  mediaMime?: string | null;
  durationSeconds?: number | null;
  savedByUserId: string;
  savedByName: string;
  senderId: string;
  senderName: string;
  sharedNote: string;
  sharedNoteUpdatedByName?: string | null;
  sharedNoteUpdatedAt?: string | null;
  sourceCreatedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface UsCallPlanDto {
  id: string;
  spaceId: string;
  conversationId: string;
  planType: 'voice' | 'video' | 'date';
  status: 'proposed' | 'countered' | 'confirmed' | 'declined' | 'cancelled' | 'completed';
  proposedByUserId: string;
  lastUpdatedByUserId: string;
  scheduledForUtc: string;
  note: string;
  reminderVersion: number;
  cancelledBy?: string | null;
  cancelledAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

interface UsSpaceSheetProps {
  isOpen: boolean;
  initialTab?: 'timeline' | 'plans';
  conversationId: string;
  currentUserId: string;
  partnerName: string;
  isPartnerBlocked: boolean;
  syncTick?: number;
  onClose: () => void;
  onOpenPhoto?: (url: string, caption?: string) => void;
  onJoinCall: (callType: CallType) => void;
  canStartCall: boolean;
  onToast: (text: string, isError?: boolean) => void;
}

function formatLocalDateTime(utcIso?: string | null): string {
  if (!utcIso) return '';
  const d = new Date(utcIso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(d);
}

function toDefaultLocalInputValue(offsetMinutes = 60): string {
  const d = new Date(Date.now() + offsetMinutes * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

export function UsSpaceSheet({
  isOpen,
  initialTab = 'timeline',
  conversationId,
  currentUserId,
  partnerName,
  isPartnerBlocked,
  syncTick = 0,
  onClose,
  onOpenPhoto,
  onJoinCall,
  canStartCall,
  onToast,
}: UsSpaceSheetProps) {
  const [tab, setTab] = useState<'timeline' | 'plans'>(initialTab);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [space, setSpace] = useState<UsSpaceDto | null>(null);
  const [invite, setInvite] = useState<UsSpaceInviteDto | null>(null);
  const [timeline, setTimeline] = useState<UsTimelineItemDto[]>([]);
  const [plans, setPlans] = useState<UsCallPlanDto[]>([]);
  const [dueReminders, setDueReminders] = useState<any[]>([]);

  // Timeline note editor
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [confirmRemoveItem, setConfirmRemoveItem] = useState<UsTimelineItemDto | null>(null);

  // Plan composer & counter editor
  const [showProposeForm, setShowProposeForm] = useState(false);
  const [proposeType, setProposeType] = useState<'voice' | 'video' | 'date'>('voice');
  const [proposeLocalTime, setProposeLocalTime] = useState(() => toDefaultLocalInputValue(60));
  const [proposeNote, setProposeNote] = useState('');

  const [counterPlanId, setCounterPlanId] = useState<string | null>(null);
  const [counterLocalTime, setCounterLocalTime] = useState('');
  const [counterNote, setCounterNote] = useState('');

  // Disconnect confirmation
  const [confirmDisconnectOpen, setConfirmDisconnectOpen] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, isOpen]);

  const loadState = useCallback(
    async (silent = false) => {
      if (!conversationId || !isOpen) return;
      if (!silent) setLoading(true);
      try {
        const res = await authFetch(`/api/us-space?conversationId=${encodeURIComponent(conversationId)}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorMsg(data.error || 'Could not load Us Space');
          return;
        }
        setSpace(data.space || null);
        setInvite(data.invite || null);
        setTimeline(Array.isArray(data.timeline) ? data.timeline : []);
        setPlans(Array.isArray(data.plans) ? data.plans : []);
        setDueReminders(Array.isArray(data.dueReminders) ? data.dueReminders : []);
        setErrorMsg(null);
      } catch {
        setErrorMsg('Network error loading Us Space');
      } finally {
        setLoading(false);
      }
    },
    [conversationId, isOpen]
  );

  useEffect(() => {
    if (isOpen) {
      loadState(false);
    }
  }, [isOpen, loadState, syncTick]);

  const runSpaceAction = useCallback(
    async (
      action: 'invite' | 'accept' | 'decline' | 'revoke' | 'disconnect',
      inviteId?: string
    ) => {
      if (busyAction) return;
      setBusyAction(action);
      setErrorMsg(null);
      try {
        const res = await authFetch('/api/us-space', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ conversationId, action, inviteId }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorMsg(data.error || `Action "${action}" failed`);
          await loadState(true);
          return;
        }
        setSpace(data.space || null);
        setInvite(data.invite || null);
        setTimeline(Array.isArray(data.timeline) ? data.timeline : []);
        setPlans(Array.isArray(data.plans) ? data.plans : []);
        setDueReminders(Array.isArray(data.dueReminders) ? data.dueReminders : []);

        if (action === 'invite') onToast('Us Space invitation sent');
        if (action === 'accept') onToast('Us Space connected ❤️');
        if (action === 'decline') onToast('Invitation declined');
        if (action === 'revoke') onToast('Invitation revoked');
        if (action === 'disconnect') {
          setConfirmDisconnectOpen(false);
          onToast('Us Space disconnected. Chat history preserved.');
        }
      } catch {
        setErrorMsg('Connection error. Please try again.');
      } finally {
        setBusyAction(null);
      }
    },
    [busyAction, conversationId, loadState, onToast]
  );

  const handleSaveTimelineNote = useCallback(
    async (itemId: string) => {
      if (busyAction) return;
      setBusyAction(`note:${itemId}`);
      try {
        const res = await authFetch('/api/us-space/timeline', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ conversationId, itemId, sharedNote: noteDraft }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          onToast(data.error || 'Could not save note', true);
          return;
        }
        setTimeline((prev) => prev.map((it) => (it.id === itemId ? data.item : it)));
        setEditingNoteId(null);
        setNoteDraft('');
        onToast('Shared note updated');
      } finally {
        setBusyAction(null);
      }
    },
    [busyAction, conversationId, noteDraft, onToast]
  );

  const handleRemoveTimelineItem = useCallback(async () => {
    if (!confirmRemoveItem || busyAction) return;
    const itemId = confirmRemoveItem.id;
    setBusyAction(`del:${itemId}`);
    try {
      const res = await authFetch(
        `/api/us-space/timeline?conversationId=${encodeURIComponent(conversationId)}&itemId=${encodeURIComponent(
          itemId
        )}`,
        { method: 'DELETE' }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        onToast(err.error || 'Failed removing item', true);
        return;
      }
      setTimeline((prev) => prev.filter((it) => it.id !== itemId));
      setConfirmRemoveItem(null);
      onToast('Removed from Our Timeline (original chat message kept)');
    } finally {
      setBusyAction(null);
    }
  }, [busyAction, confirmRemoveItem, conversationId, onToast]);

  const handlePlanAction = useCallback(
    async (payload: {
      action: 'propose' | 'counter' | 'confirm' | 'decline' | 'cancel';
      planId?: string;
      planType?: 'voice' | 'video' | 'date';
      localDateTime?: string;
      note?: string;
    }) => {
      if (busyAction) return;
      let scheduledForUtc: string | undefined;
      if (payload.localDateTime) {
        const parsed = new Date(payload.localDateTime);
        if (Number.isNaN(parsed.getTime())) {
          setErrorMsg('Please select a valid date and time.');
          return;
        }
        scheduledForUtc = parsed.toISOString();
      }

      setBusyAction(`plan:${payload.action}`);
      setErrorMsg(null);
      try {
        const res = await authFetch('/api/us-space/plans', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conversationId,
            action: payload.action,
            planId: payload.planId,
            planType: payload.planType,
            scheduledForUtc,
            note: payload.note,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorMsg(data.error || 'Could not update plan');
          return;
        }

        await loadState(true);
        if (payload.action === 'propose') {
          setShowProposeForm(false);
          setProposeNote('');
          onToast('Plan proposed');
        } else if (payload.action === 'counter') {
          setCounterPlanId(null);
          setCounterNote('');
          onToast('Suggested new time');
        } else if (payload.action === 'confirm') {
          onToast('Plan confirmed ❤️');
        } else if (payload.action === 'decline') {
          onToast('Plan declined');
        } else if (payload.action === 'cancel') {
          onToast('Plan cancelled');
        }
      } finally {
        setBusyAction(null);
      }
    },
    [busyAction, conversationId, loadState, onToast]
  );

  if (!isOpen) return null;

  const isAccepted = space?.status === 'accepted';
  const isIncomingPending = invite?.status === 'pending' && invite.recipientId === currentUserId;
  const isOutgoingPending = invite?.status === 'pending' && invite.senderId === currentUserId;

  return (
    <div
      data-testid="us-space-sheet"
      className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Us Space"
    >
      <div
        className="w-full sm:max-w-lg max-h-[92dvh] rounded-t-[28px] sm:rounded-3xl bg-zono-surface border border-zono-border shadow-2xl flex flex-col overflow-hidden text-zono-ink"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sheet Header */}
        <div className="px-4 py-3.5 border-b border-zono-border flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-[var(--zono-active-nav-bg)] border border-[#B76E79]/30 flex items-center justify-center text-zono-royalViolet shrink-0">
              <Heart className="w-4 h-4 fill-current" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-zono-ink truncate">Us Space</h2>
                {space?.status && (
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-semibold capitalize ${
                      space.status === 'accepted'
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : space.status === 'pending'
                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                        : 'bg-zono-card text-zono-muted border border-zono-border'
                    }`}
                  >
                    {space.status}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zono-muted truncate">
                Private shared space with {partnerName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isAccepted && (
              <button
                type="button"
                onClick={() => setConfirmDisconnectOpen(true)}
                className="px-2.5 py-1.5 rounded-full text-[11px] font-semibold text-red-500 hover:bg-red-500/10 flex items-center gap-1"
                title="Disconnect Us Space"
              >
                <Unlink className="w-3.5 h-3.5" />
                <span>Disconnect</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Us Space"
              className="w-8 h-8 rounded-full flex items-center justify-center text-zono-muted hover:text-zono-ink hover:bg-zono-cardHover"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-Tabs when Accepted */}
        {isAccepted && (
          <div className="px-4 pt-2.5 pb-2 border-b border-zono-border/70 flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTab('timeline')}
              className={`flex-1 py-2 px-3 rounded-2xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                tab === 'timeline'
                  ? 'bg-[#743B50] text-[#FDF7F2] shadow-sm'
                  : 'bg-zono-card border border-zono-border text-zono-ink hover:bg-zono-cardHover'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Our Timeline ({timeline.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('plans')}
              className={`flex-1 py-2 px-3 rounded-2xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                tab === 'plans'
                  ? 'bg-[#743B50] text-[#FDF7F2] shadow-sm'
                  : 'bg-zono-card border border-zono-border text-zono-ink hover:bg-zono-cardHover'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Next Call / Date ({plans.filter((p) => ['proposed', 'countered', 'confirmed'].includes(p.status)).length})</span>
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-3">
          {errorMsg && (
            <div className="rounded-2xl bg-red-500/12 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-500 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-zono-muted">
              <Loader2 className="w-6 h-6 animate-spin text-[#743B50] dark:text-[#D9A1AC]" />
              <span className="text-xs">Loading Us Space...</span>
            </div>
          ) : !isAccepted ? (
            /* Invite-Only Scoped Pairing View */
            <div className="space-y-3.5">
              <div className="rounded-2xl bg-zono-card border border-zono-border p-4 space-y-2.5">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-full bg-[var(--zono-active-nav-bg)] text-zono-royalViolet flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-zono-ink">Invite-only couple space</h3>
                    <p className="text-xs text-zono-muted leading-relaxed">
                      Create a shared <strong>Us Space</strong> inside this conversation with{' '}
                      <strong>{partnerName}</strong> for Our Timeline and Next Call / Next Date plans. Your regular
                      chat stays completely unchanged either way.
                    </p>
                  </div>
                </div>
              </div>

              {isIncomingPending && invite ? (
                <div className="rounded-2xl bg-zono-card border border-[#B76E79]/45 p-4 space-y-3">
                  <div className="space-y-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zono-royalViolet">
                      Pending Invitation
                    </span>
                    <p className="text-sm font-semibold text-zono-ink">
                      {partnerName} invited you to open Us Space
                    </p>
                    <p className="text-[11px] text-zono-muted flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>Single-use invite expires {formatLocalDateTime(invite.expiresAt)}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => runSpaceAction('accept', invite.id)}
                      className="flex-1 py-2.5 px-4 rounded-2xl neon-btn-primary text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      {busyAction === 'accept' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Check className="w-4 h-4" />
                      )}
                      <span>Accept Invite</span>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => runSpaceAction('decline', invite.id)}
                      className="py-2.5 px-4 rounded-2xl bg-zono-surface border border-zono-border text-xs font-semibold text-zono-ink hover:bg-zono-cardHover disabled:opacity-50"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ) : isOutgoingPending && invite ? (
                <div className="rounded-2xl bg-zono-card border border-zono-border p-4 space-y-3">
                  <div className="space-y-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-amber-500">
                      Waiting for {partnerName}
                    </span>
                    <p className="text-sm font-semibold text-zono-ink">Invitation is pending</p>
                    <p className="text-[11px] text-zono-muted flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>Expires {formatLocalDateTime(invite.expiresAt)}</span>
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => runSpaceAction('revoke', invite.id)}
                    className="w-full py-2.5 rounded-2xl border border-red-500/35 text-red-500 text-xs font-semibold hover:bg-red-500/10 disabled:opacity-50"
                  >
                    {busyAction === 'revoke' ? 'Revoking...' : 'Revoke Invite'}
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl bg-zono-card border border-zono-border p-4 space-y-3">
                  {space?.status === 'disconnected' && (
                    <p className="text-xs text-zono-muted">
                      Your previous Us Space was disconnected and is permanently closed. Shared timeline copies and
                      pending reminders were removed while original chat messages remain intact.
                    </p>
                  )}
                  {(invite?.status === 'expired' || space?.status === 'expired') && (
                    <p className="text-xs text-amber-600 dark:text-amber-300">
                      The previous single-use invite expired before acceptance. Send a fresh invite below.
                    </p>
                  )}
                  {(invite?.status === 'revoked' || invite?.status === 'declined' || space?.status === 'revoked') && (
                    <p className="text-xs text-zono-muted">
                      The previous invite was {invite?.status === 'declined' ? 'declined' : 'revoked'}.
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={Boolean(busyAction) || isPartnerBlocked}
                    onClick={() => runSpaceAction('invite')}
                    className="w-full py-2.5 px-4 rounded-2xl neon-btn-primary text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-45"
                  >
                    {busyAction === 'invite' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Heart className="w-4 h-4" />
                    )}
                    <span>{space ? 'Send New Us Space Invite' : 'Send Us Space Invite'}</span>
                  </button>
                </div>
              )}
            </div>
          ) : tab === 'timeline' ? (
            /* OUR TIMELINE VIEW */
            <div className="space-y-3">
              <div className="rounded-2xl bg-zono-card/80 border border-zono-border px-3.5 py-2.5 text-[11px] text-zono-muted leading-relaxed">
                Items saved here are visible to both you and <strong>{partnerName}</strong>. Deleting an original
                message in chat automatically hides it here, while removing an item from Our Timeline keeps your chat
                intact.
              </div>

              {timeline.length === 0 ? (
                <div className="py-10 px-5 rounded-3xl bg-zono-card border border-zono-border text-center space-y-2">
                  <div className="w-11 h-11 rounded-full bg-[var(--zono-active-nav-bg)] text-zono-royalViolet flex items-center justify-center mx-auto">
                    <Bookmark className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm font-bold text-zono-ink">Our Timeline is empty</h3>
                  <p className="text-xs text-zono-muted max-w-xs mx-auto leading-relaxed">
                    Long-press or open the menu on any text message, photo, or voice note in chat and choose{' '}
                    <strong>Save to Our Timeline</strong>.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {timeline.map((item) => {
                    const isEditingThisNote = editingNoteId === item.id;
                    return (
                      <div
                        key={item.id}
                        className="rounded-2xl bg-zono-card border border-zono-border p-3.5 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--zono-active-nav-bg)] text-zono-royalViolet font-semibold capitalize">
                                {item.itemType === 'voice' ? 'Voice Note' : item.itemType}
                              </span>
                              <span className="text-[11px] text-zono-muted truncate">
                                From <strong>{item.senderId === currentUserId ? 'You' : item.senderName}</strong>
                              </span>
                            </div>
                            <p className="text-[10.5px] text-zono-muted mt-0.5">
                              Saved by <strong>{item.savedByUserId === currentUserId ? 'You' : item.savedByName}</strong>{' '}
                              · {formatLocalDateTime(item.createdAt)}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => setConfirmRemoveItem(item)}
                            className="p-1.5 rounded-full text-zono-muted hover:text-red-500 hover:bg-red-500/10 shrink-0"
                            title="Remove from Our Timeline"
                            aria-label="Remove from Our Timeline"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {item.itemType === 'photo' && item.mediaUrl && (
                          <div
                            onClick={() => onOpenPhoto?.(item.mediaUrl!, item.sharedNote || item.content || 'Timeline Photo')}
                            className="rounded-xl overflow-hidden bg-black/15 max-h-60 cursor-zoom-in"
                          >
                            <img
                              src={item.mediaUrl}
                              alt="Saved photo"
                              loading="lazy"
                              className="w-full max-h-60 object-cover"
                            />
                          </div>
                        )}

                        {item.itemType === 'voice' && item.mediaUrl && (
                          <div className="rounded-xl bg-zono-surface border border-zono-border p-2">
                            <AudioPlayer
                              src={item.mediaUrl}
                              durationSeconds={item.durationSeconds ?? 0}
                              isMine={false}
                            />
                          </div>
                        )}

                        {item.content && item.content !== 'Media attachment' && (
                          <p className="text-xs sm:text-sm text-zono-ink whitespace-pre-wrap leading-relaxed">
                            {item.content}
                          </p>
                        )}

                        {/* Shared Note Editor */}
                        <div className="pt-2 border-t border-zono-border/70">
                          {isEditingThisNote ? (
                            <div className="space-y-2">
                              <input
                                type="text"
                                maxLength={300}
                                value={noteDraft}
                                onChange={(e) => setNoteDraft(e.target.value)}
                                placeholder="Write a shared note..."
                                className="w-full rounded-xl bg-zono-surface border border-zono-border px-3 py-1.5 text-xs text-zono-ink focus:outline-none focus:ring-1 focus:ring-[#743B50]"
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingNoteId(null);
                                    setNoteDraft('');
                                  }}
                                  className="px-2.5 py-1 rounded-full text-[11px] text-zono-muted hover:bg-zono-cardHover"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={Boolean(busyAction)}
                                  onClick={() => handleSaveTimelineNote(item.id)}
                                  className="px-3 py-1 rounded-full bg-[#743B50] text-[#FDF7F2] text-[11px] font-semibold"
                                >
                                  Save Note
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-[11px] text-zono-muted italic truncate flex-1">
                                {item.sharedNote
                                  ? `Note: “${item.sharedNote}”`
                                  : 'No shared note added yet'}
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingNoteId(item.id);
                                  setNoteDraft(item.sharedNote || '');
                                }}
                                className="text-[11px] font-semibold text-zono-royalViolet hover:underline shrink-0"
                              >
                                {item.sharedNote ? 'Edit note' : '+ Add note'}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* NEXT CALL / NEXT DATE TAB */
            <div className="space-y-3">
              {dueReminders.length > 0 && (
                <div className="rounded-2xl bg-[#743B50]/15 dark:bg-[#743B50]/30 border border-[#B76E79]/40 p-3 flex items-center gap-2.5 text-xs">
                  <Bell className="w-4 h-4 text-[#743B50] dark:text-[#F6CBD4] shrink-0" />
                  <span className="font-medium text-zono-ink">
                    Reminder: you have a scheduled call or date coming up soon with {partnerName}.
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between">
                <p className="text-[11px] text-zono-muted">
                  Times save in UTC and appear in your local time automatically.
                </p>
                {!showProposeForm && (
                  <button
                    type="button"
                    onClick={() => {
                      setProposeLocalTime(toDefaultLocalInputValue(60));
                      setShowProposeForm(true);
                    }}
                    className="px-3 py-1.5 rounded-full neon-btn-primary text-xs font-bold flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Propose</span>
                  </button>
                )}
              </div>

              {showProposeForm && (
                <div className="rounded-2xl bg-zono-card border border-zono-border p-3.5 space-y-3">
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'voice', label: 'Voice Call', icon: Phone },
                        { id: 'video', label: 'Video Call', icon: Video },
                        { id: 'date', label: 'Date', icon: Calendar },
                      ] as const
                    ).map((opt) => {
                      const Icon = opt.icon;
                      const active = proposeType === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setProposeType(opt.id)}
                          className={`py-2 px-2 rounded-xl text-[11px] font-semibold border flex items-center justify-center gap-1.5 ${
                            active
                              ? 'bg-[#743B50] text-[#FDF7F2] border-[#743B50]'
                              : 'bg-zono-surface border-zono-border text-zono-ink'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-zono-muted mb-1">
                      Your local date & time
                    </label>
                    <input
                      type="datetime-local"
                      value={proposeLocalTime}
                      onChange={(e) => setProposeLocalTime(e.target.value)}
                      className="w-full rounded-xl bg-zono-surface border border-zono-border px-3 py-2 text-xs text-zono-ink focus:outline-none focus:ring-1 focus:ring-[#743B50]"
                    />
                  </div>

                  <input
                    type="text"
                    maxLength={240}
                    value={proposeNote}
                    onChange={(e) => setProposeNote(e.target.value)}
                    placeholder="Optional note (e.g. Evening catch up after dinner)"
                    className="w-full rounded-xl bg-zono-surface border border-zono-border px-3 py-2 text-xs text-zono-ink focus:outline-none focus:ring-1 focus:ring-[#743B50]"
                  />

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowProposeForm(false)}
                      className="px-3 py-1.5 rounded-full text-xs text-zono-muted hover:bg-zono-cardHover"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() =>
                        handlePlanAction({
                          action: 'propose',
                          planType: proposeType,
                          localDateTime: proposeLocalTime,
                          note: proposeNote,
                        })
                      }
                      className="px-4 py-1.5 rounded-full neon-btn-primary text-xs font-bold disabled:opacity-50"
                    >
                      Send Proposal
                    </button>
                  </div>
                </div>
              )}

              {plans.length === 0 ? (
                <div className="py-10 px-5 rounded-3xl bg-zono-card border border-zono-border text-center space-y-2">
                  <Calendar className="w-6 h-6 text-zono-royalViolet mx-auto" />
                  <h3 className="text-sm font-bold text-zono-ink">No calls or dates planned yet</h3>
                  <p className="text-xs text-zono-muted max-w-xs mx-auto">
                    Propose a voice call, video call, or date so both of you see the exact local time.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {plans.map((plan) => {
                    const isAwaitingPartner = plan.lastUpdatedByUserId === currentUserId;
                    const isOpenPlan = plan.status === 'proposed' || plan.status === 'countered';
                    const isConfirmed = plan.status === 'confirmed';
                    const isCounteringThis = counterPlanId === plan.id;

                    return (
                      <div
                        key={plan.id}
                        className="rounded-2xl bg-zono-card border border-zono-border p-3.5 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-8 h-8 rounded-xl bg-[var(--zono-active-nav-bg)] text-zono-royalViolet flex items-center justify-center shrink-0">
                              {plan.planType === 'video' ? (
                                <Video className="w-4 h-4" />
                              ) : plan.planType === 'voice' ? (
                                <Phone className="w-4 h-4" />
                              ) : (
                                <Calendar className="w-4 h-4" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-zono-ink capitalize">
                                {plan.planType === 'date' ? 'Planned Date' : `${plan.planType} Call`}
                              </div>
                              <div className="text-[11px] text-zono-muted truncate">
                                {formatLocalDateTime(plan.scheduledForUtc)}
                              </div>
                            </div>
                          </div>

                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full font-semibold capitalize shrink-0 ${
                              isConfirmed
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : isOpenPlan
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                                : 'bg-zono-surface border border-zono-border text-zono-muted'
                            }`}
                          >
                            {plan.status === 'countered' ? 'Suggested time' : plan.status}
                          </span>
                        </div>

                        {plan.note && (
                          <p className="text-xs text-zono-ink/90 bg-zono-surface/65 rounded-xl px-3 py-2 border border-zono-border/60">
                            {plan.note}
                          </p>
                        )}

                        {isCounteringThis && (
                          <div className="rounded-xl bg-zono-surface border border-zono-border p-3 space-y-2">
                            <input
                              type="datetime-local"
                              value={counterLocalTime}
                              onChange={(e) => setCounterLocalTime(e.target.value)}
                              className="w-full rounded-xl bg-zono-card border border-zono-border px-2.5 py-1.5 text-xs text-zono-ink"
                            />
                            <input
                              type="text"
                              maxLength={240}
                              value={counterNote}
                              onChange={(e) => setCounterNote(e.target.value)}
                              placeholder="Optional note for new time..."
                              className="w-full rounded-xl bg-zono-card border border-zono-border px-2.5 py-1.5 text-xs text-zono-ink"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setCounterPlanId(null)}
                                className="px-2.5 py-1 text-[11px] text-zono-muted"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={Boolean(busyAction)}
                                onClick={() =>
                                  handlePlanAction({
                                    action: 'counter',
                                    planId: plan.id,
                                    localDateTime: counterLocalTime,
                                    note: counterNote,
                                  })
                                }
                                className="px-3 py-1 rounded-full neon-btn-primary text-[11px] font-bold"
                              >
                                Send New Time
                              </button>
                            </div>
                          </div>
                        )}

                        {isOpenPlan && !isCounteringThis && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {!isAwaitingPartner && (
                              <>
                                <button
                                  type="button"
                                  disabled={Boolean(busyAction)}
                                  onClick={() => handlePlanAction({ action: 'confirm', planId: plan.id })}
                                  className="px-3 py-1.5 rounded-full neon-btn-primary text-[11px] font-bold"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCounterPlanId(plan.id);
                                    setCounterLocalTime(toDefaultLocalInputValue(90));
                                    setCounterNote(plan.note || '');
                                  }}
                                  className="px-3 py-1.5 rounded-full bg-zono-surface border border-zono-border text-[11px] font-semibold text-zono-ink"
                                >
                                  Suggest another time
                                </button>
                                <button
                                  type="button"
                                  disabled={Boolean(busyAction)}
                                  onClick={() => handlePlanAction({ action: 'decline', planId: plan.id })}
                                  className="px-3 py-1.5 rounded-full text-[11px] font-semibold text-red-500 hover:bg-red-500/10"
                                >
                                  Decline
                                </button>
                              </>
                            )}

                            {isAwaitingPartner && (
                              <>
                                <span className="text-[11px] text-zono-muted flex-1">
                                  Waiting for {partnerName} to respond
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCounterPlanId(plan.id);
                                    setCounterLocalTime(toDefaultLocalInputValue(90));
                                    setCounterNote(plan.note || '');
                                  }}
                                  className="px-2.5 py-1 rounded-full bg-zono-surface border border-zono-border text-[11px] font-semibold"
                                >
                                  Change time
                                </button>
                              </>
                            )}

                            <button
                              type="button"
                              disabled={Boolean(busyAction)}
                              onClick={() => handlePlanAction({ action: 'cancel', planId: plan.id })}
                              className="px-2.5 py-1 rounded-full text-[11px] font-medium text-zono-muted hover:text-red-500"
                            >
                              Cancel
                            </button>
                          </div>
                        )}

                        {isConfirmed && !isCounteringThis && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                            {(plan.planType === 'voice' || plan.planType === 'video') && (
                              <button
                                type="button"
                                disabled={!canStartCall || isPartnerBlocked}
                                onClick={() => {
                                  onClose();
                                  onJoinCall(plan.planType === 'video' ? 'video' : 'voice');
                                }}
                                className="px-3.5 py-1.5 rounded-full neon-btn-primary text-xs font-bold flex items-center gap-1.5 disabled:opacity-45"
                              >
                                {plan.planType === 'video' ? (
                                  <Video className="w-3.5 h-3.5" />
                                ) : (
                                  <Phone className="w-3.5 h-3.5" />
                                )}
                                <span>Join call</span>
                              </button>
                            )}

                            <div className="flex items-center gap-1.5 ml-auto">
                              <button
                                type="button"
                                onClick={() => {
                                  setCounterPlanId(plan.id);
                                  setCounterLocalTime(toDefaultLocalInputValue(90));
                                  setCounterNote(plan.note || '');
                                }}
                                className="px-2.5 py-1 rounded-full bg-zono-surface border border-zono-border text-[11px] font-semibold"
                              >
                                Suggest another time
                              </button>
                              <button
                                type="button"
                                disabled={Boolean(busyAction)}
                                onClick={() => handlePlanAction({ action: 'cancel', planId: plan.id })}
                                className="px-2.5 py-1 rounded-full text-[11px] font-medium text-red-500 hover:bg-red-500/10"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Confirm Disconnect Modal (Explains exact effect before confirmation) */}
        <ConfirmDialog
          isOpen={confirmDisconnectOpen}
          onClose={() => !busyAction && setConfirmDisconnectOpen(false)}
          title="Disconnect Us Space?"
          description="Disconnecting revokes access to this shared Us Space for both partners immediately, cancels pending plans and reminders, and removes shared timeline copies and notes. Your original chat messages, photos, voice notes, and call logs remain untouched."
          actions={[
            {
              label: busyAction === 'disconnect' ? 'Disconnecting...' : 'Disconnect Us Space',
              variant: 'danger',
              onClick: () => runSpaceAction('disconnect'),
            },
            {
              label: 'Cancel',
              variant: 'secondary',
              onClick: () => {
                if (!busyAction) setConfirmDisconnectOpen(false);
              },
            },
          ]}
        />

        {/* Confirm Remove Timeline Item Modal */}
        <ConfirmDialog
          isOpen={Boolean(confirmRemoveItem)}
          onClose={() => !busyAction && setConfirmRemoveItem(null)}
          title="Remove from Our Timeline?"
          description="This removes the saved moment from Our Timeline for both partners without deleting the original chat message."
          actions={[
            {
              label: busyAction?.startsWith('del:') ? 'Removing...' : 'Remove',
              variant: 'danger',
              onClick: handleRemoveTimelineItem,
            },
            {
              label: 'Cancel',
              variant: 'secondary',
              onClick: () => {
                if (!busyAction) setConfirmRemoveItem(null);
              },
            },
          ]}
        />
      </div>
    </div>
  );
}
