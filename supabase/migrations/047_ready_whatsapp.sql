-- "Your order is ready" on WhatsApp: the customer's mobile number, kept with the order only to send that one message,
-- and wiped automatically a day later.
alter table public.orders add column if not exists notify_phone text;
do $$ begin
  alter table public.orders add constraint orders_notify_phone_ok check (notify_phone is null or notify_phone ~ '^[6-9][0-9]{9}$');
exception when duplicate_object then null; end $$;
alter table public.orders add column if not exists ready_sent text check (ready_sent is null or ready_sent in ('push', 'whatsapp', 'none'));

notify pgrst, 'reload schema';
