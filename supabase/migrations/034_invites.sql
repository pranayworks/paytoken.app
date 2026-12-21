-- Short welcome links for new clients (paytoken-app.vercel.app/w/AbC123xYz9). Safe to run again.
-- The code works once, for 7 days. The password is set on Paytoken's server, so it can't fail because the
-- link was opened in WhatsApp's preview or in another browser.
create table if not exists public.shop_invites (
  code text primary key check (char_length(code) between 10 and 40),
  shop_id uuid not null references public.shops(id) on delete cascade,
  email text not null check (char_length(email) <= 200),
  owner_name text not null default '' check (char_length(owner_name) <= 80),
  created_by uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  used_at timestamptz
);
create index if not exists shop_invites_shop_idx on public.shop_invites (shop_id, created_at desc);
alter table public.shop_invites enable row level security;
revoke all on public.shop_invites from public, anon, authenticated;
grant select, insert, update, delete on public.shop_invites to service_role;

-- The owner's name, for the welcome page and emails.
alter table public.shops add column if not exists owner_name text not null default '' check (char_length(owner_name) <= 80);
