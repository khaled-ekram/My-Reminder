import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { LayoutDashboard, CalendarDays, GraduationCap, Building2, Briefcase, Heart, ListTodo, Bell, BarChart3, Settings, Search, Plus, Menu, X, LogOut } from 'lucide-react';
import clsx from 'clsx';
import { useApp } from '../context/AppContext';
import { useEditor } from '../context/EditorContext';
import { supabase } from '../lib/supabase';
import { Toasts } from './ui';
import type { Key } from '../lib/i18n';

const NAV: { to: string; key: Key; icon: ReactNode }[] = [
  { to: '/', key: 'nav_dashboard', icon: <LayoutDashboard size={19} /> },
  { to: '/calendar', key: 'nav_calendar', icon: <CalendarDays size={19} /> },
  { to: '/academic', key: 'nav_academic', icon: <GraduationCap size={19} /> },
  { to: '/universities', key: 'nav_universities', icon: <Building2 size={19} /> },
  { to: '/work', key: 'nav_work', icon: <Briefcase size={19} /> },
  { to: '/personal', key: 'nav_personal', icon: <Heart size={19} /> },
  { to: '/tasks', key: 'nav_tasks', icon: <ListTodo size={19} /> },
  { to: '/notifications', key: 'nav_notifications', icon: <Bell size={19} /> },
  { to: '/reports', key: 'nav_reports', icon: <BarChart3 size={19} /> },
  { to: '/settings', key: 'nav_settings', icon: <Settings size={19} /> },
];
const MOBILE_MAIN = ['/', '/calendar', '/academic', '/tasks'];

export function Layout({ children }: { children: ReactNode }) {
  const app = useApp();
  const { t, profile, session } = app;
  const ed = useEditor();
  const nav = useNavigate();
  const loc = useLocation();
  const [params, setParams] = useSearchParams();
  const [unread, setUnread] = useState(0);
  const [drawer, setDrawer] = useState(false);
  const [q, setQ] = useState('');
  const uid = session?.user.id;
  const appRef = useRef(app);
  useEffect(() => { appRef.current = app; });

  // unread count + realtime in-app notifications
  useEffect(() => {
    if (!uid) return;
    const load = () => supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null).then(({ count }) => setUnread(count ?? 0));
    load();
    const ch = supabase.channel(`notif-${uid}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` }, (p) => {
        const n = p.new as { title: string; body: string };
        appRef.current.toast(`🔔 ${n.title}`, 'info');
        load(); appRef.current.bump();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` }, load)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'notifications' }, load)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [uid]);

  // deep link from a push notification: /?event=<id>
  useEffect(() => {
    const id = params.get('event');
    if (id && /^[0-9a-f-]{36}$/i.test(id)) {
      ed.openDetails(id);
      params.delete('event'); setParams(params, { replace: true });
    }
  }, [params, setParams, ed]);

  useEffect(() => setDrawer(false), [loc.pathname]);

  const link = (n: (typeof NAV)[number], compact = false) => (
    <NavLink key={n.to} to={n.to} end={n.to === '/'}
      className={({ isActive }) => clsx('flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200 ease-out',
        isActive ? 'bg-white/10 text-white shadow-[inset_3px_0_0_var(--color-gold-500)] rtl:shadow-[inset_-3px_0_0_var(--color-gold-500)]' : 'text-navy-200 hover:bg-white/5 hover:text-white', compact && 'py-2')}>
      {n.icon}<span className="flex-1">{t(n.key)}</span>
      {n.to === '/notifications' && unread > 0 && <span className="rounded-full bg-gold-500 px-1.5 text-[10px] font-bold text-navy-950">{unread}</span>}
    </NavLink>
  );

  const initials = (profile?.full_name ?? 'DK').replace(/^(د\.|Dr\.?)\s*/i, '').trim().slice(0, 1);

  const sidebar = (
    <div className="flex h-full flex-col bg-navy-900 px-3 py-5 dark:bg-navy-950">
      <div className="mb-6 flex items-center gap-3 px-2">
        <img src="/icon.svg" alt="" className="h-10 w-10" />
        <div className="leading-tight">
          <div className="text-[15px] font-semibold text-white">{t('appName').split('–')[0].trim()}</div>
          <div className="text-xs text-gold-400">{t('appShort')}</div>
        </div>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto">{NAV.map((n) => link(n))}</nav>
      <div className="mt-4 flex items-center gap-3 rounded-xl bg-white/5 p-2.5">
        {profile?.avatar_url ? <img src={profile.avatar_url} alt="" className="h-9 w-9 rounded-full object-cover" /> :
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gold-500 font-semibold text-navy-950">{initials}</div>}
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm text-white">{profile?.full_name}</div>
          <div className="truncate text-[11px] text-navy-300" dir="ltr">{session?.user.email}</div>
        </div>
        <button className="rounded-lg p-1.5 text-navy-300 hover:bg-white/10 hover:text-white" onClick={() => supabase.auth.signOut()} aria-label={t('signOut')} title={t('signOut')}><LogOut size={16} /></button>
      </div>
    </div>
  );

  return (
    <div className="flex h-full">
      <aside className="hidden w-64 shrink-0 lg:block">{sidebar}</aside>

      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setDrawer(false)}>
          <div className="modal-backdrop absolute inset-0 bg-navy-950/50" />
          <div className="drawer-panel absolute inset-y-0 start-0 w-72 max-w-[85%]" onClick={(e) => e.stopPropagation()}>{sidebar}</div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200/70 bg-white/85 px-4 py-2.5 backdrop-blur md:px-6 dark:border-navy-800 dark:bg-navy-950/85">
          <button className="btn-ghost !p-2 lg:hidden" onClick={() => setDrawer(true)} aria-label={t('more')}><Menu size={20} /></button>
          <form className="relative max-w-md flex-1" onSubmit={(e) => { e.preventDefault(); if (q.trim()) nav(`/search?q=${encodeURIComponent(q.trim())}`); }}>
            <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className="input !ps-9 !py-1.5" placeholder={t('searchPlaceholder')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('search')} data-testid="global-search" />
          </form>
          <div className="flex-1" />
          <button className="btn-gold hidden md:inline-flex" onClick={ed.openChooser} data-testid="fab-desktop"><Plus size={17} />{t('addNew')}</button>
          <NavLink to="/notifications" className="relative rounded-xl p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-navy-800" aria-label={t('nav_notifications')}>
            <Bell size={20} key={`bell-${unread}`} className={unread > 0 ? 'bell-ring' : ''} />
            {unread > 0 && <span key={unread} className="badge-pop absolute -top-0.5 end-0 min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] font-bold text-white" data-testid="unread-badge">{unread}</span>}
          </NavLink>
        </header>

        <main className="flex-1 overflow-y-auto px-4 pb-28 pt-5 md:px-6 lg:pb-10"><div key={loc.pathname} className="page-enter">{children}</div></main>
      </div>

      {/* floating add button (mobile) */}
      <button onClick={ed.openChooser} data-testid="fab"
        className="fab-enter fixed bottom-20 end-4 z-30 flex items-center gap-2 rounded-full bg-gold-500 transition-transform duration-150 active:scale-95 px-4 py-3 text-sm font-semibold text-navy-950 shadow-lg shadow-navy-900/20 md:hidden">
        <Plus size={18} />{t('addNew')}
      </button>

      {/* mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden dark:border-navy-800 dark:bg-navy-950">
        {NAV.filter((n) => MOBILE_MAIN.includes(n.to)).map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => clsx('flex flex-col items-center gap-0.5 py-2 text-[10px]', isActive ? 'text-navy-900 dark:text-gold-400' : 'text-slate-400')}>
            {n.icon}<span className="max-w-full truncate px-1">{t(n.key)}</span>
          </NavLink>
        ))}
        <button className="flex flex-col items-center gap-0.5 py-2 text-[10px] text-slate-400" onClick={() => setDrawer((x) => !x)}>
          {drawer ? <X size={19} /> : <Menu size={19} />}<span>{t('more')}</span>
        </button>
      </nav>
      <Toasts />
    </div>
  );
}
