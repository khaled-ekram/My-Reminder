import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search as SearchIcon, Building2, ListTodo, StickyNote } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useEditor } from '../context/EditorContext';
import { useAsync } from '../lib/useAsync';
import { supabase } from '../lib/supabase';
import { fromLocal, addDays, fmtDate } from '../lib/time';
import { EventItem } from '../components/EventItem';
import { PageHeader, Spinner, ErrorState, Field, PriorityBadge } from '../components/ui';
import type { EventRow, Task, University } from '../lib/types';

// PostgREST "or" filter needs commas/parentheses escaped out of the user's text
const clean = (s: string) => s.replace(/[,()*%\\]/g, ' ').trim().slice(0, 100);

export function SearchPage() {
  const { t, tz, fmt, universities, version } = useApp();
  const ed = useEditor();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [uni, setUni] = useState('');
  const [cat, setCat] = useState('');
  const [pr, setPr] = useState('');
  const [st, setSt] = useState('');
  const term = clean(params.get('q') ?? '');

  useEffect(() => { setQ(params.get('q') ?? ''); }, [params]);

  const { data, loading, error, reload } = useAsync(async () => {
    const like = `%${term}%`;
    let ev = supabase.from('events').select('*').order('start_at', { ascending: false }).limit(100);
    if (term) ev = ev.or(['title', 'location', 'room', 'organization', 'participants', 'notes', 'description'].map((c) => `${c}.ilike.${like}`).join(','));
    if (from) ev = ev.gte('start_at', fromLocal(from, '00:00', tz).toISOString());
    if (to) ev = ev.lt('start_at', fromLocal(addDays(to, 1), '00:00', tz).toISOString());
    if (uni) ev = ev.eq('university_id', uni);
    if (cat) ev = ev.eq('category', cat);
    if (pr) ev = ev.eq('priority', pr);
    if (st) ev = ev.eq('status', st);
    let tk = supabase.from('tasks').select('*').limit(50);
    if (term) tk = tk.or(`title.ilike.${like},description.ilike.${like}`);
    if (pr) tk = tk.eq('priority', pr);
    if (from) tk = tk.gte('due_date', from);
    if (to) tk = tk.lte('due_date', to);
    const [e, tasks, notes] = await Promise.all([
      ev, cat === '' ? tk : Promise.resolve({ data: [] }),
      term && !cat && !uni ? supabase.from('day_notes').select('*').ilike('content', like).limit(30) : Promise.resolve({ data: [] }),
    ]);
    if ('error' in e && e.error) throw e.error;
    const unis = term ? universities.filter((u) => [u.name, u.campus, u.address, u.notes].some((x) => x?.toLowerCase().includes(term.toLowerCase()))) : [];
    return { events: (e.data ?? []) as EventRow[], tasks: (tasks.data ?? []) as Task[], notes: (notes.data ?? []) as { id: string; day: string; content: string }[], unis: unis as University[] };
  }, [term, from, to, uni, cat, pr, st, version, universities]);

  const total = data ? data.events.length + data.tasks.length + data.notes.length + data.unis.length : 0;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={t('nav_search')} />
      <form className="card mb-4 space-y-3 p-4" onSubmit={(e) => { e.preventDefault(); setParams({ q }); }}>
        <div className="relative">
          <SearchIcon size={17} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input !ps-10" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('searchPlaceholder')} autoFocus data-testid="search-input" />
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
          <Field label={t('from')}><input type="date" className="input !py-1.5" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label={t('to')}><input type="date" className="input !py-1.5" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <Field label={t('f_university')}><select className="input !py-1.5" value={uni} onChange={(e) => setUni(e.target.value)}><option value="">{t('all')}</option>{universities.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
          <Field label={t('f_category')}><select className="input !py-1.5" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">{t('all')}</option>{(['lecture', 'academic', 'meeting', 'personal'] as const).map((c) => <option key={c} value={c}>{t(`cat_${c}`)}</option>)}</select></Field>
          <Field label={t('f_priority')}><select className="input !py-1.5" value={pr} onChange={(e) => setPr(e.target.value)}><option value="">{t('all')}</option>{(['low', 'normal', 'high', 'urgent'] as const).map((p) => <option key={p} value={p}>{t(`pr_${p}`)}</option>)}</select></Field>
          <Field label={t('f_status')}><select className="input !py-1.5" value={st} onChange={(e) => setSt(e.target.value)}><option value="">{t('all')}</option>{(['scheduled', 'completed', 'postponed', 'cancelled'] as const).map((s) => <option key={s} value={s}>{t(`st_${s}`)}</option>)}</select></Field>
        </div>
        <button className="btn-primary" type="submit">{t('search')}</button>
      </form>
      {loading && !data ? <Spinner /> : error ? <ErrorState onRetry={reload} /> : data && (
        <div className="space-y-5" data-testid="search-results">
          <p className="text-sm muted">{t('results')}: {total}</p>
          {data.unis.length > 0 && <section><h2 className="mb-2 text-sm font-semibold">{t('inUniversities')}</h2>
            <div className="grid gap-2 md:grid-cols-2">{data.unis.map((u) => <Link key={u.id} to="/universities" className="card flex items-center gap-2 p-3 text-sm"><Building2 size={16} className="text-navy-500" />{u.name}{u.campus && <span className="muted">· {u.campus}</span>}</Link>)}</div></section>}
          {data.events.length > 0 && <section><h2 className="mb-2 text-sm font-semibold">{t('inEvents')}</h2><div className="grid gap-2 md:grid-cols-2">{data.events.map((e) => <EventItem key={e.id} e={e} showDate />)}</div></section>}
          {data.tasks.length > 0 && <section><h2 className="mb-2 text-sm font-semibold">{t('inTasks')}</h2>
            <ul className="grid gap-2 md:grid-cols-2">{data.tasks.map((tk) => <li key={tk.id}><button className="card flex w-full items-center gap-2 p-3 text-start text-sm" onClick={() => ed.editTask(tk)}><ListTodo size={16} className="text-slate-400" /><span className={`flex-1 ${tk.completed ? 'line-through muted' : ''}`}>{tk.title}</span><PriorityBadge priority={tk.priority} /></button></li>)}</ul></section>}
          {data.notes.length > 0 && <section><h2 className="mb-2 text-sm font-semibold">{t('inNotes')}</h2>
            <ul className="space-y-2">{data.notes.map((n) => <li key={n.id} className="card flex gap-2 p-3 text-sm"><StickyNote size={16} className="shrink-0 text-gold-600" /><div><div className="text-xs font-medium muted">{fmtDate(fromLocal(n.day, '12:00', tz), fmt)}</div><p className="line-clamp-3 whitespace-pre-wrap">{n.content}</p></div></li>)}</ul></section>}
          {total === 0 && <p className="py-8 text-center text-sm muted">{t('noResults')}</p>}
        </div>
      )}
    </div>
  );
}
