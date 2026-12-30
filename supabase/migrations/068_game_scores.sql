-- Games on the token page (Samosa Gulp, Chai Tower): one best score per order per game, for "today's top
-- scorers at this shop". Written only by the server. No names: the board shows token numbers. Safe to run again.
create table if not exists public.game_scores (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  day date not null,
  game text not null check (game in ('gulp', 'tower')),
  token integer not null default 0 check (token between 0 and 100000),
  score integer not null check (score between 0 and 100000),
  plays integer not null default 1 check (plays between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_id, game)
);
create index if not exists game_scores_board on public.game_scores (shop_id, day, game, score desc);
alter table public.game_scores enable row level security;
revoke all on public.game_scores from anon, authenticated;
grant select, insert, update, delete on public.game_scores to service_role;
notify pgrst, 'reload schema';
