import type React from 'react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, GraduationCap, Briefcase, Heart, CheckCircle2, Clock, ArrowLeft, ArrowRight, AlertTriangle, ListTodo, MapPin } from 'lucide-react';
import { formatInTimeZone } from 'date-fns-tz';
import { useApp } from '../context/AppContext';
import { useEditor } from '../context/EditorContext';
import { useAsync, useNow } from '../lib/useAsync';
import { fetchEvents } from '../lib/api';
import { dayBounds, todayStr, fmtDayLong, hourIn, fmtTime, countdown, dfLocale } from '../lib/time';
import { conflictingIds } from '../lib/conflicts';
import { supabase } from '../lib/supabase';
import { EventItem } from '../components/EventItem';
import { Spinner, ErrorState, EmptyState, PriorityBadge } from '../components/ui';
import type { EventRow, Task } from '../lib/types';

export function Dashboard() {
  const app = useApp();
  const { t, tz, fmt, lang, profile, version, uniName } = app;
  const ed = useEditor();
  const now = useNow(1000);
  const today = todayStr(tz);

  const { data, loading, error, reload } = useAsync(async () => {
    const [s, e] = dayBounds(today, tz);
    const [todayEv, upcoming, tasks] = await Promise.all([
      fetchEvents(s, e),
      supabase.from('events').select('*').gte('start_at', new Date().toISOString()).in('status', ['scheduled', 'postponed']).order('start_at').limit(5),
      supabase.from('tasks').select('*').eq('completed', false).lte('due_date', today).order('priority').limit(6),
    ]);
    if (upcoming.error) throw upcoming.error;
    return { todayEv, upcoming: (upcoming.data ?? []) as EventRow[], tasks: (tasks.data ?? []) as Task[] };
  }, [today, tz, version]);

  const todayEv = useMemo(() => data?.todayEv ?? [], [data]);
  const conflicts = useMemo(() => conflictingIds(todayEv, profile?.travel_buffer_min ?? 0), [todayEv, profile?.travel_buffer_min]);
  const active = todayEv.filter((e) => e.status !== 'cancelled');
  const count = (c: string) => active.filter((e) => e.category === c).length;
  const completed = active.filter((e) => e.status === 'completed').length;
  const remaining = active.filter((e) => e.status !== 'completed' && new Date(e.end_at) > now).length;
  const next = active.find((e) => new Date(e.start_at) > now && e.status !== 'completed');

  const h = hourIn(tz, now);
  const greet = h < 12 ? t('goodMorning') : h < 17 ? t('goodAfternoon') : t('goodEvening');
  const name = profile?.full_name ?? 'Dr. Khaled';
  const Arrow = lang === 'ar' ? ArrowLeft : ArrowRight;

  const cards = [
    { label: t('card_total'), value: active.length, icon: <CalendarCheck size={18} />, color: '#0f1f3d' },
    { label: t('card_lectures'), value: count('lecture'), icon: <GraduationCap size={18} />, color: 'var(--color-cat-lecture)' },
    { label: t('card_meetings'), value: count('meeting') + count('academic'), icon: <Briefcase size={18} />, color: 'var(--color-cat-meeting)' },
    { label: t('card_personal'), value: count('personal'), icon: <Heart size={18} />, color: 'var(--color-cat-personal)' },
    { label: t('card_completed'), value: completed, icon: <CheckCircle2 size={18} />, color: '#059669' },
    { label: t('card_remaining'), value: remaining, icon: <Clock size={18} />, color: 'var(--color-gold-600)' },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* welcome */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-4 bg-navy-900 p-5 text-white md:flex-row md:items-center md:justify-between md:p-6 dark:bg-navy-900">
          <div>
            <h1 className="text-2xl font-semibold md:text-[1.7rem]" data-testid="greeting">{greet}، {name}</h1>
            <p className="mt-1 text-sm text-navy-200">{fmtDayLong(now, fmt)}</p>
            <p className="mt-3 text-sm text-navy-100">
              {active.length ? t('todaySummary', { n: active.length, l: count('lecture') }) : t('todaySummaryNone')}
            </p>
          </div>
          <div className="text-start md:text-end">
            <div className="font-[Inter] text-4xl font-semibold tabular-nums tracking-tight text-gold-400" dir="ltr" data-testid="clock">
              {formatInTimeZone(now, tz, profile?.time_format === '24h' ? 'HH:mm:ss' : 'h:mm:ss a', { locale: dfLocale('en') })}
            </div>
            <div className="mt-1 text-xs text-navy-300">{tz}</div>
          </div>
        </div>
        {next && (
          <button onClick={() => ed.openDetails(next)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 border-t border-gold-500/30 bg-gold-300/10 px-5 py-3 text-start text-sm md:px-6">
            <span className="font-semibold text-gold-600">{t('nextUp')}:</span>
            <span className="font-medium text-navy-900 dark:text-white">{next.title}</span>
            <span className="muted">{fmtTime(next.start_at, fmt)}</span>
            {(uniName(next.university_id) || next.location) && <span className="inline-flex items-center gap-1 muted"><MapPin size={13} />{uniName(next.university_id) || next.location}</span>}
            <span className="ms-auto font-medium text-gold-600">{countdown(next.start_at, lang, now)}</span>
          </button>
        )}
      </section>

      {loading && !data ? <Spinner /> : error ? <ErrorState onRetry={reload} /> : (
        <>
          {/* cards */}
          <section className="stagger grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {cards.map((c, i) => (
              <div key={c.label} className="card p-4" style={{ '--i': i } as React.CSSProperties}>
                <div className="flex items-center justify-between">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg text-white" style={{ background: c.color }}>{c.icon}</span>
                  <span className="text-2xl font-semibold text-navy-900 tabular-nums dark:text-white">{c.value}</span>
                </div>
                <div className="mt-2 text-xs muted">{c.label}</div>
              </div>
            ))}
          </section>

          {conflicts.size > 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300" role="alert">
              <AlertTriangle size={18} /> {t('conflictsToday')} ({conflicts.size})
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-5">
            {/* timeline */}
            <section className="card p-4 lg:col-span-3 md:p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-semibold text-navy-900 dark:text-white">{t('todayTimeline')}</h2>
                <Link to="/calendar" className="inline-flex items-center gap-1 text-xs text-navy-600 hover:underline dark:text-gold-400">{t('nav_calendar')} <Arrow size={13} /></Link>
              </div>
              {todayEv.length === 0 ? <EmptyState text={t('todaySummaryNone')} action={<button className="btn-outline btn-sm" onClick={() => ed.newEvent('meeting', { date: today })}>{t('addNew')}</button>} /> : (
                <ol className="stagger relative space-y-3 border-s-2 border-slate-100 ps-4 dark:border-navy-800">
                  {todayEv.map((e, i) => {
                    const isNow = new Date(e.start_at) <= now && new Date(e.end_at) > now;
                    return (
                      <li key={e.id} className="relative" style={{ '--i': i } as React.CSSProperties}>
                        <span className={`absolute -start-[23px] top-4 h-3 w-3 rounded-full border-2 border-white dark:border-navy-900 ${isNow ? 'now-pulse bg-gold-500' : new Date(e.end_at) < now ? 'bg-slate-300 dark:bg-navy-600' : 'bg-navy-500'}`} />
                        <EventItem e={e} conflict={conflicts.has(e.id)} />
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>

            <div className="space-y-5 lg:col-span-2">
              {/* upcoming */}
              <section className="card p-4 md:p-5">
                <h2 className="mb-3 font-semibold text-navy-900 dark:text-white">{t('upcoming')}</h2>
                {data!.upcoming.length === 0 ? <EmptyState /> : (
                  <div className="stagger space-y-2" data-testid="upcoming-list">
                    {data!.upcoming.map((e, i) => <div key={e.id} style={{ '--i': i } as React.CSSProperties}><EventItem e={e} showDate countdownNow={now} /></div>)}
                  </div>
                )}
              </section>
              {/* tasks */}
              <section className="card p-4 md:p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="font-semibold text-navy-900 dark:text-white">{t('tasksToday')}</h2>
                  <Link to="/tasks" className="inline-flex items-center gap-1 text-xs text-navy-600 hover:underline dark:text-gold-400">{t('viewAll')} <Arrow size={13} /></Link>
                </div>
                {data!.tasks.length === 0 ? <EmptyState text={t('noTasks')} /> : (
                  <ul className="space-y-2">
                    {data!.tasks.map((tk) => (
                      <li key={tk.id} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" className="h-4 w-4 accent-navy-900" aria-label={tk.title}
                          onChange={async () => { await supabase.from('tasks').update({ completed: true, completed_at: new Date().toISOString() }).eq('id', tk.id); app.bump(); }} />
                        <ListTodo size={14} className="text-slate-400" />
                        <span className="flex-1 truncate">{tk.title}</span>
                        {tk.due_date && tk.due_date < today && <span className="chip bg-red-50 text-red-700">{t('overdue')}</span>}
                        <PriorityBadge priority={tk.priority} />
                      </li>
                    ))}
                  </ul>
                )}
                <button className="btn-ghost btn-sm mt-3" onClick={() => ed.newTask(today)}>+ {t('addTask')}</button>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
