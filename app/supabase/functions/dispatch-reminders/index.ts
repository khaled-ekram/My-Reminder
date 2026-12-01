// Reminder dispatcher. Called every minute by pg_cron (header x-cron-secret),
// or by a signed-in user with {"test": true} to send themselves a test notification.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { buildReminder } from './message.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

// Config: Edge Function env vars win; otherwise read from Supabase Vault (server-only RPC).
const cfg: Record<string, string> = {};
let cfgLoadedAt = 0;
async function loadConfig() {
  if (Date.now() - cfgLoadedAt < 5 * 60_000) return;
  const { data, error } = await db.rpc('get_dispatch_config');
  if (error) throw error;
  for (const k of Object.keys(cfg)) delete cfg[k];
  for (const row of data ?? []) cfg[row.name] = row.secret;
  const env = (k: string) => Deno.env.get(k.toUpperCase());
  for (const k of ['cron_secret','vapid_public_key','vapid_private_key','vapid_subject','resend_api_key','resend_from','whatsapp_token','whatsapp_phone_number_id']) {
    if (env(k)) cfg[k] = env(k)!;
  }
  if (cfg.vapid_public_key && cfg.vapid_private_key) {
    webpush.setVapidDetails(cfg.vapid_subject || 'mailto:reminders@example.com', cfg.vapid_public_key, cfg.vapid_private_key);
  }
  cfgLoadedAt = Date.now();
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

type Log = Record<string, string>;

async function sendPush(userId: string, payload: Record<string, unknown>, log: Log): Promise<boolean> {
  if (!(cfg.vapid_public_key && cfg.vapid_private_key)) { log.push = 'not configured'; return false; }
  const { data: subs } = await db.from('push_subscriptions').select('*').eq('user_id', userId);
  if (!subs?.length) { log.push = 'no subscribed devices'; return false; }
  let ok = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 3600 });
      ok++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.from('push_subscriptions').delete().eq('id', s.id);
      log[`push_${s.id.slice(0, 8)}`] = `error ${code ?? ''}`.trim();
    }
  }
  log.push = `${ok}/${subs.length} devices`;
  return ok > 0;
}

async function sendEmail(to: string | null, title: string, body: string, log: Log): Promise<boolean> {
  if (!cfg.resend_api_key) { log.email = 'not configured'; return false; }
  if (!to) { log.email = 'no address'; return false; }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.resend_api_key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: cfg.resend_from || 'Dr. Khaled Assistant <onboarding@resend.dev>', to: [to], subject: title, text: body }),
  });
  log.email = res.ok ? 'sent' : `error ${res.status}`;
  return res.ok;
}

async function sendWhatsApp(to: string | null, body: string, log: Log): Promise<boolean> {
  if (!cfg.whatsapp_token || !cfg.whatsapp_phone_number_id) { log.whatsapp = 'not configured'; return false; }
  if (!to) { log.whatsapp = 'no number'; return false; }
  const res = await fetch(`https://graph.facebook.com/v20.0/${cfg.whatsapp_phone_number_id}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.whatsapp_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: to.replace(/\D/g, ''), type: 'text', text: { body } }),
  });
  log.whatsapp = res.ok ? 'sent' : `error ${res.status}`;
  return res.ok;
}

async function dispatchDue() {
  const { data: due, error } = await db.rpc('claim_due_reminders', { p_limit: 100 });
  if (error) throw error;
  const results = { claimed: due?.length ?? 0, sent: 0, skipped: 0, failed: 0 };
  for (const r of due ?? []) {
    try {
      if (!r.categories?.includes(r.category)) {
        await db.from('reminders').update({ status: 'skipped', last_error: 'category muted' }).eq('id', r.reminder_id);
        results.skipped++; continue;
      }
      const msg = buildReminder(r);
      const log: Log = {};
      const channels: string[] = [];
      if (r.pref_in_app) channels.push('in_app');
      if (r.pref_push && await sendPush(r.user_id, { title: msg.title, body: msg.body, url: `/?event=${r.event_id}`, tag: r.reminder_id }, log)) channels.push('push');
      if (r.pref_email && await sendEmail(r.email_address, msg.title, msg.body, log)) channels.push('email');
      if (r.pref_whatsapp && await sendWhatsApp(r.whatsapp_number, msg.body, log)) channels.push('whatsapp');
      await db.from('notifications').insert({
        user_id: r.user_id, event_id: r.event_id, reminder_id: r.reminder_id,
        title: msg.title, body: msg.body, channels, delivery_log: log,
      });
      await db.from('reminders').update({ status: 'sent', sent_at: new Date().toISOString(), last_error: null }).eq('id', r.reminder_id);
      results.sent++;
    } catch (e) {
      console.error('reminder failed', r.reminder_id, (e as Error).message);
      await db.from('reminders').update({ status: 'pending', last_error: String((e as Error).message).slice(0, 300) }).eq('id', r.reminder_id);
      results.failed++;
    }
  }
  return results;
}

async function sendTest(userId: string) {
  const [{ data: p }, { data: np }] = await Promise.all([
    db.from('profiles').select('*').eq('id', userId).single(),
    db.from('notification_preferences').select('*').eq('user_id', userId).single(),
  ]);
  const ar = p?.language !== 'en';
  const title = ar ? 'تنبيه تجريبي' : 'Test notification';
  const body = ar ? 'نظام التنبيهات يعمل. ستصلك التذكيرات بهذه الطريقة.' : 'Notifications are working. Your reminders will arrive like this.';
  const log: Log = {};
  const channels = ['in_app'];
  if (np?.push && await sendPush(userId, { title, body, url: '/notifications', tag: 'test' }, log)) channels.push('push');
  if (np?.email && await sendEmail(np.email_address, title, body, log)) channels.push('email');
  if (np?.whatsapp && await sendWhatsApp(np.whatsapp_number, body, log)) channels.push('whatsapp');
  await db.from('notifications').insert({ user_id: userId, title, body, channels, delivery_log: log });
  return { channels, log };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: { code: 'method_not_allowed', message: 'POST only' } }, 405);
  try {
    await loadConfig();
    const given = req.headers.get('x-cron-secret');
    if (given && cfg.cron_secret && given === cfg.cron_secret) {
      return json(await dispatchDue());
    }
    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: { user } } = token ? await db.auth.getUser(token) : { data: { user: null } };
    if (!user) return json({ error: { code: 'unauthorized', message: 'Not allowed' } }, 401);
    const body = await req.json().catch(() => ({}));
    if (body?.test === true) return json(await sendTest(user.id));
    return json({ error: { code: 'bad_request', message: 'Unknown action' } }, 400);
  } catch (e) {
    console.error('dispatch error', (e as Error).message);
    return json({ error: { code: 'internal', message: 'Dispatch failed' } }, 500);
  }
});
