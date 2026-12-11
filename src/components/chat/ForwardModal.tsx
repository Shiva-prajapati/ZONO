'use client';

import React, { useState } from 'react';
import { X, Forward, Check } from 'lucide-react';
import { Conversation } from '@/types/database';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';

interface ForwardModalProps {
  isOpen: boolean;
  conversations: Conversation[];
  onClose: () => void;
  onForward: (targetConversationIds: string[]) => Promise<void>;
}

export function ForwardModal({ isOpen, conversations, onClose, onForward }: ForwardModalProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  if (!isOpen) return null;

  const toggle = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleConfirm = async () => {
    if (selectedIds.length === 0) return;
    setSending(true);
    await onForward(selectedIds);
    setSending(false);
    setSelectedIds([]);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md p-4">
      <div className="w-full max-w-sm rounded-3xl p-5 bg-zono-surface border border-zono-border shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-zono-ink flex items-center gap-2">
            <Forward className="w-4 h-4 text-zono-neonPink" />
            <span>Forward Message</span>
          </h3>
          <button type="button" onClick={onClose} className="p-1 rounded-full text-zono-muted hover:text-zono-ink">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2 max-h-64 overflow-y-auto">
          {conversations.length === 0 ? (
            <p className="text-xs text-zono-muted text-center py-4">No authorized conversations available.</p>
          ) : (
            conversations.map((conv) => {
              const checked = selectedIds.includes(conv.id);
              const name = conv.partner_nickname || conv.other_user?.display_name || 'Private Chat';
              return (
                <button
                  type="button"
                  key={conv.id}
                  onClick={() => toggle(conv.id)}
                  className={`w-full flex items-center justify-between p-2.5 rounded-2xl border text-left transition-colors ${
                    checked
                      ? 'border-zono-neonPink bg-zono-surfaceLight'
                      : 'border-zono-border bg-zono-card hover:bg-zono-cardHover'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ProfileAvatar ownerId={conv.other_user?.id} avatarUrl={conv.other_user?.avatar_url} name={name} size="sm" />
                    <span className="text-xs font-semibold text-zono-ink truncate">{name}</span>
                  </div>
                  <div
                    className={`w-5 h-5 rounded-full flex items-center justify-center border ${
                      checked ? 'neon-btn-primary border-transparent' : 'border-zono-border'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3" />}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <button
          type="button"
          disabled={selectedIds.length === 0 || sending}
          onClick={handleConfirm}
          className="w-full neon-btn-primary py-2.5 rounded-2xl text-xs font-bold disabled:opacity-40"
        >
          {sending ? 'Forwarding...' : `Forward to ${selectedIds.length || ''} Chat`}
        </button>
      </div>
    </div>
  );
}
