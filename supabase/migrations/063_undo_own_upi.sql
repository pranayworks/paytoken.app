-- Undo 062 ("Use my own UPI ID" was removed; Paytoken is Cashfree only).
-- Puts hand over back exactly as in 057, so no order is blocked waiting for "UPI received".
-- Safe to run even if 062 was never run. Safe to run again.

-- Orders already paid to a shop's own UPI ID during the short test: treat them as checked.
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'orders' and column_name = 'upi_ok_at') then
    update public.orders set upi_ok_at = now() where payment_mode = 'upi' and upi_ok_at is null;
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'shops' and column_name = 'upi_direct') then
    update public.shops set upi_direct = false where upi_direct;
  end if;
end $$;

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

notify pgrst, 'reload schema';
