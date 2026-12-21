-- Split the table bill, staff attendance by QR, and the all-shops view. Safe to run again.

-- 1. Split bill: which orders a table payment covered ("only my items"), so nobody pays the same items twice.
alter table public.table_payments add column if not exists order_ids uuid[] not null default '{}';
alter table public.table_payments add column if not exists share text not null default 'full' check (share in ('full', 'mine', 'equal'));

-- 2. Staff attendance: one row per shift. Written only by the server after checking the shop's rotating QR.
create table if not exists public.staff_attendance (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  user_id uuid not null,
  day date not null,
  in_at timestamptz not null default now(),
  out_at timestamptz,
  check (out_at is null or out_at >= in_at)
);
create index if not exists staff_attendance_shop_day_idx on public.staff_attendance (shop_id, day desc);
create index if not exists staff_attendance_user_idx on public.staff_attendance (shop_id, user_id, in_at desc);
alter table public.staff_attendance enable row level security;
revoke all on public.staff_attendance from public, anon, authenticated;
grant select on public.staff_attendance to authenticated;
grant select, insert, update, delete on public.staff_attendance to service_role;
drop policy if exists staff_attendance_read on public.staff_attendance;
-- The owner and managers see everyone's; each staff member sees their own.
create policy staff_attendance_read on public.staff_attendance for select to authenticated
  using (user_id = auth.uid() or public.is_shop_staff(shop_id, array['manager']));

-- Late = checked in more than this many minutes after the shift starts (the shop's opening time unless set).
alter table public.shops add column if not exists shift_starts_at time;
alter table public.shops add column if not exists late_after_min integer not null default 15 check (late_after_min between 0 and 240);

-- 3. All my shops: sales for every shop the signed-in person owns or manages, side by side.
create or replace function public.my_branches_summary(p_day date)
returns json language sql stable security definer set search_path = public as $$
  with mine as (
    select s.id, s.name, s.area, s.suspended from public.shops s
     where s.owner_id = auth.uid()
        or exists (select 1 from public.shop_members m where m.shop_id = s.id and m.user_id = auth.uid() and m.role = 'manager')
  ), sold as (
    select o.shop_id, o.day, o.amount from public.orders o
     where o.shop_id in (select id from mine) and o.day between p_day - 29 and p_day
       and o.status in ('paid', 'handed_over')
       and (o.payment_mode not in ('cash', 'table') or o.cash_received_at is not null)
  ), top as (
    select distinct on (o.shop_id) o.shop_id, i.name, sum(i.qty) as qty
      from public.orders o, jsonb_to_recordset(o.items) as i(name text, qty int)
     where o.shop_id in (select id from mine) and o.day between p_day - 29 and p_day and o.status in ('paid', 'handed_over')
     group by o.shop_id, i.name order by o.shop_id, sum(i.qty) desc
  )
  select coalesce(json_agg(json_build_object(
    'id', m.id, 'name', m.name, 'area', m.area, 'suspended', m.suspended,
    'today', json_build_object('revenue', coalesce((select sum(amount) from sold where shop_id = m.id and day = p_day), 0), 'orders', (select count(*) from sold where shop_id = m.id and day = p_day)),
    'yesterday', json_build_object('revenue', coalesce((select sum(amount) from sold where shop_id = m.id and day = p_day - 1), 0), 'orders', (select count(*) from sold where shop_id = m.id and day = p_day - 1)),
    'week', json_build_object('revenue', coalesce((select sum(amount) from sold where shop_id = m.id and day > p_day - 7), 0), 'orders', (select count(*) from sold where shop_id = m.id and day > p_day - 7)),
    'month', json_build_object('revenue', coalesce((select sum(amount) from sold where shop_id = m.id), 0), 'orders', (select count(*) from sold where shop_id = m.id)),
    'days', (select coalesce(json_agg(json_build_object('day', d::date, 'revenue', coalesce((select sum(amount) from sold where shop_id = m.id and day = d::date), 0)) order by d), '[]'::json)
               from generate_series(p_day - 6, p_day, interval '1 day') d),
    'top_item', (select name from top where top.shop_id = m.id)
  ) order by m.name), '[]'::json)
  from mine m;
$$;
revoke all on function public.my_branches_summary(date) from public, anon;
grant execute on function public.my_branches_summary(date) to authenticated;

-- 4. Rate limits for sensitive actions (counted in the database, so every server copy shares the same count).
-- key = what + who (a login id, or a one-way hash of the IP). Only the server can use it.
create table if not exists public.rate_hits (
  key text primary key check (char_length(key) <= 200),
  window_start timestamptz not null default now(),
  hits integer not null default 0
);
alter table public.rate_hits enable row level security;
revoke all on public.rate_hits from public, anon, authenticated;
grant select, insert, update, delete on public.rate_hits to service_role;

-- true = allowed (and counted); false = too many in this window.
create or replace function public.rate_hit(p_key text, p_max integer, p_window_sec integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare r public.rate_hits;
begin
  insert into public.rate_hits as h (key, window_start, hits) values (left(p_key, 200), now(), 1)
  on conflict (key) do update set
    hits = case when h.window_start < now() - make_interval(secs => p_window_sec) then 1 else h.hits + 1 end,
    window_start = case when h.window_start < now() - make_interval(secs => p_window_sec) then now() else h.window_start end
  returning * into r;
  -- Old rows are cleared now and then, so the table stays small.
  if random() < 0.01 then delete from public.rate_hits where window_start < now() - interval '1 day'; end if;
  return r.hits <= p_max;
end $$;
revoke all on function public.rate_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_hit(text, integer, integer) to service_role;
