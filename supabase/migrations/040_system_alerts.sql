-- Team alerts already sent (so the same alert isn't emailed again and again) and when background checks last ran.
create table if not exists public.system_alerts (
  key text primary key check (char_length(key) between 1 and 200),
  last_at timestamptz not null default now(),
  times integer not null default 1,
  note text not null default '' check (char_length(note) <= 500)
);
alter table public.system_alerts enable row level security; -- server only
