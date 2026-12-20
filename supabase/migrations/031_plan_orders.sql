-- "Pay now": a shop owner pays their Paytoken plan online (to Paytoken's own Cashfree account). Safe to run again.
-- One row per payment started; only the server reads or writes it.
create table if not exists public.plan_orders (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  amount integer not null check (amount > 0 and amount <= 10000000),
  months integer not null default 1 check (months between 1 and 12),
  status text not null default 'awaiting' check (status in ('awaiting', 'paid', 'failed')),
  ref text not null default '' check (char_length(ref) <= 120),
  created_by uuid,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists plan_orders_shop_idx on public.plan_orders (shop_id, created_at desc);
alter table public.plan_orders enable row level security;
revoke all on public.plan_orders from public, anon, authenticated;
grant select, insert, update, delete on public.plan_orders to service_role;

-- Remembers that a shop was paused automatically for an unpaid plan (so the team email and the owner's notice say why).
alter table public.shops add column if not exists auto_paused_at timestamptz;

-- Plan reminder emails to the shop owner: which one was sent last, for which plan end date (each goes once).
alter table public.shops add column if not exists owner_notice_for date;
alter table public.shops add column if not exists owner_notice_stage text not null default '';
