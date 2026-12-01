-- Reminder scheduler: pg_cron calls the dispatch-reminders Edge Function every minute.
-- Secrets (cron_secret, vapid keys, project_url, optional resend_api_key) live in Supabase Vault.
create extension if not exists pg_net;
create extension if not exists pg_cron;

-- Server-only accessor used by the Edge Function (service role).
create or replace function public.get_dispatch_config()
returns table (name text, secret text)
language sql security definer set search_path = '' as $$
  select name, decrypted_secret from vault.decrypted_secrets
   where name in ('cron_secret','vapid_public_key','vapid_private_key','vapid_subject',
                  'resend_api_key','resend_from','whatsapp_token','whatsapp_phone_number_id');
$$;
revoke all on function public.get_dispatch_config() from public, anon, authenticated;
grant execute on function public.get_dispatch_config() to service_role;

select cron.schedule(
  'dispatch-reminders-every-minute',
  '* * * * *',
  $cron$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/dispatch-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $cron$
);

-- keep cron/net history small
select cron.schedule('cleanup-cron-history', '17 3 * * *',
  $c$ delete from cron.job_run_details where end_time < now() - interval '3 days' $c$);
