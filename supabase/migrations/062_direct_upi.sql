-- "Use my own UPI ID": customers pay straight to the shop's own UPI ID (PhonePe / GPay / Paytm business QR),
-- with no payment gateway. The customer gets the token at once; staff tick "UPI received" (soundbox / UPI app)
-- before handing over. Run after 057. Safe to run again.
alter table public.shops add column if not exists upi_direct boolean not null default false;
alter table public.shops add column if not exists upi_vpa text not null default '';
alter table public.shops add column if not exists upi_payee text not null default '';
alter table public.shops drop constraint if exists shops_upi_vpa_check;
alter table public.shops add constraint shops_upi_vpa_check check (upi_vpa = '' or upi_vpa ~ '^[a-z0-9._-]{2,200}@[a-z][a-z0-9.-]{1,63}$');
alter table public.shops drop constraint if exists shops_upi_payee_check;
alter table public.shops add constraint shops_upi_payee_check check (char_length(upi_payee) <= 60);

-- 'upi' = paid straight to the shop's UPI ID, confirmed by staff.
alter table public.orders drop constraint if exists orders_payment_mode_check;
alter table public.orders add constraint orders_payment_mode_check check (payment_mode in ('test', 'phonepe', 'cashfree', 'cash', 'table', 'wallet', 'upi'));
-- The 4-digit code in the UPI payment note ("Paytoken 4821"), so staff can match it in their UPI app.
alter table public.orders add column if not exists upi_code text;
alter table public.orders drop constraint if exists orders_upi_code_check;
alter table public.orders add constraint orders_upi_code_check check (upi_code is null or upi_code ~ '^[0-9]{4}$');
-- Who confirmed it, and when (for the owner: payments confirmed by each staff member).
alter table public.orders add column if not exists upi_checked_by text;
create index if not exists orders_upi_wait_idx on public.orders (shop_id, created_at) where payment_mode = 'upi' and status = 'awaiting_payment';

-- The token is given at once (no waiting); staff tick "UPI received" before handing over, like cash.
alter table public.orders add column if not exists upi_ok_at timestamptz;
create index if not exists orders_upi_due_idx on public.orders (shop_id, day) where payment_mode = 'upi' and status = 'paid' and upi_ok_at is null;

-- Hand over is blocked until the UPI payment is ticked as received (needs 057 first).
create or replace function public.hand_over(p_shop_id uuid, p_token integer, p_pin text default null)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_day date := public.token_day(p_shop_id, p_token);
  open_n integer;
  done_at timestamptz;
  cash_due integer;
  upi_due integer;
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
         array_agg(distinct pickup_pin) filter (where status = 'paid' and pickup_pin is not null),
         sum(amount) filter (where status = 'paid' and payment_mode = 'upi' and upi_ok_at is null)
    into open_n, done_at, cash_due, pins, upi_due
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
  if upi_due is not null then
    return json_build_object('ok', false, 'upi_due', true, 'message',
      format('Token #%s was paid by UPI to your UPI ID. Check Rs %s came in (soundbox / UPI app), tap "UPI received", then hand over.', p_token, upi_due));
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
