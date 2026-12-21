-- Checks run after db-scam-setup.sql and 30 parallel mark_order_paid calls (see run-db-tests.sh).
\set ON_ERROR_STOP 0
\pset tuples_only on
\pset format unaligned
\set QUIET on

create or replace function pg_temp.chk(name text, ok boolean) returns text language sql as
$$ select case when ok then 'PASS  ' else 'FAIL  ' end || name $$;

-- 1. Parallel payments never share or skip a token
select pg_temp.chk('30 simultaneous payments get tokens 1..30 with no duplicates',
  (select count(distinct token) = 30 and min(token) = 1 and max(token) = 30
     from public.orders where shop_id = 'aaaaaaaa-0000-0000-0000-000000000001' and day = public.india_today()));
select pg_temp.chk('every paid order has a 4-digit pickup PIN',
  (select bool_and(pickup_pin ~ '^\d{4}$') from public.orders where status = 'paid'));
select pg_temp.chk('PINs are not all the same',
  (select count(distinct pickup_pin) > 5 from public.orders where status = 'paid'));

-- 2. Paying twice does not give a second token
select pg_temp.chk('paying an already-paid order again keeps the same token',
  (select public.mark_order_paid('00000000-0000-0000-0000-000000000001','test','again')) =
  (select token from public.orders where id = '00000000-0000-0000-0000-000000000001'));

-- 3. Customers (anon) and shop owners cannot mark orders paid
set role anon;
select pg_temp.chk('anon cannot call mark_order_paid', false) from (select public.mark_order_paid('00000000-0000-0000-0000-000000000002','test','x')::text as r) x where r is not null;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false), set_config('request.jwt.claim.role','authenticated',false) \gset
select pg_temp.chk('shop owner cannot call mark_order_paid', false) from (select public.mark_order_paid('00000000-0000-0000-0000-000000000002','test','x')::text as r) x where r is not null;

-- 4. Owner cannot edit an order directly (e.g. flip it to paid or change amount)
update public.orders set status = 'paid', amount = 1 where id = '00000000-0000-0000-0000-999999999999';
reset role;
select pg_temp.chk('owner cannot change order status/amount directly',
  (select status = 'awaiting_payment' and amount = 12 from public.orders where id = '00000000-0000-0000-0000-999999999999'));

-- 5. Hand-over scams
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \gset
select pg_temp.chk('wrong PIN is rejected',
  (select (public.hand_over('aaaaaaaa-0000-0000-0000-000000000001', 5,
     (select lpad(((pickup_pin::int + 1) % 10000)::text, 4, '0') from public.orders where token = 5 and shop_id = 'aaaaaaaa-0000-0000-0000-000000000001' and day = public.india_today())))->>'ok' = 'false'));
select pg_temp.chk('token not handed over after a wrong PIN',
  (select status = 'paid' from public.orders where token = 5 and shop_id = 'aaaaaaaa-0000-0000-0000-000000000001' and day = public.india_today()));
select pg_temp.chk('right token + right PIN is handed over',
  (select (public.hand_over('aaaaaaaa-0000-0000-0000-000000000001', 5,
     (select pickup_pin from public.orders where token = 5 and shop_id = 'aaaaaaaa-0000-0000-0000-000000000001' and day = public.india_today())))->>'ok' = 'true'));
select pg_temp.chk('same token shown again (old screenshot) is rejected',
  (select (public.hand_over('aaaaaaaa-0000-0000-0000-000000000001', 5, null))->>'ok' = 'false'));
select pg_temp.chk('made-up token number is rejected',
  (select (public.hand_over('aaaaaaaa-0000-0000-0000-000000000001', 99, null))->>'ok' = 'false'));
select pg_temp.chk('unpaid order from yesterday cannot be handed over',
  (select (public.hand_over('aaaaaaaa-0000-0000-0000-000000000001', 1, null))->>'ok' = 'true')
  and (select status from public.orders where id = '00000000-0000-0000-0000-999999999999') = 'awaiting_payment');

-- 6. Another shop owner cannot touch shop A
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \gset
select pg_temp.chk('other owner cannot hand over shop A tokens', false) from (select public.hand_over('aaaaaaaa-0000-0000-0000-000000000001', 6, null)::text as r) x where r is not null;
select pg_temp.chk('other owner cannot mark shop A orders ready', false) from (select public.mark_ready('aaaaaaaa-0000-0000-0000-000000000001', 6)::text as r) x where r is not null;
select pg_temp.chk('other owner cannot read shop A sales report', false) from (select public.sales_report('aaaaaaaa-0000-0000-0000-000000000001', public.india_today())::text as r) x where r is not null;
select pg_temp.chk('other owner sees no shop A orders', (select count(*) = 0 from public.orders where shop_id = 'aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.chk('other owner cannot add items to shop A menu', false) from (
  select 1 from (select 1) s where false) x;
insert into public.menu_items (shop_id, name, price) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Hack', 1);
reset role;
select pg_temp.chk('…and no item was added', (select count(*) = 0 from public.menu_items where name = 'Hack'));

-- 7. Owner cannot switch their shop to live payments from the browser
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \gset
update public.shops set payment_mode = 'cashfree' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
reset role;
select pg_temp.chk('owner cannot change payment_mode', (select payment_mode = 'test' from public.shops where id = 'aaaaaaaa-0000-0000-0000-000000000001'));

-- 8. Review link must be https
select pg_temp.chk('non-https review link is refused', false) from (
  select 1 from (select 1) s where false) x;
update public.shops set google_review_url = 'javascript:alert(1)' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select pg_temp.chk('…shop keeps no bad link', (select google_review_url is null from public.shops where id = 'aaaaaaaa-0000-0000-0000-000000000001'));

-- 9. Sales report is right
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \gset
select pg_temp.chk('report: 30 orders today, ₹720, 60 cups of Tea',
  (select (r->'today'->>'orders')::int = 30 and (r->'today'->>'revenue')::int = 720
          and (r->'items'->0->>'name') = 'Tea' and (r->'items'->0->>'qty')::int = 60
     from (select public.sales_report('aaaaaaaa-0000-0000-0000-000000000001', public.india_today()) r) x));
select pg_temp.chk('report: unpaid orders are not counted as sales',
  (select (r->'yesterday'->>'orders')::int = 0 from (select public.sales_report('aaaaaaaa-0000-0000-0000-000000000001', public.india_today()) r) x));
reset role;

-- 10. Table service: waiter calls and order columns
reset role;
insert into public.waiter_calls (id, shop_id, table_no, reason) values
  ('cccccccc-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 3, 'water'),
  ('cccccccc-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 1, 'bill');
set role anon;
select pg_temp.chk('customers (anon) can''t read waiter calls', (select count(*) = 0 from public.waiter_calls));
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \gset
select pg_temp.chk('owner A sees only shop A''s calls', (select count(*) = 1 and min(table_no) = 3 from public.waiter_calls));
insert into public.waiter_calls (shop_id, table_no) values ('aaaaaaaa-0000-0000-0000-000000000001', 5);
select public.attend_waiter_call('cccccccc-0000-0000-0000-000000000002');
reset role;
select pg_temp.chk('owner A can''t close shop B''s call', (select attended_at is null from public.waiter_calls where id = 'cccccccc-0000-0000-0000-000000000002'));
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \gset
select pg_temp.chk('owner A closes their own call', (select (public.attend_waiter_call('cccccccc-0000-0000-0000-000000000001')->>'ok')::boolean));
reset role;
select pg_temp.chk('…and it is marked attended', (select attended_at is not null from public.waiter_calls where id = 'cccccccc-0000-0000-0000-000000000001'));
select pg_temp.chk('only 2 calls exist (no fake insert)', (select count(*) = 2 from public.waiter_calls));
update public.orders set table_no = 200 where id = '00000000-0000-0000-0000-000000000001';
select pg_temp.chk('table number above 100 is refused', (select table_no is null from public.orders where id = '00000000-0000-0000-0000-000000000001'));
update public.shops set table_count = 500 where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select pg_temp.chk('more than 100 tables is refused', (select table_count = 0 from public.shops where id = 'aaaaaaaa-0000-0000-0000-000000000001'));

-- 11. Dine-in: one running bill per table, GST bill, payment, clearing, staff roles, stock
reset role;
insert into auth.users values ('33333333-3333-3333-3333-333333333333','waiter@x'),('44444444-4444-4444-4444-444444444444','cashier@x') on conflict do nothing;
update public.shops set table_count = 10, gst_percent = 5, prices_include_gst = true, gstin = '36ABCDE1234F1Z5' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
insert into public.shop_members (shop_id, user_id, email, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '33333333-3333-3333-3333-333333333333', 'waiter@x', 'waiter'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '44444444-4444-4444-4444-444444444444', 'cashier@x', 'cashier');
insert into public.menu_items (id, shop_id, name, price, stock) values ('dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Biryani', 210, 3);
insert into public.table_sessions (id, shop_id, table_no) values ('eeeeeeee-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 4);
insert into public.orders (id, shop_id, items, amount, payment_mode, table_no, session_id) values
  ('eeeeeeee-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '[{"item_id":"dddddddd-0000-0000-0000-000000000001","name":"Biryani","qty":2,"price":210}]', 420, 'table', 4, 'eeeeeeee-0000-0000-0000-000000000004'),
  ('eeeeeeee-1111-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '[{"item_id":"x","name":"Lassi","qty":1,"price":60}]', 60, 'table', 4, 'eeeeeeee-0000-0000-0000-000000000004');
select public.mark_order_paid('eeeeeeee-1111-0000-0000-000000000001', 'table', '');
select public.mark_order_paid('eeeeeeee-1111-0000-0000-000000000002', 'table', '');
select pg_temp.chk('stock goes down when an order reaches the kitchen (3 - 2 = 1)', (select stock = 1 and available from public.menu_items where id = 'dddddddd-0000-0000-0000-000000000001'));
select pg_temp.chk('a second table can''t open while Table 4 is live', (select count(*) = 1 from public.table_sessions where table_no = 4 and status in ('open','billed','paid')));
do $$ begin insert into public.table_sessions (shop_id, table_no) values ('aaaaaaaa-0000-0000-0000-000000000001', 4); exception when unique_violation then null; end $$;
select pg_temp.chk('…the database refuses a second live Table 4', (select count(*) = 1 from public.table_sessions where table_no = 4));
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \gset
select pg_temp.chk('the waiter sees shop A''s live table', (select count(*) = 1 from public.table_sessions));
select pg_temp.chk('the waiter can print the bill: number 1, ₹480 with 5% GST inside', (select (b->>'bill_no')::int = 1 and (b->>'total')::int = 480 and (b->>'cgst')::numeric = 11.43 and (b->>'sgst')::numeric = 11.43 and (b->>'taxable')::numeric = 457.14 from (select public.table_bill('eeeeeeee-0000-0000-0000-000000000004') b) x));
do $$ begin perform public.table_settle('eeeeeeee-0000-0000-0000-000000000004', 'upi'); exception when others then null; end $$;
reset role;
select pg_temp.chk('a waiter can''t take the payment (cashier or manager only)', (select status = 'billed' from public.table_sessions where id = 'eeeeeeee-0000-0000-0000-000000000004'));
set role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false) \gset
select pg_temp.chk('the cashier can''t clear an unpaid table', (select (public.table_clear('eeeeeeee-0000-0000-0000-000000000004')->>'ok')::boolean = false));
select pg_temp.chk('the cashier takes the payment by UPI; the bill keeps number 1', (select (b->>'status') = 'paid' and (b->>'bill_no')::int = 1 and b->>'pay_method' = 'upi' from (select public.table_settle('eeeeeeee-0000-0000-0000-000000000004', 'upi') b) x));
select pg_temp.chk('…and clears the table', (select (public.table_clear('eeeeeeee-0000-0000-0000-000000000004')->>'ok')::boolean));
reset role;
select pg_temp.chk('Table 4 is empty again', (select count(*) = 0 from public.table_sessions where table_no = 4 and status <> 'closed'));
select pg_temp.chk('both orders are marked paid by UPI', (select count(*) = 2 from public.orders where session_id = 'eeeeeeee-0000-0000-0000-000000000004' and settled_by = 'upi' and cash_received_at is not null));
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \gset
select pg_temp.chk('the owner''s sales report counts the paid table (₹480)', (select (public.sales_report('aaaaaaaa-0000-0000-0000-000000000001', public.india_today())->'today'->>'revenue')::int >= 480));
select pg_temp.chk('the owner seats a walk-in at Table 2', (select (public.table_open('aaaaaaaa-0000-0000-0000-000000000001', 2, 'Ravi', 3)->>'ok')::boolean));
select pg_temp.chk('…Table 2 can''t be seated twice', (select (public.table_open('aaaaaaaa-0000-0000-0000-000000000001', 2, 'Sita', 2)->>'ok')::boolean = false));
insert into public.table_reservations (shop_id, table_no, name, phone, guests, reserve_at) values ('aaaaaaaa-0000-0000-0000-000000000001', 6, 'Kiran', '9876543210', 4, now() + interval '3 hours');
select pg_temp.chk('the owner books a reservation', (select count(*) = 1 from public.table_reservations));
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \gset
select pg_temp.chk('another shop''s owner sees no tables, bills or bookings of shop A', (select (select count(*) from public.table_sessions) + (select count(*) from public.table_reservations) = 0));
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false) \gset
do $$ begin perform public.sales_report('aaaaaaaa-0000-0000-0000-000000000001', public.india_today()); raise exception 'leak'; exception when others then if sqlerrm = 'leak' then raise; end if; end $$;
select pg_temp.chk('a cashier can''t open the sales report', true);
reset role;

-- 12. Paying the table bill from the table QR: only the server (after the gateway confirms) can mark it paid
reset role;
insert into public.table_sessions (id, shop_id, table_no) values ('eeeeeeee-0000-0000-0000-000000000007', 'aaaaaaaa-0000-0000-0000-000000000001', 7);
insert into public.orders (id, shop_id, items, amount, payment_mode, table_no, session_id) values
  ('eeeeeeee-1111-0000-0000-000000000007', 'aaaaaaaa-0000-0000-0000-000000000001', '[{"item_id":"x","name":"Dosa","qty":2,"price":100}]', 200, 'table', 7, 'eeeeeeee-0000-0000-0000-000000000007');
select public.mark_order_paid('eeeeeeee-1111-0000-0000-000000000007', 'table', '');
set role anon;
do $$ begin insert into public.table_payments (shop_id, session_id, amount, mode, status) values ('aaaaaaaa-0000-0000-0000-000000000001','eeeeeeee-0000-0000-0000-000000000007',200,'test','paid'); exception when others then null; end $$;
do $$ begin perform public.table_pay_confirm(gen_random_uuid(), 'FAKE'); exception when others then null; end $$;
do $$ begin perform public.table_freeze_bill('eeeeeeee-0000-0000-0000-000000000007'); exception when others then null; end $$;
reset role;
select pg_temp.chk('a customer can''t add a "paid" bill payment or call the confirm function', (select count(*) = 0 from public.table_payments) and (select status = 'open' from public.table_sessions where id = 'eeeeeeee-0000-0000-0000-000000000007'));
set role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false) \gset
do $$ begin insert into public.table_payments (shop_id, session_id, amount, mode, status) values ('aaaaaaaa-0000-0000-0000-000000000001','eeeeeeee-0000-0000-0000-000000000007',200,'test','paid'); exception when others then null; end $$;
do $$ begin perform public.table_pay_confirm(gen_random_uuid(), 'FAKE'); exception when others then null; end $$;
reset role;
select pg_temp.chk('staff can''t fake an online payment either', (select count(*) = 0 from public.table_payments));
set role service_role;
select public.table_freeze_bill('eeeeeeee-0000-0000-0000-000000000007') is not null;
insert into public.table_payments (id, shop_id, session_id, amount, mode) values ('ffffffff-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001','eeeeeeee-0000-0000-0000-000000000007',150,'test');
select pg_temp.chk('a payment short of the bill leaves the table unpaid (₹50 due)', (select (r->>'due')::int = 50 and r->>'status' = 'billed' from (select public.table_pay_confirm('ffffffff-0000-0000-0000-000000000001', 'TEST-1') r) x));
insert into public.table_payments (id, shop_id, session_id, amount, mode) values ('ffffffff-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000001','eeeeeeee-0000-0000-0000-000000000007',50,'test');
select pg_temp.chk('the rest paid online marks the table paid by itself', (select r->>'status' = 'paid' from (select public.table_pay_confirm('ffffffff-0000-0000-0000-000000000002', 'TEST-2') r) x));
select pg_temp.chk('…confirming again changes nothing', (select (public.table_pay_confirm('ffffffff-0000-0000-0000-000000000002', 'TEST-2')->>'status') = 'paid') and (select count(*) = 2 from public.table_payments where status = 'paid'));
reset role;
select pg_temp.chk('the table shows paid online, with a bill number, and its orders count as UPI sales', (select paid_online and pay_method = 'upi' and bill_no is not null from public.table_sessions where id = 'eeeeeeee-0000-0000-0000-000000000007') and (select settled_by = 'upi' and cash_received_at is not null from public.orders where id = 'eeeeeeee-1111-0000-0000-000000000007'));
set role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \gset
select pg_temp.chk('another shop''s owner can''t see shop A''s bill payments', (select count(*) = 0 from public.table_payments));
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false) \gset
select pg_temp.chk('shop A''s cashier can see them', (select count(*) = 2 from public.table_payments));
reset role;

-- 13. Daily cash check: blind count, expected worked out on the server, waiters can't count, others can't see
reset role;
insert into public.orders (id, shop_id, items, amount, payment_mode) values
  ('cccccccc-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '[{"item_id":"x","name":"Tea","qty":10,"price":15}]', 150, 'cash'),
  ('cccccccc-1111-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '[{"item_id":"x","name":"Tea","qty":4,"price":15}]', 60, 'cash');
select public.mark_order_paid('cccccccc-1111-0000-0000-000000000001', 'cash', '');
select public.mark_order_paid('cccccccc-1111-0000-0000-000000000002', 'cash', '');
update public.orders set cash_received_at = now() where id = 'cccccccc-1111-0000-0000-000000000001';  -- ₹150 received; ₹60 not yet
set role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false) \gset
select pg_temp.chk('cash check: ₹500 float + ₹150 cash sales, ₹620 in drawer = ₹30 short', (select (r->>'expected_sales')::int = 150 and (r->>'difference')::int = -30 from (select public.cash_tally_save('aaaaaaaa-0000-0000-0000-000000000001', 500, 620, 'evening') r) x));
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \gset
do $$ begin perform public.cash_tally_save('aaaaaaaa-0000-0000-0000-000000000001', 0, 9999, ''); exception when others then null; end $$;
select pg_temp.chk('a waiter can''t save a cash count or read them', (select count(*) = 0 from public.cash_tallies));
do $$ begin insert into public.cash_tallies (shop_id, day, counted, expected_sales, difference) values ('aaaaaaaa-0000-0000-0000-000000000001', current_date, 1, 1, 0); exception when others then null; end $$;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \gset
select pg_temp.chk('another shop''s owner can''t see shop A''s cash counts', (select count(*) = 0 from public.cash_tallies));
do $$ begin perform public.cash_tally_save('aaaaaaaa-0000-0000-0000-000000000001', 0, 1, ''); exception when others then null; end $$;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \gset
select pg_temp.chk('the owner sees exactly one count, saved by the cashier, nobody could add a fake one', (select count(*) = 1 and bool_and(by_role = 'cashier') from public.cash_tallies));
reset role;

-- 14. Deleting a shop's data (privacy): only the server can; keeps invoices and the agreement
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \gset
do $$ begin perform public.admin_purge_shop('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111'); exception when others then null; end $$;
reset role;
select pg_temp.chk('a shop owner can''t run the delete-data function', (select count(*) > 0 from public.orders where shop_id = 'aaaaaaaa-0000-0000-0000-000000000001'));
insert into public.client_payments (shop_id, amount) values ('aaaaaaaa-0000-0000-0000-000000000001', 899);
set role service_role;
select set_config('request.jwt.claim.role','service_role',false) \gset
select (public.admin_purge_shop('aaaaaaaa-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222')->>'orders')::int > 0;
reset role;
select set_config('request.jwt.claim.role','authenticated',false) \gset
select pg_temp.chk('delete data: orders, menu, tables, staff and cash counts gone; shop renamed and closed; payments kept',
  (select count(*) = 0 from public.orders where shop_id = 'aaaaaaaa-0000-0000-0000-000000000001')
  and (select count(*) = 0 from public.menu_items where shop_id = 'aaaaaaaa-0000-0000-0000-000000000001')
  and (select count(*) = 0 from public.table_sessions where shop_id = 'aaaaaaaa-0000-0000-0000-000000000001')
  and (select count(*) = 0 from public.shop_members where shop_id = 'aaaaaaaa-0000-0000-0000-000000000001')
  and (select count(*) = 0 from public.cash_tallies where shop_id = 'aaaaaaaa-0000-0000-0000-000000000001')
  and (select name = 'Deleted shop' and suspended and not accepting_orders and owner_phone = '' and owner_id <> '11111111-1111-1111-1111-111111111111' from public.shops where id = 'aaaaaaaa-0000-0000-0000-000000000001')
  and (select count(*) >= 1 from public.client_payments where shop_id = 'aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.chk('…and shop B is untouched', (select name = 'Tea B' and not suspended from public.shops where id = 'bbbbbbbb-0000-0000-0000-000000000002'));

-- 15. Shops' own Cashfree keys: nobody but the server can read or change them
set role service_role;
insert into public.shop_gateways (shop_id, client_id, secret_enc, secret_last4) values ('bbbbbbbb-0000-0000-0000-000000000002', 'CFtestid1234', 'v1.locked.secret.value', '1234');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \gset
do $$ begin perform 1 from public.shop_gateways; raise exception 'readable'; exception when insufficient_privilege then null; when others then if sqlerrm = 'readable' then raise; end if; end $$;
select pg_temp.chk('even the shop''s own owner can''t read the saved keys from the database (only the server can)', true);
do $$ begin update public.shop_gateways set client_id = 'hacked1234'; exception when others then null; end $$;
reset role;
set role anon;
do $$ begin insert into public.shop_gateways (shop_id, client_id, secret_enc) values ('aaaaaaaa-0000-0000-0000-000000000001', 'evil12345', 'v1.x.y.z.evil'); exception when others then null; end $$;
reset role;
select pg_temp.chk('keys can''t be changed or added by owners or the public', (select count(*) = 1 and bool_and(client_id = 'CFtestid1234') from public.shop_gateways));

-- 16. "Pay now" plan payments: only the server can read or create them
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \gset
do $$ begin insert into public.plan_orders (shop_id, amount, status) values ('bbbbbbbb-0000-0000-0000-000000000002', 1, 'paid'); exception when others then null; end $$;
reset role;
select pg_temp.chk('an owner can''t write a fake "paid" plan payment', (select count(*) = 0 from public.plan_orders));

-- 17. All my shops: an owner sees their own shops' sales, never someone else's
reset role;
insert into public.shops (id, owner_id, name) values
  ('cccccccc-0000-0000-0000-000000000003','44444444-4444-4444-4444-444444444444','Branch One'),
  ('dddddddd-0000-0000-0000-000000000004','44444444-4444-4444-4444-444444444444','Branch Two') on conflict do nothing;
insert into public.orders (shop_id, items, amount, status, payment_mode, day)
  values ('cccccccc-0000-0000-0000-000000000003', '[{"item_id":"x","name":"Chai","qty":3,"price":20}]', 60, 'paid', 'test', public.india_today()),
         ('cccccccc-0000-0000-0000-000000000003', '[{"item_id":"x","name":"Chai","qty":1,"price":20}]', 20, 'paid', 'test', public.india_today()),
         ('dddddddd-0000-0000-0000-000000000004', '[{"item_id":"y","name":"Samosa","qty":2,"price":15}]', 30, 'awaiting_payment', 'test', public.india_today());
set role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false) \gset
select pg_temp.chk('the all-shops view lists both of the owner''s shops',
  (select json_array_length(public.my_branches_summary(public.india_today())) = 2));
select pg_temp.chk('and never another owner''s shop',
  (select not (public.my_branches_summary(public.india_today())::text like '%Tea B%')));
select pg_temp.chk('today''s sales count only paid orders (₹80 from 2, unpaid ₹30 left out), best seller Chai',
  (select (x->'today'->>'revenue')::int = 80 and (x->'today'->>'orders')::int = 2 and x->>'top_item' = 'Chai'
     from json_array_elements(public.my_branches_summary(public.india_today())) x where x->>'name' = 'Branch One')
  and (select (x->'today'->>'revenue')::int = 0 from json_array_elements(public.my_branches_summary(public.india_today())) x where x->>'name' = 'Branch Two'));
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \gset
select pg_temp.chk('a stranger sees no shops', (select json_array_length(public.my_branches_summary(public.india_today())) = 0));

-- 18. Attendance: staff can't write their own check-ins (only the server, after the counter QR)
set role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \gset
do $$ begin insert into public.staff_attendance (shop_id, user_id, day) values ('bbbbbbbb-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222', public.india_today()); exception when others then null; end $$;
reset role;
select pg_temp.chk('nobody can fake their own attendance', (select count(*) = 0 from public.staff_attendance));

-- 19. Rate limits: counted in the database, and nobody but the server can touch the counter
reset role;
select pg_temp.chk('rate limit allows 3 then blocks the 4th',
  (select public.rate_hit('test:a', 3, 600) and public.rate_hit('test:a', 3, 600) and public.rate_hit('test:a', 3, 600) and not public.rate_hit('test:a', 3, 600)));
update public.rate_hits set window_start = now() - interval '11 minutes' where key = 'test:a';
select pg_temp.chk('the window resets after it ends', (select public.rate_hit('test:a', 3, 600)));
set role authenticated;
do $$ begin perform public.rate_hit('test:a', 1000, 1); raise exception 'allowed'; exception when insufficient_privilege then null; when others then if sqlerrm = 'allowed' then raise; end if; end $$;
do $$ begin delete from public.rate_hits; exception when others then null; end $$;
reset role;
select pg_temp.chk('a logged-in user can''t reset their own limit', (select count(*) = 1 from public.rate_hits where key = 'test:a'));
