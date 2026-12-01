import type React from 'react';
import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAsync, useNow } from '../lib/useAsync';
import { supabase } from '../lib/supabase';
import { conflictingIds } from '../lib/conflicts';
import { EventItem } from './EventItem';
import { Spinner, ErrorState, EmptyState, Tabs } from './ui';
import { fmtDayLong, dateStr } from '../lib/time';
import type { Category, EventRow, Priority, Status } from '../lib/types';

/** Filterable, date-grouped list of events of the given categories. */
export function EventList({ categories, showUniversity, emptyAction }: { categories: Category[]; showUniversity?: boolean; emptyAction?: React.ReactNode }) {
  const { t, fmt, tz, universities, version, profile } = useApp();
  const now = useNow(60000);
  const [when, setWhen] = useState<'upcoming' | 'past' | 'all'>('upcoming');
  const [status, setStatus] = useState<Status | ''>('');
  const [priority, setPriority] = useState<Priority | ''>('');
  const [uni, setUni] = useState('');
  const [q, setQ] = useState('');

  const { data, loading, error, reload } = useAsync(async () => {
    let query = supabase.from('events').select('*').in('category', categories);
    const iso = new Date().toISOString();
    if (when === 'upcoming') query = query.gte('end_at', iso).order('start_at', { ascending: true });
    else if (when === 'past') query = query.lt('end_at', iso).order('start_at', { ascending: false });
    else query = query.order('start_at', { ascending: false });
    if (status) query = query.eq('status', status);
    if (priority) query = query.eq('priority', priority);
    if (uni) query = query.eq('university_id', uni);
    const { data, error } = await query.limit(400);
    if (error) throw error;
    return data as EventRow[];
  }, [categories.join(), when, status, priority, uni, version]);

  const rows = useMemo(() => (data ?? []).filter((e) => !q.trim() ||
    [e.title, e.location, e.organization, e.participants, e.notes, e.description, e.room].some((x) => x?.toLowerCase().includes(q.trim().toLowerCase()))), [data, q]);
  const conflicts = useMemo(() => conflictingIds(rows, profile?.travel_buffer_min ?? 0), [rows, profile?.travel_buffer_min]);
  const groups = useMemo(() => {
    const m = new Map<string, EventRow[]>();
    for (const e of rows) { const k = dateStr(e.start_at, tz); m.set(k, [...(m.get(k) ?? []), e]); }
    return [...m.entries()];
  }, [rows, tz]);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={when} onChange={setWhen} items={[{ value: 'upcoming', label: t('upcomingOnly') }, { value: 'past', label: t('past') }, { value: 'all', label: t('all') }]} />
      </div>
      <div className="card mb-4 flex flex-wrap items-center gap-2 p-3">
        <div className="relative min-w-48 flex-1">
          <Search size={15} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input !py-1.5 !ps-8" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('search')} />
        </div>
        {showUniversity && (
          <select className="input !w-auto !py-1.5" value={uni} onChange={(e) => setUni(e.target.value)} aria-label={t('filterUniversity')}>
            <option value="">{t('allUniversities')}</option>
            {universities.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        )}
        <select className="input !w-auto !py-1.5" value={status} onChange={(e) => setStatus(e.target.value as Status | '')} aria-label={t('filterStatus')}>
          <option value="">{t('f_status')}: {t('all')}</option>
          {(['scheduled', 'completed', 'postponed', 'cancelled'] as const).map((s) => <option key={s} value={s}>{t(`st_${s}`)}</option>)}
        </select>
        <select className="input !w-auto !py-1.5" value={priority} onChange={(e) => setPriority(e.target.value as Priority | '')} aria-label={t('f_priority')}>
          <option value="">{t('f_priority')}: {t('all')}</option>
          {(['low', 'normal', 'high', 'urgent'] as const).map((p) => <option key={p} value={p}>{t(`pr_${p}`)}</option>)}
        </select>
      </div>
      {loading && !data ? <Spinner /> : error ? <ErrorState onRetry={reload} /> : groups.length === 0 ? <EmptyState action={emptyAction} /> : (
        <div className="stagger space-y-5">
          {groups.map(([day, evs], i) => (
            <section key={day} style={{ '--i': i } as React.CSSProperties}>
              <h3 className="mb-2 text-sm font-semibold text-navy-700 dark:text-slate-300">{fmtDayLong(evs[0].start_at, fmt)}</h3>
              <div className="grid gap-2 md:grid-cols-2">{evs.map((e) => <EventItem key={e.id} e={e} conflict={conflicts.has(e.id)} countdownNow={when === 'upcoming' ? now : undefined} />)}</div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
