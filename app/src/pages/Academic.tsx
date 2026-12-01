import { useState, type FormEvent } from 'react';
import { Plus, Repeat, Pencil, XCircle, Trash2, BookOpen } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useEditor } from '../context/EditorContext';
import { useAsync } from '../lib/useAsync';
import { supabase, errMsg } from '../lib/supabase';
import { EventList } from '../components/EventList';
import { PageHeader, Tabs, Spinner, ErrorState, EmptyState, Modal, Field, SampleBadge } from '../components/ui';
import { describeRule } from '../lib/recurrence';
import { fmtDate, fmtTime, fromLocal } from '../lib/time';
import { cancelFuture, deleteSeries } from '../lib/api';
import type { Course, EventRow, Series } from '../lib/types';

export function AcademicPage() {
  const { t } = useApp();
  const ed = useEditor();
  const [tab, setTab] = useState<'lectures' | 'series' | 'courses'>('lectures');
  const add = <button className="btn-primary" onClick={() => ed.newEvent('lecture')} data-testid="add-lecture"><Plus size={16} />{t('addLecture')}</button>;
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title={t('nav_academic')} actions={add} />
      <Tabs value={tab} onChange={setTab} items={[{ value: 'lectures', label: t('lectures') }, { value: 'series', label: t('series') }, { value: 'courses', label: t('courses') }]} />
      {tab === 'lectures' && <EventList categories={['lecture']} showUniversity emptyAction={add} />}
      {tab === 'series' && <SeriesList />}
      {tab === 'courses' && <Courses />}
    </div>
  );
}

function SeriesList() {
  const app = useApp();
  const { t, lang, fmt, tz, uniName, version } = app;
  const ed = useEditor();
  const { data, loading, error, reload } = useAsync(async () => {
    const { data: series, error } = await supabase.from('recurring_events').select('*').order('created_at', { ascending: false });
    if (error) throw error;
    const { data: next } = await supabase.from('events').select('*').not('series_id', 'is', null).gte('start_at', new Date().toISOString()).neq('status', 'cancelled').order('start_at');
    const nextBy = new Map<string, EventRow[]>();
    for (const e of (next ?? []) as EventRow[]) nextBy.set(e.series_id!, [...(nextBy.get(e.series_id!) ?? []), e]);
    return (series as Series[]).map((s) => ({ s, upcoming: nextBy.get(s.id) ?? [] }));
  }, [version]);

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorState onRetry={reload} />;
  if (!data?.length) return <EmptyState text={t('noLectures')} />;

  return (
    <div className="grid gap-3 md:grid-cols-2">
      {data.map(({ s, upcoming }) => {
        const tpl = s.template as Partial<EventRow>;
        const next = upcoming[0];
        return (
          <div key={s.id} className="card p-4" data-testid="series-card">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-cat-lecture/10 text-cat-lecture"><Repeat size={18} /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 font-medium text-navy-900 dark:text-white">{tpl.title}{s.is_sample && <SampleBadge />}</div>
                <div className="text-sm muted">{uniName(tpl.university_id)}{tpl.room ? ` · ${tpl.room}` : ''}</div>
                <div className="mt-1 text-sm">
                  {describeRule(s, lang)} · <span>{fmtTime(fromLocal(s.start_date, s.start_time.slice(0, 5), tz), fmt)} – {fmtTime(fromLocal(s.start_date, s.end_time.slice(0, 5), tz), fmt)}</span>
                </div>
                <div className="text-xs muted">{fmtDate(fromLocal(s.start_date, '12:00', tz), fmt)} → {fmtDate(fromLocal(s.end_date, '12:00', tz), fmt)} · {upcoming.length} {t('occurrences')} ({t('upcomingOnly')})</div>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {next && <button className="btn-outline btn-sm" onClick={() => ed.editSeries(next)}><Pencil size={13} />{t('editSeries')}</button>}
              {next && <button className="btn-outline btn-sm" onClick={async () => {
                if (!(await ed.confirm(`${t('cancelFuture')}?`, true))) return;
                try { await cancelFuture(next); app.toast(t('updated')); app.bump(); } catch (x) { app.toast(errMsg(x, t('errorGeneric')), 'error'); }
              }}><XCircle size={13} />{t('cancelFuture')}</button>}
              <button className="btn-outline btn-sm !text-red-600" onClick={async () => {
                if (!(await ed.confirm(`${t('deleteSeries')}? ${t('confirmDelete')}`, true))) return;
                try { await deleteSeries(s.id); app.toast(t('deleted')); app.bump(); } catch (x) { app.toast(errMsg(x, t('errorGeneric')), 'error'); }
              }}><Trash2 size={13} />{t('deleteSeries')}</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Courses() {
  const app = useApp();
  const { t, courses, universities, faculties, departments, uniName } = app;
  const ed = useEditor();
  const [edit, setEdit] = useState<Partial<Course> | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!edit?.name?.trim() || !edit.university_id) { setErr(t('required')); return; }
    setBusy(true); setErr(null);
    const row = {
      name: edit.name.trim().slice(0, 200), university_id: edit.university_id, faculty_id: edit.faculty_id || null, department_id: edit.department_id || null,
      code: edit.code?.trim() || null, academic_year: edit.academic_year?.trim() || null, student_group: edit.student_group?.trim() || null,
    };
    const { error } = edit.id ? await supabase.from('courses').update(row).eq('id', edit.id) : await supabase.from('courses').insert(row);
    setBusy(false);
    if (error) { setErr(errMsg(error, t('errorGeneric'))); return; }
    app.toast(t('saved')); await app.reloadAcademic(); setEdit(null);
  }

  return (
    <div>
      <button className="btn-outline mb-4" onClick={() => setEdit({ university_id: universities[0]?.id })} disabled={!universities.length}><Plus size={15} />{t('addCourse')}</button>
      {!universities.length && <p className="mb-3 text-sm muted">{t('noUniversities')}</p>}
      {courses.length === 0 ? <EmptyState /> : (
        <div className="card divide-y divide-slate-100 dark:divide-navy-800">
          {courses.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center gap-3 p-3">
              <BookOpen size={17} className="text-cat-lecture" />
              <div className="min-w-0 flex-1">
                <div className="font-medium">{c.name} {c.code && <span className="text-xs muted" dir="ltr">({c.code})</span>} {c.is_sample && <SampleBadge />}</div>
                <div className="text-xs muted">{[uniName(c.university_id), faculties.find((f) => f.id === c.faculty_id)?.name, c.academic_year, c.student_group].filter(Boolean).join(' · ')}</div>
              </div>
              <button className="btn-ghost btn-sm" onClick={() => setEdit(c)}><Pencil size={14} />{t('edit')}</button>
              <button className="btn-ghost btn-sm !text-red-600" onClick={async () => {
                if (!(await ed.confirm(t('confirmDelete'), true))) return;
                const { error } = await supabase.from('courses').delete().eq('id', c.id);
                if (error) app.toast(errMsg(error, t('errorGeneric')), 'error'); else { app.toast(t('deleted')); app.reloadAcademic(); }
              }}><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? t('edit') : t('addCourse')}>
        {edit && (
          <form onSubmit={save} className="space-y-3">
            <Field label={t('courseName')}><input className="input" value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} maxLength={200} autoFocus /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('f_university')}>
                <select className="input" value={edit.university_id ?? ''} onChange={(e) => setEdit({ ...edit, university_id: e.target.value, faculty_id: null, department_id: null })}>
                  {universities.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </Field>
              <Field label={t('courseCode')}><input className="input" dir="ltr" value={edit.code ?? ''} onChange={(e) => setEdit({ ...edit, code: e.target.value })} maxLength={50} /></Field>
              <Field label={t('f_faculty')}>
                <select className="input" value={edit.faculty_id ?? ''} onChange={(e) => setEdit({ ...edit, faculty_id: e.target.value || null, department_id: null })}>
                  <option value="">{t('selectPlaceholder')}</option>
                  {faculties.filter((f) => f.university_id === edit.university_id).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              </Field>
              <Field label={t('f_department')}>
                <select className="input" value={edit.department_id ?? ''} onChange={(e) => setEdit({ ...edit, department_id: e.target.value || null })}>
                  <option value="">{t('selectPlaceholder')}</option>
                  {departments.filter((d) => d.faculty_id === edit.faculty_id).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </Field>
              <Field label={t('f_academicYear')}><input className="input" value={edit.academic_year ?? ''} onChange={(e) => setEdit({ ...edit, academic_year: e.target.value })} placeholder="2026/2027" /></Field>
              <Field label={t('f_group')}><input className="input" value={edit.student_group ?? ''} onChange={(e) => setEdit({ ...edit, student_group: e.target.value })} /></Field>
            </div>
            {err && <p className="text-sm text-red-600">{err}</p>}
            <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={() => setEdit(null)}>{t('cancel')}</button><button className="btn-primary" disabled={busy}>{t('save')}</button></div>
          </form>
        )}
      </Modal>
    </div>
  );
}
