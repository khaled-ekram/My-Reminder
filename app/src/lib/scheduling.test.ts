import { describe, it, expect } from 'vitest';
import { occurrenceDates, generateOccurrences } from './recurrence';
import { findConflicts, freeSlots, suggestSlots, conflictingIds } from './conflicts';
import { fromLocal, countdown, offsetLabel } from './time';
import { buildReminder } from '../../supabase/functions/dispatch-reminders/message';

const TZ = 'Africa/Cairo';

describe('recurrence', () => {
  it('custom: every Sunday and Tuesday', () => {
    // 2026-12-06 is a Sunday
    const d = occurrenceDates({ freq: 'custom', by_weekday: [0, 2], start_date: '2026-12-01', end_date: '2026-12-15', start_time: '10:00', end_time: '12:00', timezone: TZ });
    expect(d).toEqual(['2026-12-01', '2026-12-06', '2026-12-08', '2026-12-13', '2026-12-15']);
  });
  it('weekly defaults to start weekday', () => {
    const d = occurrenceDates({ freq: 'weekly', by_weekday: [], start_date: '2026-12-02', end_date: '2026-12-31', start_time: '10:00', end_time: '11:00', timezone: TZ });
    expect(d).toEqual(['2026-12-02', '2026-12-09', '2026-12-16', '2026-12-23', '2026-12-30']);
  });
  it('biweekly skips alternate weeks', () => {
    const d = occurrenceDates({ freq: 'biweekly', by_weekday: [1], start_date: '2026-12-07', end_date: '2027-01-10', start_time: '10:00', end_time: '11:00', timezone: TZ });
    expect(d).toEqual(['2026-12-07', '2026-12-21', '2027-01-04']);
  });
  it('monthly keeps day of month and skips short months', () => {
    const d = occurrenceDates({ freq: 'monthly', by_weekday: [], start_date: '2027-01-31', end_date: '2027-05-31', start_time: '10:00', end_time: '11:00', timezone: TZ });
    expect(d).toEqual(['2027-01-31', '2027-03-31', '2027-05-31']);
  });
  it('daily', () => {
    expect(occurrenceDates({ freq: 'daily', by_weekday: [], start_date: '2026-12-30', end_date: '2027-01-02', start_time: '09:00', end_time: '10:00', timezone: TZ }))
      .toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });
  it('keeps 10:00 Cairo wall time across the DST change (Egypt DST 2027)', () => {
    const occ = generateOccurrences({ freq: 'daily', by_weekday: [], start_date: '2027-04-25', end_date: '2027-05-05', start_time: '10:00', end_time: '12:00', timezone: TZ });
    const hours = occ.map((o) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(o.start));
    expect(new Set(hours)).toEqual(new Set(['10:00']));
    // UTC offset changes from +2 to +3 inside the range
    expect(new Set(occ.map((o) => o.start.getUTCHours())).size).toBe(2);
  });
  it('rejects end before start', () => {
    expect(() => generateOccurrences({ freq: 'daily', by_weekday: [], start_date: '2026-12-01', end_date: '2026-12-02', start_time: '12:00', end_time: '10:00', timezone: TZ })).toThrow();
  });
});

const ev = (id: string, day: string, s: string, e: string, extra: Record<string, unknown> = {}) => ({
  id, start_at: fromLocal(day, s, TZ).toISOString(), end_at: fromLocal(day, e, TZ).toISOString(), status: 'scheduled', mode: 'in_person', ...extra,
});

describe('conflicts', () => {
  const day = '2030-03-10';
  const events = [
    ev('a', day, '10:00', '12:00', { university_id: 'U1' }),
    ev('b', day, '14:00', '15:00', { university_id: 'U2' }),
    ev('x', day, '10:30', '11:00', { status: 'cancelled' }),
  ];
  it('detects overlap and ignores cancelled events', () => {
    const c = findConflicts({ start: fromLocal(day, '11:00', TZ), end: fromLocal(day, '13:00', TZ), university_id: 'U1' }, events, 45);
    expect(c.map((x) => [x.event.id, x.kind])).toEqual([['a', 'overlap']]);
  });
  it('detects travel conflicts between different universities', () => {
    const c = findConflicts({ start: fromLocal(day, '12:15', TZ), end: fromLocal(day, '13:00', TZ), university_id: 'U2' }, events, 45);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ kind: 'travel', gapMin: 15 });
  });
  it('no travel conflict at the same university or online', () => {
    expect(findConflicts({ start: fromLocal(day, '12:00', TZ), end: fromLocal(day, '13:00', TZ), university_id: 'U1' }, events, 45)).toHaveLength(0);
    expect(findConflicts({ start: fromLocal(day, '12:00', TZ), end: fromLocal(day, '13:00', TZ), mode: 'online' }, events, 45)).toHaveLength(0);
  });
  it('excludes itself when editing', () => {
    expect(findConflicts({ id: 'a', start: fromLocal(day, '10:00', TZ), end: fromLocal(day, '12:00', TZ), university_id: 'U1' }, events, 0)).toHaveLength(0);
  });
  it('free slots in the working day', () => {
    const f = freeSlots(events, day, '08:00', '18:00', TZ);
    const fmt = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(d);
    expect(f.map((s) => `${fmt(s.start)}-${fmt(s.end)}`)).toEqual(['08:00-10:00', '12:00-14:00', '15:00-18:00']);
  });
  it('suggests conflict-free slots', () => {
    const cand = { start: fromLocal(day, '10:30', TZ), end: fromLocal(day, '11:30', TZ), university_id: 'U1' };
    const s = suggestSlots(cand, events, 45, '08:00', '18:00', TZ);
    expect(s.length).toBeGreaterThan(0);
    for (const slot of s) expect(findConflicts({ ...cand, ...slot }, events, 45)).toHaveLength(0);
  });
  it('flags both sides of a clash', () => {
    const ids = conflictingIds([...events, ev('c', day, '11:30', '12:30', { university_id: 'U1' })], 45);
    expect([...ids].sort()).toEqual(['a', 'c']);
  });
});

describe('time helpers', () => {
  it('countdown', () => {
    const now = new Date('2030-01-01T10:00:00Z');
    expect(countdown('2030-01-01T12:30:00Z', 'en', now)).toBe('in 2h 30m');
    expect(countdown('2030-01-03T12:30:00Z', 'en', now)).toBe('in 2d 2h');
    expect(countdown('2030-01-01T09:00:00Z', 'ar', now)).toBe('الآن');
  });
  it('offset labels', () => {
    expect(offsetLabel(60, 'ar')).toBe('قبل ساعة');
    expect(offsetLabel(1440, 'en')).toBe('24 hours before');
    expect(offsetLabel(30, 'ar')).toBe('قبل 30 دقيقة');
  });
});

describe('reminder message', () => {
  const base = {
    title: 'Principles of Management', category: 'lecture', location: null, room: null, mode: 'in_person', meeting_link: null,
    organization: null, university_name: 'Cairo University', faculty_name: 'Faculty of Commerce', timezone: TZ, time_format: '12h', full_name: 'Dr. Khaled',
  };
  it('english "tomorrow" lecture reminder matches the brief', () => {
    const now = fromLocal('2030-03-10', '10:00', TZ);
    const m = buildReminder({ ...base, language: 'en', start_at: fromLocal('2030-03-11', '10:00', TZ).toISOString() }, now);
    expect(m.body).toBe('Dr. Khaled, you have a lecture tomorrow at 10:00 AM at Cairo University, Faculty of Commerce.');
  });
  it('english "starts in 30 minutes" meeting', () => {
    const now = fromLocal('2030-03-10', '09:30', TZ);
    const m = buildReminder({ ...base, category: 'meeting', university_name: null, faculty_name: null, location: 'University Administration Building', language: 'en', start_at: fromLocal('2030-03-10', '10:00', TZ).toISOString() }, now);
    expect(m.title).toMatch(/^Upcoming appointment/);
    expect(m.body).toContain('starts in 30 minutes');
    expect(m.body).toContain('Location: University Administration Building.');
  });
  it('arabic reminder', () => {
    const now = fromLocal('2030-03-10', '10:00', TZ);
    const m = buildReminder({ ...base, language: 'ar', full_name: 'د. خالد', university_name: 'جامعة القاهرة', faculty_name: 'كلية التجارة', start_at: fromLocal('2030-03-11', '10:00', TZ).toISOString() }, now);
    expect(m.body).toContain('د. خالد، لديك محاضرة غدًا الساعة');
    expect(m.body).toContain('في جامعة القاهرة، كلية التجارة');
  });
});
