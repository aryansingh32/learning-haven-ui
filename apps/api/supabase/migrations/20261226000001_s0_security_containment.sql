-- =============================================================================
-- S0 Urgent Security Containment (idempotent, additive hardening)
-- DO NOT apply to any live database without explicit owner approval.
--
-- 1. Block destructive deletes/cascades that destroy attempts or evidence.
-- 2. Stop exposing answer keys, hidden test inputs, and build test commands.
-- 3. Lock campus.proctoring_events inserts to server-side only (service_role).
-- 4. Tighten public.tests, content_import_*, program_certificates, coupons.
-- =============================================================================

-- ── 1. Replace ON DELETE CASCADE FKs protecting attempts & evidence ──────────
do $$
declare
  rec record;
begin
  -- Helper: replace matching single- or multi-column FK with ON DELETE RESTRICT
  for rec in
    select
      c.conname,
      c.conrelid::regclass as tbl,
      pg_get_constraintdef(c.oid) as def
    from pg_constraint c
    where c.contype = 'f'
      and c.confdeltype = 'c' -- CASCADE
      and (
        (c.conrelid = 'campus.assignments'::regclass and c.confrelid = 'campus.batches'::regclass)
        or (c.conrelid = 'public.test_attempts'::regclass and c.confrelid in ('campus.assignments'::regclass, 'public.tests'::regclass, 'campus.organizations'::regclass))
        or (c.conrelid = 'campus.proctoring_events'::regclass and c.confrelid = 'public.test_attempts'::regclass)
        or (c.conrelid = 'campus.proctoring_snapshots'::regclass and c.confrelid = 'public.test_attempts'::regclass)
        or (c.conrelid = 'campus.attempt_adjustments'::regclass and c.confrelid = 'public.test_attempts'::regclass)
        or (c.conrelid = 'campus.incident_reviews'::regclass and c.confrelid = 'public.test_attempts'::regclass)
        or (c.conrelid = 'public.test_questions'::regclass and c.confrelid = 'public.testseries_questions'::regclass)
      )
  loop
    execute format('alter table %s drop constraint %I', rec.tbl, rec.conname);
    execute format(
      'alter table %s add constraint %I %s',
      rec.tbl,
      rec.conname,
      regexp_replace(rec.def, 'ON DELETE CASCADE', 'ON DELETE RESTRICT', 'i')
    );
  end loop;
end $$;

-- Guard deletes of questions/sections on any test that already has attempts
-- or a non-draft Campus assignment (even for service_role / raw SQL).
create or replace function campus.guard_test_structure_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_test_id uuid;
  v_question_id uuid;
begin
  if tg_table_name = 'test_questions' then
    v_test_id := old.test_id;
    v_question_id := old.question_id;
  elsif tg_table_name = 'test_sections' then
    v_test_id := old.test_id;
  elsif tg_table_name = 'testseries_questions' then
    v_question_id := old.id;
  end if;

  if v_test_id is not null then
    if exists (select 1 from public.test_attempts a where a.test_id = v_test_id) then
      raise exception 'Cannot remove items from a test that already has attempts'
        using errcode = 'restrict_violation';
    end if;
    if exists (select 1 from campus.assignments a where a.test_id = v_test_id and a.status <> 'draft') then
      raise exception 'Cannot remove items from a test with a published or archived assignment'
        using errcode = 'restrict_violation';
    end if;
  elsif v_question_id is not null then
    if exists (
      select 1
        from public.test_questions tq
       where tq.question_id = v_question_id
         and (
           exists (select 1 from public.test_attempts a where a.test_id = tq.test_id)
           or exists (select 1 from campus.assignments a where a.test_id = tq.test_id and a.status <> 'draft')
         )
    ) then
      raise exception 'Cannot delete a question used by a test with attempts or a published assignment'
        using errcode = 'restrict_violation';
    end if;
  end if;

  return old;
end $$;
revoke all on function campus.guard_test_structure_delete() from public;

drop trigger if exists guard_delete_with_attempts on public.test_questions;
create trigger guard_delete_with_attempts before delete on public.test_questions
  for each row execute function campus.guard_test_structure_delete();

drop trigger if exists guard_delete_with_attempts on public.test_sections;
create trigger guard_delete_with_attempts before delete on public.test_sections
  for each row execute function campus.guard_test_structure_delete();

drop trigger if exists guard_delete_with_attempts on public.testseries_questions;
create trigger guard_delete_with_attempts before delete on public.testseries_questions
  for each row execute function campus.guard_test_structure_delete();

-- ── 2. Stop leaking answer keys & hidden test inputs in campus.audit_log ─────
create or replace function campus.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  o jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_org uuid;
  v_changes jsonb;
  v_summary text;
  skip text[] := array[
    'updated_at', 'created_at', 'answers', 'starter_code', 'search_vector',
    'correct_options', 'nat_answer', 'text_answers', 'rubric', 'expected_output', 'solution_code'
  ];
begin
  v_org := coalesce((r->>'org_id')::uuid, (r->>'owner_org_id')::uuid);
  if v_org is null and r ? 'test_id' then
    select t.owner_org_id into v_org from public.tests t where t.id = (r->>'test_id')::uuid;
  end if;
  if v_org is null or v_org = '00000000-0000-0000-0000-00000000f0f0'
     or not exists (select 1 from campus.organizations x where x.id = v_org) then
    return null;
  end if;

  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, jsonb_build_object('from', o->k, 'to', r->k)) into v_changes
      from jsonb_object_keys(r) k
     where not (k = any(skip)) and (o->k) is distinct from (r->k);
    if v_changes is null then return null; end if;
  elsif tg_op = 'INSERT' then
    select jsonb_object_agg(k, r->k) into v_changes from jsonb_object_keys(r) k
     where not (k = any(skip)) and r->k <> 'null'::jsonb;
  end if;

  v_summary := coalesce(r->>'title', r->>'name', left(r->>'body', 120), r->>'email', r->>'user_id');
  insert into campus.audit_log (org_id, actor_id, action, entity, entity_id, summary, changes)
  values (v_org, auth.uid(), case tg_op when 'INSERT' then 'create' else lower(tg_op) end, tg_table_name,
          coalesce(r->>'id', r->>'user_id', r->>'question_id'), left(v_summary, 300), v_changes);
  return null;
end $$;
revoke all on function campus.audit_row() from public;

-- Redact previously recorded answer keys from existing audit rows.
update campus.audit_log
   set changes = changes - array['correct_options', 'nat_answer', 'text_answers', 'rubric', 'expected_output', 'solution_code']
 where entity = 'testseries_questions'
   and changes is not null
   and changes ?| array['correct_options', 'nat_answer', 'text_answers', 'rubric', 'expected_output', 'solution_code'];

-- Never copy hidden test inputs into campus.audit_log.
create or replace function campus.audit_row_test_case() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_org uuid;
  v_sample boolean := coalesce((r->>'is_sample')::boolean, false);
begin
  select q.owner_org_id into v_org from public.testseries_questions q where q.id = (r->>'question_id')::uuid;
  if v_org is null or v_org = '00000000-0000-0000-0000-00000000f0f0' then return null; end if;
  insert into campus.audit_log (org_id, actor_id, action, entity, entity_id, summary, changes)
  values (
    v_org,
    auth.uid(),
    case tg_op when 'INSERT' then 'create' else lower(tg_op) end,
    'question_test_cases',
    r->>'question_id',
    case when v_sample then 'sample test' else 'hidden test' end,
    case when v_sample then jsonb_build_object('input', left(r->>'input', 200)) else jsonb_build_object('hidden', true) end
  );
  return null;
end $$;
revoke all on function campus.audit_row_test_case() from public;

-- ── 3. Stop leaking build test commands & tighten over-broad RLS policies ────
do $$
declare p record;
begin
  if to_regclass('public.program_stages') is not null then
    for p in
      select policyname from pg_policies where schemaname = 'public' and tablename = 'program_stages' and cmd = 'SELECT'
    loop
      execute format('drop policy if exists %I on public.program_stages', p.policyname);
    end loop;
  end if;
end $$;

-- Only Forge-owned public published tests belong in the public catalog.
drop policy if exists "Public read published tests" on public.tests;
create policy "Public read published tests" on public.tests for select
  using (
    owner_org_id = '00000000-0000-0000-0000-00000000f0f0'
    and is_published = true
    and deleted_at is null
    and visibility = 'public'
    and (release_at is null or release_at <= now())
  );

-- Restrict content_import_* to platform admins (not any user who uploaded a row).
do $$
declare p record;
begin
  if to_regclass('public.content_import_batches') is not null then
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'content_import_batches' loop
      execute format('drop policy if exists %I on public.content_import_batches', p.policyname);
    end loop;
    create policy content_import_batches_admin on public.content_import_batches for all to authenticated
      using (campus.is_platform_admin()) with check (campus.is_platform_admin());
  end if;
  if to_regclass('public.content_import_rows') is not null then
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'content_import_rows' loop
      execute format('drop policy if exists %I on public.content_import_rows', p.policyname);
    end loop;
    create policy content_import_rows_admin on public.content_import_rows for all to authenticated
      using (campus.is_platform_admin()) with check (campus.is_platform_admin());
  end if;
end $$;

-- Program certificates: users read only their own (verification goes through API/service_role).
do $$
declare p record;
begin
  if to_regclass('public.program_certificates') is not null then
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'program_certificates' and cmd = 'SELECT' loop
      execute format('drop policy if exists %I on public.program_certificates', p.policyname);
    end loop;
    create policy program_certificates_own on public.program_certificates for select to authenticated
      using (auth.uid() = user_id or campus.is_platform_admin());
  end if;
end $$;

-- Coupons: never list active coupon codes to all signed-in users.
do $$
declare p record;
begin
  if to_regclass('public.coupons') is not null then
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'coupons' and cmd = 'SELECT' loop
      execute format('drop policy if exists %I on public.coupons', p.policyname);
    end loop;
    revoke select on public.coupons from public, anon, authenticated;
  end if;
end $$;

-- ── 4. Lock campus.proctoring_events & public.test_attempts writes to server ─
-- Campus API already inserts proctoring events via asSystem after guardDevice
-- and server-side severity classification. Dropping direct student INSERT stops
-- forged severity, fake device_change, backdated occurred_at, and post-submit spam.
drop policy if exists proctoring_insert on campus.proctoring_events;
revoke insert, update, delete, truncate on campus.proctoring_events from public, anon, authenticated;
grant select on campus.proctoring_events to authenticated;
grant all on campus.proctoring_events to service_role;

revoke insert, update, delete, truncate on public.test_attempts from public, anon, authenticated;
grant select on public.test_attempts to authenticated;
grant all on public.test_attempts to service_role;
