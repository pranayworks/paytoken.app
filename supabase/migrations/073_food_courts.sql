-- Food courts and drive-ins: many shops under ONE QR. The customer scans one QR, sees every shop, puts items from
-- several shops in one cart, and pays each shop separately (each shop's money goes to its own bank). The Paytoken
-- team creates a court and adds shops to it (admin → Food courts). Safe to run again.
create table if not exists public.food_courts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$' and slug !~ '--'),
  name text not null check (char_length(name) between 2 and 80),
  area text not null default '' check (char_length(area) <= 80),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.food_courts enable row level security;
revoke all on public.food_courts from anon, authenticated;
grant select, insert, update, delete on public.food_courts to service_role;

alter table public.shops add column if not exists court_id uuid references public.food_courts(id) on delete set null;
create index if not exists shops_court_idx on public.shops (court_id) where court_id is not null;
-- Only the Paytoken team (server) puts a shop in a court: a signed-in owner can never change it.
create or replace function public.protect_court_id() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.role() = 'authenticated' then
    if tg_op = 'INSERT' then new.court_id := null; else new.court_id := old.court_id; end if;
  end if;
  return new;
end $$;
drop trigger if exists shops_protect_court on public.shops;
create trigger shops_protect_court before insert or update on public.shops
  for each row execute function public.protect_court_id();

notify pgrst, 'reload schema';
