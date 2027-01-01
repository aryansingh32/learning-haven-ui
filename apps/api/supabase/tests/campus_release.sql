-- Direct (PostgREST) reads must not reveal a college score before release.
-- The Campus API marks its own queries with app.campus_api; PostgREST can't.
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

begin;

insert into auth.users (id, email, email_confirmed_at) values
  ('c1000000-0000-0000-0000-000000000001', 'release-student@a.test', now());
insert into public.users (id, email, full_name) values
  ('c1000000-0000-0000-0000-000000000001', 'release-student@a.test', 'Release Student')
  on conflict (id) do nothing;
insert into campus.organizations (id, name, slug) values
  ('c1000000-0000-0000-0000-00000000000a', 'Release College', 'release-college');
insert into public.tests (id, slug, title, duration_seconds, owner_org_id) values
  ('c1000000-0000-0000-0000-0000000000e1', 'release-test', 'Release test', 600, 'c1000000-0000-0000-0000-00000000000a');
insert into campus.batches (id, org_id, name) values
  ('c1000000-0000-0000-0000-0000000000b1', 'c1000000-0000-0000-0000-00000000000a', 'B');
insert into campus.assignments (id, org_id, test_id, batch_id, title, opens_at, closes_at) values
  ('c1000000-0000-0000-0000-0000000000a1', 'c1000000-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-0000000000e1',
   'c1000000-0000-0000-0000-0000000000b1', 'Release', now() - interval '1 hour', now() + interval '1 hour');
insert into public.test_attempts (id, user_id, test_id, assignment_id, org_id, expires_at, total_questions, total_marks) values
  ('c1000000-0000-0000-0000-0000000000d1', 'c1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-0000000000e1',
   'c1000000-0000-0000-0000-0000000000a1', 'c1000000-0000-0000-0000-00000000000a', now() + interval '10 minutes', 1, 1);
update public.test_attempts set status = 'completed', submitted_at = now(), score = 1
 where id = 'c1000000-0000-0000-0000-0000000000d1';

select set_config('request.jwt.claims', '{"sub":"c1000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
set local role authenticated;

do $$
begin
  if (select count(*) from public.test_attempts) <> 0 then
    raise exception 'FAIL: a student can read a submitted college score directly';
  end if;
  perform set_config('app.campus_api', 'on', true);
  if (select count(*) from public.test_attempts) <> 1 then
    raise exception 'FAIL: the Campus API cannot read the student''s own attempt';
  end if;
  raise notice 'PASSED campus release checks';
end $$;

rollback;
