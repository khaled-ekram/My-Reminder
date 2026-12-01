import type React from 'react';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { GraduationCap, Briefcase, Heart, Users, ListTodo } from 'lucide-react';
import { useApp } from './AppContext';
import { Modal, Field } from '../components/ui';
import { EventForm } from '../components/EventForm';
import { EventDetails } from '../components/EventDetails';
import { TaskForm } from '../components/TaskForm';
import { ConflictPanel } from '../components/ConflictPanel';
import type { Category, EventRow, Task } from '../lib/types';
import { emptyDraft, fetchSeries, reschedule, rowToDraft, type EventDraft } from '../lib/api';
import { dateStr, timeStr, fromLocal, todayStr, hhmm, minutesOf } from '../lib/time';
import { supabase, errMsg } from '../lib/supabase';
import { checkConflicts, type CheckResult } from '../lib/conflictCheck';

interface Choice { value: string; label: string }
interface Dialog { message: string; options: Choice[]; danger?: boolean; resolve: (v: string | null) => void }

interface EditorCtx {
  openChooser: () => void;
  newEvent: (category?: Category, at?: { date?: string; start?: string; end?: string }) => void;
  editEvent: (e: EventRow) => Promise<void>;
  editSeries: (e: EventRow) => Promise<void>;
  openDetails: (e: EventRow | string) => Promise<void>;
  rescheduleEvent: (e: EventRow) => void;
  newTask: (date?: string) => void;
  editTask: (task: Task) => void;
  confirm: (message: string, danger?: boolean) => Promise<boolean>;
  choose: (message: string, options: Choice[], danger?: boolean) => Promise<string | null>;
}

const Ctx = createContext<EditorCtx | null>(null);
export const useEditor = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useEditor outside provider');
  return c;
};

export function EditorProvider({ children }: { children: ReactNode }) {
  const app = useApp();
  const { t, tz, prefs } = app;
  const [chooser, setChooser] = useState(false);
  const [form, setForm] = useState<{ draft: EventDraft; scope: 'new' | 'one' | 'series'; key: number } | null>(null);
  const [details, setDetails] = useState<EventRow | null>(null);
  const [resched, setResched] = useState<EventRow | null>(null);
  const [task, setTask] = useState<{ task?: Task; date?: string } | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);

  const choose = useCallback((message: string, options: Choice[], danger?: boolean) =>
    new Promise<string | null>((resolve) => setDialog({ message, options, danger, resolve })), []);
  const confirm = useCallback(async (message: string, danger?: boolean) =>
    (await choose(message, [{ value: 'yes', label: t('confirm') }], danger)) === 'yes', [choose, t]);

  const newEvent = useCallback((category: Category = 'meeting', at?: { date?: string; start?: string; end?: string }) => {
    setChooser(false);
    const d = emptyDraft(category, at?.date ?? todayStr(tz), prefs?.default_offsets ?? [60]);
    if (at?.start) { d.start = at.start; d.end = at.end ?? hhmm(minutesOf(at.start) + (category === 'lecture' ? 120 : 60)); }
    if (category === 'lecture') d.mode = 'in_person';
    setForm({ draft: d, scope: 'new', key: Date.now() });
  }, [tz, prefs]);

  const editEvent = useCallback(async (e: EventRow) => {
    let scope: 'one' | 'series' = 'one';
    if (e.series_id) {
      const c = await choose(t('seriesScope'), [{ value: 'one', label: t('scopeOne') }, { value: 'series', label: t('scopeSeries') }]);
      if (!c) return;
      scope = c as 'one' | 'series';
    }
    const series = scope === 'series' && e.series_id ? await fetchSeries(e.series_id) : null;
    setDetails(null);
    setForm({ draft: rowToDraft(e, tz, series), scope, key: Date.now() });
  }, [choose, t, tz]);

  const editSeries = useCallback(async (e: EventRow) => {
    const series = e.series_id ? await fetchSeries(e.series_id) : null;
    setDetails(null);
    setForm({ draft: rowToDraft(e, tz, series), scope: series ? 'series' : 'one', key: Date.now() });
  }, [tz]);

  const openDetails = useCallback(async (e: EventRow | string) => {
    if (typeof e === 'string') {
      const { data } = await supabase.from('events').select('*').eq('id', e).maybeSingle();
      if (data) setDetails(data as EventRow);
    } else setDetails(e);
  }, []);

  const value: EditorCtx = {
    openChooser: () => setChooser(true),
    newEvent, editEvent, editSeries, openDetails, confirm, choose,
    rescheduleEvent: (e) => { setDetails(null); setResched(e); },
    newTask: (date) => { setChooser(false); setTask({ date }); },
    editTask: (tk) => setTask({ task: tk }),
  };

  const types: { key: string; label: string; icon: ReactNode; color: string; go: () => void }[] = [
    { key: 'lecture', label: t('newLecture'), icon: <GraduationCap />, color: 'var(--color-cat-lecture)', go: () => newEvent('lecture') },
    { key: 'work', label: t('newWork'), icon: <Briefcase />, color: 'var(--color-cat-academic)', go: () => newEvent('academic') },
    { key: 'personal', label: t('newPersonal'), icon: <Heart />, color: 'var(--color-cat-personal)', go: () => newEvent('personal') },
    { key: 'meeting', label: t('newMeeting'), icon: <Users />, color: 'var(--color-cat-meeting)', go: () => newEvent('meeting') },
    { key: 'task', label: t('newTask'), icon: <ListTodo />, color: '#64748b', go: () => value.newTask() },
  ];

  return (
    <Ctx.Provider value={value}>
      {children}

      <Modal open={chooser} onClose={() => setChooser(false)} title={t('chooseType')}>
        <div className="stagger grid grid-cols-2 gap-3 sm:grid-cols-3">
          {types.map((x, i) => (
            <button key={x.key} onClick={x.go} data-testid={`add-${x.key}`} style={{ '--i': i } as React.CSSProperties}
              className="lift flex flex-col items-center gap-2 rounded-2xl border border-slate-200 p-4 text-sm font-medium transition hover:border-gold-500 hover:bg-gold-300/10 dark:border-navy-700">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl text-white" style={{ background: x.color }}>{x.icon}</span>
              {x.label}
            </button>
          ))}
        </div>
      </Modal>

      <Modal open={!!form} wide onClose={() => setForm(null)} title={form?.scope === 'new' ? t('newEvent') : form?.scope === 'series' ? t('editSeries') : t('editEvent')}>
        {form && <EventForm key={form.key} initial={form.draft} scope={form.scope} onDone={() => setForm(null)} onCancel={() => setForm(null)} />}
      </Modal>

      <Modal open={!!details} onClose={() => setDetails(null)} title={details ? t(`cat_${details.category}` as never) : ''}>
        {details && <EventDetails event={details} onClose={() => setDetails(null)} />}
      </Modal>

      <Modal open={!!resched} onClose={() => setResched(null)} title={t('rescheduleTitle')}>
        {resched && <RescheduleForm event={resched} onDone={() => setResched(null)} />}
      </Modal>

      <Modal open={!!task} onClose={() => setTask(null)} title={task?.task ? t('editTask') : t('addTask')}>
        {task && <TaskForm task={task.task} defaultDate={task.date} onDone={() => setTask(null)} onCancel={() => setTask(null)} />}
      </Modal>

      <Modal open={!!dialog} onClose={() => { dialog?.resolve(null); setDialog(null); }} title={t('confirm')}>
        {dialog && (
          <div data-testid="confirm-dialog">
            <p className="mb-4 text-sm">{dialog.message}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button className="btn-ghost" onClick={() => { dialog.resolve(null); setDialog(null); }}>{t('cancel')}</button>
              {dialog.options.map((o) => (
                <button key={o.value} className={dialog.danger ? 'btn-danger' : 'btn-primary'} data-testid={`choice-${o.value}`}
                  onClick={() => { dialog.resolve(o.value); setDialog(null); }}>{o.label}</button>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </Ctx.Provider>
  );
}

function RescheduleForm({ event, onDone }: { event: EventRow; onDone: () => void }) {
  const app = useApp();
  const { t, tz, profile } = app;
  const [date, setDate] = useState(dateStr(event.start_at, tz));
  const [start, setStart] = useState(timeStr(event.start_at, tz));
  const [end, setEnd] = useState(timeStr(event.end_at, tz));
  const [postponed, setPostponed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [conflict, setConflict] = useState<CheckResult | null>(null);

  async function save(force = false) {
    if (end <= start) { setErr(t('errTime')); return; }
    setBusy(true); setErr(null);
    try {
      const s = fromLocal(date, start, tz), e = fromLocal(date, end, tz);
      if (!force) {
        const res = await checkConflicts([{ start: s, end: e }], { id: event.id, mode: event.mode, university_id: event.university_id, location: event.location }, {
          bufferMin: profile?.travel_buffer_min ?? 0, tz, dayStart: profile?.day_start ?? '08:00', dayEnd: profile?.day_end ?? '20:00',
        });
        if (res.conflicts.length) { setConflict(res); setBusy(false); return; }
      }
      await reschedule(event, s, e, postponed);
      app.toast(t('updated')); app.bump(); onDone();
    } catch (x) { setErr(errMsg(x, t('errorGeneric'))); }
    setBusy(false);
  }

  return (
    <div className="space-y-3">
      <p className="text-sm font-medium">{event.title}</p>
      <div className="grid grid-cols-3 gap-3">
        <Field label={t('f_date')}><input type="date" className="input" value={date} onChange={(e) => { setDate(e.target.value); setConflict(null); }} /></Field>
        <Field label={t('f_start')}><input type="time" className="input" value={start} onChange={(e) => { setStart(e.target.value); setConflict(null); }} /></Field>
        <Field label={t('f_end')}><input type="time" className="input" value={end} onChange={(e) => { setEnd(e.target.value); setConflict(null); }} /></Field>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={postponed} onChange={(e) => setPostponed(e.target.checked)} /> {t('markPostponed')}</label>
      {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
      {conflict && <ConflictPanel result={conflict} busy={busy} onSaveAnyway={() => save(true)} onUseSlot={(s) => { setDate(dateStr(s.start, tz)); setStart(timeStr(s.start, tz)); setEnd(timeStr(s.end, tz)); setConflict(null); }} />}
      <div className="flex justify-end gap-2 pt-2">
        <button className="btn-ghost" onClick={onDone}>{t('cancel')}</button>
        <button className="btn-primary" onClick={() => save(false)} disabled={busy}>{busy ? t('saving') : t('save')}</button>
      </div>
    </div>
  );
}
