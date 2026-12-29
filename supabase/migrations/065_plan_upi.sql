-- Plan payments straight to Paytoken's own UPI ID: the owner pays from their UPI app and types the UPI
-- reference (UTR); the Paytoken team checks its bank / UPI app and taps Confirm, which extends the plan
-- and makes the bill. Safe to run again.
create table if not exists public.plan_upi_claims (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  months integer not null check (months in (1, 12)),
  amount integer not null check (amount between 1 and 500000),
  utr text not null check (utr ~ '^[0-9]{12}$'),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by text not null default '',
  note text not null default '' check (char_length(note) <= 200)
);
create unique index if not exists plan_upi_claims_utr on public.plan_upi_claims (utr) where status <> 'rejected';
create index if not exists plan_upi_claims_pending on public.plan_upi_claims (status, created_at) where status = 'pending';
alter table public.plan_upi_claims enable row level security; -- only the server (service role) reads and writes it
notify pgrst, 'reload schema';
