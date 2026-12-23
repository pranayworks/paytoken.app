-- Stock tracking: every stock change is recorded (added, sold, returned, counted), the owner is told when an item
-- runs low, and the menu follows the stock (0 left → sold out; restocked → back on the menu).

-- Low-stock alert level per item (default: 2 left), and when the owner was last told (so it's said once per restock).
alter table public.menu_items add column if not exists low_at integer not null default 2;
alter table public.menu_items add column if not exists low_alerted_at timestamptz;
do $$ begin
  alter table public.menu_items add constraint menu_items_low_at_ok check (low_at between 0 and 1000);
exception when duplicate_object then null; end $$;

-- The stock book: one row per change.
create table if not exists public.stock_moves (
  id bigint generated always as identity primary key,
  shop_id uuid not null references public.shops(id) on delete cascade,
  item_id uuid references public.menu_items(id) on delete set null,
  item_name text not null check (char_length(item_name) between 1 and 80),
  day date not null default (now() at time zone 'Asia/Kolkata')::date,
  kind text not null check (kind in ('add', 'count', 'sale', 'return')),
  qty integer not null check (qty between -100000 and 100000), -- add/sale/return: how many; count: the new total
  after integer check (after between 0 and 100000),            -- stock left after this change
  order_id uuid,
  by_name text check (char_length(by_name) <= 80),
  at timestamptz not null default now()
);
create index if not exists stock_moves_shop_day on public.stock_moves (shop_id, day);
alter table public.stock_moves enable row level security;
drop policy if exists "staff read stock moves" on public.stock_moves;
create policy "staff read stock moves" on public.stock_moves for select to authenticated using (public.is_shop_staff(shop_id));
revoke insert, update, delete on public.stock_moves from anon, authenticated; -- written only by the server and the trigger below

-- Paid order: take its items off the stock (as before) and write each one in the stock book.
create or replace function public.use_stock()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'paid' and (tg_op = 'INSERT' or old.status is distinct from 'paid') then
    with x as (
      select (i->>'item_id')::uuid as id, sum((i->>'qty')::int) as qty
        from jsonb_array_elements(new.items) i
       where (i->>'item_id') ~ '^[0-9a-f-]{36}$' and coalesce((i->>'qty')::int, 0) > 0 group by 1
    ), upd as (
      update public.menu_items m
         set stock = greatest(m.stock - x.qty, 0),
             available = case when m.stock - x.qty <= 0 then false else m.available end
        from x
       where m.id = x.id and m.shop_id = new.shop_id and m.stock is not null
      returning m.id, m.name, m.stock, x.qty
    )
    insert into public.stock_moves (shop_id, item_id, item_name, kind, qty, after, order_id)
    select new.shop_id, upd.id, left(upd.name, 80), 'sale', upd.qty, upd.stock, new.id from upd;
  end if;
  return null;
end $$;
drop trigger if exists orders_use_stock on public.orders;
create trigger orders_use_stock after insert or update of status on public.orders for each row execute function public.use_stock();

notify pgrst, 'reload schema';
