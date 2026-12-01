import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { ar, enUS } from 'date-fns/locale';

export type Lang = 'ar' | 'en';
export const dfLocale = (lang: Lang) => (lang === 'ar' ? ar : enUS);

/** 'yyyy-MM-dd' + 'HH:mm' wall time in `tz` -> real instant */
export function fromLocal(date: string, time: string, tz: string): Date {
  return fromZonedTime(`${date}T${time.length === 5 ? time + ':00' : time}`, tz);
}
/** Wall-clock date string (yyyy-MM-dd) of an instant in tz */
export const dateStr = (d: Date | string, tz: string) => formatInTimeZone(new Date(d), tz, 'yyyy-MM-dd');
/** Wall-clock time string (HH:mm) of an instant in tz */
export const timeStr = (d: Date | string, tz: string) => formatInTimeZone(new Date(d), tz, 'HH:mm');
export const todayStr = (tz: string) => dateStr(new Date(), tz);

/** [start, end) instants of a wall-clock day */
export function dayBounds(day: string, tz: string): [Date, Date] {
  return [fromLocal(day, '00:00', tz), fromLocal(addDays(day, 1), '00:00', tz)];
}

/** Pure calendar arithmetic on yyyy-MM-dd strings (no time zone involved) */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}
export function weekdayOf(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
export function minutesOf(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}
export function hhmm(mins: number): string {
  const m = ((mins % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export interface FmtPrefs { tz: string; lang: Lang; timeFormat: '12h' | '24h'; dateFormat: string }

export function fmtTime(d: Date | string, p: FmtPrefs): string {
  return formatInTimeZone(new Date(d), p.tz, p.timeFormat === '24h' ? 'HH:mm' : 'h:mm a', { locale: dfLocale(p.lang) });
}
export function fmtDate(d: Date | string, p: FmtPrefs): string {
  return formatInTimeZone(new Date(d), p.tz, p.dateFormat, { locale: dfLocale(p.lang) });
}
export function fmtDayLong(d: Date | string, p: FmtPrefs): string {
  return formatInTimeZone(new Date(d), p.tz, 'EEEE، d MMMM yyyy', { locale: dfLocale(p.lang) }).replace('،', p.lang === 'ar' ? '،' : ',');
}
export function fmtWeekdayShort(d: Date | string, p: FmtPrefs): string {
  return formatInTimeZone(new Date(d), p.tz, 'EEE d MMM', { locale: dfLocale(p.lang) });
}
export function fmtRange(s: string, e: string, p: FmtPrefs): string {
  return `${fmtTime(s, p)} – ${fmtTime(e, p)}`;
}
export function hourIn(tz: string, d = new Date()): number {
  return Number(formatInTimeZone(d, tz, 'H'));
}

/** "in 2h 15m" style countdown */
export function countdown(target: string | Date, lang: Lang, now = new Date()): string {
  let mins = Math.round((new Date(target).getTime() - now.getTime()) / 60000);
  if (mins <= 0) return lang === 'ar' ? 'الآن' : 'now';
  const d = Math.floor(mins / 1440); mins -= d * 1440;
  const h = Math.floor(mins / 60); const m = mins % 60;
  const parts: string[] = [];
  if (lang === 'ar') {
    if (d) parts.push(`${d} يوم`);
    if (h) parts.push(`${h} س`);
    if (m && !d) parts.push(`${m} د`);
    return `بعد ${parts.join(' و')}`;
  }
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m && !d) parts.push(`${m}m`);
  return `in ${parts.join(' ')}`;
}

export function offsetLabel(mins: number, lang: Lang): string {
  if (mins >= 60 && mins % 60 === 0) {
    const h = mins / 60;
    if (lang === 'en') return `${h} hour${h > 1 ? 's' : ''} before`;
    if (h === 1) return 'قبل ساعة';
    if (h === 2) return 'قبل ساعتين';
    return `قبل ${h} ${h <= 10 ? 'ساعات' : 'ساعة'}`;
  }
  return lang === 'ar' ? `قبل ${mins} دقيقة` : `${mins} min before`;
}
