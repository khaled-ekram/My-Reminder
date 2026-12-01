// Row types mirror the Supabase schema (supabase/migrations). Regenerate with
// the Supabase MCP `generate_typescript_types` or `supabase gen types` if the schema changes.
export type Category = 'lecture' | 'academic' | 'meeting' | 'personal';
export type Status = 'scheduled' | 'completed' | 'postponed' | 'cancelled';
export type Priority = 'low' | 'normal' | 'high' | 'urgent';
export type Mode = 'in_person' | 'online';
export type Freq = 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'custom';

export interface Profile {
  id: string; full_name: string; avatar_url: string | null; language: 'ar' | 'en'; timezone: string;
  date_format: string; time_format: '12h' | '24h'; theme: 'light' | 'dark' | 'system'; week_start: number;
  day_start: string; day_end: string; default_calendar_view: string; travel_buffer_min: number;
}
export interface NotificationPrefs {
  user_id: string; in_app: boolean; push: boolean; email: boolean; whatsapp: boolean;
  email_address: string | null; whatsapp_number: string | null; categories: string[]; default_offsets: number[];
}
export interface University {
  id: string; name: string; campus: string | null; address: string | null; phone: string | null; email: string | null;
  website: string | null; contact_person: string | null; notes: string | null; color: string | null; is_sample: boolean; created_at: string;
}
export interface Faculty { id: string; university_id: string; name: string; is_sample: boolean }
export interface Department { id: string; faculty_id: string; name: string; is_sample: boolean }
export interface Course {
  id: string; university_id: string; faculty_id: string | null; department_id: string | null; name: string;
  code: string | null; academic_year: string | null; student_group: string | null; is_sample: boolean;
}
export interface EventRow {
  id: string; user_id: string; category: Category; title: string; description: string | null; notes: string | null;
  start_at: string; end_at: string; status: Status; priority: Priority; mode: Mode; meeting_link: string | null;
  location: string | null; room: string | null; university_id: string | null; faculty_id: string | null;
  department_id: string | null; course_id: string | null; academic_year: string | null; student_group: string | null;
  organization: string | null; participants: string | null; contact_info: string | null; reminder_offsets: number[];
  series_id: string | null; is_exception: boolean; is_sample: boolean; created_at: string; updated_at: string;
}
export interface Series {
  id: string; freq: Freq; by_weekday: number[]; start_date: string; end_date: string; start_time: string; end_time: string;
  timezone: string; template: Partial<EventRow>; is_sample: boolean;
}
export interface Task {
  id: string; title: string; description: string | null; due_date: string | null; priority: Priority;
  completed: boolean; completed_at: string | null; is_sample: boolean; created_at: string;
}
export interface NotificationRow {
  id: string; event_id: string | null; title: string; body: string; channels: string[];
  delivery_log: Record<string, string>; read_at: string | null; created_at: string;
}
export interface ReminderRow { id: string; event_id: string; offset_min: number; fire_at: string; status: string; sent_at: string | null }
