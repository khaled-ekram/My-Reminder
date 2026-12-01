import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Pencil, Trash2, Clock, Bell, Flag, CalendarClock, StickyNote } from 'lucide-react';
import clsx from 'clsx';
import { useApp } from '../context/AppContext';
import { useEditor } from '../context/EditorContext';
import { useAsync } from '../lib/useAsync';
import { supabase, errMsg } from '../lib/supabase';
import { fetchEvents } from '../lib/api';
import { freeSlots } from '../lib/conflicts';
import { addDays, dayBounds, todayStr, fmtDayLong, fmtRange, fmtTime, fmtDate, fromLocal } from '../lib/time';
import { EventItem } from '../components/EventItem';
import { PageHeader, Tabs, Spinner, ErrorState, EmptyState, PriorityBadge, SampleBadge } from '../components/ui';
import type { EventRow, Task } from '../lib/types';

export function TasksPage() {
  const { t } = useApp();
  const ed = useEditor();
  const [tab, setTab] = useState<'planner' | 'tasks'>('planner');
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title={tab === 'planner' ? t('planner') : t('tasks')} actions={<button className="btn-primary" onClick={() => ed.newTask()} data-testid="add-task"><Plus size={16} />{t('addTask')}</button>} />
      <Tabs value={tab} onChange={setTab} items={[{ value: 'planner', label: t('planner') }, { value: 'tasks', label: t('tasks') }]} />
      {tab === 'planner' ? <Planner /> : <AllTasks />}
    </div>
  );
}

function TaskRow({ tk, today }: { tk: Task; today: string }) {
  const app = useApp();
  const { t, fmt, tz } = app;
  const ed = useEditor();
  async function toggle() {
    const { error } = await supabase.from('tasks').update({ completed: !tk.completed, completed_at: tk.completed ? null : new Date().toISOString() }).eq('id', tk.id);
    if (error) app.toast(errMsg(error, t('errorGeneric')), 'error'); else app.bump();
  }
  return (
    <li className="flex items-start gap-3 rounded-xl border border-slate-100 bg-white p-3 dark:border-navy-800 dark:bg-navy-900" data-testid="task-row">
      <input type="checkbox" checked={tk.completed} onChange={toggle} className="mt-1 h-4 w-4 accent-navy-900" aria-label={tk.title} />
      <div className="min-w-0 flex-1">
        <div className={clsx('text-sm font-medium', tk.completed && 'line-through muted')}>{tk.title}</div>
        {tk.description && <div className="mt-0.5 whitespace-pre-wrap text-xs muted">{tk.description}</div>}
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <PriorityBadge priority={tk.priority} />
          {tk.due_date && <span className={clsx('chip', !tk.completed && tk.due_date < today ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-600 dark:bg-navy-800 dark:text-slate-300')}>{!tk.completed && tk.due_date < today ? `${t('overdue')} · ` : ''}{fmtDate(fromLocal(tk.due_date, '12:00', tz), fmt)}</span>}
          {tk.is_sample && <SampleBadge />}
        </div>
      </div>
      <button className="btn-ghost !p-1.5" onClick={() => ed.editTask(tk)} aria-label={t('edit')}><Pencil size={14} /></button>
      <button className="btn-ghost !p-1.5 !text-red-600" aria-label={t('delete')} onClick={async () => {
        if (!(await ed.confirm(t('confirmDeleteTask'), true))) return;
        const { error } = await supabase.from('tasks').delete().eq('id', tk.id);
        if (error) app.toast(errMsg(error, t('errorGeneric')), 'error'); else { app.toast(t('deleted')); app.bump(); }
      }}><Trash2 size={14} /></button>
    </li>
  );
}

function Planner() {
  const app = useApp();
  const { t, tz, fmt, lang, profile, version } = app;
  const ed = useEditor();
  const today = todayStr(tz);
  const [day, setDay] = useState(today);
  const [notes, setNotes] = useState('');
  const [notesDirty, setNotesDirty] = useState(false);

  const { data, loading, error, reload } = useAsync(async () => {
    const [s, e] = dayBounds(day, tz);
    const weekEnd = addDays(day, 7);
    const [events, tasks, note, reminders, urgent] = await Promise.all([
      fetchEvents(s, e),
      supabase.from('tasks').select('*').or(`due_date.eq.${day},and(due_date.lt.${day},completed.eq.false),due_date.is.null`).order('completed').order('priority', { ascending: false }),
      supabase.from('day_notes').select('*').eq('day', day).maybeSingle(),
      supabase.from('reminders').select('id,fire_at,offset_min,status,event_id,events(title,start_at)').gte('fire_at', s.toISOString()).lt('fire_at', e.toISOString()).order('fire_at'),
      supabase.from('events').select('*').in('priority', ['urgent', 'high']).gte('start_at', s.toISOString()).lt('start_at', fromLocal(weekEnd, '00:00', tz).toISOString()).neq('status', 'cancelled').order('start_at').limit(6),
    ]);
    const deadlines = await supabase.from('tasks').select('*').eq('completed', false).gt('due_date', day).lte('due_date', weekEnd).order('due_date').limit(8);
    if (tasks.error) throw tasks.error;
    return {
      events, tasks: (tasks.data ?? []) as Task[], note: note.data?.content ?? '',
      reminders: (reminders.data ?? []) as unknown as { id: string; fire_at: string; status: string; event_id: string; events: { title: string; start_at: string } | null }[],
      urgent: (urgent.data ?? []) as EventRow[], deadlines: (deadlines.data ?? []) as Task[],
    };
  }, [day, tz, version]);

  useEffect(() => { if (data && !notesDirty) setNotes(data.note); }, [data, notesDirty]);
  useEffect(() => { setNotesDirty(false); }, [day]);

  const free = useMemo(() => data ? freeSlots(data.events, day, profile?.day_start ?? '08:00', profile?.day_end ?? '20:00', tz) : [], [data, day, profile, tz]);
  const dayTasks = (data?.tasks ?? []).filter((x) => x.due_date === day);
  const doneCount = dayTasks.filter((x) => x.completed).length;
  const priority = (data?.tasks ?? []).filter((x) => !x.completed && (x.priority === 'urgent' || x.priority === 'high'));

  async function saveNotes() {
    const { error } = await supabase.from('day_notes').upsert({ day, content: notes.slice(0, 8000) }, { onConflict: 'user_id,day' });
    if (error) app.toast(errMsg(error, t('errorGeneric')), 'error'); else { setNotesDirty(false); app.toast(t('notesSaved')); }
  }

  const Prev = lang === 'ar' ? ChevronRight : ChevronLeft;
  const Next = lang === 'ar' ? ChevronLeft : ChevronRight;

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center gap-2 p-3">
        <button className="btn-ghost !p-2" onClick={() => setDay(addDays(day, -1))} aria-label="prev"><Prev size={18} /></button>
        <input type="date" className="input !w-auto" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
        <button className="btn-ghost !p-2" onClick={() => setDay(addDays(day, 1))} aria-label="next"><Next size={18} /></button>
        {day !== today && <button className="btn-outline btn-sm" onClick={() => setDay(today)}>{t('today')}</button>}
        <div className="ms-auto font-semibold text-navy-900 dark:text-white">{fmtDayLong(fromLocal(day, '12:00', tz), fmt)}</div>
      </div>
      {loading && !data ? <Spinner /> : error ? <ErrorState onRetry={reload} /> : data && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <section className="card p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-semibold">{t('todayTimeline')}</h2>
                <button className="btn-ghost btn-sm" onClick={() => ed.newEvent('meeting', { date: day })}><Plus size={14} />{t('addNew')}</button>
              </div>
              {data.events.length === 0 ? <EmptyState text={t('todaySummaryNone')} /> : <div className="space-y-2">{data.events.map((e) => <EventItem key={e.id} e={e} />)}</div>}
            </section>
            <section className="card p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">{t('tasks')}</h2>
                <span className="chip bg-navy-50 text-navy-700 dark:bg-navy-800 dark:text-slate-200" data-testid="day-summary">{t('daySummary', { d: doneCount, t: dayTasks.length })}</span>
              </div>
              {data.tasks.length === 0 ? <EmptyState text={t('noTasks')} /> : <ul className="space-y-2">{data.tasks.map((tk) => <TaskRow key={tk.id} tk={tk} today={today} />)}</ul>}
              <button className="btn-ghost btn-sm mt-3" onClick={() => ed.newTask(day)}><Plus size={14} />{t('addTask')}</button>
            </section>
          </div>
          <div className="space-y-4">
            <section className="card p-4">
              <h2 className="mb-2 flex items-center gap-2 font-semibold"><Clock size={16} className="text-emerald-600" />{t('freeTime')}</h2>
              {free.length === 0 ? <p className="text-sm muted">{t('noFree')}</p> : (
                <ul className="space-y-1.5">{free.map((s) => (
                  <li key={s.start.toISOString()}><button className="w-full rounded-lg bg-emerald-50 px-3 py-1.5 text-start text-sm text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300"
                    onClick={() => ed.newEvent('meeting', { date: day, start: fmtTimeHM(s.start, tz) })}>{fmtRange(s.start.toISOString(), s.end.toISOString(), fmt)}</button></li>
                ))}</ul>
              )}
            </section>
            <section className="card p-4">
              <h2 className="mb-2 flex items-center gap-2 font-semibold"><Bell size={16} className="text-gold-600" />{t('importantReminders')}</h2>
              {data.reminders.length === 0 && data.urgent.length === 0 ? <p className="text-sm muted">{t('empty')}</p> : (
                <ul className="space-y-1.5 text-sm">
                  {data.reminders.map((r) => <li key={r.id} className="flex gap-2"><span className="muted">{fmtTime(r.fire_at, fmt)}</span><span className="truncate">{r.events?.title}</span>{r.status === 'sent' && <span className="text-emerald-600">✓</span>}</li>)}
                  {data.urgent.map((e) => <li key={e.id}><button className="flex w-full gap-2 text-start text-red-700 dark:text-red-300" onClick={() => ed.openDetails(e)}><Flag size={14} className="mt-0.5" />{e.title} <span className="muted">· {fmtDate(e.start_at, fmt)}</span></button></li>)}
                </ul>
              )}
            </section>
            <section className="card p-4">
              <h2 className="mb-2 flex items-center gap-2 font-semibold"><Flag size={16} className="text-red-600" />{t('priorityTasks')}</h2>
              {priority.length === 0 ? <p className="text-sm muted">{t('noTasks')}</p> : <ul className="space-y-1 text-sm">{priority.map((x) => <li key={x.id} className="flex items-center gap-2"><PriorityBadge priority={x.priority} /><span className="truncate">{x.title}</span></li>)}</ul>}
            </section>
            <section className="card p-4">
              <h2 className="mb-2 flex items-center gap-2 font-semibold"><CalendarClock size={16} className="text-navy-500" />{t('deadlines')}</h2>
              {data.deadlines.length === 0 ? <p className="text-sm muted">{t('empty')}</p> : <ul className="space-y-1 text-sm">{data.deadlines.map((x) => <li key={x.id} className="flex justify-between gap-2"><span className="truncate">{x.title}</span><span className="shrink-0 muted">{fmtDate(fromLocal(x.due_date!, '12:00', tz), fmt)}</span></li>)}</ul>}
            </section>
            <section className="card p-4">
              <h2 className="mb-2 flex items-center gap-2 font-semibold"><StickyNote size={16} className="text-gold-600" />{t('dayNotes')}</h2>
              <textarea className="input min-h-28" value={notes} placeholder={t('dayNotesPh')} maxLength={8000} onChange={(e) => { setNotes(e.target.value); setNotesDirty(true); }} data-testid="day-notes" />
              <button className="btn-outline btn-sm mt-2" disabled={!notesDirty} onClick={saveNotes} data-testid="save-notes">{t('save')}</button>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

function fmtTimeHM(d: Date, tz: string) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
}

function AllTasks() {
  const { t, tz, version } = useApp();
  const today = todayStr(tz);
  const [showDone, setShowDone] = useState(false);
  const { data, loading, error, reload } = useAsync(async () => {
    let q = supabase.from('tasks').select('*').order('completed').order('due_date', { ascending: true, nullsFirst: false });
    if (!showDone) q = q.eq('completed', false);
    const { data, error } = await q.limit(500);
    if (error) throw error;
    return data as Task[];
  }, [showDone, version]);
  return (
    <div>
      <label className="mb-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />{t('showCompleted')}</label>
      {loading && !data ? <Spinner /> : error ? <ErrorState onRetry={reload} /> : !data?.length ? <EmptyState text={t('noTasks')} /> : (
        <ul className="grid gap-2 md:grid-cols-2">{data.map((tk) => <TaskRow key={tk.id} tk={tk} today={today} />)}</ul>
      )}
    </div>
  );
}
