-- Sample data for trying the app. Every row is flagged is_sample = true
-- so it can be removed in one click without touching real data.
create or replace function public.load_sample_data() returns void
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  u1 uuid; u2 uuid; f1 uuid; f2 uuid; d1 uuid; c1 uuid; c2 uuid; s1 uuid; s2 uuid;
  tz text;
  today date;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if exists (select 1 from public.universities where user_id = uid and is_sample) then
    raise exception 'sample data already loaded';
  end if;
  select timezone into tz from public.profiles where id = uid;
  tz := coalesce(tz, 'Africa/Cairo');
  today := (now() at time zone tz)::date;

  insert into public.universities(user_id,name,campus,address,phone,notes,is_sample)
    values (uid,'جامعة القاهرة (تجريبي)','الحرم الرئيسي - الجيزة','شارع الجامعة، الجيزة','0200000000','بيانات تجريبية',true) returning id into u1;
  insert into public.universities(user_id,name,campus,address,notes,is_sample)
    values (uid,'جامعة عين شمس (تجريبي)','العباسية','العباسية، القاهرة','بيانات تجريبية',true) returning id into u2;
  insert into public.faculties(user_id,university_id,name,is_sample) values (uid,u1,'كلية التجارة',true) returning id into f1;
  insert into public.faculties(user_id,university_id,name,is_sample) values (uid,u2,'كلية التجارة',true) returning id into f2;
  insert into public.departments(user_id,faculty_id,name,is_sample) values (uid,f1,'قسم إدارة الأعمال',true) returning id into d1;
  insert into public.courses(user_id,university_id,faculty_id,department_id,name,code,academic_year,student_group,is_sample)
    values (uid,u1,f1,d1,'مبادئ الإدارة','BA101','2026/2027','الفرقة الأولى',true) returning id into c1;
  insert into public.courses(user_id,university_id,faculty_id,name,code,academic_year,student_group,is_sample)
    values (uid,u2,f2,'الإدارة الاستراتيجية','SM401','2026/2027','الفرقة الرابعة',true) returning id into c2;

  -- Weekly series: Sunday + Tuesday 10:00-12:00 at University 1, for 8 weeks
  insert into public.recurring_events(user_id,freq,by_weekday,start_date,end_date,start_time,end_time,timezone,template,is_sample)
    values (uid,'custom','{0,2}',today - 7,today + 56,'10:00','12:00',tz,
      jsonb_build_object('category','lecture','title','محاضرة مبادئ الإدارة','university_id',u1,'faculty_id',f1,'department_id',d1,
        'course_id',c1,'room','مدرج 3','location','مبنى كلية التجارة','academic_year','2026/2027','student_group','الفرقة الأولى',
        'mode','in_person','reminder_offsets', '{1440,60}'::int[]),true) returning id into s1;
  insert into public.events(user_id,category,title,start_at,end_at,university_id,faculty_id,department_id,course_id,room,location,academic_year,student_group,reminder_offsets,series_id,is_sample,status)
  select uid,'lecture','محاضرة مبادئ الإدارة',(d + time '10:00') at time zone tz,(d + time '12:00') at time zone tz,u1,f1,d1,c1,'مدرج 3','مبنى كلية التجارة','2026/2027','الفرقة الأولى','{1440,60}',s1,true,
         case when d < today then 'completed' else 'scheduled' end
    from generate_series(today - 7, today + 56, interval '1 day') g(dd), lateral (select dd::date as d) x
   where extract(dow from d) in (0,2);

  -- Weekly Monday lecture 13:00-15:00 at University 2
  insert into public.recurring_events(user_id,freq,by_weekday,start_date,end_date,start_time,end_time,timezone,template,is_sample)
    values (uid,'weekly','{1}',today - 7,today + 56,'13:00','15:00',tz,
      jsonb_build_object('category','lecture','title','محاضرة الإدارة الاستراتيجية','university_id',u2,'faculty_id',f2,'course_id',c2,
        'room','قاعة 12','location','مبنى التجارة - عين شمس','mode','in_person','reminder_offsets','{1440,60}'::int[]),true) returning id into s2;
  insert into public.events(user_id,category,title,start_at,end_at,university_id,faculty_id,course_id,room,location,reminder_offsets,series_id,is_sample,status)
  select uid,'lecture','محاضرة الإدارة الاستراتيجية',(d + time '13:00') at time zone tz,(d + time '15:00') at time zone tz,u2,f2,c2,'قاعة 12','مبنى التجارة - عين شمس','{1440,60}',s2,true,
         case when d < today then 'completed' else 'scheduled' end
    from generate_series(today - 7, today + 56, interval '1 day') g(dd), lateral (select dd::date as d) x
   where extract(dow from d) = 1;

  -- One-off events around today
  insert into public.events(user_id,category,title,start_at,end_at,location,organization,participants,priority,mode,meeting_link,reminder_offsets,is_sample,description) values
   (uid,'meeting','اجتماع مجلس القسم',(today + time '09:00') at time zone tz,(today + time '10:00') at time zone tz,'مبنى الإدارة','جامعة القاهرة (تجريبي)','رئيس القسم، أعضاء هيئة التدريس','high','in_person',null,'{60,30}',true,'مناقشة جداول الامتحانات'),
   (uid,'academic','مناقشة رسالة ماجستير',(today + 1 + time '11:00') at time zone tz,(today + 1 + time '13:00') at time zone tz,'قاعة المناقشات','جامعة عين شمس (تجريبي)','الباحث، لجنة المناقشة','normal','in_person',null,'{1440,60}',true,null),
   (uid,'meeting','استشارة شركة خارجية',(today + 2 + time '17:00') at time zone tz,(today + 2 + time '18:00') at time zone tz,null,'شركة تجريبية','مدير المشروع','normal','online','https://meet.example.com/demo','{60,15}',true,null),
   (uid,'personal','موعد طبيب',(today + time '18:30') at time zone tz,(today + time '19:30') at time zone tz,'عيادة تجريبية',null,null,'normal','in_person',null,'{120,30}',true,null),
   (uid,'personal','زيارة عائلية',(today + 3 + time '19:00') at time zone tz,(today + 3 + time '21:00') at time zone tz,null,null,null,'low','in_person',null,'{180}',true,null),
   (uid,'academic','ورشة عمل البحث العلمي',(today + 5 + time '10:00') at time zone tz,(today + 5 + time '14:00') at time zone tz,'مركز المؤتمرات',null,null,'urgent','in_person',null,'{1440,180}',true,null);

  insert into public.tasks(user_id,title,description,due_date,priority,is_sample) values
   (uid,'تصحيح أوراق الاختبار القصير','الفرقة الأولى - مبادئ الإدارة',today,'high',true),
   (uid,'إعداد شرائح المحاضرة القادمة',null,today + 1,'normal',true),
   (uid,'مراجعة بحث طالب الدكتوراه',null,today + 4,'urgent',true),
   (uid,'تجديد الاشتراك في المجلة العلمية',null,today - 1,'low',true);
end $$;

create or replace function public.clear_sample_data() returns void
language plpgsql security invoker set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  delete from public.events where user_id = uid and is_sample;
  delete from public.recurring_events where user_id = uid and is_sample;
  delete from public.tasks where user_id = uid and is_sample;
  delete from public.courses where user_id = uid and is_sample;
  delete from public.universities where user_id = uid and is_sample;  -- cascades faculties/departments
  delete from public.locations where user_id = uid and is_sample;
end $$;

revoke all on function public.load_sample_data() from public, anon;
revoke all on function public.clear_sample_data() from public, anon;
grant execute on function public.load_sample_data() to authenticated;
grant execute on function public.clear_sample_data() to authenticated;
