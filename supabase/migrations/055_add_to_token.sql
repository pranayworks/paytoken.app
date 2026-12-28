-- 055: "Add to my token". A customer who already has token #42 can order more and keep #42:
-- the new order points to the first one (parent_id) and gets the same token number and pickup PIN when paid.
-- The counter functions below now act on every open order with that token, so Ready, Cash received and
-- Hand over cover the whole token at once.
alter table public.orders add column if not exists parent_id uuid references public.orders(id) on delete set null;
create index if not exists orders_parent_idx on public.orders (parent_id) where parent_id is not null;
-- One token number per shop per day stays unique for first orders; orders added to a token share its number.
alter table public.orders drop constraint if exists orders_shop_id_day_token_key;
create unique index if not exists orders_token_unique_idx on public.orders (shop_id, day, token) where token is not null and parent_id is null;

create or replace function public.mark_order_paid(p_order_id uuid, p_mode text, p_ref text)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  p public.orders;
  t integer;
  pin text;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'order not found';
  end if;
  if o.status <> 'awaiting_payment' then
    return o.token;
  end if;
  -- Added to an earlier token that is still waiting to be collected today: keep that token and PIN.
  if o.parent_id is not null then
    select * into p from public.orders where id = o.parent_id and shop_id = o.shop_id and day = o.day and status = 'paid' and token is not null;
    if found then t := p.token; pin := p.pickup_pin; end if;
  end if;
  if t is null then
    insert into public.token_counters (shop_id, day, last_token)
    values (o.shop_id, o.day, 1)
    on conflict (shop_id, day) do update set last_token = token_counters.last_token + 1
    returning last_token into t;
  end if;
  update public.orders
     set status = 'paid', token = t, payment_mode = p_mode, payment_ref = p_ref, paid_at = now(),
         pickup_pin = coalesce(pin, lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 10000)::text, 4, '0'))
   where id = p_order_id;
  return t;
end $$;
revoke all on function public.mark_order_paid(uuid, text, text) from public, anon, authenticated;
grant execute on function public.mark_order_paid(uuid, text, text) to service_role;

create or replace function public.mark_ready(p_shop_id uuid, p_token integer)
returns json
language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  if not public.is_shop_staff(p_shop_id) then
    raise exception 'not your shop';
  end if;
  update public.orders set ready_at = coalesce(ready_at, now())
   where shop_id = p_shop_id and day = public.india_today() and token = p_token and status = 'paid';
  get diagnostics n = row_count;
  if n = 0 then
    return json_build_object('ok', false, 'message', format('Token #%s is not a pending paid order.', p_token));
  end if;
  return json_build_object('ok', true, 'message', format('Token #%s marked ready.', p_token));
end $$;
revoke all on function public.mark_ready(uuid, integer) from public, anon;
grant execute on function public.mark_ready(uuid, integer) to authenticated;

create or replace function public.mark_cash_received(p_shop_id uuid, p_token integer)
returns json
language plpgsql security definer set search_path = public as $$
declare
  total integer;
begin
  if not public.is_shop_staff(p_shop_id) then
    raise exception 'not your shop';
  end if;
  with u as (
    update public.orders set cash_received_at = now()
     where shop_id = p_shop_id and day = public.india_today() and token = p_token and status = 'paid'
       and payment_mode = 'cash' and cash_received_at is null
    returning amount
  ) select sum(amount) into total from u;
  if total is null then
    if exists (select 1 from public.orders where shop_id = p_shop_id and day = public.india_today() and token = p_token
                and status = 'paid' and payment_mode = 'cash') then
      return json_build_object('ok', true, 'message', format('Cash for token #%s was already received. You can hand it over.', p_token));
    end if;
    return json_build_object('ok', false, 'message', format('Token #%s is not an open cash order.', p_token));
  end if;
  return json_build_object('ok', true, 'message', format('Cash Rs %s received for token #%s. You can hand it over now.', total, p_token));
end $$;
revoke all on function public.mark_cash_received(uuid, integer) from public, anon;
grant execute on function public.mark_cash_received(uuid, integer) to authenticated;

create or replace function public.hand_over(p_shop_id uuid, p_token integer, p_pin text default null)
returns json
language plpgsql security definer set search_path = public as $$
declare
  open_n integer;
  done_at timestamptz;
  cash_due integer;
  pins text[];
  all_items jsonb;
begin
  if not public.is_shop_staff(p_shop_id) then
    raise exception 'not your shop';
  end if;
  perform 1 from public.orders where shop_id = p_shop_id and day = public.india_today() and token = p_token for update;
  if not found then
    return json_build_object('ok', false, 'message', format('Token #%s has no order today. Do not hand over.', p_token));
  end if;
  select count(*) filter (where status = 'paid'), max(handed_over_at) filter (where status = 'handed_over'),
         sum(amount) filter (where status = 'paid' and payment_mode = 'cash' and cash_received_at is null),
         array_agg(distinct pickup_pin) filter (where status = 'paid' and pickup_pin is not null)
    into open_n, done_at, cash_due, pins
    from public.orders where shop_id = p_shop_id and day = public.india_today() and token = p_token;
  if open_n = 0 and done_at is not null then
    return json_build_object('ok', false, 'message', format('Token #%s was already handed over at %s. Do not hand over again.',
      p_token, to_char(done_at at time zone 'Asia/Kolkata', 'HH12:MI AM')));
  end if;
  if open_n = 0 then
    return json_build_object('ok', false, 'message', format('Token #%s is not paid.', p_token));
  end if;
  if cash_due is not null then
    return json_build_object('ok', false, 'cash_due', true, 'message',
      format('Token #%s is a CASH order. Collect Rs %s first, tap "Cash received", then hand over.', p_token, cash_due));
  end if;
  if p_pin is not null and pins is not null and not (p_pin = any(pins)) then
    return json_build_object('ok', false, 'message', format('PIN does not match token #%s. Do not hand over.', p_token));
  end if;
  select coalesce(jsonb_agg(i), '[]'::jsonb) into all_items
    from public.orders o, jsonb_array_elements(o.items) i
   where o.shop_id = p_shop_id and o.day = public.india_today() and o.token = p_token and o.status = 'paid';
  update public.orders set status = 'handed_over', handed_over_at = now()
   where shop_id = p_shop_id and day = public.india_today() and token = p_token and status = 'paid';
  return json_build_object('ok', true, 'message', format('Matched. Token #%s handed over.', p_token), 'items', all_items);
end $$;
revoke all on function public.hand_over(uuid, integer, text) from public, anon;
grant execute on function public.hand_over(uuid, integer, text) to authenticated;

create or replace function public.cancel_cash_order(p_shop_id uuid, p_token integer)
returns json
language plpgsql security definer set search_path = public as $$
declare
  n integer;
  tbl integer;
begin
  if not public.is_shop_staff(p_shop_id) then
    raise exception 'not your shop';
  end if;
  with u as (
    update public.orders set status = 'cancelled'
     where shop_id = p_shop_id and day = public.india_today() and token = p_token and cash_received_at is null
       and ((payment_mode = 'cash' and status = 'paid') or (payment_mode = 'table' and status in ('paid', 'handed_over')))
    returning table_no
  ) select count(*), max(table_no) into n, tbl from u;
  if n = 0 then
    return json_build_object('ok', false, 'message', format('Token #%s can''t be cancelled here.', p_token));
  end if;
  return json_build_object('ok', true, 'message', case when tbl is not null
    then format('Token #%s cancelled and removed from Table %s''s bill.', p_token, tbl)
    else format('Token #%s cancelled (cash not paid).', p_token) end);
end $$;
revoke all on function public.cancel_cash_order(uuid, integer) from public, anon;
grant execute on function public.cancel_cash_order(uuid, integer) to authenticated;

-- Online payments: keep Cashfree's own reason when it refuses payments, so the team and the owner see exactly what to fix.
alter table public.shop_gateways add column if not exists detail text not null default '' check (char_length(detail) <= 200);
