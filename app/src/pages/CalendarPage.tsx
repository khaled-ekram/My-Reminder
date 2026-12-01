import { useCallback, useMemo, useRef, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin from '@fullcalendar/interaction';
import arLocale from '@fullcalendar/core/locales/ar';
import type { EventDropArg, DateSelectArg, EventClickArg, DatesSetArg } from '@fullcalendar/core';
import type { EventResizeDoneArg } from '@fullcalendar/interaction';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { Filter, Search, AlertTriangle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useEditor } from '../context/EditorContext';
import { useAsync } from '../lib/useAsync';
import { fetchEvents, reschedule } from '../lib/api';
import { conflictingIds } from '../lib/conflicts';
import { checkConflicts } from '../lib/conflictCheck';
import { eventColor, CAT_COLOR, ErrorState, PageHeader } from '../components/ui';
import { errMsg } from '../lib/supabase';
import type { Category, EventRow, Status } from '../lib/types';

export function CalendarPage() {
  const app = useApp();
  const { t, tz, lang, profile, universities, version, fmt } = app;
  const initialView = useRef(window.innerWidth < 768 ? 'listWeek' : profile?.default_calendar_view ?? 'timeGridWeek').current;
  const ed = useEditor();
  const cal = useRef<FullCalendar>(null);
  const [range, setRange] = useState<{ from: Date; to: Date } | null>(null);
  const [uni, setUni] = useState('');
  const [cats, setCats] = useState<Category[]>([]);
  const [status, setStatus] = useState<Status | ''>('');
  const [q, setQ] = useState('');

  const toFC = (d: string | Date) => formatInTimeZone(new Date(d), tz, "yyyy-MM-dd'T'HH:mm:ss");
  const fromFC = (d: Date) => fromZonedTime(d.toISOString().slice(0, 19), tz);

  const { data, error, reload } = useAsync(async () => (range ? fetchEvents(range.from, range.to) : []), [range?.from.getTime(), range?.to.getTime(), version]);

  const filtered = useMemo(() => (data ?? []).filter((e) =>
    (!uni || e.university_id === uni) && (!cats.length || cats.includes(e.category)) && (!status || e.status === status) &&
    (!q.trim() || [e.title, e.location, e.room, e.organization].some((x) => x?.toLowerCase().includes(q.trim().toLowerCase())))),
  [data, uni, cats, status, q]);
  const conflicts = useMemo(() => conflictingIds(data ?? [], profile?.travel_buffer_min ?? 0), [data, profile?.travel_buffer_min]);

  const fcEvents = filtered.map((e) => ({
    id: e.id, title: e.title, start: toFC(e.start_at), end: toFC(e.end_at),
    backgroundColor: eventColor(e), borderColor: eventColor(e), textColor: '#fff',
    classNames: [`ev-${e.status}`, conflicts.has(e.id) ? 'ev-conflict' : ''],
    extendedProps: { row: e },
  }));

  async function onMove(info: EventDropArg | EventResizeDoneArg) {
    const row = info.event.extendedProps.row as EventRow;
    const s = fromFC(info.event.start!), e = fromFC(info.event.end ?? new Date(info.event.start!.getTime() + (new Date(row.end_at).getTime() - new Date(row.start_at).getTime())));
    try {
      const res = await checkConflicts([{ start: s, end: e }], { id: row.id, mode: row.mode, university_id: row.university_id, location: row.location },
        { bufferMin: profile?.travel_buffer_min ?? 0, tz, dayStart: profile?.day_start ?? '08:00', dayEnd: profile?.day_end ?? '20:00' });
      if (res.conflicts.length) {
        const list = res.conflicts.slice(0, 3).map((c) => `• ${c.event.title}`).join('\n');
        if (!(await ed.confirm(`${t('conflictTitle')}\n${list}\n${t('saveAnyway')}?`, true))) { info.revert(); return; }
      }
      await reschedule(row, s, e, false);
      app.toast(t('updated')); app.bump();
    } catch (x) { info.revert(); app.toast(errMsg(x, t('errorGeneric')), 'error'); }
  }

  const views = useMemo(() => [
    { v: 'timeGridDay', l: t('v_day') }, { v: 'timeGridWeek', l: t('v_week') }, { v: 'dayGridMonth', l: t('v_month') }, { v: 'listWeek', l: t('v_agenda') },
  ], [t]);
  const viewOpts = useMemo(() => Object.fromEntries(views.map((x) => [x.v, { buttonText: x.l }])), [views]);
  const nowFn = useCallback(() => formatInTimeZone(new Date(), tz, "yyyy-MM-dd'T'HH:mm:ss"), [tz]);
  const onDates = useCallback((a: DatesSetArg) => {
    const from = fromZonedTime(a.start.toISOString().slice(0, 19), tz), to = fromZonedTime(a.end.toISOString().slice(0, 19), tz);
    setRange((r) => (r && r.from.getTime() === from.getTime() && r.to.getTime() === to.getTime() ? r : { from, to }));
  }, [tz]);

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title={t('nav_calendar')} />
      <div className="card mb-4 flex flex-wrap items-center gap-2 p-3">
        <Filter size={16} className="text-slate-400" />
        <select className="input !w-auto !py-1.5" value={uni} onChange={(e) => setUni(e.target.value)} aria-label={t('filterUniversity')}>
          <option value="">{t('allUniversities')}</option>
          {universities.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <select className="input !w-auto !py-1.5" value={status} onChange={(e) => setStatus(e.target.value as Status | '')} aria-label={t('filterStatus')}>
          <option value="">{t('filterStatus')}: {t('all')}</option>
          {(['scheduled', 'completed', 'postponed', 'cancelled'] as const).map((s) => <option key={s} value={s}>{t(`st_${s}`)}</option>)}
        </select>
        <div className="flex flex-wrap gap-1">
          {(Object.keys(CAT_COLOR) as Category[]).map((c) => {
            const on = cats.includes(c);
            return (
              <button key={c} onClick={() => setCats(on ? cats.filter((x) => x !== c) : [...cats, c])} aria-pressed={on}
                className="chip border py-1 text-xs" style={on ? { background: CAT_COLOR[c], color: '#fff', borderColor: CAT_COLOR[c] } : { borderColor: CAT_COLOR[c] + '66', color: CAT_COLOR[c] }}>
                {t(`cat_${c}`)}
              </button>
            );
          })}
          <span className="chip border border-red-300 py-1 text-xs text-red-600">● {t('pr_urgent')}</span>
          <span className="chip border border-dashed border-red-500 py-1 text-xs text-red-600"><AlertTriangle size={11} />{t('conflictLegend')}</span>
        </div>
        <div className="relative ms-auto min-w-48 flex-1 sm:flex-none">
          <Search size={15} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input !py-1.5 !ps-8" placeholder={`${t('f_title')} / ${t('f_location')}`} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('search')} />
        </div>
      </div>
      {error && <ErrorState onRetry={reload} />}
      <div className="card p-2 md:p-4" data-testid="calendar">
        <FullCalendar
          ref={cal}
          plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
          locales={[arLocale]}
          locale={lang === 'ar' ? 'ar' : 'en'}
          direction={lang === 'ar' ? 'rtl' : 'ltr'}
          timeZone="UTC"
          now={nowFn}
          initialView={initialView}
          headerToolbar={{ start: 'prev,next today', center: 'title', end: 'timeGridDay,timeGridWeek,dayGridMonth,listWeek' }}
          views={viewOpts}
          firstDay={profile?.week_start ?? 6}
          height="auto"
          contentHeight={680}
          expandRows
          nowIndicator
          editable
          selectable
          selectMirror
          dayMaxEvents={3}
          slotMinTime="06:00:00"
          slotMaxTime="24:00:00"
          scrollTime={(profile?.day_start ?? '08:00') + ':00'}
          slotLabelFormat={{ hour: 'numeric', minute: '2-digit', hour12: fmt.timeFormat === '12h' }}
          eventTimeFormat={{ hour: 'numeric', minute: '2-digit', hour12: fmt.timeFormat === '12h' }}
          events={fcEvents}
          datesSet={onDates}
          eventClick={(a: EventClickArg) => { a.jsEvent.preventDefault(); ed.openDetails(a.event.extendedProps.row as EventRow); }}
          select={(a: DateSelectArg) => {
            const date = a.startStr.slice(0, 10);
            if (a.allDay) ed.newEvent('meeting', { date });
            else ed.newEvent('meeting', { date, start: a.startStr.slice(11, 16), end: a.endStr.slice(0, 10) === date ? a.endStr.slice(11, 16) : undefined });
            cal.current?.getApi().unselect();
          }}
          eventDrop={onMove}
          eventResize={onMove}
          buttonText={{ today: t('today') }}
          noEventsText={t('empty')}
        />
      </div>
    </div>
  );
}
