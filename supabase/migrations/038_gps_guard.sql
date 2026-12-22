-- GPS guard: QR orders only from phones at the shop (within geo_radius_m metres of the shop's location).
alter table public.shops add column if not exists geo_lat double precision;
alter table public.shops add column if not exists geo_lng double precision;
alter table public.shops add column if not exists geo_radius_m integer not null default 100;
alter table public.shops add column if not exists geo_guard boolean not null default false;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'shops_geo_valid') then
    alter table public.shops add constraint shops_geo_valid check (
      (geo_lat is null or geo_lat between -90 and 90) and (geo_lng is null or geo_lng between -180 and 180)
      and geo_radius_m between 30 and 2000 and (not geo_guard or (geo_lat is not null and geo_lng is not null)));
  end if;
end $$;
