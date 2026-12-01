import { useState, type FormEvent } from 'react';
import { supabase, errMsg } from '../lib/supabase';
import { useApp, setGuestLanguage } from '../context/AppContext';
import { Field } from '../components/ui';

export function AuthPage({ recovery }: { recovery?: boolean }) {
  const { t, lang } = useApp();
  const [mode, setMode] = useState<'in' | 'up' | 'forgot' | 'reset'>(recovery ? 'reset' : 'in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    if ((mode === 'up' || mode === 'reset') && password.length < 8) { setMsg({ text: t('pwMin'), ok: false }); return; }
    setBusy(true);
    try {
      if (mode === 'in') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else if (mode === 'up') {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { full_name: name.trim() || 'Dr. Khaled' }, emailRedirectTo: window.location.origin } });
        if (error) throw error;
        if (!data.session) { setMsg({ text: t('checkEmail'), ok: true }); setMode('in'); }
      } else if (mode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/?recovery=1` });
        if (error) throw error;
        setMsg({ text: t('resetSent'), ok: true });
      } else {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        setMsg({ text: t('passwordUpdated'), ok: true });
        window.location.replace('/');
      }
    } catch (x) { setMsg({ text: errMsg(x, t('errorGeneric')), ok: false }); }
    setBusy(false);
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-navy-900 p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center text-white">
          <img src="/icon.svg" alt="" className="mx-auto mb-3 h-16 w-16" />
          <h1 className="text-2xl font-semibold">{t('appName')}</h1>
          <p className="mt-2 text-sm text-navy-200">{t('authTagline')}</p>
        </div>
        <form onSubmit={submit} className="card space-y-4 p-6" data-testid="auth-form">
          <h2 className="text-lg font-semibold text-navy-900 dark:text-white">
            {mode === 'in' ? t('signIn') : mode === 'up' ? t('signUp') : mode === 'forgot' ? t('forgot') : t('setNewPassword')}
          </h2>
          {mode === 'up' && <Field label={t('fullName')}><input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="د. خالد" /></Field>}
          {mode !== 'reset' && <Field label={t('email')}><input className="input" type="email" dir="ltr" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} name="email" /></Field>}
          {mode !== 'forgot' && <Field label={mode === 'reset' ? t('s_newPassword') : t('password')}><input className="input" type="password" dir="ltr" required minLength={mode === 'in' ? 1 : 8} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} name="password" /></Field>}
          {msg && <p className={msg.ok ? 'rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700' : 'rounded-lg bg-red-50 p-2 text-sm text-red-700'} role="alert">{msg.text}</p>}
          <button className="btn-primary w-full" disabled={busy} type="submit" data-testid="auth-submit">{busy ? t('loading') : mode === 'in' ? t('signIn') : mode === 'up' ? t('signUp') : mode === 'forgot' ? t('sendReset') : t('save')}</button>
          {mode !== 'reset' && (
            <div className="flex flex-wrap justify-between gap-2 text-sm">
              <button type="button" className="text-navy-600 hover:underline dark:text-gold-400" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setMsg(null); }}>{mode === 'in' ? t('noAccount') : t('haveAccount')}</button>
              {mode === 'in' && <button type="button" className="muted hover:underline" onClick={() => { setMode('forgot'); setMsg(null); }}>{t('forgot')}</button>}
            </div>
          )}
        </form>
        <div className="mt-4 text-center">
          <button className="text-sm text-navy-200 hover:text-white" onClick={() => setGuestLanguage(lang === 'ar' ? 'en' : 'ar')}>{lang === 'ar' ? 'English' : 'العربية'}</button>
        </div>
      </div>
    </div>
  );
}
