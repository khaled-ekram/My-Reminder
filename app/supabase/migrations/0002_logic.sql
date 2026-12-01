-- Reminder scheduling, ownership checks, activity log, realtime, storage

-- ---------- ownership validation: referenced rows must belong to the same user ----------
create or replace function public.check_event_refs() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.university_id is not null and not exists (select 1 from public.universities where id = new.university_id and user_id = new.user_id) then
    raise exception 'university not found' using errcode = '23503'; end if;
  if new.faculty_id is not null and not exists (select 1 from public.faculties where id = new.faculty_id and user_id = new.user_id) then
    raise exception 'faculty not found' using errcode = '23503'; end if;
  if new.department_id is not null and not exists (select 1 from public.departments where id = new.department_id and user_id = new.user_id) then
    raise exception 'department not found' using errcode = '23503'; end if;
  if new.course_id is not null and not exists (select 1 from public.courses where id = new.course_id and user_id = new.user_id) then
    raise exception 'course not found' using errcode = '23503'; end if;
  if new.series_id is not null and not exists (select 1 from public.recurring_events where id = new.series_id and user_id = new.user_id) then
    raise exception 'series not found' using errcode = '23503'; end if;
  if new.location_id is not null and not exists (select 1 from public.locations where id = new.location_id and user_id = new.user_id) then
    raise exception 'location not found' using errcode = '23503'; end if;
  return new;
end $$;
create trigger events_check_refs before insert or update on public.events for each row execute function public.check_event_refs();

create or replace function public.check_parent_university() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.universities where id = new.university_id and user_id = new.user_id) then
    raise exception 'university not found' using errcode = '23503'; end if;
  return new;
end $$;
create trigger faculties_check before insert or update on public.faculties for each row execute function public.check_parent_university();
create trigger courses_check before insert or update on public.courses for each row execute function public.check_parent_university();

create or replace function public.check_parent_faculty() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.faculties where id = new.faculty_id and user_id = new.user_id) then
    raise exception 'faculty not found' using errcode = '23503'; end if;
  return new;
end $$;
create trigger departments_check before insert or update on public.departments for each row execute function public.check_parent_faculty();

-- ---------- reminder jobs follow the event automatically ----------
create or replace function public.sync_event_reminders() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.reminders where event_id = new.id and status = 'pending';
  if new.status in ('scheduled','postponed') then
    insert into public.reminders(user_id, event_id, offset_min, fire_at)
    select new.user_id, new.id, o, new.start_at - make_interval(mins => o)
    from (select distinct unnest(new.reminder_offsets) as o) s
    where o between 0 and 43200 and new.start_at - make_interval(mins => o) > now()
    on conflict (event_id, offset_min) do update
      set fire_at = excluded.fire_at, status = 'pending', attempts = 0, last_error = null, sent_at = null
      where public.reminders.status <> 'processing';
  end if;
  return new;
end $$;
create trigger events_sync_reminders
  after insert or update of start_at, reminder_offsets, status on public.events
  for each row execute function public.sync_event_reminders();

-- Called only by the dispatcher Edge Function (service role).
create or replace function public.claim_due_reminders(p_limit integer default 100)
returns table (
  reminder_id uuid, user_id uuid, event_id uuid, offset_min integer, fire_at timestamptz,
  title text, category text, start_at timestamptz, end_at timestamptz, location text, room text,
  mode text, meeting_link text, organization text, university_name text, faculty_name text,
  language text, timezone text, time_format text, full_name text,
  pref_in_app boolean, pref_push boolean, pref_email boolean, pref_whatsapp boolean,
  email_address text, whatsapp_number text, categories text[]
)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  -- recover jobs stuck in processing (crashed run)
  update public.reminders set status = 'pending'
   where status = 'processing' and fire_at < now() - interval '10 minutes' and attempts < 3;
  -- reminders whose event already started are no longer useful
  update public.reminders r set status = 'skipped', last_error = 'event already started'
    from public.events e
   where r.event_id = e.id and r.status = 'pending' and e.start_at <= now();

  return query
  with due as (
    select r.id from public.reminders r
     where r.status = 'pending' and r.fire_at <= now()
     order by r.fire_at limit p_limit
     for update skip locked
  ), claimed as (
    update public.reminders r set status = 'processing', attempts = r.attempts + 1
      from due where r.id = due.id
    returning r.*
  )
  select c.id, c.user_id, c.event_id, c.offset_min, c.fire_at,
         e.title, e.category, e.start_at, e.end_at, e.location, e.room, e.mode, e.meeting_link, e.organization,
         u.name, f.name,
         p.language, p.timezone, p.time_format, p.full_name,
         np.in_app, np.push, np.email, np.whatsapp, np.email_address, np.whatsapp_number, np.categories
    from claimed c
    join public.events e on e.id = c.event_id
    join public.profiles p on p.id = c.user_id
    join public.notification_preferences np on np.user_id = c.user_id
    left join public.universities u on u.id = e.university_id
    left join public.faculties f on f.id = e.faculty_id;
end $$;
revoke all on function public.claim_due_reminders(integer) from public, anon, authenticated;
grant execute on function public.claim_due_reminders(integer) to service_role;

-- ---------- activity log ----------
create or replace function public.log_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare j jsonb; act text;
begin
  if tg_op = 'DELETE' then j := to_jsonb(old); act := 'deleted';
  elsif tg_op = 'INSERT' then j := to_jsonb(new); act := 'created';
  else j := to_jsonb(new); act := 'updated'; end if;
  -- the user row itself is gone during account deletion
  if not exists (select 1 from auth.users where id = (j->>'user_id')::uuid) then return null; end if;
  insert into public.activity_logs(user_id, entity, entity_id, action, summary)
  values ((j->>'user_id')::uuid, tg_table_name, (j->>'id')::uuid, act, coalesce(j->>'title', j->>'name'));
  return null;
end $$;
create trigger events_log after insert or update or delete on public.events for each row execute function public.log_activity();
create trigger tasks_log after insert or update or delete on public.tasks for each row execute function public.log_activity();
create trigger universities_log after insert or update or delete on public.universities for each row execute function public.log_activity();

-- ---------- realtime for the in-app bell ----------
alter publication supabase_realtime add table public.notifications;

-- ---------- avatars storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;
create policy "avatar insert own" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatar update own" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatar delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
