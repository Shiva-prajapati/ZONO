'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Lock, MessageCircleHeart, Send } from 'lucide-react';
import '@/styles/universe.css';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { UniverseSubpageShell } from '@/components/universe/UniverseSubpageHeader';
import { authFetch } from '@/lib/api-fetch';

export default function DailyConnectionPage() {
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(true);
  const [today, setToday] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [answerInput, setAnswerInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadDaily = async () => {
    try {
      const res = await authFetch('/api/universe/daily', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setConnected(Boolean(json.connected));
        setToday(json.today || null);
        setHistory(json.history || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDaily();
    const timer = setInterval(loadDaily, 15_000);
    return () => clearInterval(timer);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!answerInput.trim()) return;
    setError('');
    setSubmitting(true);
    try {
      const res = await authFetch('/api/universe/daily', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answer: answerInput }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not submit answer.');
        return;
      }
      setAnswerInput('');
      setToday(json.today);
      setHistory(json.history || []);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout>
      <UniverseSubpageShell
        title="Daily Connection"
        subtitle="One meaningful question a day — revealed only after both answer"
        connected={connected}
        loading={loading}
      >
        {today && (
          <div className="rounded-3xl p-6 uni-counter-pill space-y-5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--uni-card)] text-xs font-bold text-[var(--uni-sage-deep)]">
                <MessageCircleHeart className="w-3.5 h-3.5" />
                <span>Today’s Question · {today.date}</span>
              </span>
              <span className="text-[11px] font-semibold text-[var(--uni-muted)]">
                {today.revealed
                  ? 'Both Answered ✨'
                  : today.partnerAnswered
                  ? 'Partner Answered'
                  : 'Waiting on Partner'}
              </span>
            </div>

            <h2 className="font-serif text-2xl sm:text-[26px] font-semibold text-[var(--uni-text)] leading-snug">
              {today.questionText}
            </h2>

            {!today.myAnswer ? (
              <form onSubmit={handleSubmit} className="space-y-3">
                <textarea
                  rows={3}
                  value={answerInput}
                  onChange={(e) => setAnswerInput(e.target.value)}
                  placeholder="Write your honest answer privately..."
                  maxLength={1000}
                  className="w-full px-4 py-3 rounded-2xl bg-[var(--uni-card)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)] focus:outline-none focus:border-[var(--uni-sage)]"
                />
                {error && <p className="text-xs font-semibold text-red-600 dark:text-red-400">{error}</p>}
                <button
                  type="submit"
                  disabled={submitting || !answerInput.trim()}
                  className="px-5 py-2.5 rounded-full uni-btn-sage text-xs font-bold inline-flex items-center gap-2 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Submitting...' : 'Submit Private Answer'}</span>
                </button>
              </form>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="rounded-2xl p-4 uni-card space-y-1.5">
                  <div className="text-[11px] font-bold text-[var(--uni-sage-deep)] flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Your Answer</span>
                  </div>
                  <p className="text-sm text-[var(--uni-text)] leading-relaxed">{today.myAnswer}</p>
                </div>

                <div className="rounded-2xl p-4 uni-card space-y-1.5">
                  <div className="text-[11px] font-bold text-[var(--uni-sage-deep)] flex items-center gap-1">
                    {today.revealed ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                    <span>Partner’s Answer</span>
                  </div>
                  {today.revealed ? (
                    <p className="text-sm text-[var(--uni-text)] leading-relaxed">{today.partnerAnswer}</p>
                  ) : (
                    <p className="text-xs text-[var(--uni-muted)] italic py-1">
                      Hidden on server until your partner also submits today’s answer.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="space-y-3 pt-2">
          <h3 className="font-serif text-lg font-semibold text-[var(--uni-text)]">Shared History</h3>
          {history.length === 0 ? (
            <div className="rounded-3xl p-6 uni-card text-center text-xs text-[var(--uni-muted)]">
              Past daily questions appear here once both of you have answered together.
            </div>
          ) : (
            history.map((h) => (
              <div key={h.date} className="rounded-3xl p-4 uni-card space-y-2.5">
                <div className="text-[11px] font-semibold text-[var(--uni-muted)]">{h.date}</div>
                <div className="text-sm font-bold text-[var(--uni-text)]">{h.questionText}</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="p-3 rounded-2xl bg-[var(--uni-bg)] border border-[var(--uni-border)]">
                    <span className="font-bold text-[var(--uni-sage-deep)] block mb-0.5">You</span>
                    {h.myAnswer}
                  </div>
                  <div className="p-3 rounded-2xl bg-[var(--uni-bg)] border border-[var(--uni-border)]">
                    <span className="font-bold text-[var(--uni-sage-deep)] block mb-0.5">Partner</span>
                    {h.partnerAnswer}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </UniverseSubpageShell>
    </DashboardLayout>
  );
}
