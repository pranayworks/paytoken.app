-- 1) Staff can see the whole menu (sold-out items too) and every staff role can mark items sold out / back.
--    Before this, staff could not read menu items at all, so the sold-out list was empty and their taps saved nothing.
drop policy if exists "staff read menu" on public.menu_items;
create policy "staff read menu" on public.menu_items for select to authenticated using (public.is_shop_staff(shop_id));
drop policy if exists "staff update menu" on public.menu_items;
create policy "staff update menu" on public.menu_items for update to authenticated
  using (public.is_shop_staff(shop_id, array['manager', 'cashier', 'kitchen', 'waiter']))
  with check (public.is_shop_staff(shop_id, array['manager', 'cashier', 'kitchen', 'waiter']));

-- 2) Lunch / tea breaks on the attendance record: [{ "from": "...", "to": "..." }, ...]
alter table public.staff_attendance add column if not exists breaks jsonb not null default '[]'::jsonb;
do $$ begin
  alter table public.staff_attendance add constraint staff_attendance_breaks_ok check (jsonb_typeof(breaks) = 'array' and jsonb_array_length(breaks) <= 10);
exception when duplicate_object then null; end $$;

-- 3) Co-owners ("partner"): a second person (partner, family) with the owner's powers in the shop dashboard,
--    with their own login. A partner counts for every staff role, and can manage the menu, settings and staff.
alter table public.shop_members drop constraint if exists shop_members_role_check;
alter table public.shop_members add constraint shop_members_role_check check (role in ('partner', 'manager', 'cashier', 'waiter', 'kitchen'));
create or replace function public.is_shop_staff(p_shop uuid, p_roles text[] default null)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.shops where id = p_shop and owner_id = auth.uid())
      or exists (select 1 from public.shop_members where shop_id = p_shop and user_id = auth.uid()
                  and (p_roles is null or role = any(p_roles) or role = 'partner'));
$$;
drop policy if exists "partner manages menu" on public.menu_items;
create policy "partner manages menu" on public.menu_items for all to authenticated
  using (public.is_shop_staff(shop_id, array['partner'])) with check (public.is_shop_staff(shop_id, array['partner']));
drop policy if exists "partner updates shop" on public.shops;
create policy "partner updates shop" on public.shops for update to authenticated
  using (public.is_shop_staff(id, array['partner'])) with check (public.is_shop_staff(id, array['partner']));
drop policy if exists "partner manages team" on public.shop_members;
create policy "partner manages team" on public.shop_members for all to authenticated
  using (public.is_shop_staff(shop_id, array['partner'])) with check (public.is_shop_staff(shop_id, array['partner']));

notify pgrst, 'reload schema';
