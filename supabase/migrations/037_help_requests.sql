-- "Help" button: problems sent by customers, shop owners and staff. Emailed to the team and kept here.
create table if not exists public.help_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  who text not null check (who in ('customer', 'owner', 'staff', 'visitor')),
  shop_id uuid references public.shops(id) on delete set null,
  order_id uuid,
  user_id uuid,
  name text not null default '' check (char_length(name) <= 80),
  phone text not null default '' check (char_length(phone) <= 15),
  email text not null default '' check (char_length(email) <= 200),
  topic text not null default 'other' check (char_length(topic) <= 40),
  message text not null check (char_length(message) between 5 and 2000),
  page text not null default '' check (char_length(page) <= 300),
  device text not null default '' check (char_length(device) <= 300),
  ip_hash text not null default '',
  status text not null default 'open' check (status in ('open', 'solved')),
  solved_at timestamptz,
  team_note text not null default '' check (char_length(team_note) <= 1000)
);
create index if not exists help_requests_open on public.help_requests (status, created_at desc);
create index if not exists help_requests_ip on public.help_requests (ip_hash, created_at desc);
alter table public.help_requests enable row level security; -- only the server (service role) reads or writes
