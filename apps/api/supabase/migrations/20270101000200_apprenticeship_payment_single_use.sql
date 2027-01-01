-- One payment buys at most one apprenticeship enrollment.
do $$
begin
  if exists (
    select 1 from public.apprenticeship_enrollments
     where payment_id is not null group by payment_id having count(*) > 1
  ) then
    raise exception 'apprenticeship_enrollments has payments used more than once; review those rows before applying this migration';
  end if;
end $$;

create unique index if not exists apprenticeship_enrollments_payment_once
  on public.apprenticeship_enrollments (payment_id) where payment_id is not null;
