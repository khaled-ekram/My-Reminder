// Pure message builder shared by the dispatcher and unit tests (no Deno/Node APIs).
export interface ReminderInput {
  title: string;
  category: string;
  start_at: string;
  location: string | null;
  room: string | null;
  mode: string;
  meeting_link: string | null;
  organization: string | null;
  university_name: string | null;
  faculty_name: string | null;
  language: string;
  timezone: string;
  time_format: string;
  full_name: string;
}

const CAT = {
  ar: { lecture: 'محاضرة', academic: 'نشاط أكاديمي', meeting: 'اجتماع', personal: 'موعد شخصي' },
  en: { lecture: 'lecture', academic: 'academic activity', meeting: 'meeting', personal: 'personal appointment' },
} as const;

function dayKey(d: Date, tz: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

function fmtTime(d: Date, tz: string, lang: 'ar' | 'en', h12: boolean) {
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', {
    timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: h12,
  }).format(d);
}

function fmtDate(d: Date, tz: string, lang: 'ar' | 'en') {
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    timeZone: tz, weekday: 'long', day: 'numeric', month: 'long',
  }).format(d);
}

function duration(mins: number, lang: 'ar' | 'en') {
  if (mins < 60) return lang === 'ar' ? `${mins} دقيقة` : `${mins} minute${mins === 1 ? '' : 's'}`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (lang === 'ar') {
    const hs = h === 1 ? 'ساعة' : h === 2 ? 'ساعتين' : `${h} ساعات`;
    return m ? `${hs} و${m} دقيقة` : hs;
  }
  const hs = `${h} hour${h === 1 ? '' : 's'}`;
  return m ? `${hs} ${m} min` : hs;
}

export function buildReminder(r: ReminderInput, now: Date = new Date()): { title: string; body: string } {
  const lang: 'ar' | 'en' = r.language === 'en' ? 'en' : 'ar';
  const tz = r.timezone || 'Africa/Cairo';
  const start = new Date(r.start_at);
  const minsLeft = Math.max(0, Math.round((start.getTime() - now.getTime()) / 60000));
  const h12 = r.time_format !== '24h';
  const time = fmtTime(start, tz, lang, h12);
  const cat = (CAT[lang] as Record<string, string>)[r.category] ?? CAT[lang].meeting;
  const name = r.full_name || (lang === 'ar' ? 'د. خالد' : 'Dr. Khaled');

  const tomorrow = new Date(now.getTime() + 86400000);
  let when: string;
  if (minsLeft < 12 * 60 && dayKey(start, tz) === dayKey(now, tz)) {
    when = lang === 'ar' ? `يبدأ بعد ${duration(minsLeft, lang)} (الساعة ${time})` : `starts in ${duration(minsLeft, lang)} (at ${time})`;
  } else if (dayKey(start, tz) === dayKey(now, tz)) {
    when = lang === 'ar' ? `اليوم الساعة ${time}` : `today at ${time}`;
  } else if (dayKey(start, tz) === dayKey(tomorrow, tz)) {
    when = lang === 'ar' ? `غدًا الساعة ${time}` : `tomorrow at ${time}`;
  } else {
    when = lang === 'ar' ? `${fmtDate(start, tz, lang)} الساعة ${time}` : `on ${fmtDate(start, tz, lang)} at ${time}`;
  }

  const place = [r.university_name, r.faculty_name].filter(Boolean).join(lang === 'ar' ? '، ' : ', ') || r.organization || '';
  const loc = r.mode === 'online'
    ? (lang === 'ar' ? 'عبر الإنترنت' : 'Online') + (r.meeting_link ? ` — ${r.meeting_link}` : '')
    : [r.location, r.room].filter(Boolean).join(lang === 'ar' ? '، ' : ', ');

  if (lang === 'ar') {
    const startsSoon = when.startsWith('يبدأ');
    const title = startsSoon ? `موعد قادم: ${r.title}` : `تذكير: ${r.title}`;
    let body = startsSoon
      ? `${name}، ${cat} "${r.title}" ${when}`
      : `${name}، لديك ${cat} ${when}`;
    if (place) body += ` في ${place}`;
    body += '.';
    if (loc) body += ` المكان: ${loc}.`;
    return { title, body };
  }
  const startsSoon = when.startsWith('starts');
  const title = startsSoon ? `Upcoming appointment: ${r.title}` : `Reminder: ${r.title}`;
  let body = startsSoon
    ? `Your ${cat} "${r.title}" ${when}`
    : `${name}, you have a ${cat} ${when}`;
  if (place) body += ` at ${place}`;
  body += '.';
  if (loc) body += ` Location: ${loc}.`;
  return { title, body };
}
