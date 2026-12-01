import type { Freq } from './types';
import { addDays, fromLocal, weekdayOf, minutesOf } from './time';

export interface Rule {
  freq: Freq;
  by_weekday: number[]; // 0 = Sunday
  start_date: string;   // yyyy-MM-dd
  end_date: string;
  start_time: string;   // HH:mm
  end_time: string;
  timezone: string;
}

export const MAX_OCCURRENCES = 400;

/** Wall-clock dates matching the rule (inclusive range). */
export function occurrenceDates(rule: Rule): string[] {
  const out: string[] = [];
  if (rule.end_date < rule.start_date) return out;
  const days = rule.by_weekday.length ? rule.by_weekday : [weekdayOf(rule.start_date)];
  const startDom = Number(rule.start_date.slice(8, 10));
  // week index anchored to the Sunday on/before start_date (for bi-weekly)
  const anchor = addDays(rule.start_date, -weekdayOf(rule.start_date));
  for (let d = rule.start_date, i = 0; d <= rule.end_date && i < 3000; d = addDays(d, 1), i++) {
    let ok = false;
    switch (rule.freq) {
      case 'daily': ok = true; break;
      case 'weekly':
      case 'custom': ok = days.includes(weekdayOf(d)); break;
      case 'biweekly': {
        const week = Math.floor(daysBetween(anchor, d) / 7);
        ok = week % 2 === 0 && days.includes(weekdayOf(d));
        break;
      }
      case 'monthly': ok = Number(d.slice(8, 10)) === startDom; break;
    }
    if (ok) out.push(d);
    if (out.length >= MAX_OCCURRENCES) break;
  }
  return out;
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

/** Concrete start/end instants (handles DST through the time zone database). */
export function generateOccurrences(rule: Rule): { start: Date; end: Date; date: string }[] {
  if (minutesOf(rule.end_time) <= minutesOf(rule.start_time)) throw new Error('end_time must be after start_time');
  return occurrenceDates(rule).map((date) => ({
    date,
    start: fromLocal(date, rule.start_time, rule.timezone),
    end: fromLocal(date, rule.end_time, rule.timezone),
  }));
}

export function describeRule(rule: Pick<Rule, 'freq' | 'by_weekday'>, lang: 'ar' | 'en'): string {
  const namesAr = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const namesEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const names = lang === 'ar' ? namesAr : namesEn;
  const days = [...rule.by_weekday].sort().map((d) => names[d]).join(lang === 'ar' ? ' و' : ', ');
  switch (rule.freq) {
    case 'daily': return lang === 'ar' ? 'يوميًا' : 'Daily';
    case 'weekly': return lang === 'ar' ? `أسبوعيًا (${days})` : `Weekly (${days})`;
    case 'custom': return lang === 'ar' ? `كل ${days}` : `Every ${days}`;
    case 'biweekly': return lang === 'ar' ? `كل أسبوعين (${days})` : `Every two weeks (${days})`;
    case 'monthly': return lang === 'ar' ? 'شهريًا' : 'Monthly';
  }
}
