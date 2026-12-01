import { useEffect, useState, type ReactNode } from 'react';
import { Upload, BellRing, Database, KeyRound, LogOut } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useEditor } from '../context/EditorContext';
import { supabase, errMsg } from '../lib/supabase';
import { PageHeader, Field } from '../components/ui';
import { REMINDER_PRESETS } from '../components/EventForm';
import { offsetLabel } from '../lib/time';
import { pushState, enablePush, disablePush, sendTestNotification, type PushState } from '../lib/push';
import type { Profile } from '../lib/types';
import type { Key } from '../lib/i18n';

const Section = ({ id, title, children }: { id?: string; title: string; children: ReactNode }) => (
  <section id={id} className="card scroll-mt-20 p-5"><h2 className="mb-4 font-semibold text-navy-900 dark:text-white">{title}</h2>{children}</section>
);

export function SettingsPage() {
  const app = useApp();
  const { t, profile, prefs, lang, days, session } = app;
  const ed = useEditor();
  const [name, setName] = useState(profile?.full_name ?? '');
  const [push, setPush] = useState<PushState>('off');
  const [busy, setBusy] = useState('');
  const [pw, setPw] = useState('');
  const [email, setEmail] = useState(prefs?.email_address ?? '');
  const [wa, setWa] = useState(prefs?.whatsapp_number ?? '');

  useEffect(() => { pushState().then(setPush); }, []);
  useEffect(() => { setName(profile?.full_name ?? ''); }, [profile?.full_name]);
  useEffect(() => { setEmail(prefs?.email_address ?? ''); setWa(prefs?.whatsapp_number ?? ''); }, [prefs?.email_address, prefs?.whatsapp_number]);
  useEffect(() => { if (location.hash) document.querySelector(location.hash)?.scrollIntoView(); }, []);

  if (!profile || !prefs) return null;

  async function act(key: string, fn: () => Promise<unknown>, ok?: string) {
    setBusy(key);
    try { await fn(); if (ok) app.toast(ok); } catch (x) { app.toast(errMsg(x, t('errorGeneric')), 'error'); }
    setBusy('');
  }
  const upd = (p: Partial<Profile>) => act('p', () => app.updateProfile(p), t('saved'));

  async function uploadAvatar(f: File) {
    if (f.size > 2 * 1024 * 1024 || !/^image\/(png|jpeg|webp)$/.test(f.type)) { app.toast('PNG/JPG/WEBP ≤ 2MB', 'error'); return; }
    await act('avatar', async () => {
      const path = `${session!.user.id}/avatar-${Date.now()}.${f.type.split('/')[1]}`;
      const { error } = await supabase.storage.from('avatars').upload(path, f, { upsert: true, contentType: f.type });
      if (error) throw error;
      const { data } = supabase.storage.from('avatars').getPublicUrl(path);
      await app.updateProfile({ avatar_url: data.publicUrl });
    }, t('saved'));
  }

  const tzs = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? ['Africa/Cairo', 'UTC'];

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader title={t('settings')} />

      <Section title={t('s_profile')}>
        <div className="flex flex-wrap items-center gap-4">
          {profile.avatar_url ? <img src={profile.avatar_url} alt="" className="h-16 w-16 rounded-full object-cover" /> :
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gold-500 text-xl font-semibold text-navy-950">{profile.full_name.replace(/^(د\.|Dr\.?)\s*/i, '').slice(0, 1)}</div>}
          <label className="btn-outline cursor-pointer"><Upload size={15} />{t('s_uploadPhoto')}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && uploadAvatar(e.target.files[0])} />
          </label>
        </div>
        <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) upd({ full_name: name.trim().slice(0, 120) }); }}>
          <Field label={t('s_fullName')} className="flex-1"><input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} name="full-name" /></Field>
          <button className="btn-primary self-end" disabled={busy === 'p'}>{t('save')}</button>
        </form>
      </Section>

      <Section title={t('s_prefs')}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('s_language')}>
            <select className="input" value={lang} onChange={(e) => upd({ language: e.target.value as 'ar' | 'en' })} data-testid="lang-select">
              <option value="ar">العربية</option><option value="en">English</option>
            </select>
          </Field>
          <Field label={t('s_timezone')}>
            <select className="input" value={profile.timezone} onChange={(e) => upd({ timezone: e.target.value })} dir="ltr">
              {tzs.map((z) => <option key={z} value={z}>{z}</option>)}
            </select>
          </Field>
          <Field label={t('s_dateFormat')}>
            <select className="input" value={profile.date_format} onChange={(e) => upd({ date_format: e.target.value })} dir="ltr">
              {['dd/MM/yyyy', 'MM/dd/yyyy', 'yyyy-MM-dd', 'd MMMM yyyy'].map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </Field>
          <Field label={t('s_timeFormat')}>
            <select className="input" value={profile.time_format} onChange={(e) => upd({ time_format: e.target.value as '12h' | '24h' })}>
              <option value="12h">12h (2:30 PM)</option><option value="24h">24h (14:30)</option>
            </select>
          </Field>
          <Field label={t('s_theme')}>
            <select className="input" value={profile.theme} onChange={(e) => upd({ theme: e.target.value as Profile['theme'] })} data-testid="theme-select">
              <option value="light">{t('th_light')}</option><option value="dark">{t('th_dark')}</option><option value="system">{t('th_system')}</option>
            </select>
          </Field>
        </div>
      </Section>

      <Section title={t('s_calendar')}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('s_weekStart')}>
            <select className="input" value={profile.week_start} onChange={(e) => upd({ week_start: Number(e.target.value) })}>
              {days.map((d, i) => <option key={i} value={i}>{d}</option>)}
            </select>
          </Field>
          <Field label={t('s_defaultView')}>
            <select className="input" value={profile.default_calendar_view} onChange={(e) => upd({ default_calendar_view: e.target.value })}>
              <option value="timeGridDay">{t('v_day')}</option><option value="timeGridWeek">{t('v_week')}</option><option value="dayGridMonth">{t('v_month')}</option><option value="listWeek">{t('v_agenda')}</option>
            </select>
          </Field>
          <Field label={t('s_dayStart')}><input type="time" className="input" defaultValue={profile.day_start} onBlur={(e) => e.target.value && e.target.value !== profile.day_start && upd({ day_start: e.target.value })} /></Field>
          <Field label={t('s_dayEnd')}><input type="time" className="input" defaultValue={profile.day_end} onBlur={(e) => e.target.value && e.target.value !== profile.day_end && upd({ day_end: e.target.value })} /></Field>
          <Field label={t('s_travel')} hint={t('s_travelHint')}>
            <input type="number" min={0} max={480} className="input" defaultValue={profile.travel_buffer_min}
              onBlur={(e) => { const n = Math.max(0, Math.min(480, Math.round(Number(e.target.value)))); if (n !== profile.travel_buffer_min) upd({ travel_buffer_min: n }); }} />
          </Field>
        </div>
      </Section>

      <Section id="notifications" title={t('s_notifications')}>
        <div className="mb-4 rounded-xl bg-slate-50 p-3 text-sm dark:bg-navy-950/50">
          <div className="mb-2 flex items-center gap-2 font-medium"><BellRing size={16} />{push === 'on' ? t('s_pushOn') : push === 'denied' ? t('s_pushDenied') : push === 'unsupported' ? t('s_pushUnsupported') : t('s_pushOff')}</div>
          <div className="flex flex-wrap gap-2">
            {push === 'off' && <button className="btn-primary btn-sm" disabled={!!busy} onClick={() => act('push', async () => setPush(await enablePush()))} data-testid="enable-push">{t('s_pushEnable')}</button>}
            {push === 'on' && <button className="btn-outline btn-sm" disabled={!!busy} onClick={() => act('push', async () => setPush(await disablePush()))}>{t('s_pushDisable')}</button>}
            <button className="btn-outline btn-sm" disabled={!!busy} data-testid="test-notification" onClick={() => act('test', async () => {
              const r = await sendTestNotification();
              app.toast(`${t('s_testSent')}: ${r.channels.map((c) => t(`ch_${c}` as Key)).join('، ')}`);
              app.bump();
            })}>{t('s_test')}</button>
          </div>
        </div>
        <div className="space-y-2">
          {(['in_app', 'push', 'email', 'whatsapp'] as const).map((c) => (
            <label key={c} className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 px-3 py-2 dark:border-navy-800">
              <span className="text-sm">{t(`ch_${c}` as Key)}
                {c === 'email' && <span className="block text-[11px] muted">{t('s_emailNote')}</span>}
                {c === 'whatsapp' && <span className="block text-[11px] muted">{t('s_waNote')}</span>}
              </span>
              <input type="checkbox" className="h-4 w-4 accent-navy-900" checked={prefs[c]} onChange={(e) => act('prefs', () => app.updatePrefs({ [c]: e.target.checked }), t('saved'))} data-testid={`ch-${c}`} />
            </label>
          ))}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label={t('s_emailAddr')}><input className="input" dir="ltr" type="email" value={email} onChange={(e) => setEmail(e.target.value)} onBlur={() => email !== (prefs.email_address ?? '') && act('prefs', () => app.updatePrefs({ email_address: email.trim() || null }), t('saved'))} maxLength={200} /></Field>
          <Field label={t('s_whatsappNum')}><input className="input" dir="ltr" placeholder="+20…" value={wa} onChange={(e) => setWa(e.target.value.replace(/[^\d+ ]/g, ''))} onBlur={() => wa !== (prefs.whatsapp_number ?? '') && act('prefs', () => app.updatePrefs({ whatsapp_number: wa.trim() || null }), t('saved'))} maxLength={30} /></Field>
        </div>
        <div className="mt-4">
          <span className="label">{t('s_defaultReminders')}</span>
          <div className="flex flex-wrap gap-1.5">
            {REMINDER_PRESETS.map((m) => {
              const on = prefs.default_offsets.includes(m);
              return <button key={m} aria-pressed={on} onClick={() => act('prefs', () => app.updatePrefs({ default_offsets: on ? prefs.default_offsets.filter((x) => x !== m) : [...prefs.default_offsets, m] }))}
                className={`rounded-lg border px-2.5 py-1 text-xs ${on ? 'border-gold-500 bg-gold-300/30' : 'border-slate-200 dark:border-navy-700'}`}>{offsetLabel(m, lang)}</button>;
            })}
          </div>
        </div>
        <div className="mt-4">
          <span className="label">{t('s_categories')}</span>
          <div className="flex flex-wrap gap-3">
            {(['lecture', 'academic', 'meeting', 'personal'] as const).map((c) => (
              <label key={c} className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="accent-navy-900" checked={prefs.categories.includes(c)}
                onChange={(e) => act('prefs', () => app.updatePrefs({ categories: e.target.checked ? [...prefs.categories, c] : prefs.categories.filter((x) => x !== c) }))} />{t(`cat_${c}`)}</label>
            ))}
          </div>
        </div>
      </Section>

      <Section title={t('s_sample')}>
        <p className="mb-3 text-sm muted">{t('s_sampleHint')}</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn-outline" disabled={!!busy} data-testid="load-sample" onClick={() => act('sample', async () => { const { error } = await supabase.rpc('load_sample_data'); if (error) throw error; await app.reloadAcademic(); app.bump(); }, t('s_sampleLoaded'))}><Database size={15} />{t('s_loadSample')}</button>
          <button className="btn-outline !text-red-600" disabled={!!busy} data-testid="clear-sample" onClick={async () => {
            if (await ed.confirm(`${t('s_clearSample')}?`, true)) act('sample', async () => { const { error } = await supabase.rpc('clear_sample_data'); if (error) throw error; await app.reloadAcademic(); app.bump(); }, t('s_sampleCleared'));
          }}>{t('s_clearSample')}</button>
        </div>
      </Section>

      <Section title={t('s_account')}>
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => {
          e.preventDefault();
          if (pw.length < 8) { app.toast(t('pwMin'), 'error'); return; }
          act('pw', async () => { const { error } = await supabase.auth.updateUser({ password: pw }); if (error) throw error; setPw(''); }, t('passwordUpdated'));
        }}>
          <Field label={t('s_newPassword')} className="min-w-56 flex-1"><input type="password" className="input" dir="ltr" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" minLength={8} /></Field>
          <button className="btn-outline" disabled={busy === 'pw'}><KeyRound size={15} />{t('s_changePassword')}</button>
        </form>
        <button className="btn-ghost mt-4 !text-red-600" onClick={() => supabase.auth.signOut()}><LogOut size={15} />{t('signOut')}</button>
      </Section>
    </div>
  );
}
