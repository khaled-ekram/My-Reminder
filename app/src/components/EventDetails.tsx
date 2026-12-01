import { useEffect, useState } from 'react';
import { CalendarClock, CheckCircle2, Copy, Pencil, Trash2, XCircle, MapPin, Link2, Bell, Users, Building2, Repeat, BookOpen, RotateCcw, PhoneCall } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useEditor } from '../context/EditorContext';
import { CategoryBadge, PriorityBadge, SampleBadge, StatusBadge, eventColor } from './ui';
import type { EventRow, ReminderRow } from '../lib/types';
import { cancelFuture, deleteEvent, deleteSeries, duplicateEvent, setStatus } from '../lib/api';
import { fmtDayLong, fmtRange, offsetLabel, fmtDate, fmtTime } from '../lib/time';
import { supabase, errMsg } from '../lib/supabase';

export function EventDetails({ event, onClose }: { event: EventRow; onClose: () => void }) {
  const app = useApp();
  const { t, fmt, lang, uniName, facName, departments, courses } = app;
  const ed = useEditor();
  const [reminders, setReminders] = useState<ReminderRow[]>([]);
  const [busy, setBusy] = useState(false);
  const e = event;

  useEffect(() => {
    supabase.from('reminders').select('*').eq('event_id', e.id).order('fire_at').then(({ data }) => setReminders((data ?? []) as ReminderRow[]));
  }, [e.id, e.start_at, e.reminder_offsets]);

  async function run(fn: () => Promise<void>, msg: string) {
    setBusy(true);
    try { await fn(); app.toast(msg); app.bump(); onClose(); }
    catch (x) { app.toast(errMsg(x, t('errorGeneric')), 'error'); }
    finally { setBusy(false); }
  }

  const course = courses.find((c) => c.id === e.course_id);
  const dept = departments.find((d) => d.id === e.department_id);
  const row = (icon: React.ReactNode, text: React.ReactNode) => text ? <div className="flex items-start gap-2 text-sm"><span className="mt-0.5 text-slate-400">{icon}</span><div className="min-w-0 break-words">{text}</div></div> : null;

  return (
    <div className="space-y-4" data-testid="event-details">
      <div className="flex items-start gap-3">
        <span className="mt-1.5 h-3 w-3 shrink-0 rounded-full" style={{ background: eventColor(e) }} />
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-semibold text-navy-900 dark:text-white">{e.title}</h3>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <CategoryBadge category={e.category} /><StatusBadge status={e.status} /><PriorityBadge priority={e.priority} />
            {e.is_sample && <SampleBadge />}
            {e.series_id && <span className="chip bg-slate-100 text-slate-600 dark:bg-navy-800 dark:text-slate-300"><Repeat size={11} />{t('partOfSeries')}</span>}
          </div>
        </div>
      </div>

      <div className="space-y-2 rounded-xl bg-slate-50 p-3 dark:bg-navy-950/60">
        {row(<CalendarClock size={15} />, <><div className="font-medium">{fmtDayLong(e.start_at, fmt)}</div><div className="muted">{fmtRange(e.start_at, e.end_at, fmt)}</div></>)}
        {row(<Building2 size={15} />, [uniName(e.university_id), facName(e.faculty_id), dept?.name, e.organization].filter(Boolean).join(' · '))}
        {row(<BookOpen size={15} />, [course?.name, e.academic_year, e.student_group].filter(Boolean).join(' · '))}
        {row(<MapPin size={15} />, e.mode === 'online' ? t('mode_online') : [e.location, e.room].filter(Boolean).join(' · '))}
        {e.meeting_link && row(<Link2 size={15} />, <a href={e.meeting_link} target="_blank" rel="noopener noreferrer" className="text-navy-600 underline dark:text-gold-400" dir="ltr">{e.meeting_link}</a>)}
        {row(<Users size={15} />, e.participants)}
        {row(<PhoneCall size={15} />, e.contact_info)}
        {row(<Bell size={15} />, e.reminder_offsets.length ? (
          <div className="space-y-0.5">
            {e.reminder_offsets.map((m) => {
              const r = reminders.find((x) => x.offset_min === m);
              return <div key={m} className="text-xs">{offsetLabel(m, lang)}{r ? <span className="muted"> — {fmtDate(r.fire_at, fmt)} {fmtTime(r.fire_at, fmt)} · {r.status === 'sent' ? '✓' : r.status === 'pending' ? '⏱' : r.status}</span> : null}</div>;
            })}
          </div>
        ) : t('remindersOff'))}
      </div>

      {e.description && <div><div className="label">{t('f_description')}</div><p className="whitespace-pre-wrap text-sm">{e.description}</p></div>}
      {e.notes && <div><div className="label">{e.category === 'personal' ? t('f_privateNotes') : t('f_notes')}</div><p className="whitespace-pre-wrap text-sm">{e.notes}</p></div>}

      <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-navy-700">
        <button className="btn-primary btn-sm" onClick={() => ed.editEvent(e)} disabled={busy} data-testid="action-edit"><Pencil size={14} />{t('a_edit')}</button>
        <button className="btn-outline btn-sm" onClick={() => ed.rescheduleEvent(e)} disabled={busy}><CalendarClock size={14} />{t('a_reschedule')}</button>
        {e.status !== 'completed' && <button className="btn-outline btn-sm" onClick={() => run(() => setStatus(e.id, 'completed'), t('updated'))} disabled={busy} data-testid="action-complete"><CheckCircle2 size={14} />{t('a_complete')}</button>}
        {(e.status === 'cancelled' || e.status === 'completed') && <button className="btn-outline btn-sm" onClick={() => run(() => setStatus(e.id, 'scheduled'), t('updated'))} disabled={busy}><RotateCcw size={14} />{t('a_restore')}</button>}
        {e.status !== 'cancelled' && (
          <button className="btn-outline btn-sm" disabled={busy} data-testid="action-cancel" onClick={async () => {
            if (e.series_id) {
              const choice = await ed.choose(t('confirmCancel'), [{ value: 'one', label: t('scopeOne') }, { value: 'future', label: t('cancelFuture') }]);
              if (choice === 'one') run(() => setStatus(e.id, 'cancelled'), t('updated'));
              if (choice === 'future') run(() => cancelFuture(e), t('updated'));
            } else if (await ed.confirm(t('confirmCancel'))) run(() => setStatus(e.id, 'cancelled'), t('updated'));
          }}><XCircle size={14} />{t('a_cancel')}</button>
        )}
        <button className="btn-outline btn-sm" onClick={() => run(() => duplicateEvent(e, t('copySuffix')), t('duplicated'))} disabled={busy}><Copy size={14} />{t('a_duplicate')}</button>
        <button className="btn-outline btn-sm !text-red-600" disabled={busy} data-testid="action-delete" onClick={async () => {
          if (e.series_id) {
            const choice = await ed.choose(t('confirmDelete'), [{ value: 'one', label: t('scopeOne') }, { value: 'series', label: t('deleteSeries') }], true);
            if (choice === 'one') run(() => deleteEvent(e.id), t('deleted'));
            if (choice === 'series') run(() => deleteSeries(e.series_id!), t('deleted'));
          } else if (await ed.confirm(t('confirmDelete'), true)) run(() => deleteEvent(e.id), t('deleted'));
        }}><Trash2 size={14} />{t('a_delete')}</button>
      </div>
    </div>
  );
}
