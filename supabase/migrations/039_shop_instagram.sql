-- The shop's own Instagram handle (shown on its QR poster and menu page).
alter table public.shops add column if not exists instagram text not null default '';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'shops_instagram_handle') then
    alter table public.shops add constraint shops_instagram_handle check (instagram ~ '^[A-Za-z0-9._]{0,30}$');
  end if;
end $$;

-- Which filter buttons customers see on the menu (the owner decides in Menu → Your menu filters).
alter table public.shops add column if not exists show_diet_filter boolean not null default false;
alter table public.shops add column if not exists show_cat_filter boolean not null default true;
