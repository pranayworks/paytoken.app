-- Shops are created only by the Paytoken team (admin console, server side).
-- Owners can read and edit their own shop, but can no longer add new shops themselves.
drop policy if exists "owner manages shop" on public.shops;
drop policy if exists "owner reads shop" on public.shops;
drop policy if exists "owner updates shop" on public.shops;
create policy "owner reads shop" on public.shops
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "owner updates shop" on public.shops
  for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
