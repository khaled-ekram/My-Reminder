import { fetchEvents } from './api';
import { findConflicts, suggestSlots, type Candidate, type Conflict, type Slot } from './conflicts';
import type { EventRow } from './types';

export interface CheckResult { conflicts: (Conflict<EventRow> & { when: Date })[]; suggestions: Slot[] }

/** Check one or many candidate time windows against saved events. */
export async function checkConflicts(
  cands: { start: Date; end: Date }[],
  base: Omit<Candidate, 'start' | 'end'>,
  opts: { bufferMin: number; tz: string; dayStart: string; dayEnd: string; excludeSeries?: string | null },
): Promise<CheckResult> {
  if (!cands.length) return { conflicts: [], suggestions: [] };
  const pad = Math.max(opts.bufferMin, 0) * 60000 + 3600000;
  const from = new Date(Math.min(...cands.map((c) => c.start.getTime())) - pad);
  const to = new Date(Math.max(...cands.map((c) => c.end.getTime())) + pad + 7 * 86400000);
  const events = (await fetchEvents(from, to)).filter((e) => !(opts.excludeSeries && e.series_id === opts.excludeSeries));
  const conflicts: CheckResult['conflicts'] = [];
  for (const c of cands) {
    for (const x of findConflicts({ ...base, ...c }, events, opts.bufferMin)) conflicts.push({ ...x, when: c.start });
    if (conflicts.length >= 8) break;
  }
  const suggestions = conflicts.length && cands.length === 1
    ? suggestSlots({ ...base, ...cands[0] }, events, opts.bufferMin, opts.dayStart, opts.dayEnd, opts.tz)
    : [];
  return { conflicts, suggestions };
}
