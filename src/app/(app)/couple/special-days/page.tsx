'use client';

import React, { useEffect, useState } from 'react';
import { Bell, CalendarHeart, Edit3, Plus, Trash2, X } from 'lucide-react';
import '@/styles/universe.css';
import { useQueryClient } from '@tanstack/react-query';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { UniverseSubpageShell } from '@/components/universe/UniverseSubpageHeader';
import { authFetch } from '@/lib/api-fetch';

function getCountdownDays(dateStr: string, isYearly = true): number {
  const m = String(dateStr).slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return 0;
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  let yr = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const day = Number(m[3]);
  if (isYearly) {
    yr = now.getUTCFullYear();
    if (Date.UTC(yr, mo, day) < todayUtc) yr += 1;
  }
  return Math.round((Date.UTC(yr, mo, day) - todayUtc) / 86_400_000);
}

export default function SpecialDaysPage() {
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(true);
  const [dates, setDates] = useState<any[]>([]);
  const [showForm, setShowForm] = useState(false);

  const [editId, setEditId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [category, setCategory] = useState('anniversary');
  const [reminder, setReminder] = useState('day_of');
  const [notes, setNotes] = useState('');
  const [isYearly, setIsYearly] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadDates = async () => {
    try {
      const res = await authFetch('/api/universe/special-days', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setConnected(Boolean(json.connected));
        setDates(json.dates || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDates();
  }, []);

  const resetForm = () => {
    setEditId(null);
    setTitle('');
    setEventDate('');
    setCategory('anniversary');
    setReminder('day_of');
    setNotes('');
    setIsYearly(true);
    setError('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !eventDate) {
      setError('Title and date are required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await authFetch('/api/universe/special-days', {
        method: editId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editId || undefined,
          title,
          event_date: eventDate,
          category,
          reminder,
          notes,
          is_yearly: isYearly,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not save event.');
        return;
      }
      resetForm();
      setShowForm(false);
      await loadDates();
      queryClient.invalidateQueries({ queryKey: ['couple'] });
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (d: any) => {
    setEditId(d.id);
    setTitle(d.title || '');
    setEventDate(String(d.event_date || '').slice(0, 10));
    setCategory(d.custom_category || d.category || 'milestone');
    setReminder(d.reminder || 'day_of');
    setNotes(d.notes || '');
    setIsYearly(d.is_yearly ?? true);
    setShowForm(true);
  };

  const handleDelete = async (id: string) => {
    setDates((prev) => prev.filter((d) => d.id !== id));
    await authFetch(`/api/universe/special-days?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    queryClient.invalidateQueries({ queryKey: ['couple'] });
  };

  return (
    <DashboardLayout>
      <UniverseSubpageShell
        title="Special Days"
        subtitle="Birthdays, anniversaries, first moments & custom reminders"
        connected={connected}
        loading={loading}
        rightAction={
          connected ? (
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm((v) => !v);
              }}
              className="px-4 py-2 rounded-full uni-btn-sage text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Add Day</span>
            </button>
          ) : null
        }
      >
        {showForm && (
          <form onSubmit={handleSave} className="rounded-3xl p-5 uni-card space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[var(--uni-text)]">
                {editId ? 'Edit Special Day' : 'Add Special Day'}
              </h2>
              <button type="button" onClick={() => setShowForm(false)} className="p-1 text-[var(--uni-muted)]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Event title (e.g. First Date)"
                maxLength={100}
                className="px-3.5 py-2.5 rounded-xl bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)]"
              />
              <input
                type="date"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)]"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)]"
              >
                <option value="anniversary">Anniversary</option>
                <option value="birthday">Birthday</option>
                <option value="first_date">First Meeting / First Date</option>
                <option value="trip">Special Trip</option>
                <option value="milestone">Custom Milestone</option>
              </select>
              <select
                value={reminder}
                onChange={(e) => setReminder(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)]"
              >
                <option value="day_of">Remind on the day</option>
                <option value="1_day">Remind 1 day before</option>
                <option value="3_days">Remind 3 days before</option>
                <option value="1_week">Remind 1 week before</option>
                <option value="none">No reminder</option>
              </select>
            </div>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional description..."
              maxLength={500}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--uni-bg)] border border-[var(--uni-border)] text-sm text-[var(--uni-text)]"
            />
            <label className="inline-flex items-center gap-2 text-xs text-[var(--uni-text)]">
              <input type="checkbox" checked={isYearly} onChange={(e) => setIsYearly(e.target.checked)} />
              <span>Repeat yearly</span>
            </label>
            {error && <p className="text-xs font-semibold text-red-600 dark:text-red-400">{error}</p>}
            <button type="submit" disabled={saving} className="w-full py-2.5 rounded-full uni-btn-sage text-xs font-bold">
              {saving ? 'Saving...' : editId ? 'Update Special Day' : 'Save Special Day'}
            </button>
          </form>
        )}

        {dates.length === 0 ? (
          <div className="rounded-3xl p-10 uni-card text-center space-y-3">
            <CalendarHeart className="w-10 h-10 text-[var(--uni-sage)] mx-auto" />
            <h2 className="font-serif text-xl font-semibold text-[var(--uni-text)]">No Special Days Saved Yet</h2>
            <p className="text-xs text-[var(--uni-muted)] max-w-sm mx-auto">
              Save birthdays, anniversaries, first meetings, and trips with synced countdowns.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {dates.map((d) => {
              const daysLeft = getCountdownDays(d.event_date, d.is_yearly);
              return (
                <div key={d.id} className="rounded-3xl p-4 sm:p-5 uni-card flex items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-[var(--uni-text)] truncate">{d.title}</h3>
                      <span className="px-2.5 py-0.5 rounded-full bg-[var(--uni-pill)] text-[11px] font-bold text-[var(--uni-sage-deep)]">
                        {daysLeft === 0 ? 'Today ✨' : daysLeft === 1 ? 'Tomorrow' : `In ${daysLeft} days`}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--uni-muted)] flex items-center gap-2">
                      <span>{String(d.event_date).slice(0, 10)}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Bell className="w-3 h-3" />
                        {d.reminder || 'day_of'}
                      </span>
                    </p>
                    {d.notes && <p className="text-xs text-[var(--uni-text)]">{d.notes}</p>}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(d)}
                      className="p-2 rounded-full bg-[var(--uni-pill)] text-[var(--uni-text)]"
                      aria-label="Edit date"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(d.id)}
                      className="p-2 rounded-full bg-red-500/10 text-red-600 dark:text-red-400"
                      aria-label="Delete date"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </UniverseSubpageShell>
    </DashboardLayout>
  );
}
