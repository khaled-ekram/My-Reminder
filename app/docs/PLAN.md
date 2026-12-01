# Plan & status

Goal: Dr. Khaled's personal digital secretary — lectures across universities, work and personal appointments,
tasks, conflict detection and reliable reminders.

## Phases
- [x] 1 UI: dashboard, navigation (sidebar + mobile), calendar (day/week/month/agenda, drag & drop), appointment management
- [x] 2 Database (13+ tables, RLS) + email/password auth
- [x] 3 Recurring lectures (daily/weekly/bi-weekly/monthly/custom days; edit one / series; cancel one / future) + conflict & travel-time detection with suggested slots
- [x] 4 Backend reminders: trigger → jobs → pg_cron → Edge Function → in-app (realtime) + Web Push; email via Resend once key added
- [x] 5 Reports (6 charts), PDF + Excel export, global search with filters
- [x] 6 Tests: 19 unit tests (recurrence, DST, conflicts, reminder text) + browser walkthrough of every screen (desktop + iPhone size)

## Not yet done / decisions needed
- Email: needs Resend API key + verified domain. WhatsApp: needs Meta Business account (+ template support).
- Push delivery to a real phone/browser must be confirmed by Dr. Khaled on his device (the server side is deployed; this
  test environment's headless browser cannot receive push).
- Hosting (Vercel/Netlify) — see SETUP.md.

## Data entities
profiles (users), universities, faculties, departments, courses, locations, event_categories, recurring_events, events,
tasks, day_notes, notification_preferences, reminders (jobs), notifications (history), push_subscriptions, activity_logs.
