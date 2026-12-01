# Dr. Khaled – Smart Assistant

Personal academic & life scheduler for one professor (Arabic-first, RTL; English toggle).

## Stack
- Frontend: React 19 + TypeScript + Vite + Tailwind v4, FullCalendar 6, Recharts, react-router 7
- Backend: Supabase project `trhrgzygmpuxabjflwxc` (eu-central-1) — Postgres + Auth + RLS + Storage + Edge Functions
- Reminders: DB trigger writes `reminders` jobs → `pg_cron` (every minute) → `net.http_post` → Edge Function
  `dispatch-reminders` → in-app (`notifications` + Realtime), Web Push (VAPID), email (Resend, if key), WhatsApp (if configured)
- Secrets live in Supabase Vault (`cron_secret`, `vapid_public_key`, `vapid_private_key`, `project_url`,
  optional `resend_api_key`, `resend_from`, `whatsapp_token`, `whatsapp_phone_number_id`). Edge Function env vars with
  the same names (UPPERCASE) override Vault.

## Layout
- `src/lib/` – pure logic (`recurrence.ts`, `conflicts.ts`, `time.ts`), data API (`api.ts`), i18n, push, export
- `src/context/` – `AppContext` (auth, profile, lists, i18n, toasts), `EditorContext` (all modals: add/edit/details/reschedule/task/confirm)
- `src/components/` – shared UI, `EventForm` (smart form + conflict check), `EventDetails` (quick actions)
- `src/pages/` – one file per screen
- `supabase/migrations/` – schema (apply in order); `supabase/functions/dispatch-reminders/` – dispatcher
- `public/sw.js` – service worker for push

## Commands
- `npm install` · `npm run dev` · `npm test` (vitest) · `npm run typecheck` · `npm run build` (→ dist/)
- `npm run build:single` → `dist-single/index.html`, one self-contained file (HashRouter when opened from disk; no push there)

## Conventions
- All timestamps `timestamptz`; display via `fmt*` helpers in the user's time zone (default Africa/Cairo, has DST).
- Recurring series = `recurring_events` rule + materialised `events` rows (`series_id`); edited occurrences set `is_exception`.
- Every user table has RLS `user_id = auth.uid()`; triggers also check referenced rows belong to the same user.
- Sample data rows have `is_sample = true` (RPC `load_sample_data` / `clear_sample_data`).
- Validate input with zod in the UI + CHECK constraints in DB. Errors shown via `errMsg()`.
- Never commit `.env`; only the publishable key + VAPID public key go to the browser.

## Safety / privacy
- Personal schedule data: owner-only via RLS; no service-role key in frontend; Vault for server secrets.
- Recommend disabling public sign-ups in Supabase Auth after Dr. Khaled's account exists.
- Egyptian Personal Data Protection Law (Law 151/2020) applies to personal data stored about third parties (participants, contacts).
