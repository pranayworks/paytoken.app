-- Customer extras: loyalty ("every Nth order, one item free"), ready alerts on the phone (web push),
-- and a private store for server-made keys.

-- Loyalty: the owner turns it on in Settings. 0 = off.
alter table public.shops add column if not exists loyalty_every integer not null default 0;   -- e.g. 10 = every 10th order
alter table public.shops add column if not exists loyalty_cap integer not null default 0;     -- free item worth up to ₹X (0 = any one item)
do $$ begin
  alter table public.shops add constraint shops_loyalty_ok check (loyalty_every in (0, 5, 6, 7, 8, 9, 10, 12, 15, 20) and loyalty_cap between 0 and 1000);
exception when duplicate_object then null; end $$;

-- Orders: the reward taken off, whose phone it counts for (a one-way code, never the number itself), and where to
-- send the "ready" alert (the phone's own push address, kept only with this one order).
alter table public.orders add column if not exists discount integer not null default 0;
alter table public.orders add column if not exists loyalty_key text;
alter table public.orders add column if not exists push_sub jsonb;
do $$ begin
  alter table public.orders add constraint orders_extras_ok check (discount >= 0 and (loyalty_key is null or char_length(loyalty_key) = 64) and (push_sub is null or char_length(push_sub::text) <= 2000));
exception when duplicate_object then null; end $$;
create index if not exists orders_loyalty_idx on public.orders (shop_id, loyalty_key) where loyalty_key is not null;

-- Keys the server makes for itself (the push-alert key pair). Server only: no one else can read it.
create table if not exists public.app_secrets (
  name text primary key check (char_length(name) between 1 and 60),
  value text not null check (char_length(value) <= 4000),
  created_at timestamptz not null default now()
);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;

-- A reward can make an order free (one tea, 10th visit): totals may now be ₹0.
alter table public.orders drop constraint if exists orders_amount_check;
alter table public.orders add constraint orders_amount_check check (amount >= 0);

notify pgrst, 'reload schema';
