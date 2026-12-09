'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Loader2, RefreshCw, Shield, Sparkles, X } from 'lucide-react';
import { authFetch } from '@/lib/api-fetch';

export type PolishLanguage = 'same' | 'hinglish' | 'hindi' | 'english';
export type PolishTone = 'natural' | 'warm' | 'polite' | 'shorter';

interface PolishMessageSheetProps {
  isOpen: boolean;
  userId: string;
  conversationId: string;
  draft: string;
  draftVersion: number;
  onUseSuggestion: (polishedText: string) => void;
  onClose: () => void;
}

const LANGUAGES: { id: PolishLanguage; label: string }[] = [
  { id: 'same', label: 'Same as draft' },
  { id: 'hinglish', label: 'Hinglish' },
  { id: 'hindi', label: 'Hindi' },
  { id: 'english', label: 'English' },
];

const TONES: { id: PolishTone; label: string }[] = [
  { id: 'natural', label: 'Natural' },
  { id: 'warm', label: 'Warm' },
  { id: 'polite', label: 'Polite' },
  { id: 'shorter', label: 'Shorter' },
];

export function PolishMessageSheet({
  isOpen,
  userId,
  conversationId,
  draft,
  draftVersion,
  onUseSuggestion,
  onClose,
}: PolishMessageSheetProps) {
  const [language, setLanguage] = useState<PolishLanguage>('same');
  const [tone, setTone] = useState<PolishTone>('natural');
  const [consentAcked, setConsentAcked] = useState<boolean>(false);
  const [suggestion, setSuggestion] = useState<string>('');
  const [hasResult, setHasResult] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const reqSeqRef = useRef<number>(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!userId || typeof window === 'undefined') return;
    setConsentAcked(window.localStorage.getItem(`zono_ai_disclosure_ack_v1_${userId}`) === '1');
  }, [userId]);

  const cancelPendingRequest = useCallback(() => {
    reqSeqRef.current += 1;
    if (abortRef.current) {
      try {
        abortRef.current.abort();
      } catch {}
      abortRef.current = null;
    }
    setLoading(false);
  }, []);

  // Invalidate & discard any pending/stale AI response if draft, chat, or send version changes
  useEffect(() => {
    cancelPendingRequest();
    setSuggestion('');
    setHasResult(false);
    setErrorText(null);
  }, [conversationId, draftVersion, cancelPendingRequest]);

  useEffect(() => {
    if (!isOpen) {
      cancelPendingRequest();
      setSuggestion('');
      setHasResult(false);
      setErrorText(null);
    }
  }, [isOpen, cancelPendingRequest]);

  const requestPolish = useCallback(async () => {
    const trimmedDraft = draft.trim();
    if (!trimmedDraft) {
      setErrorText('Enter a draft message first.');
      return;
    }

    if (!consentAcked && userId && typeof window !== 'undefined') {
      window.localStorage.setItem(`zono_ai_disclosure_ack_v1_${userId}`, '1');
      setConsentAcked(true);
    }

    cancelPendingRequest();
    const myReqSeq = reqSeqRef.current;
    const reqConvId = conversationId;
    const reqDraftVersion = draftVersion;
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setErrorText(null);

    try {
      const res = await authFetch('/api/ai/polish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        // Send strictly ONLY draft, language, and tone
        body: JSON.stringify({
          draft: trimmedDraft,
          language,
          tone,
        }),
      });
      const data = await res.json().catch(() => ({}));

      // Discard stale response if user edited draft, sent, changed chats, or cancelled
      if (
        reqSeqRef.current !== myReqSeq ||
        reqConvId !== conversationId ||
        reqDraftVersion !== draftVersion
      ) {
        return;
      }

      if (!res.ok || !data?.suggestion) {
        setErrorText(data?.error || 'Could not generate a suggestion. Your draft is unchanged.');
        return;
      }

      setSuggestion(String(data.suggestion));
      setHasResult(true);
    } catch (err: any) {
      if (err?.name === 'AbortError' || reqSeqRef.current !== myReqSeq) {
        return;
      }
      setErrorText('AI assistant timed out or is unavailable. Your original draft stays intact.');
    } finally {
      if (reqSeqRef.current === myReqSeq) {
        setLoading(false);
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    }
  }, [cancelPendingRequest, consentAcked, conversationId, draft, draftVersion, language, tone, userId]);

  if (!isOpen) return null;

  return (
    <div
      data-testid="polish-message-sheet"
      className="fixed inset-0 z-[65] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={() => {
        cancelPendingRequest();
        onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Polish message"
    >
      <div
        className="w-full sm:max-w-md max-h-[90dvh] rounded-t-[28px] sm:rounded-3xl bg-zono-surface border border-zono-border shadow-2xl flex flex-col overflow-hidden text-zono-ink"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3.5 border-b border-zono-border flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-2xl bg-[var(--zono-active-nav-bg)] text-zono-royalViolet flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-zono-ink">Polish message</h2>
              <p className="text-[11px] text-zono-muted">AI Draft Assistant · You choose what sends</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              cancelPendingRequest();
              onClose();
            }}
            aria-label="Cancel"
            className="w-8 h-8 rounded-full flex items-center justify-center text-zono-muted hover:text-zono-ink hover:bg-zono-cardHover"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-3.5">
          {/* Privacy Disclosure Banner */}
          {!consentAcked && (
            <div className="rounded-2xl bg-zono-card border border-[#B76E79]/40 p-3 flex items-start gap-2.5 text-xs">
              <Shield className="w-4 h-4 text-[#743B50] dark:text-[#D9A1AC] shrink-0 mt-0.5" />
              <p className="text-zono-muted leading-relaxed">
                Before generating: your current unsent draft, selected language, and tone are sent once to the AI
                provider. Drafts and suggestions are never logged or stored.
              </p>
            </div>
          )}

          {/* Language Options */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zono-muted">Language</span>
            <div className="grid grid-cols-2 gap-1.5">
              {LANGUAGES.map((lang) => {
                const active = language === lang.id;
                return (
                  <button
                    key={lang.id}
                    type="button"
                    disabled={loading}
                    onClick={() => setLanguage(lang.id)}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all ${
                      active
                        ? 'bg-[#743B50] text-[#FDF7F2] border-[#743B50]'
                        : 'bg-zono-card border-zono-border text-zono-ink hover:bg-zono-cardHover'
                    }`}
                  >
                    {lang.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tone Options */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zono-muted">Tone</span>
            <div className="grid grid-cols-4 gap-1.5">
              {TONES.map((t) => {
                const active = tone === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={loading}
                    onClick={() => setTone(t.id)}
                    className={`py-2 px-2 rounded-xl text-xs font-semibold border transition-all ${
                      active
                        ? 'bg-[#743B50] text-[#FDF7F2] border-[#743B50]'
                        : 'bg-zono-card border-zono-border text-zono-ink hover:bg-zono-cardHover'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          {errorText && (
            <div className="rounded-2xl bg-red-500/12 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-500 dark:text-red-300">
              {errorText}
            </div>
          )}

          {/* Editable Suggestion Preview */}
          {hasResult && (
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-zono-muted">
                Preview (editable)
              </label>
              <textarea
                rows={3}
                value={suggestion}
                onChange={(e) => setSuggestion(e.target.value)}
                className="w-full rounded-2xl bg-zono-card border border-zono-border p-3 text-sm text-zono-ink focus:outline-none focus:ring-2 focus:ring-[#743B50]"
              />
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {hasResult ? (
              <>
                <button
                  type="button"
                  disabled={!suggestion.trim() || loading}
                  onClick={() => {
                    onUseSuggestion(suggestion.trim());
                  }}
                  className="flex-1 py-2.5 px-4 rounded-2xl neon-btn-primary text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-45"
                >
                  <Check className="w-4 h-4" />
                  <span>Use suggestion</span>
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={requestPolish}
                  className="py-2.5 px-3.5 rounded-2xl bg-zono-card border border-zono-border text-xs font-semibold text-zono-ink hover:bg-zono-cardHover flex items-center gap-1.5 disabled:opacity-45"
                >
                  {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  <span>Try again</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={loading || !draft.trim()}
                onClick={requestPolish}
                className="flex-1 py-2.5 px-4 rounded-2xl neon-btn-primary text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-45"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>
                  {loading ? 'Polishing...' : consentAcked ? 'Polish draft' : 'Agree & Polish'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                cancelPendingRequest();
                onClose();
              }}
              className="py-2.5 px-3.5 rounded-2xl text-xs font-semibold text-zono-muted hover:text-zono-ink hover:bg-zono-cardHover"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
