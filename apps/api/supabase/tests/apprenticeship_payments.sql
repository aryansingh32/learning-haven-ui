-- =============================================================================
-- Apprenticeship payments (20270101000200): the order row checkout writes is
-- accepted, and one payment can't buy two enrollments.
-- =============================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

begin;

insert into auth.users (id, email) values ('a9000000-0000-0000-0000-000000000001', 'appr@test.local');
insert into public.users (id, email, full_name) values ('a9000000-0000-0000-0000-000000000001', 'appr@test.local', 'Appr Test')
  on conflict (id) do nothing;
insert into public.apprenticeship_programs (id, title, slug, duration_days, price_inr) values
  ('a9100000-0000-0000-0000-000000000001', 'P1', 'appr-p1', 30, 500000),
  ('a9100000-0000-0000-0000-000000000002', 'P2', 'appr-p2', 30, 900000);
insert into public.payments (id, user_id, plan_id, amount, final_amount, status, razorpay_order_id, billing_cycle, metadata) values
  ('a9200000-0000-0000-0000-000000000001', 'a9000000-0000-0000-0000-000000000001', null, 500000, 500000, 'created', 'order_appr_1', 'one_time',
   '{"type":"apprenticeship","resource_type":"apprenticeship_program","resource_id":"a9100000-0000-0000-0000-000000000001"}');
insert into public.apprenticeship_enrollments (user_id, program_id, payment_id, expires_at, total_projects) values
  ('a9000000-0000-0000-0000-000000000001', 'a9100000-0000-0000-0000-000000000001', 'a9200000-0000-0000-0000-000000000001', now(), 0);

do $$
begin
  insert into public.apprenticeship_enrollments (user_id, program_id, payment_id, expires_at, total_projects) values
    ('a9000000-0000-0000-0000-000000000001', 'a9100000-0000-0000-0000-000000000002', 'a9200000-0000-0000-0000-000000000001', now(), 0);
  raise exception 'FAIL: one payment bought two enrollments';
exception
  when unique_violation then raise notice 'PASS: a payment buys one enrollment only';
end $$;

rollback;
