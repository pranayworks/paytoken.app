-- New extras: Swiggy/Zomato orders on the kitchen screen, tips, comeback offer, wait time on the menu,
-- rush alert, and the owner's switches. Run after 061 (and 063 if you ran 062). Safe to run again.

-- Swiggy / Zomato orders typed in by staff ('upi' stays allowed for the few test orders from 062).
alter table public.orders drop constraint if exists orders_payment_mode_check;
alter table public.orders add constraint orders_payment_mode_check
  check (payment_mode in ('test', 'phonepe', 'cashfree', 'cash', 'table', 'wallet', 'upi', 'swiggy', 'zomato'));
alter table public.orders add column if not exists platform_ref text;
alter table public.orders drop constraint if exists orders_platform_ref_check;
alter table public.orders add constraint orders_platform_ref_check check (platform_ref is null or char_length(platform_ref) between 3 and 30);

-- Tips: added by the customer on top of the bill.
alter table public.orders add column if not exists tip integer not null default 0;
alter table public.orders drop constraint if exists orders_tip_check;
alter table public.orders add constraint orders_tip_check check (tip between 0 and 500);

-- Owner switches.
alter table public.shops add column if not exists tips_on boolean not null default false;
alter table public.shops add column if not exists delivery_on boolean not null default true;
alter table public.shops add column if not exists show_wait boolean not null default true;
alter table public.shops add column if not exists busy_alert integer not null default 10;
alter table public.shops drop constraint if exists shops_busy_alert_check;
alter table public.shops add constraint shops_busy_alert_check check (busy_alert between 0 and 200);
alter table public.shops add column if not exists comeback_off integer not null default 0;
alter table public.shops drop constraint if exists shops_comeback_off_check;
alter table public.shops add constraint shops_comeback_off_check check (comeback_off between 0 and 100);
alter table public.shops add column if not exists comeback_days integer not null default 14;
alter table public.shops drop constraint if exists shops_comeback_days_check;
alter table public.shops add constraint shops_comeback_days_check check (comeback_days between 7 and 90);

-- Sales report: Swiggy and Zomato apart from UPI, and tips.
create or replace function public.sales_report(p_shop_id uuid, p_day date)
returns json
language plpgsql stable security definer set search_path = public as $$
declare
  result json;
begin
  if not public.is_shop_staff(p_shop_id, array['manager']) then
    raise exception 'not your shop';
  end if;

  with sold as (
    select * from public.orders
     where shop_id = p_shop_id and status in ('paid', 'handed_over')
       and (payment_mode not in ('cash', 'table') or cash_received_at is not null)
       and day in (p_day, p_day - 1, p_day - 7)
  ),
  totals as (
    select day, count(*) as orders, coalesce(sum(amount), 0) as revenue
      from sold group by day
  ),
  items as (
    select i->>'name' as name, sum((i->>'qty')::int) as qty, sum((i->>'qty')::int * (i->>'price')::int) as revenue
      from sold, jsonb_array_elements(sold.items) i
     where sold.day = p_day
     group by 1 order by 2 desc, 1
  ),
  hours as (
    select extract(hour from paid_at at time zone 'Asia/Kolkata')::int as hour, count(*) as orders, sum(amount) as revenue
      from sold where day = p_day group by 1 order by 1
  ),
  fb as (
    select count(*) filter (where feedback = 'up') as up, count(*) filter (where feedback = 'down') as down
      from sold where day = p_day
  ),
  notes as (
    select token, feedback_note as note from sold
     where day = p_day and feedback = 'down' and coalesce(feedback_note, '') <> ''
     order by paid_at desc limit 10
  )
  select json_build_object(
    'day', p_day,
    'today', (select json_build_object('orders', coalesce(orders, 0), 'revenue', coalesce(revenue, 0)) from (select 1) x left join totals on totals.day = p_day),
    'yesterday', (select json_build_object('orders', coalesce(orders, 0), 'revenue', coalesce(revenue, 0)) from (select 1) x left join totals on totals.day = p_day - 1),
    'last_week', (select json_build_object('orders', coalesce(orders, 0), 'revenue', coalesce(revenue, 0)) from (select 1) x left join totals on totals.day = p_day - 7),
    'split', (select json_build_object(
        'cash', coalesce(sum(amount) filter (where payment_mode = 'cash' or settled_by = 'cash'), 0),
        'online', coalesce(sum(amount) filter (where payment_mode not in ('cash', 'swiggy', 'zomato') and coalesce(settled_by, '') <> 'cash'), 0),
        'swiggy', coalesce(sum(amount) filter (where payment_mode = 'swiggy'), 0),
        'zomato', coalesce(sum(amount) filter (where payment_mode = 'zomato'), 0),
        'tips', coalesce(sum(tip), 0)) from sold where day = p_day),
    'open_tables', (select json_build_object('tables', count(distinct session_id), 'amount', coalesce(sum(amount), 0)) from public.orders
        where shop_id = p_shop_id and day = p_day and status in ('paid', 'handed_over') and payment_mode = 'table' and cash_received_at is null),
    'cash_pending', (select json_build_object('orders', count(*), 'amount', coalesce(sum(amount), 0)) from public.orders
        where shop_id = p_shop_id and day = p_day and status = 'paid' and payment_mode = 'cash' and cash_received_at is null),
    'items', coalesce((select json_agg(items) from items), '[]'::json),
    'hours', coalesce((select json_agg(hours) from hours), '[]'::json),
    'feedback', (select row_to_json(fb) from fb),
    'complaints', coalesce((select json_agg(notes) from notes), '[]'::json)
  ) into result;
  return result;
end $$;
revoke all on function public.sales_report(uuid, date) from public, anon;
grant execute on function public.sales_report(uuid, date) to authenticated;

notify pgrst, 'reload schema';
