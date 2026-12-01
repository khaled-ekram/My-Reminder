import type React from 'react';
import { useMemo, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, CartesianGrid, Legend } from 'recharts';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { formatInTimeZone } from 'date-fns-tz';
import { useApp } from '../context/AppContext';
import { useAsync } from '../lib/useAsync';
import { fetchEvents } from '../lib/api';
import { addDays, fromLocal, todayStr, weekdayOf, dfLocale, fmtDate } from '../lib/time';
import { exportExcel, exportPdf } from '../lib/exporter';
import { PageHeader, Spinner, ErrorState, CAT_COLOR, Field } from '../components/ui';
import { errMsg } from '../lib/supabase';
import type { Category, EventRow } from '../lib/types';

type Period = 'thisMonth' | 'last3' | 'thisYear' | 'next30' | 'custom';

export function ReportsPage() {
  const app = useApp();
  const { t, tz, lang, fmt, version, uniName, universities } = app;
  const today = todayStr(tz);
  const [period, setPeriod] = useState<Period>('thisMonth');
  const [cFrom, setCFrom] = useState(addDays(today, -30));
  const [cTo, setCTo] = useState(today);
  const [busy, setBusy] = useState<'' | 'pdf' | 'xlsx'>('');

  const [from, to] = useMemo(() => {
    const ym = today.slice(0, 7);
    switch (period) {
      case 'thisMonth': return [`${ym}-01`, addDays(nextMonth(ym) + '-01', -1)];
      case 'last3': return [addDays(today, -90), today];
      case 'thisYear': return [`${today.slice(0, 4)}-01-01`, `${today.slice(0, 4)}-12-31`];
      case 'next30': return [today, addDays(today, 30)];
      default: return [cFrom, cTo < cFrom ? cFrom : cTo];
    }
  }, [period, today, cFrom, cTo]);

  const { data, loading, error, reload } = useAsync(() => fetchEvents(fromLocal(from, '00:00', tz), fromLocal(addDays(to, 1), '00:00', tz)), [from, to, tz, version]);

  const stats = useMemo(() => {
    const ev = data ?? [];
    const active = ev.filter((e) => e.status !== 'cancelled');
    const hours = (e: EventRow) => (new Date(e.end_at).getTime() - new Date(e.start_at).getTime()) / 3600000;
    const prof = (c: Category) => c !== 'personal';
    const perUni = new Map<string, number>();
    for (const e of active.filter((x) => x.category === 'lecture')) {
      const k = e.university_id ? uniName(e.university_id) || '—' : '—';
      perUni.set(k, (perUni.get(k) ?? 0) + 1);
    }
    const weekly = new Map<string, number>();
    for (const e of active.filter((x) => prof(x.category))) {
      const d = formatInTimeZone(new Date(e.start_at), tz, 'yyyy-MM-dd');
      const wk = addDays(d, -((weekdayOf(d) + 1) % 7)); // weeks start Saturday
      weekly.set(wk, (weekly.get(wk) ?? 0) + hours(e));
    }
    const monthly = new Map<string, Record<string, number>>();
    for (const e of active) {
      const m = formatInTimeZone(new Date(e.start_at), tz, 'yyyy-MM');
      const r = monthly.get(m) ?? { lecture: 0, academic: 0, meeting: 0, personal: 0 };
      r[e.category]++; monthly.set(m, r);
    }
    const profH = active.filter((e) => prof(e.category)).reduce((s, e) => s + hours(e), 0);
    const persH = active.filter((e) => !prof(e.category)).reduce((s, e) => s + hours(e), 0);
    return {
      total: ev.length, hours: Math.round((profH + persH) * 10) / 10,
      lectures: active.filter((e) => e.category === 'lecture').length,
      meetings: active.filter((e) => e.category === 'meeting' || e.category === 'academic').length,
      perUni: [...perUni.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value),
      weekly: [...weekly.entries()].sort().map(([wk, h]) => ({ name: formatInTimeZone(fromLocal(wk, '12:00', tz), tz, 'd MMM', { locale: dfLocale(lang) }), value: Math.round(h * 10) / 10 })),
      split: [{ name: t('professional'), value: Math.round(profH * 10) / 10, color: '#0f1f3d' }, { name: t('personal'), value: Math.round(persH * 10) / 10, color: '#16a34a' }],
      status: (['completed', 'scheduled', 'postponed', 'cancelled'] as const).map((s) => ({ name: t(`st_${s}`), value: ev.filter((e) => e.status === s).length, color: { completed: '#059669', scheduled: '#3c5583', postponed: '#d97706', cancelled: '#94a3b8' }[s] })),
      monthly: [...monthly.entries()].sort().map(([m, r]) => ({ name: formatInTimeZone(fromLocal(m + '-15', '12:00', tz), tz, 'MMM yyyy', { locale: dfLocale(lang) }), ...r })),
    };
  }, [data, tz, lang, t, uniName, universities]);

  const ctx = { fmt, uniName: (id: string | null) => uniName(id), title: t('appName') };
  const subtitle = `${t('scheduleReport')}: ${fmtDate(fromLocal(from, '12:00', tz), fmt)} – ${fmtDate(fromLocal(to, '12:00', tz), fmt)}`;
  async function doExport(kind: 'pdf' | 'xlsx') {
    setBusy(kind);
    try {
      const ev = [...(data ?? [])].sort((a, b) => a.start_at.localeCompare(b.start_at));
      if (kind === 'xlsx') await exportExcel(ev, ctx, `schedule_${from}_${to}.xlsx`);
      else await exportPdf(ev, ctx, `schedule_${from}_${to}.pdf`, subtitle);
    } catch (x) { app.toast(errMsg(x, t('errorGeneric')), 'error'); }
    setBusy('');
  }

  const card = (title: string, child: React.ReactNode, testid?: string) => (
    <section className="card count-in p-4" data-testid={testid}><h2 className="mb-3 text-sm font-semibold text-navy-900 dark:text-white">{title}</h2><div className="h-64">{child}</div></section>
  );
  const axis = { fontSize: 11, fill: '#64748b' };
  const rtl = lang === 'ar';

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title={t('reports')} actions={<>
        <button className="btn-outline" onClick={() => doExport('pdf')} disabled={!!busy || !data} data-testid="export-pdf"><FileText size={16} />{busy === 'pdf' ? t('exporting') : t('exportPdf')}</button>
        <button className="btn-outline" onClick={() => doExport('xlsx')} disabled={!!busy || !data} data-testid="export-xlsx"><FileSpreadsheet size={16} />{busy === 'xlsx' ? t('exporting') : t('exportExcel')}</button>
      </>} />
      <div className="card mb-4 flex flex-wrap items-end gap-2 p-3">
        {(['thisMonth', 'last3', 'thisYear', 'next30', 'custom'] as const).map((p) => (
          <button key={p} className={period === p ? 'btn-primary btn-sm' : 'btn-outline btn-sm'} onClick={() => setPeriod(p)}>{t(`p_${p}` as never)}</button>
        ))}
        {period === 'custom' && <>
          <Field label={t('from')}><input type="date" className="input !py-1" value={cFrom} onChange={(e) => setCFrom(e.target.value)} /></Field>
          <Field label={t('to')}><input type="date" className="input !py-1" value={cTo} onChange={(e) => setCTo(e.target.value)} /></Field>
        </>}
        <span className="ms-auto text-xs muted">{subtitle}</span>
      </div>
      {loading && !data ? <Spinner /> : error ? <ErrorState onRetry={reload} /> : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[[t('r_totalEvents'), stats.total], [t('r_totalHours'), stats.hours], [t('lectures'), stats.lectures], [t('r_meetings'), stats.meetings]].map(([l, v]) => (
              <div key={String(l)} className="card p-4"><div className="text-2xl font-semibold text-navy-900 tabular-nums dark:text-white">{v}</div><div className="text-xs muted">{l}</div></div>
            ))}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {card(t('r_lecturesPerUni'), <ResponsiveContainer><BarChart data={stats.perUni} layout="vertical" margin={{ left: 8, right: 8 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" /><XAxis type="number" allowDecimals={false} tick={axis} reversed={rtl} />
              <YAxis type="category" dataKey="name" width={130} tick={axis} orientation={rtl ? 'right' : 'left'} /><Tooltip /><Bar dataKey="value" name={t('lectures')} fill={CAT_COLOR.lecture} radius={[4, 4, 4, 4]} /></BarChart></ResponsiveContainer>, 'chart-per-uni')}
            {card(t('r_weeklyHours'), <ResponsiveContainer><BarChart data={stats.weekly}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="name" tick={axis} reversed={rtl} /><YAxis tick={axis} orientation={rtl ? 'right' : 'left'} /><Tooltip />
              <Bar dataKey="value" name={t('hours')} fill="#0f1f3d" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer>)}
            {card(t('r_split'), <ResponsiveContainer><PieChart><Pie data={stats.split} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2}>
              {stats.split.map((s) => <Cell key={s.name} fill={s.color} />)}</Pie><Tooltip /><Legend /></PieChart></ResponsiveContainer>)}
            {card(t('r_status'), <ResponsiveContainer><BarChart data={stats.status}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="name" tick={axis} reversed={rtl} /><YAxis allowDecimals={false} tick={axis} orientation={rtl ? 'right' : 'left'} /><Tooltip />
              <Bar dataKey="value" radius={[4, 4, 0, 0]}>{stats.status.map((s) => <Cell key={s.name} fill={s.color} />)}</Bar></BarChart></ResponsiveContainer>)}
          </div>
          {card(t('r_monthly'), <ResponsiveContainer><BarChart data={stats.monthly}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="name" tick={axis} reversed={rtl} /><YAxis allowDecimals={false} tick={axis} orientation={rtl ? 'right' : 'left'} /><Tooltip /><Legend />
            {(Object.keys(CAT_COLOR) as Category[]).map((c) => <Bar key={c} dataKey={c} stackId="a" name={t(`cat_${c}`)} fill={CAT_COLOR[c]} />)}
          </BarChart></ResponsiveContainer>)}
        </div>
      )}
    </div>
  );
}

function nextMonth(ym: string) {
  const [y, m] = ym.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}
