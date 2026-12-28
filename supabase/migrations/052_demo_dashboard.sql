-- 052: Demo dashboard for clients to show family and partners. One demo shop with sample data; the shared
-- demo login (demo-owner@paytoken.app) can look around and try orders, menu and stock, but can't change the
-- shop's settings, staff, payments or agreement, can't add shops, and can't delete menu items.
-- The server (service role) resets the sample data every few hours.
alter table public.shops add column if not exists is_demo boolean not null default false;

-- True when the request comes from the shared demo login.
create or replace function public.is_demo_login() returns boolean
language sql stable set search_path = public as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email', '') = 'demo-owner@paytoken.app'
$$;

create or replace function public.demo_lock() returns trigger
language plpgsql set search_path = public as $$
declare
  sid uuid;
  demo boolean := false;
begin
  if auth.role() <> 'authenticated' then return coalesce(new, old); end if; -- the server itself
  if tg_table_name = 'shops' then
    -- Nobody can mark or unmark a shop as the demo from the app.
    if tg_op = 'UPDATE' and new.is_demo is distinct from old.is_demo then raise exception 'Not allowed' using errcode = '42501'; end if;
    if tg_op = 'INSERT' and new.is_demo then raise exception 'Not allowed' using errcode = '42501'; end if;
    if public.is_demo_login() or (tg_op <> 'INSERT' and old.is_demo) then
      raise exception 'Locked in the demo' using errcode = '42501';
    end if;
    return coalesce(new, old);
  end if;
  sid := case when tg_op = 'DELETE' then old.shop_id else new.shop_id end;
  select s.is_demo into demo from public.shops s where s.id = sid;
  if coalesce(demo, false) or public.is_demo_login() then
    if tg_table_name = 'menu_items' and tg_op <> 'DELETE' then return new; end if; -- adding and editing items is part of the demo
    raise exception 'Locked in the demo' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists shops_demo_lock on public.shops;
create trigger shops_demo_lock before insert or update or delete on public.shops for each row execute function public.demo_lock();
drop trigger if exists shop_members_demo_lock on public.shop_members;
create trigger shop_members_demo_lock before insert or update or delete on public.shop_members for each row execute function public.demo_lock();
drop trigger if exists shop_invites_demo_lock on public.shop_invites;
create trigger shop_invites_demo_lock before insert or update or delete on public.shop_invites for each row execute function public.demo_lock();
drop trigger if exists shop_gateways_demo_lock on public.shop_gateways;
create trigger shop_gateways_demo_lock before insert or update or delete on public.shop_gateways for each row execute function public.demo_lock();
drop trigger if exists menu_items_demo_lock on public.menu_items;
create trigger menu_items_demo_lock before insert or update or delete on public.menu_items for each row execute function public.demo_lock();
