import type React from 'react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCheck, Trash2, Bell, Settings as Cog } from 'lucide-react';
import clsx from 'clsx';
import { useApp } from '../context/AppContext';
import { useEditor } from '../context/EditorContext';
import { useAsync } from '../lib/useAsync';
import { supabase, errMsg } from '../lib/supabase';
import { PageHeader, Tabs, Spinner, ErrorState, EmptyState } from '../components/ui';
import { fmtDate, fmtTime, offsetLabel } from '../lib/time';
import type { NotificationRow } from '../lib/types';
import type { Key } from '../lib/i18n';

export function NotificationsPage() {
  const app = useApp();
  const { t, fmt, lang, version, prefs } = app;
  const ed = useEditor();
  const [tab, setTab] = useState<'history' | 'scheduled'>('history');

  const hist = useAsync(async () => {
    const { data, error } = await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(200);
    if (error) throw error;
    return data as NotificationRow[];
  }, [version]);
  const sched = useAsync(async () => {
    const { data, error } = await supabase.from('reminders').select('id,fire_at,offset_min,status,event_id,events(title,start_at,category)')
      .eq('status', 'pending').order('fire_at').limit(100);
    if (error) throw error;
    return data as unknown as { id: string; fire_at: string; offset_min: number; status: string; event_id: string; events: { title: string; start_at: string } | null }[];
  }, [version]);

  async function markAll() {
    const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null);
    if (error) app.toast(errMsg(error, t('errorGeneric')), 'error'); else app.bump();
  }

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t('notifications')} actions={<>
        <button className="btn-outline" onClick={markAll} data-testid="mark-all-read"><CheckCheck size={16} />{t('markAllRead')}</button>
        <Link to="/settings#notifications" className="btn-ghost"><Cog size={16} />{t('settings')}</Link>
      </>} />
      {prefs && (
        <div className="card mb-4 flex flex-wrap gap-2 p-3 text-xs">
          <span className="font-medium">{t('channelsStatus')}:</span>
          {(['in_app', 'push', 'email', 'whatsapp'] as const).map((c) => (
            <span key={c} className={clsx('chip', prefs[c] ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-navy-800')}>{prefs[c] ? '●' : '○'} {t(`ch_${c}` as Key)}</span>
          ))}
        </div>
      )}
      <Tabs value={tab} onChange={setTab} items={[{ value: 'history', label: t('notifications') }, { value: 'scheduled', label: t('scheduledReminders') }]} />
      {tab === 'history' ? (
        hist.loading && !hist.data ? <Spinner /> : hist.error ? <ErrorState onRetry={hist.reload} /> : !hist.data?.length ? <EmptyState text={t('noNotifications')} /> : (
          <ul className="stagger space-y-2" data-testid="notification-list">
            {hist.data.map((n, i) => (
              <li key={n.id} style={{ '--i': i } as React.CSSProperties} className={clsx('card flex gap-3 p-3', !n.read_at && 'border-gold-400 bg-gold-300/5')}>
                <span className={clsx('mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full', n.read_at ? 'bg-slate-100 text-slate-400 dark:bg-navy-800' : 'bg-gold-500 text-navy-950')}><Bell size={15} /></span>
                <button className="min-w-0 flex-1 text-start" onClick={async () => {
                  if (!n.read_at) { await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', n.id); app.bump(); }
                  if (n.event_id) ed.openDetails(n.event_id);
                }}>
                  <div className="text-sm font-semibold">{n.title}</div>
                  <div className="text-sm text-slate-600 dark:text-slate-300">{n.body}</div>
                  <div className="mt-1 text-[11px] muted">
                    {fmtDate(n.created_at, fmt)} {fmtTime(n.created_at, fmt)} · {t('deliveredVia')}: {n.channels.map((c) => t(`ch_${c}` as Key)).join('، ') || '—'}
                    {Object.entries(n.delivery_log ?? {}).filter(([, v]) => /error|not configured|no /.test(String(v))).map(([k, v]) => <span key={k} className="ms-2 text-amber-600">({k}: {String(v)})</span>)}
                  </div>
                </button>
                <div className="flex flex-col gap-1">
                  {!n.read_at && <button className="btn-ghost !p-1.5" title={t('markRead')} aria-label={t('markRead')} onClick={async () => { await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', n.id); app.bump(); }}><CheckCheck size={14} /></button>}
                  <button className="btn-ghost !p-1.5 !text-red-600" aria-label={t('delete')} onClick={async () => { if (await ed.confirm(t('confirmDelete'), true)) { await supabase.from('notifications').delete().eq('id', n.id); app.bump(); } }}><Trash2 size={14} /></button>
                </div>
              </li>
            ))}
          </ul>
        )
      ) : (
        sched.loading && !sched.data ? <Spinner /> : sched.error ? <ErrorState onRetry={sched.reload} /> : !sched.data?.length ? <EmptyState /> : (
          <ul className="card divide-y divide-slate-100 dark:divide-navy-800" data-testid="scheduled-list">
            {sched.data.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
                <span className="font-medium tabular-nums">{fmtDate(r.fire_at, fmt)} {fmtTime(r.fire_at, fmt)}</span>
                <button className="flex-1 truncate text-start hover:underline" onClick={() => ed.openDetails(r.event_id)}>{r.events?.title}</button>
                <span className="chip bg-gold-300/30 text-gold-600">{offsetLabel(r.offset_min, lang)}</span>
              </li>
            ))}
          </ul>
        )
      )}
    </div>
  );
}
