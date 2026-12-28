-- Staff performance: who marked each order ready and who handed it over.
-- Filled in by the database itself (from the signed-in staff member), so it works from every screen.
alter table public.orders add column if not exists ready_by uuid;
alter table public.orders add column if not exists handed_by uuid;

create or replace function public.orders_who_served() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.ready_at is not null and old.ready_at is null and new.ready_by is null then
    new.ready_by := auth.uid();
  end if;
  if new.status = 'handed_over' and old.status is distinct from 'handed_over' and new.handed_by is null then
    new.handed_by := auth.uid();
  end if;
  return new;
end $$;

drop trigger if exists orders_who_served on public.orders;
create trigger orders_who_served before update on public.orders
  for each row execute function public.orders_who_served();

create index if not exists orders_shop_day_served on public.orders (shop_id, day) where handed_by is not null or ready_by is not null;

notify pgrst, 'reload schema';
