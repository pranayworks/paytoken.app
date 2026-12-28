-- 057: Orders from last night carry over past midnight.
-- Before: an order paid at 11:58 pm vanished from Live orders at 12:00, and Ready / Hand over said
-- "Token #5 has no order today". Now a token that is not used yet today, but is still waiting from
-- last night (paid in the last 6 hours), is found on yesterday's date until it is handed over.

create or replace function public.token_day(p_shop_id uuid, p_token integer)
returns date
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from public.orders where shop_id = p_shop_id and day = public.india_today() and token = p_token)
      then public.india_today()
    when exists (select 1 from public.orders where shop_id = p_shop_id and day = public.india_today() - 1 and token = p_token
                  and status in ('paid', 'handed_over') and coalesce(paid_at, created_at) > now() - interval '6 hours')
      then public.india_today() - 1
    else public.india_today()
  end
$$;
revoke all on function public.token_day(uuid, integer) from public, anon;

create or replace function public.mark_ready(p_shop_id uuid, p_token integer)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_day date := public.token_day(p_shop_id, p_token);
  n integer;
begin
  if not public.is_shop_staff(p_shop_id) then
    raise exception 'not your shop';
  end if;
  update public.orders set ready_at = coalesce(ready_at, now())
   where shop_id = p_shop_id and day = v_day and token = p_token and status = 'paid';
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
  v_day date := public.token_day(p_shop_id, p_token);
  total integer;
begin
  if not public.is_shop_staff(p_shop_id) then
    raise exception 'not your shop';
  end if;
  with u as (
    update public.orders set cash_received_at = now()
     where shop_id = p_shop_id and day = v_day and token = p_token and status = 'paid'
       and payment_mode = 'cash' and cash_received_at is null
    returning amount
  ) select sum(amount) into total from u;
  if total is null then
    if exists (select 1 from public.orders where shop_id = p_shop_id and day = v_day and token = p_token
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
  v_day date := public.token_day(p_shop_id, p_token);
  open_n integer;
  done_at timestamptz;
  cash_due integer;
  pins text[];
  all_items jsonb;
begin
  if not public.is_shop_staff(p_shop_id) then
    raise exception 'not your shop';
  end if;
  perform 1 from public.orders where shop_id = p_shop_id and day = v_day and token = p_token for update;
  if not found then
    return json_build_object('ok', false, 'message', format('Token #%s has no order today. Do not hand over.', p_token));
  end if;
  select count(*) filter (where status = 'paid'), max(handed_over_at) filter (where status = 'handed_over'),
         sum(amount) filter (where status = 'paid' and payment_mode = 'cash' and cash_received_at is null),
         array_agg(distinct pickup_pin) filter (where status = 'paid' and pickup_pin is not null)
    into open_n, done_at, cash_due, pins
    from public.orders where shop_id = p_shop_id and day = v_day and token = p_token;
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
   where o.shop_id = p_shop_id and o.day = v_day and o.token = p_token and o.status = 'paid';
  update public.orders set status = 'handed_over', handed_over_at = now()
   where shop_id = p_shop_id and day = v_day and token = p_token and status = 'paid';
  return json_build_object('ok', true, 'message', format('Matched. Token #%s handed over.', p_token), 'items', all_items);
end $$;
revoke all on function public.hand_over(uuid, integer, text) from public, anon;
grant execute on function public.hand_over(uuid, integer, text) to authenticated;

create or replace function public.cancel_cash_order(p_shop_id uuid, p_token integer)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_day date := public.token_day(p_shop_id, p_token);
  n integer;
  tbl integer;
begin
  if not public.is_shop_staff(p_shop_id) then
    raise exception 'not your shop';
  end if;
  with u as (
    update public.orders set status = 'cancelled'
     where shop_id = p_shop_id and day = v_day and token = p_token and cash_received_at is null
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

