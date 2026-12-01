import { MapPin, Bell, BellOff, Video, AlertTriangle, CheckCircle2, Pencil } from 'lucide-react';
import clsx from 'clsx';
import { useApp } from '../context/AppContext';
import { useEditor } from '../context/EditorContext';
import type { EventRow } from '../lib/types';
import { CategoryBadge, StatusBadge, SampleBadge, eventColor } from './ui';
import { fmtRange, fmtWeekdayShort, countdown } from '../lib/time';
import { setStatus } from '../lib/api';
import { errMsg } from '../lib/supabase';

export function EventItem({ e, showDate, conflict, countdownNow }: { e: EventRow; showDate?: boolean; conflict?: boolean; countdownNow?: Date }) {
  const app = useApp();
  const { t, fmt, uniName, facName, lang } = app;
  const ed = useEditor();
  const place = e.mode === 'online' ? t('mode_online') : [e.location, e.room].filter(Boolean).join(' · ');
  const org = [uniName(e.university_id), facName(e.faculty_id)].filter(Boolean).join(' · ') || e.organization;
  const done = e.status === 'completed' || e.status === 'cancelled';

  return (
    <div className={clsx('lift group relative flex gap-3 rounded-xl border border-slate-100 bg-white p-3 hover:border-slate-200 dark:border-navy-800 dark:bg-navy-900 dark:hover:border-navy-700', done && 'opacity-70')} data-testid="event-item">
      <span className="w-1 shrink-0 rounded-full" style={{ background: eventColor(e) }} />
      <button className="min-w-0 flex-1 text-start" onClick={() => ed.openDetails(e)}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={clsx('font-medium text-navy-900 dark:text-white', e.status === 'cancelled' && 'line-through')}>{e.title}</span>
          {conflict && <span className="chip bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300"><AlertTriangle size={11} />{t('conflictLegend')}</span>}
        </div>
        <div className="mt-0.5 text-xs muted">
          {showDate && <span className="font-medium text-slate-600 dark:text-slate-300">{fmtWeekdayShort(e.start_at, fmt)} · </span>}
          <span className="inline-block">{fmtRange(e.start_at, e.end_at, fmt)}</span>
          {countdownNow && new Date(e.start_at) > countdownNow && <span className="ms-2 font-medium text-gold-600">{countdown(e.start_at, lang, countdownNow)}</span>}
        </div>
        {(org || place) && (
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
            {org && <span>{org}</span>}
            {place && <span className="inline-flex items-center gap-1">{e.mode === 'online' ? <Video size={12} /> : <MapPin size={12} />}{place}</span>}
          </div>
        )}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <CategoryBadge category={e.category} /><StatusBadge status={e.status} />
          {e.is_sample && <SampleBadge />}
          <span className="inline-flex items-center gap-1 text-[11px] muted" title={e.reminder_offsets.length ? t('remindersOn') : t('remindersOff')}>
            {e.reminder_offsets.length ? <Bell size={12} /> : <BellOff size={12} />}
          </span>
        </div>
      </button>
      <div className="flex shrink-0 flex-col gap-1 opacity-100 md:opacity-0 md:transition-opacity md:duration-150 md:group-hover:opacity-100 md:focus-within:opacity-100">
        {e.status !== 'completed' && e.status !== 'cancelled' && (
          <button className="btn-ghost !p-1.5" title={t('a_complete')} aria-label={t('a_complete')}
            onClick={async () => { try { await setStatus(e.id, 'completed'); app.toast(t('updated')); app.bump(); } catch (x) { app.toast(errMsg(x, t('errorGeneric')), 'error'); } }}>
            <CheckCircle2 size={16} />
          </button>
        )}
        <button className="btn-ghost !p-1.5" title={t('a_edit')} aria-label={t('a_edit')} onClick={() => ed.editEvent(e)}><Pencil size={15} /></button>
      </div>
    </div>
  );
}
