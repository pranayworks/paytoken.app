-- An item ran out after the customer paid: staff refund just those items (or the whole order).
-- orders.amount goes down by the refund, so reports stay right; refunds keeps the record of what, how and who.
alter table public.orders add column if not exists refunded_amount integer not null default 0;
alter table public.orders add column if not exists refunds jsonb not null default '[]'::jsonb;
do $$ begin
  alter table public.orders add constraint orders_refunded_ok check (refunded_amount >= 0 and jsonb_typeof(refunds) = 'array' and jsonb_array_length(refunds) <= 50);
exception when duplicate_object then null; end $$;
notify pgrst, 'reload schema';
