-- "Use my own UPI ID": customers pay straight to the shop's own UPI ID (PhonePe / GPay / Paytm business QR),
-- with no payment gateway. Staff confirm each payment on the kitchen screen (soundbox / UPI app), then the
-- token is given. Safe to run again.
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

notify pgrst, 'reload schema';
