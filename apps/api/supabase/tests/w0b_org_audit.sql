-- SQL test for W0-B: campus.organizations audit_row trigger and actor attribution.
begin;

create or replace function pg_temp.check_eq(actual anyelement, expected anyelement, msg text) returns void language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (got %, expected %)', msg, actual, expected;
  end if;
end $$;

insert into auth.users (id, email, email_confirmed_at)
values ('d0b00000-0000-0000-0000-000000000001', 'w0b-owner@test.edu', now())
on conflict do nothing;

insert into public.users (id, email, full_name)
values ('d0b00000-0000-0000-0000-000000000001', 'w0b-owner@test.edu', 'W0B Owner')
on conflict do nothing;

select set_config('request.jwt.claims', '{"sub":"d0b00000-0000-0000-0000-000000000001","role":"authenticated"}', true);

insert into campus.organizations (id, slug, name, settings)
values ('d0b00000-0000-0000-0000-0000000000aa', 'w0b-test-org', 'W0B Org', '{}'::jsonb);

select pg_temp.check_eq(
  (select count(*)::int from campus.audit_log
    where org_id = 'd0b00000-0000-0000-0000-0000000000aa'
      and entity = 'organizations'
      and action = 'create'
      and actor_id = 'd0b00000-0000-0000-0000-000000000001'),
  1,
  'insert into campus.organizations records create audit entry with actor_id'
);

update campus.organizations
   set settings = '{"defaults":{"maxAttempts":3}}'::jsonb
 where id = 'd0b00000-0000-0000-0000-0000000000aa';

select pg_temp.check_eq(
  (select count(*)::int from campus.audit_log
    where org_id = 'd0b00000-0000-0000-0000-0000000000aa'
      and entity = 'organizations'
      and action = 'update'
      and actor_id = 'd0b00000-0000-0000-0000-000000000001'
      and changes ? 'settings'),
  1,
  'update to campus.organizations records update audit entry with actor_id and settings diff'
);

-- Verify S0 redaction of answer keys in campus.audit_row() was preserved.
insert into public.testseries_questions (id, question_type, body, nat_answer, marks, owner_org_id, visibility)
values ('d0b00000-0000-0000-0000-0000000000bb', 'nat', 'Secret answer?', 42, 1, 'd0b00000-0000-0000-0000-0000000000aa', 'private');

select pg_temp.check_eq(
  (select (changes ? 'nat_answer') from campus.audit_log
    where org_id = 'd0b00000-0000-0000-0000-0000000000aa'
      and entity = 'testseries_questions'
      and entity_id = 'd0b00000-0000-0000-0000-0000000000bb'),
  false,
  'S0 redaction keeps nat_answer out of campus.audit_log'
);

rollback;
select 'PASSED: w0b_org_audit.sql' as result;
