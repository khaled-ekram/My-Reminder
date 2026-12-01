import { useMemo, useState, type FormEvent } from 'react';
import { Bell, Plus, X, Repeat } from 'lucide-react';
import clsx from 'clsx';
import { useApp } from '../context/AppContext';
import { Field } from './ui';
import { ConflictPanel } from './ConflictPanel';
import type { Category, Freq } from '../lib/types';
import { createEvent, draftTimes, previewOccurrences, updateOne, updateSeries, validateDraft, type EventDraft } from '../lib/api';
import { checkConflicts, type CheckResult } from '../lib/conflictCheck';
import { dateStr, timeStr, offsetLabel, weekdayOf } from '../lib/time';
import { errMsg } from '../lib/supabase';
import type { Key } from '../lib/i18n';

export const REMINDER_PRESETS = [1440, 720, 360, 180, 60, 30, 15];
const CATS: Category[] = ['lecture', 'academic', 'meeting', 'personal'];

export function EventForm({ initial, scope, onDone, onCancel }: {
  initial: EventDraft; scope: 'new' | 'one' | 'series'; onDone: () => void; onCancel: () => void;
}) {
  const app = useApp();
  const { t, tz, lang, universities, faculties, departments, courses, profile, days } = app;
  const [d, setD] = useState<EventDraft>(initial);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState<CheckResult | null>(null);
  const [custom, setCustom] = useState('');

  const set = <K extends keyof EventDraft>(k: K, v: EventDraft[K]) => { setD((x) => ({ ...x, [k]: v })); setConflict(null); };
  const isLecture = d.category === 'lecture';
  const isWork = d.category === 'meeting' || d.category === 'academic';
  const isPersonal = d.category === 'personal';
  const canRepeat = scope === 'new' || scope === 'series';

  const facs = faculties.filter((f) => f.university_id === d.university_id);
  const deps = departments.filter((x) => x.faculty_id === d.faculty_id);
  const crs = courses.filter((c) => c.university_id === d.university_id);

  const occCount = useMemo(() => {
    try { return previewOccurrences(d, tz).length; } catch { return 0; }
  }, [d, tz]);

  function pickCourse(id: string) {
    const c = courses.find((x) => x.id === id);
    setD((x) => ({
      ...x, course_id: id,
      faculty_id: c?.faculty_id ?? x.faculty_id, department_id: c?.department_id ?? x.department_id,
      academic_year: c?.academic_year ?? x.academic_year, student_group: c?.student_group ?? x.student_group,
      title: x.title || (c ? (lang === 'ar' ? `محاضرة ${c.name}` : `${c.name} lecture`) : x.title),
    }));
    setConflict(null);
  }

  function toggleOffset(m: number) {
    set('reminder_offsets', d.reminder_offsets.includes(m) ? d.reminder_offsets.filter((x) => x !== m) : [...d.reminder_offsets, m]);
  }

  function setFreq(f: Freq | 'none') {
    setD((x) => ({
      ...x,
      repeat: {
        freq: f,
        by_weekday: x.repeat.by_weekday.length ? x.repeat.by_weekday : [weekdayOf(x.date)],
        until: x.repeat.until || addMonths(x.date, 4),
      },
    }));
    setConflict(null);
  }

  async function save(force = false) {
    const v = validateDraft(d);
    if (v) { setErr(t(v as Key)); return; }
    setErr(null); setBusy(true);
    try {
      if (!force && d.status !== 'cancelled') {
        const cands = d.repeat.freq !== 'none' && canRepeat ? previewOccurrences(d, tz).filter((o) => o.start > new Date()) : [draftTimes(d, tz)];
        const res = await checkConflicts(cands, { id: d.id, mode: d.mode, university_id: d.university_id || null, location: d.location || null }, {
          bufferMin: profile?.travel_buffer_min ?? 0, tz, dayStart: profile?.day_start ?? '08:00', dayEnd: profile?.day_end ?? '20:00',
          excludeSeries: scope === 'series' ? d.series_id : null,
        });
        if (res.conflicts.length) { setConflict(res); setBusy(false); return; }
      }
      if (scope === 'new') await createEvent(d, tz);
      else if (scope === 'series') await updateSeries(d, tz);
      else await updateOne(d, tz);
      app.toast(t('saved'));
      app.bump();
      onDone();
    } catch (e) {
      const m = errMsg(e, t('errorGeneric'));
      setErr(m === 'errMax' ? t('errMax') : m);
    } finally { setBusy(false); }
  }

  const submit = (e: FormEvent) => { e.preventDefault(); save(false); };

  return (
    <form onSubmit={submit} noValidate className="space-y-4" data-testid="event-form">
      {/* category */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {CATS.map((c) => (
          <button type="button" key={c} onClick={() => set('category', c)}
            className={clsx('rounded-xl border px-2 py-2 text-xs font-medium transition', d.category === c ? 'border-transparent text-white' : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-navy-700 dark:text-slate-300 dark:hover:bg-navy-800')}
            style={d.category === c ? { background: `var(--color-cat-${c})` } : undefined}>
            {t(`cat_${c}` as Key)}
          </button>
        ))}
      </div>

      {isLecture && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('f_university')}>
            <select className="input" value={d.university_id} onChange={(e) => setD((x) => ({ ...x, university_id: e.target.value, faculty_id: '', department_id: '', course_id: '' }))}>
              <option value="">{universities.length ? t('selectPlaceholder') : t('noUniversities')}</option>
              {universities.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </Field>
          <Field label={t('f_course')}>
            <select className="input" value={d.course_id} onChange={(e) => pickCourse(e.target.value)} disabled={!d.university_id}>
              <option value="">{t('selectPlaceholder')}</option>
              {crs.map((c) => <option key={c.id} value={c.id}>{c.name}{c.code ? ` (${c.code})` : ''}</option>)}
            </select>
          </Field>
          <Field label={t('f_faculty')}>
            <select className="input" value={d.faculty_id} onChange={(e) => setD((x) => ({ ...x, faculty_id: e.target.value, department_id: '' }))} disabled={!d.university_id}>
              <option value="">{t('selectPlaceholder')}</option>
              {facs.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </Field>
          <Field label={t('f_department')}>
            <select className="input" value={d.department_id} onChange={(e) => set('department_id', e.target.value)} disabled={!d.faculty_id}>
              <option value="">{t('selectPlaceholder')}</option>
              {deps.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
        </div>
      )}

      <Field label={t('f_title')}>
        <input className="input" value={d.title} onChange={(e) => set('title', e.target.value)} maxLength={200} required autoFocus name="title" />
      </Field>

      <div className="grid grid-cols-3 gap-3">
        <Field label={t('f_date')}><input type="date" className="input" value={d.date} onChange={(e) => set('date', e.target.value)} name="date" /></Field>
        <Field label={t('f_start')}><input type="time" className="input" value={d.start} onChange={(e) => set('start', e.target.value)} name="start" /></Field>
        <Field label={t('f_end')}><input type="time" className="input" value={d.end} onChange={(e) => set('end', e.target.value)} name="end" /></Field>
      </div>

      {canRepeat && (
        <div className="rounded-xl border border-slate-200 p-3 dark:border-navy-700">
          <div className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300"><Repeat size={14} /> {t('f_repeat')}</div>
          <select className="input" value={d.repeat.freq} onChange={(e) => setFreq(e.target.value as Freq | 'none')} name="repeat" disabled={scope === 'series' && false}>
            {(scope === 'series' ? ['daily', 'weekly', 'biweekly', 'monthly', 'custom'] : ['none', 'daily', 'weekly', 'biweekly', 'monthly', 'custom']).map((f) => (
              <option key={f} value={f}>{t(`rep_${f}` as Key)}</option>
            ))}
          </select>
          {d.repeat.freq !== 'none' && (
            <div className="mt-3 space-y-3">
              {['weekly', 'biweekly', 'custom'].includes(d.repeat.freq) && (
                <div>
                  <span className="label">{t('repeatDays')}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {days.map((name, i) => {
                      const on = d.repeat.by_weekday.includes(i);
                      return (
                        <button type="button" key={i} aria-pressed={on}
                          onClick={() => setD((x) => ({ ...x, repeat: { ...x.repeat, by_weekday: on ? x.repeat.by_weekday.filter((y) => y !== i) : [...x.repeat.by_weekday, i].sort() } }))}
                          className={clsx('rounded-lg border px-2.5 py-1 text-xs', on ? 'border-navy-900 bg-navy-900 text-white dark:border-gold-500 dark:bg-gold-500 dark:text-navy-950' : 'border-slate-200 dark:border-navy-700')}>
                          {name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 items-end gap-3">
                <Field label={t('repeatUntil')}><input type="date" className="input" value={d.repeat.until} min={d.date} onChange={(e) => setD((x) => ({ ...x, repeat: { ...x.repeat, until: e.target.value } }))} name="until" /></Field>
                <p className="pb-2 text-xs font-medium text-navy-700 dark:text-gold-400">{t('occurrencesPreview', { n: occCount })}</p>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('f_mode')}>
          <select className="input" value={d.mode} onChange={(e) => set('mode', e.target.value as EventDraft['mode'])}>
            <option value="in_person">{t('mode_in_person')}</option>
            <option value="online">{t('mode_online')}</option>
          </select>
        </Field>
        {d.mode === 'online' ? (
          <Field label={t('f_link')}><input className="input" dir="ltr" type="url" placeholder="https://" value={d.meeting_link} onChange={(e) => set('meeting_link', e.target.value)} /></Field>
        ) : (
          <Field label={`${t('f_location')}${isPersonal ? ` (${t('optional')})` : ''}`}><input className="input" value={d.location} onChange={(e) => set('location', e.target.value)} maxLength={300} /></Field>
        )}
        {isLecture && <Field label={t('f_room')}><input className="input" value={d.room} onChange={(e) => set('room', e.target.value)} maxLength={120} /></Field>}
        {isLecture && <Field label={t('f_academicYear')}><input className="input" value={d.academic_year} placeholder="2026/2027" onChange={(e) => set('academic_year', e.target.value)} /></Field>}
        {isLecture && <Field label={t('f_group')}><input className="input" value={d.student_group} onChange={(e) => set('student_group', e.target.value)} /></Field>}
        {isWork && <Field label={t('f_org')}><input className="input" value={d.organization} onChange={(e) => set('organization', e.target.value)} maxLength={200} /></Field>}
        {isWork && <Field label={t('f_participants')}><input className="input" value={d.participants} onChange={(e) => set('participants', e.target.value)} maxLength={1000} /></Field>}
        {isWork && <Field label={t('f_contact')}><input className="input" value={d.contact_info} onChange={(e) => set('contact_info', e.target.value)} maxLength={500} /></Field>}
        <Field label={t('f_priority')}>
          <select className="input" value={d.priority} onChange={(e) => set('priority', e.target.value as EventDraft['priority'])}>
            {(['low', 'normal', 'high', 'urgent'] as const).map((p) => <option key={p} value={p}>{t(`pr_${p}`)}</option>)}
          </select>
        </Field>
        {scope !== 'new' && (
          <Field label={t('f_status')}>
            <select className="input" value={d.status} onChange={(e) => set('status', e.target.value as EventDraft['status'])}>
              {(['scheduled', 'completed', 'postponed', 'cancelled'] as const).map((s) => <option key={s} value={s}>{t(`st_${s}`)}</option>)}
            </select>
          </Field>
        )}
      </div>

      {isWork && <Field label={t('f_description')}><textarea className="input min-h-16" value={d.description} onChange={(e) => set('description', e.target.value)} maxLength={4000} /></Field>}

      {/* reminders */}
      <div>
        <span className="label flex items-center gap-1"><Bell size={13} /> {t('f_reminders')}</span>
        <div className="flex flex-wrap gap-1.5">
          {[...new Set([...REMINDER_PRESETS, ...d.reminder_offsets])].sort((a, b) => b - a).map((m) => {
            const on = d.reminder_offsets.includes(m);
            return (
              <button type="button" key={m} aria-pressed={on} onClick={() => toggleOffset(m)}
                className={clsx('inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs', on ? 'border-gold-500 bg-gold-300/30 text-navy-900 dark:text-gold-300' : 'border-slate-200 text-slate-600 dark:border-navy-700 dark:text-slate-300')}>
                {offsetLabel(m, lang)}{on && !REMINDER_PRESETS.includes(m) && <X size={11} />}
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex max-w-xs gap-2">
          <input className="input" type="number" min={1} max={43200} placeholder={t('f_customReminder')} value={custom} onChange={(e) => setCustom(e.target.value)} aria-label={t('f_customReminder')} />
          <button type="button" className="btn-outline btn-sm" onClick={() => { const n = Math.round(Number(custom)); if (n > 0 && n <= 43200 && !d.reminder_offsets.includes(n)) set('reminder_offsets', [...d.reminder_offsets, n]); setCustom(''); }}>
            <Plus size={14} /> {t('add')}
          </button>
        </div>
      </div>

      <Field label={isPersonal ? t('f_privateNotes') : t('f_notes')}>
        <textarea className="input min-h-16" value={d.notes} onChange={(e) => set('notes', e.target.value)} maxLength={4000} />
      </Field>

      {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300" role="alert">{err}</p>}

      {conflict && (
        <ConflictPanel result={conflict} busy={busy} onSaveAnyway={() => save(true)}
          onUseSlot={d.repeat.freq === 'none' || !canRepeat ? (s) => { setD((x) => ({ ...x, date: dateStr(s.start, tz), start: timeStr(s.start, tz), end: timeStr(s.end, tz) })); setConflict(null); } : undefined} />
      )}

      <div className="sticky bottom-0 -mx-5 -mb-4 flex justify-end gap-2 border-t border-slate-100 bg-white px-5 py-3 dark:border-navy-700 dark:bg-navy-900">
        <button type="button" className="btn-ghost" onClick={onCancel}>{t('cancel')}</button>
        <button type="submit" className="btn-primary" disabled={busy} data-testid="save-event">{busy ? t('saving') : t('save')}</button>
      </div>
    </form>
  );
}

function addMonths(day: string, n: number) {
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + n, Math.min(d, 28)));
  return dt.toISOString().slice(0, 10);
}
