-- =============================================================================
-- W0-B: Audit trigger on campus.organizations
-- DO NOT apply to any live database without explicit owner approval.
--
-- Extends campus.audit_row() to resolve org_id from NEW.id / OLD.id when the
-- audited table is campus.organizations, while preserving all S0 redactions.
-- Attaches an AFTER INSERT OR UPDATE trigger on campus.organizations so
-- branding and settings edits are captured in campus.audit_log.
-- =============================================================================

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
  if tg_table_schema = 'campus' and tg_table_name = 'organizations' then
    v_org := (r->>'id')::uuid;
  else
    v_org := coalesce((r->>'org_id')::uuid, (r->>'owner_org_id')::uuid);
  end if;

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

drop trigger if exists audit_row on campus.organizations;
create trigger audit_row after insert or update on campus.organizations
  for each row execute function campus.audit_row();
