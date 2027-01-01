-- Phone alerts for the Paytoken team: new demo requests, referrals, owner verifications, Help tickets, field
-- visits and follow-ups buzz every team phone that turned alerts on (bell → "Phone alerts"). Server only. Safe to run again.
create table if not exists public.team_push_subs (
  endpoint text primary key check (char_length(endpoint) <= 800),
  user_id uuid not null,
  sub jsonb not null,
  device text not null default '' check (char_length(device) <= 80),
  fails integer not null default 0 check (fails between 0 and 1000),
  created_at timestamptz not null default now()
);
alter table public.team_push_subs enable row level security;
revoke all on public.team_push_subs from anon, authenticated;
grant select, insert, update, delete on public.team_push_subs to service_role;
notify pgrst, 'reload schema';
