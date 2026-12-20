-- Each shop's own Cashfree account, so customers' money goes straight to the shop's bank. Safe to run again.
-- Only the server (service role) can read this table: the secret is also locked before it is saved.
create table if not exists public.shop_gateways (
  shop_id uuid primary key references public.shops(id) on delete cascade,
  provider text not null default 'cashfree' check (provider in ('cashfree')),
  env text not null default 'production' check (env in ('production', 'sandbox')),
  client_id text not null check (length(client_id) between 4 and 200),
  secret_enc text not null check (length(secret_enc) between 10 and 2000),
  secret_last4 text not null default '',
  status text not null default 'ok' check (status in ('ok', 'down')),
  issue text not null default '',
  checked_at timestamptz,
  ok_at timestamptz,
  down_since timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.shop_gateways enable row level security;
revoke all on public.shop_gateways from public, anon, authenticated;
grant select, insert, update, delete on public.shop_gateways to service_role;
