import { fromLocal, minutesOf, hhmm, dateStr, timeStr } from './time';

export interface Slot { start: Date; end: Date }
export interface CalItem {
  id: string; start_at: string; end_at: string; status: string; mode?: string;
  university_id?: string | null; location?: string | null; title?: string;
}
export interface Candidate {
  id?: string; start: Date; end: Date; mode?: string; university_id?: string | null; location?: string | null;
}
export interface Conflict<T extends CalItem = CalItem> { event: T; kind: 'overlap' | 'travel'; gapMin?: number }

/** Where an event physically happens; null for online / unknown places. */
export function placeKey(e: { mode?: string; university_id?: string | null; location?: string | null }): string | null {
  if (e.mode === 'online') return null;
  if (e.university_id) return `u:${e.university_id}`;
  const l = (e.location ?? '').trim().toLowerCase();
  return l ? `l:${l}` : null;
}

const ACTIVE = (s: string) => s !== 'cancelled';

/**
 * Overlaps, plus "travel" conflicts: two in-person events at different places
 * with less than `bufferMin` minutes between them.
 */
export function findConflicts<T extends CalItem>(c: Candidate, events: T[], bufferMin: number): Conflict<T>[] {
  const out: Conflict<T>[] = [];
  const cs = c.start.getTime(), ce = c.end.getTime();
  const cp = placeKey(c);
  for (const e of events) {
    if (e.id === c.id || !ACTIVE(e.status)) continue;
    const es = new Date(e.start_at).getTime(), ee = new Date(e.end_at).getTime();
    if (cs < ee && es < ce) { out.push({ event: e, kind: 'overlap' }); continue; }
    const ep = placeKey(e);
    if (bufferMin > 0 && cp && ep && cp !== ep) {
      const gap = es >= ce ? (es - ce) / 60000 : (cs - ee) / 60000;
      if (gap < bufferMin) out.push({ event: e, kind: 'travel', gapMin: Math.round(gap) });
    }
  }
  return out;
}

/** Free wall-clock windows in a working day, ignoring cancelled events. */
export function freeSlots(events: CalItem[], day: string, dayStart: string, dayEnd: string, tz: string, minMinutes = 30): Slot[] {
  const ws = fromLocal(day, dayStart, tz).getTime();
  const we = fromLocal(day, dayEnd, tz).getTime();
  const busy = events.filter((e) => ACTIVE(e.status))
    .map((e) => [Math.max(ws, new Date(e.start_at).getTime()), Math.min(we, new Date(e.end_at).getTime())] as [number, number])
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0]);
  const out: Slot[] = [];
  let cur = ws;
  for (const [s, e] of busy) {
    if (s - cur >= minMinutes * 60000) out.push({ start: new Date(cur), end: new Date(s) });
    cur = Math.max(cur, e);
  }
  if (we - cur >= minMinutes * 60000) out.push({ start: new Date(cur), end: new Date(we) });
  return out;
}

/**
 * Suggest up to `max` alternative start times of the same length on the candidate's day
 * (then the following days), respecting travel buffers. Starts on 15-minute marks.
 */
export function suggestSlots(c: Candidate, events: CalItem[], bufferMin: number, dayStart: string, dayEnd: string, tz: string, max = 3): Slot[] {
  const dur = c.end.getTime() - c.start.getTime();
  const out: Slot[] = [];
  const day0 = dateStr(c.start, tz);
  const prefer = minutesOf(timeStr(c.start, tz));
  for (let k = 0; k < 7 && out.length < max; k++) {
    const day = addDaysStr(day0, k);
    const startMin = minutesOf(dayStart), endMin = minutesOf(dayEnd);
    // ordering: on the same day try times nearest to the requested one
    const marks: number[] = [];
    for (let m = startMin; m + dur / 60000 <= endMin; m += 15) marks.push(m);
    if (k === 0) marks.sort((a, b) => Math.abs(a - prefer) - Math.abs(b - prefer));
    for (const m of marks) {
      const s = fromLocal(day, hhmm(m), tz);
      if (s.getTime() < Date.now()) continue;
      const cand = { ...c, start: s, end: new Date(s.getTime() + dur) };
      if (findConflicts(cand, events, bufferMin).length === 0 && !out.some((o) => Math.abs(o.start.getTime() - s.getTime()) < dur)) {
        out.push({ start: cand.start, end: cand.end });
        if (out.length >= max || k > 0) break;
      }
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}

function addDaysStr(day: string, n: number) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** ids of events that collide with at least one other event (for highlighting) */
export function conflictingIds(events: CalItem[], bufferMin: number): Set<string> {
  const ids = new Set<string>();
  const act = events.filter((e) => ACTIVE(e.status)).sort((a, b) => a.start_at.localeCompare(b.start_at));
  for (let i = 0; i < act.length; i++) {
    for (let j = i + 1; j < act.length; j++) {
      const a = act[i], b = act[j];
      const gapMs = new Date(b.start_at).getTime() - new Date(a.end_at).getTime();
      if (gapMs > Math.max(bufferMin, 0) * 60000) {
        // b starts well after a ends; later b's start even later, but a long event could still overlap them
        if (new Date(b.start_at).getTime() > new Date(a.end_at).getTime() + 24 * 3600000) break;
        continue;
      }
      if (findConflicts({ id: a.id, start: new Date(a.start_at), end: new Date(a.end_at), mode: a.mode, university_id: a.university_id, location: a.location }, [b], bufferMin).length) {
        ids.add(a.id); ids.add(b.id);
      }
    }
  }
  return ids;
}
