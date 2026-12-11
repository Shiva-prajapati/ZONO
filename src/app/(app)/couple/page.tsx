'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  ArrowLeftRight,
  CalendarHeart,
  Check,
  ChevronRight,
  Clock,
  Hourglass,
  Image as ImageIcon,
  Lock,
  MessageCircle,
  MessageCircleHeart,
  Search,
  ShieldCheck,
  Smile,
  UserPlus,
  X,
} from 'lucide-react';
import '@/styles/universe.css';
import { useQueryClient } from '@tanstack/react-query';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';
import { OurUniverseHeartIcon } from '@/components/universe/UniverseIcons';
import { ForgotPinResetModal, SixDigitPinPad } from '@/components/universe/PinPadModal';
import { useAuth } from '@/lib/auth-context';
import { useCoupleSpace } from '@/lib/use-chat-queries';
import { authFetch } from '@/lib/api-fetch';
import { setChatUnlockToken, clearChatUnlockToken } from '@/lib/universe-lock-client';

function formatDateInput(dateStr?: string | null): string {
  if (!dateStr) return '';
  return String(dateStr).slice(0, 10);
}

export default function OurUniversePage() {
  const { currentUser } = useAuth();
  const queryClient = useQueryClient();
  const { data, isLoading } = useCoupleSpace(currentUser?.id);

  const couple = data?.couple || null;
  const partner = couple?.partner || null;
  const partnerConvId = data?.partnerConversationId || couple?.conversation_id || null;
  const daysTogether = data?.daysTogether ?? null;
  const chatLock = data?.chatLock || { enabled: false, conversationId: partnerConvId, autoLockSeconds: 120 };
  const invitations = data?.invitations || { incoming: [], outgoing: [] };

  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);
  const showToast = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    setTimeout(() => setToast(null), 2800);
  }, []);

  const refreshUniverse = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['couple'] });
    queryClient.invalidateQueries({ queryKey: ['conversations'] });
  }, [queryClient]);

  // Partner Selection / Change Modal
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [partnerQuery, setPartnerQuery] = useState('');
  const [candidates, setCandidates] = useState<any[]>([]);
  const [searchingPartners, setSearchingPartners] = useState(false);
  const [inviteBusyId, setInviteBusyId] = useState<string | null>(null);
  const [disconnectConfirm, setDisconnectConfirm] = useState(false);

  // Together For Start Date Modal
  const [dateModalOpen, setDateModalOpen] = useState(false);
  const [startDateInput, setStartDateInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);

  // Lock Partner Chat Modals
  const [lockSetupOpen, setLockSetupOpen] = useState(false);
  const [lockManageOpen, setLockManageOpen] = useState(false);
  const [lockActionMode, setLockActionMode] = useState<'menu' | 'change_verify' | 'change_new' | 'remove_verify'>('menu');
  const [verifiedCurrentPin, setVerifiedCurrentPin] = useState('');
  const [lockError, setLockError] = useState('');
  const [lockBusy, setLockBusy] = useState(false);
  const [forgotLockOpen, setForgotLockOpen] = useState(false);
  const [autoLockSeconds, setAutoLockSeconds] = useState<number>(chatLock.autoLockSeconds || 120);

  useEffect(() => {
    setAutoLockSeconds(chatLock.autoLockSeconds || 120);
  }, [chatLock.autoLockSeconds]);

  // Live partner search inside selection modal
  useEffect(() => {
    if (!partnerModalOpen) return;
    const q = partnerQuery.trim();
    if (!q) {
      setCandidates([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchingPartners(true);
      try {
        const res = await authFetch(`/api/couple?searchPartners=${encodeURIComponent(q)}`, {
          cache: 'no-store',
        });
        if (res.ok && !cancelled) {
          const json = await res.json();
          setCandidates(json.candidates || []);
        }
      } finally {
        if (!cancelled) setSearchingPartners(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [partnerModalOpen, partnerQuery]);

  const handleSendInvite = async (recipientId: string) => {
    setInviteBusyId(recipientId);
    try {
      const res = await authFetch('/api/couple', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send_invite', recipientId }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || 'Could not send invitation', true);
        return;
      }
      showToast('Partner invitation sent!');
      refreshUniverse();
    } finally {
      setInviteBusyId(null);
    }
  };

  const handleRespondInvite = async (inviteId: string, response: 'accept' | 'decline' | 'cancel') => {
    setInviteBusyId(inviteId);
    try {
      const res = await authFetch('/api/couple', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'respond_invite', inviteId, response }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || 'Action failed', true);
        return;
      }
      showToast(
        response === 'accept'
          ? 'Our Universe connected!'
          : response === 'decline'
          ? 'Invitation declined.'
          : 'Invitation cancelled.'
      );
      setPartnerModalOpen(false);
      refreshUniverse();
    } finally {
      setInviteBusyId(null);
    }
  };

  const handleDisconnectPartner = async () => {
    setInviteBusyId('disconnect');
    try {
      const res = await authFetch('/api/couple', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'disconnect_partner' }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        showToast(json.error || 'Failed disconnecting partner', true);
        return;
      }
      clearChatUnlockToken();
      setDisconnectConfirm(false);
      setPartnerModalOpen(false);
      showToast('Partner connection ended safely. Historical chats preserved.');
      refreshUniverse();
    } finally {
      setInviteBusyId(null);
    }
  };

  const handleSaveStartDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couple) return;
    setSavingMeta(true);
    try {
      const res = await authFetch('/api/couple', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_space',
          coupleId: couple.id,
          anniversary_date: startDateInput || null,
          couple_title: titleInput || 'Our Universe',
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || 'Could not update relationship date', true);
        return;
      }
      setDateModalOpen(false);
      showToast('Relationship date synchronized!');
      refreshUniverse();
    } finally {
      setSavingMeta(false);
    }
  };

  const handleToggleChatLock = () => {
    if (!couple || !partnerConvId) {
      showToast('Connect your partner in Our Universe first.', true);
      return;
    }
    setLockError('');
    if (!chatLock.enabled) {
      setLockSetupOpen(true);
    } else {
      setLockActionMode('menu');
      setLockManageOpen(true);
    }
  };

  const featureCards = [
    {
      title: 'Memories',
      description: 'Our special moments',
      href: '/couple/memories',
      icon: ImageIcon,
    },
    {
      title: 'Time Capsule',
      description: 'A surprise for our future',
      href: '/couple/time-capsule',
      icon: Hourglass,
    },
    {
      title: 'Daily Connection',
      description: 'Know each other deeper',
      href: '/couple/daily-connection',
      icon: MessageCircleHeart,
    },
    {
      title: 'Feel You',
      description: 'Share your mood instantly',
      href: '/couple/feel-you',
      icon: Smile,
    },
    {
      title: 'Secret Vault',
      description: 'Our private space',
      href: '/couple/secret-vault',
      icon: ShieldCheck,
    },
    {
      title: 'Special Days',
      description: 'Never miss our moments',
      href: '/couple/special-days',
      icon: CalendarHeart,
    },
  ];

  const myFirstName = (currentUser?.display_name || 'You').trim().split(/\s+/)[0];
  const partnerFirstName = (partner?.display_name || '').trim().split(/\s+/)[0];

  return (
    <DashboardLayout>
      <div className="universe-scope min-h-full w-full px-4 sm:px-6 pt-5 pb-12">
        {toast && (
          <div
            className={`fixed top-16 right-4 left-4 sm:left-auto sm:w-80 z-50 px-4 py-3 rounded-2xl text-xs font-semibold shadow-lg ${
              toast.isError
                ? 'bg-red-600 text-white'
                : 'bg-[#743B50] text-[#FDF7F2]'
            }`}
          >
            {toast.text}
          </div>
        )}

        <div className="max-w-xl mx-auto space-y-5">
          {/* Page Title */}
          <div className="text-center space-y-1.5 pt-1">
            <div className="flex justify-center text-[var(--uni-sage-deep)]">
              <OurUniverseHeartIcon className="w-7 h-7" strokeWidth={1.7} />
            </div>
            <h1 className="font-serif text-[30px] sm:text-[34px] font-semibold tracking-tight text-[var(--uni-text)] leading-none">
              Our Universe
            </h1>
            <div className="flex items-center justify-center gap-3 pt-1">
              <span className="h-px w-10 sm:w-14 bg-[var(--uni-border)]" />
              <p className="text-[11px] sm:text-xs font-medium text-[var(--uni-muted)] tracking-wide">
                Just You Two • A Private World
              </p>
              <span className="h-px w-10 sm:w-14 bg-[var(--uni-border)]" />
            </div>
          </div>

          {/* Side-by-Side Partner Profiles + Compact Add/Change Partner Control */}
          <div className="flex items-start justify-center gap-4 sm:gap-7 pt-1">
            {/* Current User */}
            <Link
              href="/profile"
              className="flex flex-col items-center gap-2.5 group active:scale-95 transition-transform"
            >
              <div className="p-1 rounded-full border-2 border-[var(--uni-sage)]/85 shadow-sm bg-[var(--uni-card)]">
                <ProfileAvatar
                  avatarUrl={currentUser?.avatar_url}
                  name={currentUser?.display_name || 'You'}
                  size="xl"
                  borderGradient={false}
                />
              </div>
              <span className="px-4 py-1 rounded-full uni-card text-xs sm:text-[13px] font-semibold text-[var(--uni-text)] max-w-[125px] truncate">
                {myFirstName}
              </span>
            </Link>

            {/* Compact Change / Add Partner Icon */}
            <button
              type="button"
              onClick={() => {
                setDisconnectConfirm(false);
                setPartnerModalOpen(true);
              }}
              aria-label={partner ? 'Change Partner' : 'Add Partner'}
              title={partner ? 'Change Partner' : 'Add Partner'}
              data-testid="universe-partner-switch"
              className="mt-7 w-9 h-9 rounded-full uni-card flex items-center justify-center text-[var(--uni-sage-deep)] hover:bg-[var(--uni-pill)] active:scale-90 transition-transform shrink-0"
            >
              {partner ? (
                <ArrowLeftRight className="w-4 h-4 stroke-[2]" />
              ) : (
                <UserPlus className="w-4 h-4 stroke-[2]" />
              )}
            </button>

            {/* Connected Partner OR Empty Partner Slot */}
            {partner ? (
              <Link
                href={`/profile/${partner.id}`}
                className="flex flex-col items-center gap-2.5 group active:scale-95 transition-transform"
              >
                <div className="p-1 rounded-full border-2 border-[var(--uni-sage)]/85 shadow-sm bg-[var(--uni-card)]">
                  <ProfileAvatar
                    ownerId={partner?.id}
                    avatarUrl={partner.avatar_url}
                    name={partner.display_name}
                    size="xl"
                    borderGradient={false}
                  />
                </div>
                <span className="px-4 py-1 rounded-full uni-card text-xs sm:text-[13px] font-semibold text-[var(--uni-text)] max-w-[125px] truncate">
                  {partnerFirstName}
                </span>
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setPartnerModalOpen(true)}
                className="flex flex-col items-center gap-2.5 group active:scale-95 transition-transform"
                data-testid="universe-empty-partner"
              >
                <div className="w-20 h-20 rounded-full border-2 border-dashed border-[var(--uni-sage)] bg-[var(--uni-card)] flex items-center justify-center text-[var(--uni-sage-deep)] shadow-sm">
                  <UserPlus className="w-6 h-6 stroke-[1.75]" />
                </div>
                <span className="px-4 py-1 rounded-full uni-card text-xs sm:text-[13px] font-semibold text-[var(--uni-sage-deep)]">
                  Add Partner
                </span>
              </button>
            )}
          </div>

          {/* Pending Partner Invitations Banner (only when active) */}
          {(invitations.incoming.length > 0 || invitations.outgoing.length > 0) && (
            <div className="space-y-2">
              {invitations.incoming.map((inv: any) => (
                <div
                  key={inv.id}
                  className="rounded-2xl p-3.5 uni-card flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ProfileAvatar
                      ownerId={inv.senderProfile?.id}
                      avatarUrl={inv.senderProfile?.avatar_url}
                      name={inv.senderProfile?.display_name || 'User'}
                      size="sm"
                      borderGradient={false}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[var(--uni-text)] truncate">
                        {inv.senderProfile?.display_name || 'A ZONO user'}
                      </p>
                      <p className="text-[11px] text-[var(--uni-muted)]">
                        Invited you to Our Universe
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={inviteBusyId === inv.id}
                      onClick={() => handleRespondInvite(inv.id, 'decline')}
                      className="px-3 py-1.5 rounded-full border border-[var(--uni-border)] text-[11px] font-semibold text-[var(--uni-muted)] active:scale-95 transition-transform"
                    >
                      Decline
                    </button>
                    <button
                      type="button"
                      disabled={inviteBusyId === inv.id}
                      onClick={() => handleRespondInvite(inv.id, 'accept')}
                      className="px-3 py-1.5 rounded-full uni-btn-sage text-[11px] font-bold"
                    >
                      Accept
                    </button>
                  </div>
                </div>
              ))}

              {invitations.outgoing.map((inv: any) => (
                <div
                  key={inv.id}
                  className="rounded-2xl p-3.5 uni-card flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Clock className="w-4 h-4 text-[var(--uni-sage-deep)] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--uni-text)] truncate">
                        Invitation pending for {inv.recipientProfile?.display_name || 'partner'}
                      </p>
                      <p className="text-[11px] text-[var(--uni-muted)]">
                        Waiting for them to accept
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={inviteBusyId === inv.id}
                    onClick={() => handleRespondInvite(inv.id, 'cancel')}
                    className="px-3 py-1.5 rounded-full border border-[var(--uni-border)] text-[11px] font-semibold text-[var(--uni-muted)] hover:text-red-500 active:scale-95 transition-transform shrink-0"
                  >
                    Cancel
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Together For Counter Horizontal Card */}
          <button
            type="button"
            onClick={() => {
              if (!couple) {
                setPartnerModalOpen(true);
                return;
              }
              setStartDateInput(formatDateInput(couple.anniversary_date));
              setTitleInput(couple.couple_title || 'Our Universe');
              setDateModalOpen(true);
            }}
            data-testid="universe-together-counter"
            className="w-full uni-counter-pill rounded-full px-6 py-3.5 flex items-center justify-center gap-5 active:scale-[0.99] transition-transform"
          >
            <div className="text-[var(--uni-sage-deep)] shrink-0">
              <CalendarHeart className="w-7 h-7 stroke-[1.75]" />
            </div>
            <span className="h-9 w-px bg-[var(--uni-sage)]/40 shrink-0" />
            <div className="text-left">
              <div className="text-xs font-medium text-[var(--uni-muted)]">Together For</div>
              <div className="font-serif text-xl sm:text-2xl font-semibold text-[var(--uni-text)] leading-tight tabular-nums">
                {isLoading
                  ? 'Loading...'
                  : !couple
                  ? 'Connect Partner'
                  : daysTogether !== null
                  ? `${daysTogether} ${daysTogether === 1 ? 'Day' : 'Days'}`
                  : 'Set Start Date'}
              </div>
            </div>
          </button>

          {/* Lock Partner Chat Privacy Control */}
          <div className="w-full uni-card rounded-[22px] px-4 py-3.5 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleToggleChatLock}
              className="flex items-center gap-3 min-w-0 flex-1 text-left active:opacity-80"
            >
              <div className="w-9 h-9 rounded-xl bg-[var(--uni-icon-bg)] text-[var(--uni-sage-deep)] flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4 stroke-[1.9]" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-[var(--uni-text)] leading-snug">
                  Lock Partner Chat
                </div>
                <div className="text-[11px] sm:text-xs text-[var(--uni-muted)] leading-snug">
                  Protect your private conversation with a 6-digit PIN.
                </div>
              </div>
            </button>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                role="switch"
                aria-checked={chatLock.enabled}
                aria-label="Lock Partner Chat"
                data-testid="universe-lock-toggle"
                onClick={handleToggleChatLock}
                className={`relative w-12 h-7 rounded-full transition-colors p-0.5 ${
                  chatLock.enabled
                    ? 'bg-[#743B50] dark:bg-[#B76E79]'
                    : 'bg-[#EACFC2] dark:bg-[#383039]'
                }`}
              >
                <span
                  className={`block w-6 h-6 rounded-full bg-white shadow transition-transform ${
                    chatLock.enabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!couple || !partnerConvId) {
                    showToast('Connect your partner first.', true);
                    return;
                  }
                  if (!chatLock.enabled) {
                    setLockSetupOpen(true);
                  } else {
                    setLockActionMode('menu');
                    setLockManageOpen(true);
                  }
                }}
                aria-label="Chat Lock Settings"
                className="p-1.5 rounded-full text-[var(--uni-muted)] hover:bg-[var(--uni-pill)] active:scale-95 transition-transform"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 2-Column Our Universe Feature Grid */}
          <div className="grid grid-cols-2 gap-3 sm:gap-3.5">
            {featureCards.map((feat) => {
              const Icon = feat.icon;
              return (
                <Link
                  key={feat.href}
                  href={feat.href}
                  prefetch={true}
                  className="uni-card rounded-[22px] p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 hover:border-[var(--uni-sage)] active:scale-[0.97] transition-transform"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-9 h-9 rounded-full bg-[var(--uni-icon-bg)] text-[var(--uni-sage-deep)] flex items-center justify-center shrink-0">
                      <Icon className="w-[18px] h-[18px] stroke-[1.8]" />
                    </div>
                    <ChevronRight className="w-4 h-4 text-[var(--uni-muted)] shrink-0" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-[14px] sm:text-[15px] font-bold text-[var(--uni-text)] leading-tight truncate">
                      {feat.title}
                    </h2>
                    <p className="text-[11px] text-[var(--uni-muted)] mt-0.5 leading-snug line-clamp-2">
                      {feat.description}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>

          {/* Quick Open Partner Chat Pill */}
          {partnerConvId && (
            <div className="pt-1 flex justify-center">
              <Link
                href={`/chat/${partnerConvId}`}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full uni-card text-xs font-semibold text-[var(--uni-sage-deep)] hover:border-[var(--uni-sage)] active:scale-95 transition-transform"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Open Private Chat with {partnerFirstName || 'Partner'}</span>
              </Link>
            </div>
          )}
        </div>

        {/* ================================================================
            MODAL: ADD OR CHANGE PARTNER
           ================================================================ */}
        {partnerModalOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setPartnerModalOpen(false)}
          >
            <div
              className="universe-scope w-full max-w-md rounded-3xl p-6 uni-card space-y-4 shadow-2xl max-h-[86dvh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-serif text-xl font-semibold text-[var(--uni-text)]">
                    {partner ? 'Manage & Change Partner' : 'Choose Your Partner'}
                  </h2>
                  <p className="text-xs text-[var(--uni-muted)]">
                    Search by name, @username, or exact 10-digit mobile number
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPartnerModalOpen(false)}
                  className="p-1.5 rounded-full text-[var(--uni-muted)] hover:bg-[var(--uni-pill)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {partner && (
                <div className="rounded-2xl p-3.5 bg-[var(--uni-pill)] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ProfileAvatar ownerId={partner?.id} avatarUrl={partner.avatar_url} name={partner.display_name} size="sm" borderGradient={false} />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--uni-text)] truncate">
                        Connected with {partner.display_name}
                      </div>
                      <div className="text-[11px] text-[var(--uni-muted)]">
                        Switching requires explicit acceptance &amp; keeps your chats intact
                      </div>
                    </div>
                  </div>
                  {!disconnectConfirm ? (
                    <button
                      type="button"
                      onClick={() => setDisconnectConfirm(true)}
                      className="px-2.5 py-1.5 rounded-xl border border-red-400/40 text-red-600 dark:text-red-400 text-[11px] font-semibold shrink-0"
                    >
                      Remove
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={inviteBusyId === 'disconnect'}
                      onClick={handleDisconnectPartner}
                      className="px-2.5 py-1.5 rounded-xl bg-red-600 text-white text-[11px] font-bold shrink-0"
                    >
                      Confirm Remove
                    </button>
                  )}
                </div>
              )}

              <div className="relative">
                <Search className="w-4 h-4 text-[var(--uni-muted)] absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={partnerQuery}
                  onChange={(e) => setPartnerQuery(e.target.value)}
                  placeholder="Type name or 10-digit mobile number..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)] focus:outline-none focus:border-[var(--uni-sage)]"
                />
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto">
                {searchingPartners ? (
                  <p className="text-center text-xs text-[var(--uni-muted)] py-4">Searching ZONO...</p>
                ) : partnerQuery.trim() && candidates.length === 0 ? (
                  <p className="text-center text-xs text-[var(--uni-muted)] py-4">
                    No matching eligible user found. Try exact 10-digit mobile number if discoverability is hidden.
                  </p>
                ) : (
                  candidates.map((cand) => (
                    <div
                      key={cand.id}
                      className="rounded-2xl p-3 bg-[var(--uni-bg)] border border-[var(--uni-border)] flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ProfileAvatar ownerId={cand?.id} avatarUrl={cand.avatar_url} name={cand.display_name} size="sm" borderGradient={false} />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--uni-text)] truncate">{cand.display_name}</div>
                          {cand.bio && (
                            <div className="text-[11px] text-[var(--uni-muted)] truncate">{cand.bio}</div>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={inviteBusyId === cand.id}
                        onClick={() => handleSendInvite(cand.id)}
                        className="px-3.5 py-1.5 rounded-full uni-btn-sage text-xs font-bold shrink-0"
                      >
                        {inviteBusyId === cand.id ? 'Sending...' : partner ? 'Invite to Switch' : 'Send Invite'}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================
            MODAL: CONFIGURE TOGETHER FOR DATE
           ================================================================ */}
        {dateModalOpen && couple && (
          <div
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setDateModalOpen(false)}
          >
            <form
              onSubmit={handleSaveStartDate}
              onClick={(e) => e.stopPropagation()}
              className="universe-scope w-full max-w-sm rounded-3xl p-6 uni-card space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-xl font-semibold text-[var(--uni-text)]">Together Since</h2>
                <button type="button" onClick={() => setDateModalOpen(false)} className="p-1 rounded-full text-[var(--uni-muted)]">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-[var(--uni-muted)] mb-1">
                    Relationship Start Date
                  </label>
                  <input
                    type="date"
                    max={new Date().toISOString().slice(0, 10)}
                    value={startDateInput}
                    onChange={(e) => setStartDateInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--uni-muted)] mb-1">
                    Universe Title
                  </label>
                  <input
                    type="text"
                    value={titleInput}
                    onChange={(e) => setTitleInput(e.target.value)}
                    maxLength={80}
                    placeholder="Our Universe"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)]"
                  />
                </div>
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDateModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl border border-[var(--uni-border)] text-xs font-semibold text-[var(--uni-text)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMeta}
                  className="flex-1 py-2.5 rounded-xl uni-btn-sage text-xs font-bold flex items-center justify-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{savingMeta ? 'Saving...' : 'Save'}</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ================================================================
            MODAL: CREATE 6-DIGIT PARTNER CHAT LOCK
           ================================================================ */}
        {lockSetupOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setLockSetupOpen(false)}
          >
            <div onClick={(e) => e.stopPropagation()} className="universe-scope w-full max-w-sm">
              <SixDigitPinPad
                title="Create 6-Digit PIN"
                subtitle="Lock your partner conversation on your account"
                mode="create_confirm"
                errorText={lockError}
                busy={lockBusy}
                onCancel={() => setLockSetupOpen(false)}
                onSubmitPin={async (pin) => {
                  setLockError('');
                  setLockBusy(true);
                  try {
                    const res = await authFetch('/api/universe/lock', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ action: 'enable', pin, autoLockSeconds }),
                    });
                    const json = await res.json();
                    if (!res.ok) {
                      setLockError(json.error || 'Could not enable chat lock.');
                      return;
                    }
                    if (json.conversationId && json.unlockToken) {
                      setChatUnlockToken(json.conversationId, json.unlockToken, json.expiresAt);
                    }
                    setLockSetupOpen(false);
                    showToast('Partner chat lock enabled!');
                    refreshUniverse();
                  } finally {
                    setLockBusy(false);
                  }
                }}
              />
            </div>
          </div>
        )}

        {/* ================================================================
            MODAL: MANAGE CHAT LOCK (CHANGE / REMOVE / FORGOT PIN)
           ================================================================ */}
        {lockManageOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setLockManageOpen(false)}
          >
            <div onClick={(e) => e.stopPropagation()} className="universe-scope w-full max-w-sm">
              {lockActionMode === 'menu' ? (
                <div className="rounded-3xl p-6 uni-card space-y-4 shadow-2xl">
                  <div className="flex items-center justify-between">
                    <h2 className="font-serif text-xl font-semibold text-[var(--uni-text)]">
                      Partner Chat Lock
                    </h2>
                    <button type="button" onClick={() => setLockManageOpen(false)} className="p-1.5 rounded-full text-[var(--uni-muted)]">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs text-[var(--uni-muted)]">
                    Personal PIN protection for your conversation with {partnerFirstName || 'your partner'}.
                  </p>
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        setLockError('');
                        setLockActionMode('change_verify');
                      }}
                      className="w-full py-3 px-4 rounded-2xl bg-[var(--uni-pill)] text-xs font-bold text-[var(--uni-text)] text-left flex items-center justify-between"
                    >
                      <span>Change 6-Digit PIN</span>
                      <ChevronRight className="w-4 h-4 text-[var(--uni-muted)]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLockManageOpen(false);
                        setForgotLockOpen(true);
                      }}
                      className="w-full py-3 px-4 rounded-2xl bg-[var(--uni-pill)] text-xs font-bold text-[var(--uni-text)] text-left flex items-center justify-between"
                    >
                      <span>Forgot PIN (Reset via Password)</span>
                      <ChevronRight className="w-4 h-4 text-[var(--uni-muted)]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLockError('');
                        setLockActionMode('remove_verify');
                      }}
                      className="w-full py-3 px-4 rounded-2xl bg-red-500/10 text-xs font-bold text-red-600 dark:text-red-400 text-left flex items-center justify-between"
                    >
                      <span>Remove Partner Chat Lock</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : lockActionMode === 'change_verify' ? (
                <SixDigitPinPad
                  title="Enter Current PIN"
                  subtitle="Verify your existing 6-digit PIN first"
                  mode="verify"
                  errorText={lockError}
                  busy={lockBusy}
                  onCancel={() => setLockActionMode('menu')}
                  onForgotPin={() => {
                    setLockManageOpen(false);
                    setForgotLockOpen(true);
                  }}
                  onSubmitPin={async (pin) => {
                    setVerifiedCurrentPin(pin);
                    setLockError('');
                    setLockActionMode('change_new');
                  }}
                />
              ) : lockActionMode === 'change_new' ? (
                <SixDigitPinPad
                  title="Set New 6-Digit PIN"
                  subtitle="Choose your new personal 6-digit chat lock PIN"
                  mode="create_confirm"
                  errorText={lockError}
                  busy={lockBusy}
                  onCancel={() => setLockActionMode('menu')}
                  onSubmitPin={async (newPin) => {
                    setLockBusy(true);
                    setLockError('');
                    try {
                      const res = await authFetch('/api/universe/lock', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          action: 'change',
                          currentPin: verifiedCurrentPin,
                          newPin,
                        }),
                      });
                      const json = await res.json();
                      if (!res.ok) {
                        setLockError(json.error || 'Could not change PIN.');
                        if (res.status === 401) setLockActionMode('change_verify');
                        return;
                      }
                      if (partnerConvId && json.unlockToken) {
                        setChatUnlockToken(partnerConvId, json.unlockToken, json.expiresAt);
                      }
                      setLockManageOpen(false);
                      showToast('Partner chat PIN updated!');
                    } finally {
                      setLockBusy(false);
                    }
                  }}
                />
              ) : (
                <SixDigitPinPad
                  title="Verify PIN to Unlock Permanently"
                  subtitle="Enter current PIN to disable Partner Chat Lock"
                  mode="verify"
                  errorText={lockError}
                  busy={lockBusy}
                  onCancel={() => setLockActionMode('menu')}
                  onForgotPin={() => {
                    setLockManageOpen(false);
                    setForgotLockOpen(true);
                  }}
                  onSubmitPin={async (currentPin) => {
                    setLockBusy(true);
                    setLockError('');
                    try {
                      const res = await authFetch('/api/universe/lock', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ action: 'remove', currentPin }),
                      });
                      const json = await res.json();
                      if (!res.ok) {
                        setLockError(json.error || 'Incorrect PIN.');
                        return;
                      }
                      if (partnerConvId) clearChatUnlockToken(partnerConvId);
                      setLockManageOpen(false);
                      showToast('Partner chat lock removed.');
                      refreshUniverse();
                    } finally {
                      setLockBusy(false);
                    }
                  }}
                />
              )}
            </div>
          </div>
        )}

        {forgotLockOpen && (
          <ForgotPinResetModal
            apiEndpoint="/api/universe/lock"
            resetActionName="reset"
            title="Reset Partner Chat PIN"
            onClose={() => setForgotLockOpen(false)}
            onSuccess={(json) => {
              if (partnerConvId && json.unlockToken) {
                setChatUnlockToken(partnerConvId, json.unlockToken, json.expiresAt);
              }
              setForgotLockOpen(false);
              showToast('New Partner Chat PIN saved!');
              refreshUniverse();
            }}
          />
        )}
      </div>
    </DashboardLayout>
  );
}
