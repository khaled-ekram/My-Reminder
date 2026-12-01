-- Trigger functions are internal; do not expose them through the REST API.
revoke execute on function public.check_event_refs(), public.check_parent_faculty(), public.check_parent_university(),
  public.handle_new_user(), public.log_activity(), public.sync_event_reminders(), public.touch_updated_at() from public, anon, authenticated;
