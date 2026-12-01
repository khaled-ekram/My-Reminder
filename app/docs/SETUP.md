# Setup & deployment guide

## 1. What already exists
- Supabase project **dr-khaled-assistant** (`trhrgzygmpuxabjflwxc`, Frankfurt) with all tables, security rules,
  reminder scheduler (runs every minute) and the `dispatch-reminders` function deployed.

## 2. Create Dr. Khaled's account
1. Open the site → "إنشاء حساب" (Create account) → name, email, password (8+ chars).
2. Confirm via the email Supabase sends, then sign in.
3. **Recommended:** Supabase Dashboard → Authentication → Sign In / Providers → turn **off** "Allow new users to sign up",
   so nobody else can register.
4. Supabase Dashboard → Authentication → URL Configuration → set **Site URL** to the real website address
   (so confirmation / password-reset links open the right site).

## 3. Host the website (Vercel or Netlify, free)
- Upload the project (or connect a GitHub repo). Build command `npm run build`, output folder `dist`.
- Environment variables (all public-safe):
  `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_VAPID_PUBLIC_KEY` (values are in `.env`).
- Add a SPA rewrite so deep links work: Netlify → `public/_redirects` with `/* /index.html 200`; Vercel does it automatically for Vite.

## 4. Turn on phone/desktop notifications
- On each device: Settings → Notifications → "تفعيل إشعارات هذا الجهاز", then "إرسال تنبيه تجريبي".
- iPhone: first Share → "Add to Home Screen", open the installed app, then enable notifications (Apple requirement).
- Push needs the site on HTTPS (Vercel/Netlify give this). It does not work from the single-file `index.html`.

## 5. Email reminders (optional)
1. Create a free account at resend.com, verify a sending domain, create an API key.
2. Supabase Dashboard → Edge Functions → Secrets → add `RESEND_API_KEY` (and `RESEND_FROM`, e.g. `Dr. Khaled <reminders@yourdomain.com>`).
3. In the app: Settings → enable Email channel → send a test notification.

## 6. WhatsApp reminders (optional, not configured)
Requires a Meta WhatsApp Business (Cloud API) account. Add secrets `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID`.
Note: Meta only allows free-text messages within 24h of the user messaging you; for reminders outside that window
an approved message template is required — the dispatcher would need a small change to send a template. Untested.
