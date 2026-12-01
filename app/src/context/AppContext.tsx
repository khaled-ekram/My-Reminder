import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { Course, Department, Faculty, NotificationPrefs, Profile, University } from '../lib/types';
import { translate, dicts, type Key } from '../lib/i18n';
import type { FmtPrefs } from '../lib/time';

interface Toast { id: number; text: string; kind: 'ok' | 'error' | 'info' }

interface Ctx {
  session: Session | null;
  authReady: boolean;
  profile: Profile | null;
  prefs: NotificationPrefs | null;
  universities: University[]; faculties: Faculty[]; departments: Department[]; courses: Course[];
  lang: 'ar' | 'en'; tz: string; fmt: FmtPrefs;
  t: (k: Key, vars?: Record<string, string | number>) => string;
  days: string[];
  version: number; bump: () => void;
  reloadProfile: () => Promise<void>; reloadAcademic: () => Promise<void>;
  updateProfile: (p: Partial<Profile>) => Promise<void>;
  updatePrefs: (p: Partial<NotificationPrefs>) => Promise<void>;
  toast: (text: string, kind?: Toast['kind']) => void;
  toasts: Toast[];
  uniName: (id: string | null | undefined) => string;
  facName: (id: string | null | undefined) => string;
}

const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => {
  const c = useContext(AppCtx);
  if (!c) throw new Error('useApp outside provider');
  return c;
};

const LANG_KEY = 'drk.lang';

export function AppProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [universities, setUniversities] = useState<University[]>([]);
  const [faculties, setFaculties] = useState<Faculty[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [version, setVersion] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [guestLang, setGuestLang] = useState<'ar' | 'en'>(() => (localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'ar'));

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setAuthReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const uid = session?.user.id;

  const reloadProfile = useCallback(async () => {
    if (!uid) return;
    const [p, n] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', uid).single(),
      supabase.from('notification_preferences').select('*').eq('user_id', uid).single(),
    ]);
    if (p.data) setProfile({ ...(p.data as Profile), day_start: p.data.day_start.slice(0, 5), day_end: p.data.day_end.slice(0, 5) });
    if (n.data) setPrefs(n.data as NotificationPrefs);
  }, [uid]);

  const reloadAcademic = useCallback(async () => {
    if (!uid) return;
    const [u, f, d, c] = await Promise.all([
      supabase.from('universities').select('*').order('name'),
      supabase.from('faculties').select('*').order('name'),
      supabase.from('departments').select('*').order('name'),
      supabase.from('courses').select('*').order('name'),
    ]);
    setUniversities((u.data ?? []) as University[]);
    setFaculties((f.data ?? []) as Faculty[]);
    setDepartments((d.data ?? []) as Department[]);
    setCourses((c.data ?? []) as Course[]);
  }, [uid]);

  useEffect(() => {
    if (uid) { reloadProfile(); reloadAcademic(); }
    else { setProfile(null); setPrefs(null); setUniversities([]); }
  }, [uid, reloadProfile, reloadAcademic]);

  const lang: 'ar' | 'en' = profile?.language ?? guestLang;
  const tz = profile?.timezone ?? 'Africa/Cairo';

  // document direction, language and theme
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = translate(lang, 'appName');
    localStorage.setItem(LANG_KEY, lang);
  }, [lang]);
  useEffect(() => {
    const theme = profile?.theme ?? 'light';
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.classList.toggle('dark', dark);
    };
    apply();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [profile?.theme]);

  const toast = useCallback((text: string, kind: Toast['kind'] = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts((x) => [...x, { id, text, kind }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), kind === 'error' ? 6000 : 3500);
  }, []);

  const updateProfile = useCallback(async (p: Partial<Profile>) => {
    if (!uid) return;
    if (p.language && !profile) setGuestLang(p.language);
    const { error } = await supabase.from('profiles').update(p).eq('id', uid);
    if (error) throw error;
    await reloadProfile();
  }, [uid, profile, reloadProfile]);

  const updatePrefs = useCallback(async (p: Partial<NotificationPrefs>) => {
    if (!uid) return;
    const { error } = await supabase.from('notification_preferences').update(p).eq('user_id', uid);
    if (error) throw error;
    await reloadProfile();
  }, [uid, reloadProfile]);

  const value = useMemo<Ctx>(() => ({
    session, authReady, profile, prefs, universities, faculties, departments, courses, lang, tz,
    fmt: { tz, lang, timeFormat: profile?.time_format ?? '12h', dateFormat: profile?.date_format ?? 'dd/MM/yyyy' },
    t: (k, v) => translate(lang, k, v),
    days: dicts[lang].days,
    version, bump: () => setVersion((v) => v + 1),
    reloadProfile, reloadAcademic, updateProfile, updatePrefs, toast, toasts,
    uniName: (id) => universities.find((u) => u.id === id)?.name ?? '',
    facName: (id) => faculties.find((f) => f.id === id)?.name ?? '',
  }), [session, authReady, profile, prefs, universities, faculties, departments, courses, lang, tz, version, reloadProfile, reloadAcademic, updateProfile, updatePrefs, toast, toasts]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function setGuestLanguage(l: 'ar' | 'en') {
  localStorage.setItem(LANG_KEY, l);
  window.location.reload();
}
