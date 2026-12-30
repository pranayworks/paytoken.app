-- 1) Reward points (Settings → Reward points). Off until the owner turns it on. Points come from this shop's own
--    paid bills (counted by the customer's phone, stored only as a one-way code) and only work at this shop.
-- 2) Ready step on/off (Settings → All switches). Canteens where everything is already made can turn it off:
--    a paid order then counts as ready straight away. Safe to run again.
alter table public.shops add column if not exists points_on boolean not null default false;
alter table public.shops add column if not exists points_per_100 integer not null default 100;
alter table public.shops add column if not exists points_redeem integer not null default 100;
alter table public.shops add column if not exists points_value integer not null default 10;
alter table public.shops add column if not exists points_days integer not null default 90;
alter table public.shops add column if not exists ready_step boolean not null default true;
alter table public.shops drop constraint if exists shops_points_check;
alter table public.shops add constraint shops_points_check check (
  points_per_100 between 1 and 1000 and points_redeem between 10 and 100000 and points_value between 1 and 2000 and points_days between 7 and 730);
alter table public.orders add column if not exists points_used integer not null default 0;
alter table public.orders drop constraint if exists orders_points_used_check;
alter table public.orders add constraint orders_points_used_check check (points_used between 0 and 1000000);
notify pgrst, 'reload schema';
