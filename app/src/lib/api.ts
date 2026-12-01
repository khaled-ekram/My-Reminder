import { z } from 'zod';
import { supabase } from './supabase';
import type { Category, EventRow, Freq, Mode, Priority, Series, Status } from './types';
import { fromLocal, dateStr, timeStr, todayStr } from './time';
import { generateOccurrences, MAX_OCCURRENCES, type Rule } from './recurrence';

export interface EventDraft {
  id?: string;
  category: Category;
  title: string;
  date: string; start: string; end: string;
  location: string; room: string;
  university_id: string; faculty_id: string; department_id: string; course_id: string;
  academic_year: string; student_group: string;
  mode: Mode; meeting_link: string;
  notes: string; description: string;
  priority: Priority; status: Status;
  organization: string; participants: string; contact_info: string;
  reminder_offsets: number[];
  series_id: string | null;
  repeat: { freq: Freq | 'none'; by_weekday: number[]; until: string };
}

const opt = (max: number) => z.string().max(max);
export const draftSchema = z.object({
  title: z.string().trim().min(1, 'errTitle').max(200),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'errDate'),
  start: z.string().regex(/^\d{2}:\d{2}/),
  end: z.string().regex(/^\d{2}:\d{2}/),
  location: opt(300), room: opt(120), academic_year: opt(50), student_group: opt(120),
  meeting_link: z.string().max(500).refine((v) => !v || /^https?:\/\/\S+$/i.test(v), 'errLink'),
  notes: opt(4000), description: opt(4000), organization: opt(200), participants: opt(1000), contact_info: opt(500),
  reminder_offsets: z.array(z.number().int().min(0).max(43200)).max(10),
}).refine((d) => d.end > d.start, { message: 'errTime', path: ['end'] });

export function validateDraft(d: EventDraft): string | null {
  const r = draftSchema.safeParse(d);
  if (!r.success) return r.error.issues[0].message;
  if (d.repeat.freq !== 'none') {
    if (!d.repeat.until || d.repeat.until < d.date) return 'errUntil';
    if ((d.repeat.freq === 'custom' || d.repeat.freq === 'biweekly') && d.repeat.by_weekday.length === 0) return 'errDays';
  }
  return null;
}

export function emptyDraft(category: Category, date: string, defaults: number[]): EventDraft {
  return {
    category, title: '', date, start: '10:00', end: category === 'lecture' ? '12:00' : '11:00', location: '', room: '',
    university_id: '', faculty_id: '', department_id: '', course_id: '', academic_year: '', student_group: '',
    mode: 'in_person', meeting_link: '', notes: '', description: '', priority: 'normal', status: 'scheduled',
    organization: '', participants: '', contact_info: '', reminder_offsets: [...defaults], series_id: null,
    repeat: { freq: 'none', by_weekday: [], until: '' },
  };
}

export function rowToDraft(e: EventRow, tz: string, series?: Series | null): EventDraft {
  return {
    id: e.id, category: e.category, title: e.title, date: dateStr(e.start_at, tz), start: timeStr(e.start_at, tz), end: timeStr(e.end_at, tz),
    location: e.location ?? '', room: e.room ?? '', university_id: e.university_id ?? '', faculty_id: e.faculty_id ?? '',
    department_id: e.department_id ?? '', course_id: e.course_id ?? '', academic_year: e.academic_year ?? '', student_group: e.student_group ?? '',
    mode: e.mode, meeting_link: e.meeting_link ?? '', notes: e.notes ?? '', description: e.description ?? '', priority: e.priority,
    status: e.status, organization: e.organization ?? '', participants: e.participants ?? '', contact_info: e.contact_info ?? '',
    reminder_offsets: e.reminder_offsets ?? [], series_id: e.series_id,
    repeat: series ? { freq: series.freq, by_weekday: series.by_weekday, until: series.end_date } : { freq: 'none', by_weekday: [], until: '' },
  };
}

const nul = (s: string) => (s && s.trim() ? s.trim() : null);

/** Shared (non-time) columns of an event */
function sharedFields(d: EventDraft) {
  return {
    category: d.category, title: d.title.trim(), location: nul(d.location), room: nul(d.room),
    university_id: nul(d.university_id), faculty_id: nul(d.faculty_id), department_id: nul(d.department_id), course_id: nul(d.course_id),
    academic_year: nul(d.academic_year), student_group: nul(d.student_group), mode: d.mode,
    meeting_link: d.mode === 'online' ? nul(d.meeting_link) : nul(d.meeting_link),
    notes: nul(d.notes), description: nul(d.description), priority: d.priority,
    organization: nul(d.organization), participants: nul(d.participants), contact_info: nul(d.contact_info),
    reminder_offsets: [...new Set(d.reminder_offsets)].sort((a, b) => b - a),
  };
}

export function draftTimes(d: EventDraft, tz: string) {
  return { start: fromLocal(d.date, d.start, tz), end: fromLocal(d.date, d.end, tz) };
}

function ruleFromDraft(d: EventDraft, tz: string, startDate = d.date): Rule {
  return {
    freq: d.repeat.freq as Freq, by_weekday: d.repeat.by_weekday, start_date: startDate, end_date: d.repeat.until,
    start_time: d.start, end_time: d.end, timezone: tz,
  };
}

/** Occurrences a draft would create (for the preview + conflict checks). */
export function previewOccurrences(d: EventDraft, tz: string) {
  if (d.repeat.freq === 'none' || !d.repeat.until || d.end <= d.start) return [];
  return generateOccurrences(ruleFromDraft(d, tz));
}

async function insertChunks(rows: Record<string, unknown>[]) {
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await supabase.from('events').insert(rows.slice(i, i + 200));
    if (error) throw error;
  }
}

export async function createEvent(d: EventDraft, tz: string): Promise<void> {
  const shared = sharedFields(d);
  if (d.repeat.freq === 'none') {
    const { start, end } = draftTimes(d, tz);
    const { error } = await supabase.from('events').insert({ ...shared, status: d.status, start_at: start.toISOString(), end_at: end.toISOString() });
    if (error) throw error;
    return;
  }
  const rule = ruleFromDraft(d, tz);
  const occ = generateOccurrences(rule);
  if (occ.length === 0) throw new Error('No dates match this repeat rule');
  if (occ.length >= MAX_OCCURRENCES) throw new Error('errMax');
  const { data: s, error } = await supabase.from('recurring_events').insert({
    freq: rule.freq, by_weekday: rule.by_weekday, start_date: rule.start_date, end_date: rule.end_date,
    start_time: rule.start_time, end_time: rule.end_time, timezone: tz, template: shared,
  }).select('id').single();
  if (error) throw error;
  try {
    await insertChunks(occ.map((o) => ({ ...shared, status: 'scheduled', start_at: o.start.toISOString(), end_at: o.end.toISOString(), series_id: s.id })));
  } catch (e) {
    await supabase.from('recurring_events').delete().eq('id', s.id); // roll back the series
    throw e;
  }
}

/** Edit a single event (or one occurrence of a series, which becomes an exception). */
export async function updateOne(d: EventDraft, tz: string): Promise<void> {
  const { start, end } = draftTimes(d, tz);
  const { error } = await supabase.from('events').update({
    ...sharedFields(d), status: d.status, start_at: start.toISOString(), end_at: end.toISOString(), is_exception: Boolean(d.series_id),
  }).eq('id', d.id!);
  if (error) throw error;
}

/**
 * Edit the whole series from today on: updates the rule/template, replaces upcoming
 * non-customised occurrences, keeps past ones and individually edited ones.
 */
export async function updateSeries(d: EventDraft, tz: string): Promise<void> {
  if (!d.series_id) return updateOne(d, tz);
  const { data: series, error: e1 } = await supabase.from('recurring_events').select('*').eq('id', d.series_id).single();
  if (e1) throw e1;
  const shared = sharedFields(d);
  const freq = d.repeat.freq === 'none' ? series.freq : d.repeat.freq;
  const until = d.repeat.until || series.end_date;
  const by = d.repeat.freq === 'none' ? series.by_weekday : d.repeat.by_weekday;
  const today = todayStr(tz);
  const startDate = series.start_date > today ? series.start_date : today;
  const rule: Rule = { freq, by_weekday: by, start_date: series.start_date, end_date: until, start_time: d.start, end_time: d.end, timezone: tz };
  const now = new Date();
  const occ = generateOccurrences(rule).filter((o) => o.date >= startDate && o.start > now);
  const { error: e2 } = await supabase.from('recurring_events').update({
    freq, by_weekday: by, end_date: until, start_time: d.start, end_time: d.end, timezone: tz, template: shared,
  }).eq('id', d.series_id);
  if (e2) throw e2;
  const { data: exc } = await supabase.from('events').select('start_at').eq('series_id', d.series_id).eq('is_exception', true);
  const excDays = new Set((exc ?? []).map((x) => dateStr(x.start_at, tz)));
  const { error: e3 } = await supabase.from('events').delete()
    .eq('series_id', d.series_id).eq('is_exception', false).gte('start_at', now.toISOString()).in('status', ['scheduled', 'postponed', 'cancelled']);
  if (e3) throw e3;
  await insertChunks(occ.filter((o) => !excDays.has(o.date)).map((o) => ({
    ...shared, status: 'scheduled', start_at: o.start.toISOString(), end_at: o.end.toISOString(), series_id: d.series_id,
  })));
}

export async function setStatus(id: string, status: Status) {
  const { error } = await supabase.from('events').update({ status }).eq('id', id);
  if (error) throw error;
}

export async function cancelFuture(e: EventRow) {
  const { error } = await supabase.from('events').update({ status: 'cancelled' })
    .eq('series_id', e.series_id!).gte('start_at', e.start_at).neq('status', 'completed');
  if (error) throw error;
}

export async function deleteEvent(id: string) {
  const { error } = await supabase.from('events').delete().eq('id', id);
  if (error) throw error;
}

export async function deleteSeries(seriesId: string) {
  const { error } = await supabase.from('recurring_events').delete().eq('id', seriesId);
  if (error) throw error;
}

export async function duplicateEvent(e: EventRow, suffix: string) {
  const { id: _id, user_id: _u, created_at: _c, updated_at: _up, series_id: _s, is_exception: _x, is_sample: _sm, ...rest } = e;
  const { error } = await supabase.from('events').insert({ ...rest, title: (e.title + suffix).slice(0, 200), status: 'scheduled' });
  if (error) throw error;
}

export async function reschedule(e: EventRow, start: Date, end: Date, postponed: boolean) {
  const { error } = await supabase.from('events').update({
    start_at: start.toISOString(), end_at: end.toISOString(),
    status: postponed ? 'postponed' : e.status === 'cancelled' ? 'scheduled' : e.status,
    is_exception: Boolean(e.series_id),
  }).eq('id', e.id);
  if (error) throw error;
}

export async function fetchEvents(from: Date, to: Date): Promise<EventRow[]> {
  const out: EventRow[] = [];
  // page through in case of large ranges
  for (let page = 0; page < 20; page++) {
    const { data, error } = await supabase.from('events').select('*')
      .lt('start_at', to.toISOString()).gt('end_at', from.toISOString())
      .order('start_at').range(page * 1000, page * 1000 + 999);
    if (error) throw error;
    out.push(...(data as EventRow[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function fetchSeries(id: string): Promise<Series | null> {
  const { data } = await supabase.from('recurring_events').select('*').eq('id', id).maybeSingle();
  return data as Series | null;
}
