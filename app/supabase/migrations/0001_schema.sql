-- Dr. Khaled – Smart Assistant: core schema
-- All timestamps are timestamptz (stored UTC, displayed in the user's time zone).

-- ---------- profiles (the "users" table; auth lives in auth.users) ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default 'Dr. Khaled' check (char_length(full_name) <= 120),
  avatar_url text,
  language text not null default 'ar' check (language in ('ar','en')),
  timezone text not null default 'Africa/Cairo' check (char_length(timezone) <= 64),
  date_format text not null default 'dd/MM/yyyy' check (date_format in ('dd/MM/yyyy','MM/dd/yyyy','yyyy-MM-dd','d MMMM yyyy')),
  time_format text not null default '12h' check (time_format in ('12h','24h')),
  theme text not null default 'light' check (theme in ('light','dark','system')),
  week_start smallint not null default 6 check (week_start between 0 and 6), -- 6 = Saturday
  day_start time not null default '08:00',
  day_end time not null default '20:00',
  default_calendar_view text not null default 'timeGridWeek'
    check (default_calendar_view in ('timeGridDay','timeGridWeek','dayGridMonth','listWeek')),
  travel_buffer_min integer not null default 45 check (travel_buffer_min between 0 and 480),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- lookup: event categories (global, read-only for users) ----------
create table public.event_categories (
  key text primary key,
  name_ar text not null,
  name_en text not null,
  color text not null,
  sort smallint not null default 0
);
insert into public.event_categories(key,name_ar,name_en,color,sort) values
  ('lecture','محاضرة جامعية','University lecture','#2563eb',1),
  ('academic','نشاط أكاديمي','Academic activity','#7c3aed',2),
  ('meeting','اجتماع / موعد عمل','Work meeting','#ea580c',3),
  ('personal','موعد شخصي','Personal','#16a34a',4);

-- ---------- academic structure ----------
create table public.universities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  campus text check (char_length(campus) <= 200),
  address text check (char_length(address) <= 500),
  phone text check (char_length(phone) <= 60),
  email text check (char_length(email) <= 200),
  website text check (char_length(website) <= 300),
  contact_person text check (char_length(contact_person) <= 200),
  notes text check (char_length(notes) <= 4000),
  color text,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.faculties (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  university_id uuid not null references public.universities(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  faculty_id uuid not null references public.faculties(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  university_id uuid not null references public.universities(id) on delete cascade,
  faculty_id uuid references public.faculties(id) on delete set null,
  department_id uuid references public.departments(id) on delete set null,
  name text not null check (char_length(name) between 1 and 200),
  code text check (char_length(code) <= 50),
  academic_year text check (char_length(academic_year) <= 50),
  student_group text check (char_length(student_group) <= 120),
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  address text check (char_length(address) <= 500),
  university_id uuid references public.universities(id) on delete set null,
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------- recurring series ----------
create table public.recurring_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  freq text not null check (freq in ('daily','weekly','biweekly','monthly','custom')),
  by_weekday smallint[] not null default '{}',  -- 0=Sunday .. 6=Saturday
  start_date date not null,
  end_date date not null,
  start_time time not null,
  end_time time not null,
  timezone text not null default 'Africa/Cairo',
  template jsonb not null default '{}'::jsonb,   -- shared event fields (title, university, room, ...)
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date),
  check (end_date <= start_date + interval '2 years')
);

-- ---------- events ----------
create table public.events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category text not null references public.event_categories(key),
  title text not null check (char_length(title) between 1 and 200),
  description text check (char_length(description) <= 4000),
  notes text check (char_length(notes) <= 4000),
  start_at timestamptz not null,
  end_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled','completed','postponed','cancelled')),
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  mode text not null default 'in_person' check (mode in ('in_person','online')),
  meeting_link text check (char_length(meeting_link) <= 500),
  location text check (char_length(location) <= 300),
  location_id uuid references public.locations(id) on delete set null,
  room text check (char_length(room) <= 120),
  university_id uuid references public.universities(id) on delete set null,
  faculty_id uuid references public.faculties(id) on delete set null,
  department_id uuid references public.departments(id) on delete set null,
  course_id uuid references public.courses(id) on delete set null,
  academic_year text check (char_length(academic_year) <= 50),
  student_group text check (char_length(student_group) <= 120),
  organization text check (char_length(organization) <= 200),
  participants text check (char_length(participants) <= 1000),
  contact_info text check (char_length(contact_info) <= 500),
  reminder_offsets integer[] not null default '{60}', -- minutes before start
  series_id uuid references public.recurring_events(id) on delete cascade,
  is_exception boolean not null default false,   -- occurrence edited individually
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at > start_at),
  check (end_at <= start_at + interval '14 days'),
  check (cardinality(reminder_offsets) <= 10)
);
create index events_user_start_idx on public.events(user_id, start_at);
create index events_series_idx on public.events(series_id);

-- ---------- tasks & day notes ----------
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  description text check (char_length(description) <= 4000),
  due_date date,
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  completed boolean not null default false,
  completed_at timestamptz,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tasks_user_due_idx on public.tasks(user_id, due_date);

create table public.day_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  content text not null default '' check (char_length(content) <= 8000),
  updated_at timestamptz not null default now(),
  unique (user_id, day)
);

-- ---------- notifications ----------
create table public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  in_app boolean not null default true,
  push boolean not null default true,
  email boolean not null default false,
  whatsapp boolean not null default false,
  email_address text check (char_length(email_address) <= 200),
  whatsapp_number text check (char_length(whatsapp_number) <= 30),
  categories text[] not null default '{lecture,academic,meeting,personal}',
  default_offsets integer[] not null default '{1440,60}',
  updated_at timestamptz not null default now()
);

-- scheduled delivery jobs (one per event per offset)
create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  offset_min integer not null,
  fire_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending','processing','sent','failed','skipped')),
  attempts smallint not null default 0,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (event_id, offset_min)
);
create index reminders_due_idx on public.reminders(fire_at) where status = 'pending';

-- delivered notifications (in-app inbox + history)
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid references public.events(id) on delete set null,
  reminder_id uuid references public.reminders(id) on delete set null,
  title text not null,
  body text not null,
  channels text[] not null default '{}',   -- channels actually delivered
  delivery_log jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications(user_id, created_at desc);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

create table public.activity_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  entity text not null,
  entity_id uuid,
  action text not null,
  summary text,
  created_at timestamptz not null default now()
);
create index activity_logs_user_idx on public.activity_logs(user_id, created_at desc);

-- ---------- updated_at ----------
create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

do $$ declare t text; begin
  foreach t in array array['profiles','universities','recurring_events','events','tasks','day_notes','notification_preferences'] loop
    execute format('create trigger %I_touch before update on public.%I for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;

-- ---------- new user bootstrap ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, full_name)
    values (new.id, coalesce(nullif(new.raw_user_meta_data->>'full_name',''), 'Dr. Khaled'));
  insert into public.notification_preferences(user_id, email_address) values (new.id, new.email);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- RLS: every table is owner-only ----------
alter table public.event_categories enable row level security;
create policy "categories readable" on public.event_categories for select to authenticated using (true);

alter table public.profiles enable row level security;
create policy "own profile select" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "own profile update" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

alter table public.notification_preferences enable row level security;
create policy "own prefs select" on public.notification_preferences for select to authenticated using (user_id = (select auth.uid()));
create policy "own prefs update" on public.notification_preferences for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

do $$ declare t text; begin
  foreach t in array array['universities','faculties','departments','courses','locations','recurring_events','events','tasks','day_notes','push_subscriptions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "owner all" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- reminders: users may read their own jobs; only triggers / service role write them
alter table public.reminders enable row level security;
create policy "own reminders read" on public.reminders for select to authenticated using (user_id = (select auth.uid()));

-- notifications: read + mark read + delete own; inserts by service role only
alter table public.notifications enable row level security;
create policy "own notifications read" on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy "own notifications update" on public.notifications for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own notifications delete" on public.notifications for delete to authenticated using (user_id = (select auth.uid()));

alter table public.activity_logs enable row level security;
create policy "own logs read" on public.activity_logs for select to authenticated using (user_id = (select auth.uid()));

-- FK indexes
create index on public.faculties(university_id);
create index on public.departments(faculty_id);
create index on public.courses(university_id);
create index on public.events(university_id);
create index on public.events(course_id);
create index on public.reminders(event_id);
create index on public.notifications(event_id);
