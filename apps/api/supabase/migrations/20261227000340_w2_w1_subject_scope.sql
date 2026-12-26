-- Post-W1+W2 integration: validate same-org subject target in campus.role_scopes.
create or replace function campus.check_role_scope_target() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.scope_type = 'department' then
    if not exists (select 1 from campus.departments d where d.id = new.scope_id and d.org_id = new.org_id) then
      raise exception 'Department not found in this college' using errcode = 'foreign_key_violation';
    end if;
  elsif new.scope_type = 'batch' then
    if not exists (select 1 from campus.batches b where b.id = new.scope_id and b.org_id = new.org_id) then
      raise exception 'Batch not found in this college' using errcode = 'foreign_key_violation';
    end if;
  elsif new.scope_type = 'subject' then
    if not exists (select 1 from campus.subjects s where s.id = new.scope_id and s.org_id = new.org_id) then
      raise exception 'Subject not found in this college' using errcode = 'foreign_key_violation';
    end if;
  elsif new.scope_type = 'assignment' then
    if not exists (select 1 from campus.assignments a where a.id = new.scope_id and a.org_id = new.org_id) then
      raise exception 'Assignment not found in this college' using errcode = 'foreign_key_violation';
    end if;
  end if;
  return new;
end $$;

revoke all on function campus.check_role_scope_target() from public, anon, authenticated;
