-- Staff sign in with phone + password, attendance with shift end, and the owner's own menu filters.
alter table public.shop_members add column if not exists phone text;
alter table public.shop_invites add column if not exists member_id uuid references public.shop_members(id) on delete cascade;
alter table public.shops add column if not exists shift_ends_at time;
alter table public.staff_attendance add column if not exists left_early boolean not null default false;
-- Menu filters the owner makes ("Jain", "Combos", "Bestseller"…) and which dishes each one shows.
alter table public.shops add column if not exists menu_filters jsonb not null default '[]'::jsonb;
alter table public.menu_items add column if not exists tags text[] not null default '{}';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'shops_menu_filters_small') then
    alter table public.shops add constraint shops_menu_filters_small check (jsonb_typeof(menu_filters) = 'array' and jsonb_array_length(menu_filters) <= 12);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'menu_items_tags_small') then
    alter table public.menu_items add constraint menu_items_tags_small check (coalesce(array_length(tags, 1), 0) <= 12);
  end if;
end $$;
