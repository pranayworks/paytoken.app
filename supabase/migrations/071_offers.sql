-- Offers & festivals (Settings → Offers & festivals). The shop's own offers: % off, ₹ off above a bill, special
-- price on items, buy X get Y, combo price, double reward points. Each has start / end time, optional daily hours
-- and weekdays. Written only by the server (owner/manager); the menu shows only offers that are on now or soon.
create table if not exists public.shop_offers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 60),
  note text not null default '' check (char_length(note) <= 140),
  kind text not null check (kind in ('pct', 'flat', 'price', 'bxgy', 'combo', 'points2')),
  value integer not null default 0 check (value between 0 and 100000),
  min_bill integer not null default 0 check (min_bill between 0 and 100000),
  max_off integer not null default 0 check (max_off between 0 and 100000),
  buy integer not null default 1 check (buy between 1 and 20),
  get integer not null default 1 check (get between 1 and 20),
  item_ids text[] not null default '{}' check (cardinality(item_ids) <= 30),
  starts_at timestamptz,
  ends_at timestamptz not null,
  daily_from text check (daily_from is null or daily_from ~ '^[0-2][0-9]:[0-5][0-9]$'),
  daily_to text check (daily_to is null or daily_to ~ '^[0-2][0-9]:[0-5][0-9]$'),
  days integer[] not null default '{}',
  theme text not null default 'none' check (char_length(theme) <= 20),
  active boolean not null default true,
  stack boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shop_offers_shop on public.shop_offers (shop_id, ends_at);
alter table public.shop_offers enable row level security;
revoke all on public.shop_offers from anon, authenticated;
grant select, insert, update, delete on public.shop_offers to service_role;

-- On each order: which offer was used and how much it saved (for the bill and reports); extra points (double points days).
alter table public.orders add column if not exists offer_name text not null default '' check (char_length(offer_name) <= 60);
alter table public.orders add column if not exists offer_off integer not null default 0 check (offer_off between 0 and 100000);
alter table public.orders add column if not exists points_bonus integer not null default 0 check (points_bonus between 0 and 1000000);
notify pgrst, 'reload schema';
