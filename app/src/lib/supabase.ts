import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
if (!url || !key) throw new Error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY (see .env.example)');

export const supabase = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } });

/** Turn Supabase/PostgREST errors into a readable message without leaking internals. */
export function errMsg(e: unknown, fallback: string): string {
  const m = (e as { message?: string })?.message ?? '';
  if (/Invalid login credentials/i.test(m)) return 'البريد أو كلمة المرور غير صحيحة / Invalid email or password';
  if (/Email not confirmed/i.test(m)) return 'يرجى تأكيد البريد الإلكتروني أولًا / Please confirm your email first';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'تعذر الاتصال بالخادم / Network error';
  if (/sample data already loaded/i.test(m)) return 'البيانات التجريبية محمّلة بالفعل / Sample data already loaded';
  if (/User already registered/i.test(m)) return 'هذا البريد مسجل بالفعل / Email already registered';
  if (/violates check constraint/i.test(m)) return 'بعض القيم غير صالحة / Some values are invalid';
  return m && m.length < 160 ? m : fallback;
}
