-- 054: New-order alerts on staff phones, even with the screen locked or the app closed (web push).
-- Each phone that turns on "Order alerts" on the Live orders screen is saved here. Server only (no app access).
create table if not exists public.staff_push_subs (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  user_id uuid not null,
  endpoint text not null check (char_length(endpoint) <= 800),
  sub jsonb not null,
  device text not null default '' check (char_length(device) <= 80),
  created_at timestamptz not null default now(),
  last_ok_at timestamptz,
  fails integer not null default 0,
  unique (shop_id, endpoint)
);
create index if not exists staff_push_subs_shop_idx on public.staff_push_subs (shop_id);
alter table public.staff_push_subs enable row level security;

-- Each new paid order alerts the staff once, even if the payment is confirmed twice (webhook and page).
alter table public.orders add column if not exists staff_alert_at timestamptz;
