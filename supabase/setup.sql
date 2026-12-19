-- Paytoken: complete database setup for a NEW Supabase project.
-- Paste all of this into Supabase → SQL Editor → New query → Run. Safe to run again: it skips what already exists.
-- Built from supabase/schema.sql + supabase/migrations/*.sql (in order).

-- Paytoken database schema for Supabase (Postgres).
-- Run this once in Supabase: SQL Editor -> New query -> paste -> Run.

create extension if not exists pgcrypto;

-- India business day. Tokens restart from 1 every day.
create or replace function public.india_today() returns date
language sql stable set search_path = public as $$
  select (now() at time zone 'Asia/Kolkata')::date
$$;

-- ---------- Tables ----------

create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  area text not null default '',
  payment_mode text not null default 'test' check (payment_mode in ('test', 'phonepe')),
  accepting_orders boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.menu_items (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  category text not null default 'Other',
  price integer not null default 0 check (price >= 0 and price <= 100000), -- rupees
  available boolean not null default true,
  counter_only boolean not null default false, -- shown but paid at the counter (e.g. cigarettes)
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists menu_items_shop_idx on public.menu_items (shop_id, sort_order);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  day date not null default public.india_today(),
  token integer,
  items jsonb not null,               -- [{item_id, name, qty, price}]
  amount integer not null check (amount > 0), -- rupees
  status text not null default 'awaiting_payment'
    check (status in ('awaiting_payment', 'paid', 'handed_over', 'cancelled')),
  payment_mode text not null default 'test' check (payment_mode in ('test', 'phonepe')),
  payment_ref text,
  access_code text not null default encode(extensions.gen_random_bytes(18), 'hex'),
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  handed_over_at timestamptz,
  unique (shop_id, day, token)
);
create index if not exists orders_shop_day_idx on public.orders (shop_id, day, status);

create table if not exists public.token_counters (
  shop_id uuid not null references public.shops(id) on delete cascade,
  day date not null,
  last_token integer not null default 0,
  primary key (shop_id, day)
);

-- ---------- Row level security ----------
-- Shop owners manage their own data from the dashboard.
-- Customers never touch tables directly: the server uses the service role key.

alter table public.shops enable row level security;
alter table public.menu_items enable row level security;
alter table public.orders enable row level security;
alter table public.token_counters enable row level security;

drop policy if exists "owner manages shop" on public.shops;
create policy "owner manages shop" on public.shops
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists "owner manages menu" on public.menu_items;
create policy "owner manages menu" on public.menu_items
  for all to authenticated
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = (select auth.uid())));

-- Owners can see their orders. Changes go through hand_over() below.
drop policy if exists "owner reads orders" on public.orders;
create policy "owner reads orders" on public.orders
  for select to authenticated
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = (select auth.uid())));

-- Owners may not switch a shop to live payments themselves from the browser;
-- payment_mode is changed by the operator in the Supabase table editor.
create or replace function public.protect_payment_mode() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.role() = 'authenticated' then
    if tg_op = 'INSERT' then
      new.payment_mode := 'test';
    elsif new.payment_mode is distinct from old.payment_mode then
      new.payment_mode := old.payment_mode;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists shops_protect_payment_mode on public.shops;
create trigger shops_protect_payment_mode before insert or update on public.shops
  for each row execute function public.protect_payment_mode();

-- ---------- Payment: mark paid and give the next token (server only) ----------

create or replace function public.mark_order_paid(p_order_id uuid, p_mode text, p_ref text)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  t integer;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'order not found';
  end if;
  if o.status <> 'awaiting_payment' then
    return o.token; -- already paid: do nothing, return the existing token
  end if;

  insert into public.token_counters (shop_id, day, last_token)
  values (o.shop_id, o.day, 1)
  on conflict (shop_id, day) do update set last_token = token_counters.last_token + 1
  returning last_token into t;

  update public.orders
     set status = 'paid', token = t, payment_mode = p_mode, payment_ref = p_ref, paid_at = now()
   where id = p_order_id;
  return t;
end $$;

revoke all on function public.mark_order_paid(uuid, text, text) from public, anon, authenticated;
grant execute on function public.mark_order_paid(uuid, text, text) to service_role;

-- ---------- Counter: match a token and hand over (shop owner) ----------

create or replace function public.hand_over(p_shop_id uuid, p_token integer)
returns json
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  if not exists (select 1 from public.shops where id = p_shop_id and owner_id = auth.uid()) then
    raise exception 'not your shop';
  end if;

  select * into o from public.orders
   where shop_id = p_shop_id and day = public.india_today() and token = p_token
   for update;

  if not found then
    return json_build_object('ok', false, 'message', format('Token #%s has no paid order today. Do not hand over.', p_token));
  end if;
  if o.status = 'handed_over' then
    return json_build_object('ok', false, 'message', format('Token #%s was already handed over.', p_token));
  end if;
  if o.status <> 'paid' then
    return json_build_object('ok', false, 'message', format('Token #%s is not paid.', p_token));
  end if;

  update public.orders set status = 'handed_over', handed_over_at = now() where id = o.id;
  return json_build_object('ok', true, 'message', format('Matched. Token #%s handed over.', p_token), 'items', o.items);
end $$;

revoke all on function public.hand_over(uuid, integer) from public, anon;
grant execute on function public.hand_over(uuid, integer) to authenticated;

-- ---------- Live updates for the KOT screen ----------
do $$
begin
  alter publication supabase_realtime add table public.orders;
exception when duplicate_object then null;
end $$;

-- ---------- Table access ----------
-- Some Supabase projects don't expose new tables automatically, so grant exactly what each role needs.
grant select, insert, update, delete on public.shops, public.menu_items, public.orders, public.token_counters to service_role;
grant select, insert, update, delete on public.shops, public.menu_items to authenticated;
grant select on public.orders to authenticated;
revoke truncate, trigger, references on public.shops, public.menu_items, public.orders, public.token_counters from anon, authenticated;
revoke all on public.token_counters from anon, authenticated;
revoke all on public.shops, public.menu_items, public.orders from anon;

-- ---------- Order ready (staff tap "Ready", customer's phone buzzes) ----------
alter table public.orders add column if not exists ready_at timestamptz;

create or replace function public.mark_ready(p_shop_id uuid, p_token integer)
returns json
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  if not exists (select 1 from public.shops where id = p_shop_id and owner_id = auth.uid()) then
    raise exception 'not your shop';
  end if;
  select * into o from public.orders
   where shop_id = p_shop_id and day = public.india_today() and token = p_token
   for update;
  if not found or o.status <> 'paid' then
    return json_build_object('ok', false, 'message', format('Token #%s is not a pending paid order.', p_token));
  end if;
  update public.orders set ready_at = coalesce(ready_at, now()) where id = o.id;
  return json_build_object('ok', true, 'message', format('Token #%s marked ready.', p_token));
end $$;
revoke all on function public.mark_ready(uuid, integer) from public, anon;
grant execute on function public.mark_ready(uuid, integer) to authenticated;

-- ---------- Cashfree as a payment option ----------
alter table public.shops drop constraint if exists shops_payment_mode_check;
alter table public.shops add constraint shops_payment_mode_check check (payment_mode in ('test', 'phonepe', 'cashfree'));
alter table public.orders drop constraint if exists orders_payment_mode_check;
alter table public.orders add constraint orders_payment_mode_check check (payment_mode in ('test', 'phonepe', 'cashfree'));

-- ===== 004_growth_and_safety.sql =====
-- Growth features (cart suggestion, Google reviews, feedback, sales report) and scam protection.

-- ---------- Shop settings ----------
alter table public.shops add column if not exists google_review_url text
  check (google_review_url is null or (google_review_url ~ '^https://' and char_length(google_review_url) <= 300));
alter table public.shops add column if not exists upsell_item_id uuid references public.menu_items(id) on delete set null;

-- ---------- Order fields ----------
alter table public.orders add column if not exists pickup_pin text;           -- 4 digits, only on the customer's phone and the KOT
alter table public.orders add column if not exists feedback text check (feedback in ('up', 'down'));
alter table public.orders add column if not exists feedback_note text check (char_length(feedback_note) <= 200);
alter table public.orders add column if not exists client_hash text;          -- hashed IP, only for limiting order floods
create index if not exists orders_client_idx on public.orders (client_hash, created_at) where status = 'awaiting_payment';

-- ---------- Payment: mark paid, give the next token and a pickup PIN (server only) ----------
create or replace function public.mark_order_paid(p_order_id uuid, p_mode text, p_ref text)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  t integer;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'order not found';
  end if;
  if o.status <> 'awaiting_payment' then
    return o.token;
  end if;
  insert into public.token_counters (shop_id, day, last_token)
  values (o.shop_id, o.day, 1)
  on conflict (shop_id, day) do update set last_token = token_counters.last_token + 1
  returning last_token into t;
  update public.orders
     set status = 'paid', token = t, payment_mode = p_mode, payment_ref = p_ref, paid_at = now(),
         pickup_pin = lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 10000)::text, 4, '0')
   where id = p_order_id;
  return t;
end $$;
revoke all on function public.mark_order_paid(uuid, text, text) from public, anon, authenticated;
grant execute on function public.mark_order_paid(uuid, text, text) to service_role;

-- ---------- Counter: match token (+ PIN) and hand over ----------
drop function if exists public.hand_over(uuid, integer);
create or replace function public.hand_over(p_shop_id uuid, p_token integer, p_pin text default null)
returns json
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  if not exists (select 1 from public.shops where id = p_shop_id and owner_id = auth.uid()) then
    raise exception 'not your shop';
  end if;
  select * into o from public.orders
   where shop_id = p_shop_id and day = public.india_today() and token = p_token
   for update;
  if not found then
    return json_build_object('ok', false, 'message', format('Token #%s has no paid order today. Do not hand over.', p_token));
  end if;
  if o.status = 'handed_over' then
    return json_build_object('ok', false, 'message', format('Token #%s was already handed over at %s. Do not hand over again.',
      p_token, to_char(o.handed_over_at at time zone 'Asia/Kolkata', 'HH12:MI AM')));
  end if;
  if o.status <> 'paid' then
    return json_build_object('ok', false, 'message', format('Token #%s is not paid.', p_token));
  end if;
  if p_pin is not null and o.pickup_pin is not null and p_pin <> o.pickup_pin then
    return json_build_object('ok', false, 'message', format('PIN does not match token #%s. Do not hand over. Ask to see the live token screen.', p_token));
  end if;
  update public.orders set status = 'handed_over', handed_over_at = now() where id = o.id;
  return json_build_object('ok', true, 'message', format('Matched. Token #%s handed over.', p_token), 'items', o.items);
end $$;
revoke all on function public.hand_over(uuid, integer, text) from public, anon;
grant execute on function public.hand_over(uuid, integer, text) to authenticated;

-- ---------- Sales report for one day (shop owner) ----------
create or replace function public.sales_report(p_shop_id uuid, p_day date)
returns json
language plpgsql stable security definer set search_path = public as $$
declare
  result json;
begin
  if not exists (select 1 from public.shops where id = p_shop_id and owner_id = auth.uid()) then
    raise exception 'not your shop';
  end if;

  with sold as (
    select * from public.orders
     where shop_id = p_shop_id and status in ('paid', 'handed_over')
       and day in (p_day, p_day - 1, p_day - 7)
  ),
  totals as (
    select day, count(*) as orders, coalesce(sum(amount), 0) as revenue
      from sold group by day
  ),
  items as (
    select i->>'name' as name, sum((i->>'qty')::int) as qty, sum((i->>'qty')::int * (i->>'price')::int) as revenue
      from sold, jsonb_array_elements(sold.items) i
     where sold.day = p_day
     group by 1 order by 2 desc, 1
  ),
  hours as (
    select extract(hour from paid_at at time zone 'Asia/Kolkata')::int as hour, count(*) as orders, sum(amount) as revenue
      from sold where day = p_day group by 1 order by 1
  ),
  fb as (
    select count(*) filter (where feedback = 'up') as up, count(*) filter (where feedback = 'down') as down
      from sold where day = p_day
  ),
  notes as (
    select token, feedback_note as note from sold
     where day = p_day and feedback = 'down' and coalesce(feedback_note, '') <> ''
     order by paid_at desc limit 10
  )
  select json_build_object(
    'day', p_day,
    'today', (select json_build_object('orders', coalesce(orders, 0), 'revenue', coalesce(revenue, 0)) from (select 1) x left join totals on totals.day = p_day),
    'yesterday', (select json_build_object('orders', coalesce(orders, 0), 'revenue', coalesce(revenue, 0)) from (select 1) x left join totals on totals.day = p_day - 1),
    'last_week', (select json_build_object('orders', coalesce(orders, 0), 'revenue', coalesce(revenue, 0)) from (select 1) x left join totals on totals.day = p_day - 7),
    'items', coalesce((select json_agg(items) from items), '[]'::json),
    'hours', coalesce((select json_agg(hours) from hours), '[]'::json),
    'feedback', (select row_to_json(fb) from fb),
    'complaints', coalesce((select json_agg(notes) from notes), '[]'::json)
  ) into result;
  return result;
end $$;
revoke all on function public.sales_report(uuid, date) from public, anon;
grant execute on function public.sales_report(uuid, date) to authenticated;

-- ===== 005_rush_hour_index.sql =====
-- Speeds up the "N orders ahead of you" count on the token page during rush hour.
create index if not exists orders_waiting_idx on public.orders (shop_id, day, token) where status = 'paid' and ready_at is null;

-- ===== 006_leads.sql =====
-- Sales leads from the Paytoken website's "Book a free demo" form.
-- Only the server (service role) can read or write them; nobody else can.
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  shop_name text not null check (char_length(shop_name) between 2 and 100),
  shop_type text not null default 'Other' check (char_length(shop_type) <= 40),
  area text not null default '' check (char_length(area) <= 100),
  message text not null default '' check (char_length(message) <= 500),
  status text not null default 'new' check (status in ('new', 'contacted', 'demo_done', 'won', 'lost')),
  client_hash text,
  created_at timestamptz not null default now()
);
create index if not exists leads_created_idx on public.leads (created_at desc);
create index if not exists leads_client_idx on public.leads (client_hash, created_at);

alter table public.leads enable row level security;
revoke all on public.leads from anon, authenticated;
grant select, insert, update, delete on public.leads to service_role;

-- ===== 007_lead_preferred_time.sql =====
-- Optional "preferred day & time" for the demo, chosen by the shop owner on the website.
alter table public.leads add column if not exists preferred_at timestamptz;

-- ===== 008_website_trust.sql =====
-- Website trust features: real testimonials, opt-in "shops on Paytoken" list,
-- live public numbers, and "refer a shop" leads.

-- 1. Testimonials. Added only by the Paytoken team from /admin/testimonials,
--    and shown only when approved (use real words from real owners, with their permission).
create table if not exists public.testimonials (
  id uuid primary key default gen_random_uuid(),
  person_name text not null check (char_length(person_name) between 2 and 60),
  shop_name text not null check (char_length(shop_name) between 2 and 80),
  area text not null default '' check (char_length(area) <= 60),
  quote text not null check (char_length(quote) between 10 and 400),
  approved boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.testimonials enable row level security;
revoke all on public.testimonials from anon, authenticated;
grant select, insert, update, delete on public.testimonials to service_role;

-- 2. A shop appears in "Shops using Paytoken" only if its owner turns this on.
alter table public.shops add column if not exists show_on_website boolean not null default false;

-- 3. Real numbers for the website. Test-mode shops and test orders are not counted.
create or replace function public.public_stats()
returns table (orders_served bigint, live_shops bigint, orders_today bigint)
language sql stable security definer set search_path = public as $$
  select
    count(*) filter (where o.status in ('paid', 'handed_over')),
    count(distinct o.shop_id) filter (where o.status in ('paid', 'handed_over') and o.paid_at > now() - interval '30 days'),
    count(*) filter (where o.status in ('paid', 'handed_over') and (o.paid_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date)
  from public.orders o
  where o.payment_mode <> 'test';
$$;
revoke all on function public.public_stats() from public, anon, authenticated;
grant execute on function public.public_stats() to service_role;

-- 4. "Refer a shop": same leads table, marked with where it came from.
alter table public.leads add column if not exists source text not null default 'demo' check (source in ('demo', 'referral'));
alter table public.leads add column if not exists referrer_name text not null default '' check (char_length(referrer_name) <= 80);
alter table public.leads add column if not exists referrer_phone text not null default '' check (referrer_phone = '' or referrer_phone ~ '^[6-9][0-9]{9}$');

-- ===== 009_daily_summary.sql =====
-- Daily WhatsApp summary for shop owners, sent automatically at closing time.
alter table public.shops add column if not exists summary_enabled boolean not null default false;
alter table public.shops add column if not exists summary_phone text not null default ''
  check (summary_phone = '' or summary_phone ~ '^[6-9][0-9]{9}$');
alter table public.shops add column if not exists summary_last_sent date; -- stops double-sending

-- One row per shop that turned the summary on and hasn't been sent today's yet.
-- Only the server can call this.
create or replace function public.daily_summaries(p_day date)
returns table (shop_id uuid, shop_name text, phone text, orders bigint, revenue bigint, cups bigint,
               top_item text, busy_hour int, yesterday_revenue bigint)
language sql stable security definer set search_path = public as $$
  select s.id, s.name, s.summary_phone,
    (select count(*) from orders o where o.shop_id = s.id and o.day = p_day and o.status in ('paid', 'handed_over')),
    (select coalesce(sum(amount), 0) from orders o where o.shop_id = s.id and o.day = p_day and o.status in ('paid', 'handed_over')),
    (select coalesce(sum((i->>'qty')::int), 0) from orders o, jsonb_array_elements(o.items) i
      where o.shop_id = s.id and o.day = p_day and o.status in ('paid', 'handed_over')),
    (select i->>'name' from orders o, jsonb_array_elements(o.items) i
      where o.shop_id = s.id and o.day = p_day and o.status in ('paid', 'handed_over')
      group by 1 order by sum((i->>'qty')::int) desc, 1 limit 1),
    (select extract(hour from paid_at at time zone 'Asia/Kolkata')::int from orders o
      where o.shop_id = s.id and o.day = p_day and o.status in ('paid', 'handed_over')
      group by 1 order by count(*) desc, 1 limit 1),
    (select coalesce(sum(amount), 0) from orders o where o.shop_id = s.id and o.day = p_day - 1 and o.status in ('paid', 'handed_over'))
  from shops s
  where s.summary_enabled and s.summary_phone <> '' and (s.summary_last_sent is null or s.summary_last_sent < p_day);
$$;
revoke all on function public.daily_summaries(date) from public, anon, authenticated;
grant execute on function public.daily_summaries(date) to service_role;

-- ===== 010_hours_photos.sql =====
-- Shop hours (QR orders only while open), and owner photos + star rating on testimonials.

-- Empty opens_at/closes_at = open all day. closed_days: 0 = Sunday ... 6 = Saturday.
-- If closes_at is earlier than opens_at, the shop closes after midnight (e.g. 6 pm to 2 am).
alter table public.shops add column if not exists opens_at time;
alter table public.shops add column if not exists closes_at time;
alter table public.shops add column if not exists closed_days smallint[] not null default '{}'
  check (closed_days <@ array[0,1,2,3,4,5,6]::smallint[]);

alter table public.testimonials add column if not exists photo_url text
  check (photo_url is null or photo_url ~ '^https://');
alter table public.testimonials add column if not exists rating smallint not null default 5 check (rating between 1 and 5);

-- Public bucket for website pictures (testimonial photos). Only the server can upload.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-media', 'site-media', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- ===== 011_clients.sql =====
-- Paytoken as a platform: business types, client plans, pause/resume, per-shop payouts, short links.

alter table public.shops add column if not exists business_type text not null default 'tea'
  check (business_type in ('tea', 'bakery', 'tiffin', 'juice', 'other'));
alter table public.shops add column if not exists slug text
  check (slug is null or (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$' and slug !~ '--'));
create unique index if not exists shops_slug_key on public.shops (slug) where slug is not null;

-- Client plan (set by the Paytoken team only)
alter table public.shops add column if not exists plan_name text not null default '' check (char_length(plan_name) <= 60);
alter table public.shops add column if not exists plan_amount integer not null default 0 check (plan_amount between 0 and 10000000);
alter table public.shops add column if not exists paid_until date;
alter table public.shops add column if not exists suspended boolean not null default false;
alter table public.shops add column if not exists owner_phone text not null default '' check (owner_phone = '' or owner_phone ~ '^[6-9][0-9]{9}$');
alter table public.shops add column if not exists admin_note text not null default '' check (char_length(admin_note) <= 500);

-- Cashfree Easy Split: customer payments for this shop settle to the shop's own bank account.
-- Only the vendor id, its status and the last 4 digits of the account are kept here, never the full number.
alter table public.shops add column if not exists cf_vendor_id text check (cf_vendor_id is null or cf_vendor_id ~ '^[A-Za-z0-9_]{3,50}$');
alter table public.shops add column if not exists cf_vendor_status text not null default '';
alter table public.shops add column if not exists payout_last4 text not null default '' check (payout_last4 ~ '^[0-9A-Za-z@._-]{0,12}$');
alter table public.shops add column if not exists split_percent numeric(5,2) not null default 100 check (split_percent > 0 and split_percent <= 100);

-- Owners may edit their shop, but never these team-only fields (and never payment mode).
create or replace function public.protect_payment_mode() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.role() = 'authenticated' then
    if tg_op = 'INSERT' then
      new.payment_mode := 'test';
      new.slug := null; new.plan_name := ''; new.plan_amount := 0; new.paid_until := null;
      new.suspended := false; new.admin_note := ''; new.cf_vendor_id := null; new.cf_vendor_status := '';
      new.payout_last4 := ''; new.split_percent := 100;
    else
      new.payment_mode := old.payment_mode; new.slug := old.slug; new.plan_name := old.plan_name;
      new.plan_amount := old.plan_amount; new.paid_until := old.paid_until; new.suspended := old.suspended;
      new.admin_note := old.admin_note; new.cf_vendor_id := old.cf_vendor_id; new.cf_vendor_status := old.cf_vendor_status;
      new.payout_last4 := old.payout_last4; new.split_percent := old.split_percent; new.owner_id := old.owner_id;
    end if;
  end if;
  return new;
end $$;

-- Money received from each client for their Paytoken plan.
create table if not exists public.client_payments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  amount integer not null check (amount > 0 and amount <= 10000000),
  paid_on date not null default (now() at time zone 'Asia/Kolkata')::date,
  method text not null default 'UPI' check (char_length(method) <= 30),
  note text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists client_payments_shop_idx on public.client_payments (shop_id, paid_on desc);
alter table public.client_payments enable row level security;
revoke all on public.client_payments from anon, authenticated;
grant select, insert, update, delete on public.client_payments to service_role;

-- ===== 012_sales_marketing.sql =====
-- Team sales tools: shops to visit (field visits pipeline), marketing activities, and targets.
-- Only the server (service role) can read or write these.

create table if not exists public.prospects (
  id uuid primary key default gen_random_uuid(),
  shop_name text not null check (char_length(shop_name) between 2 and 100),
  owner_name text not null default '' check (char_length(owner_name) <= 80),
  phone text not null default '' check (phone = '' or phone ~ '^[6-9][0-9]{9}$'),
  area text not null default '' check (char_length(area) <= 100),
  business_type text not null default 'tea' check (business_type in ('tea', 'bakery', 'tiffin', 'juice', 'other')),
  status text not null default 'to_visit' check (status in ('to_visit', 'visited', 'interested', 'demo_done', 'won', 'lost')),
  source text not null default 'walk_in' check (source in ('walk_in', 'referral', 'website', 'call', 'marketing', 'other')),
  expected_value integer not null default 0 check (expected_value between 0 and 10000000),
  visit_count integer not null default 0 check (visit_count >= 0),
  last_visited_on date,
  next_follow_up date,
  notes text not null default '' check (char_length(notes) <= 4000),
  lost_reason text not null default '' check (char_length(lost_reason) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists prospects_status_idx on public.prospects (status, next_follow_up);

-- Every visit to a prospect, so "visits this week" counts repeat visits too.
create table if not exists public.prospect_visits (
  id uuid primary key default gen_random_uuid(),
  prospect_id uuid not null references public.prospects(id) on delete cascade,
  visited_on date not null default (now() at time zone 'Asia/Kolkata')::date,
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists prospect_visits_day_idx on public.prospect_visits (visited_on desc);

create table if not exists public.marketing_activities (
  id uuid primary key default gen_random_uuid(),
  done_on date not null default (now() at time zone 'Asia/Kolkata')::date,
  channel text not null check (channel in ('flyer', 'poster', 'whatsapp', 'instagram', 'facebook', 'google', 'youtube', 'referral', 'event', 'visit', 'other')),
  title text not null check (char_length(title) between 2 and 120),
  area text not null default '' check (char_length(area) <= 100),
  cost integer not null default 0 check (cost between 0 and 10000000),
  reach integer not null default 0 check (reach between 0 and 100000000),
  leads integer not null default 0 check (leads between 0 and 1000000),
  notes text not null default '' check (char_length(notes) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists marketing_done_idx on public.marketing_activities (done_on desc);

-- Simple team settings, e.g. the weekly visit target.
create table if not exists public.admin_settings (
  key text primary key check (key ~ '^[a-z_]{2,40}$'),
  value text not null default '' check (char_length(value) <= 200),
  updated_at timestamptz not null default now()
);
insert into public.admin_settings (key, value) values ('visits_per_week', '20'), ('clients_target', '10') on conflict (key) do nothing;

alter table public.prospects enable row level security;
alter table public.prospect_visits enable row level security;
alter table public.marketing_activities enable row level security;
alter table public.admin_settings enable row level security;
revoke all on public.prospects, public.prospect_visits, public.marketing_activities, public.admin_settings from anon, authenticated;
grant select, insert, update, delete on public.prospects, public.prospect_visits, public.marketing_activities, public.admin_settings to service_role;

-- ===== 013_cash_orders.sql =====
-- Cash orders: the customer orders by QR and chooses "Pay cash at counter".
-- They get a token at once; the counter can prepare it, but can only hand it over after tapping "Cash received".

alter table public.orders drop constraint if exists orders_payment_mode_check;
alter table public.orders add constraint orders_payment_mode_check check (payment_mode in ('test', 'phonepe', 'cashfree', 'cash'));
alter table public.orders add column if not exists cash_received_at timestamptz;
alter table public.shops add column if not exists allow_cash boolean not null default true;
create index if not exists orders_cash_due_idx on public.orders (shop_id, day) where payment_mode = 'cash' and status = 'paid' and cash_received_at is null;

-- Hand over: a cash order can't be handed over until the cash is collected.
create or replace function public.hand_over(p_shop_id uuid, p_token integer, p_pin text default null)
returns json
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  if not exists (select 1 from public.shops where id = p_shop_id and owner_id = auth.uid()) then
    raise exception 'not your shop';
  end if;
  select * into o from public.orders
   where shop_id = p_shop_id and day = public.india_today() and token = p_token
   for update;
  if not found then
    return json_build_object('ok', false, 'message', format('Token #%s has no order today. Do not hand over.', p_token));
  end if;
  if o.status = 'handed_over' then
    return json_build_object('ok', false, 'message', format('Token #%s was already handed over at %s. Do not hand over again.',
      p_token, to_char(o.handed_over_at at time zone 'Asia/Kolkata', 'HH12:MI AM')));
  end if;
  if o.status <> 'paid' then
    return json_build_object('ok', false, 'message', format('Token #%s is not paid.', p_token));
  end if;
  if o.payment_mode = 'cash' and o.cash_received_at is null then
    return json_build_object('ok', false, 'cash_due', true, 'message',
      format('Token #%s is a CASH order. Collect Rs %s first, tap "Cash received", then hand over.', p_token, o.amount));
  end if;
  if p_pin is not null and o.pickup_pin is not null and p_pin <> o.pickup_pin then
    return json_build_object('ok', false, 'message', format('PIN does not match token #%s. Do not hand over.', p_token));
  end if;
  update public.orders set status = 'handed_over', handed_over_at = now() where id = o.id;
  return json_build_object('ok', true, 'message', format('Matched. Token #%s handed over.', p_token), 'items', o.items);
end $$;
revoke all on function public.hand_over(uuid, integer, text) from public, anon;
grant execute on function public.hand_over(uuid, integer, text) to authenticated;

-- Counter taps "Cash received" for a cash order.
create or replace function public.mark_cash_received(p_shop_id uuid, p_token integer)
returns json
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  if not exists (select 1 from public.shops where id = p_shop_id and owner_id = auth.uid()) then
    raise exception 'not your shop';
  end if;
  select * into o from public.orders
   where shop_id = p_shop_id and day = public.india_today() and token = p_token
   for update;
  if not found or o.status <> 'paid' or o.payment_mode <> 'cash' then
    return json_build_object('ok', false, 'message', format('Token #%s is not an open cash order.', p_token));
  end if;
  update public.orders set cash_received_at = coalesce(cash_received_at, now()) where id = o.id;
  return json_build_object('ok', true, 'message', format('Cash Rs %s received for token #%s. You can hand it over now.', o.amount, p_token));
end $$;
revoke all on function public.mark_cash_received(uuid, integer) from public, anon;
grant execute on function public.mark_cash_received(uuid, integer) to authenticated;

-- Counter cancels a cash order the customer never paid for (no-show).
create or replace function public.cancel_cash_order(p_shop_id uuid, p_token integer)
returns json
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  if not exists (select 1 from public.shops where id = p_shop_id and owner_id = auth.uid()) then
    raise exception 'not your shop';
  end if;
  select * into o from public.orders
   where shop_id = p_shop_id and day = public.india_today() and token = p_token
   for update;
  if not found or o.status <> 'paid' or o.payment_mode <> 'cash' or o.cash_received_at is not null then
    return json_build_object('ok', false, 'message', format('Token #%s can''t be cancelled here.', p_token));
  end if;
  update public.orders set status = 'cancelled' where id = o.id;
  return json_build_object('ok', true, 'message', format('Token #%s cancelled (cash not paid).', p_token));
end $$;
revoke all on function public.cancel_cash_order(uuid, integer) from public, anon;
grant execute on function public.cancel_cash_order(uuid, integer) to authenticated;

-- Reports count money really received: online payments, or cash once collected.
create or replace function public.sales_report(p_shop_id uuid, p_day date)
returns json
language plpgsql stable security definer set search_path = public as $$
declare
  result json;
begin
  if not exists (select 1 from public.shops where id = p_shop_id and owner_id = auth.uid()) then
    raise exception 'not your shop';
  end if;

  with sold as (
    select * from public.orders
     where shop_id = p_shop_id and status in ('paid', 'handed_over')
       and (payment_mode <> 'cash' or cash_received_at is not null)
       and day in (p_day, p_day - 1, p_day - 7)
  ),
  totals as (
    select day, count(*) as orders, coalesce(sum(amount), 0) as revenue
      from sold group by day
  ),
  items as (
    select i->>'name' as name, sum((i->>'qty')::int) as qty, sum((i->>'qty')::int * (i->>'price')::int) as revenue
      from sold, jsonb_array_elements(sold.items) i
     where sold.day = p_day
     group by 1 order by 2 desc, 1
  ),
  hours as (
    select extract(hour from paid_at at time zone 'Asia/Kolkata')::int as hour, count(*) as orders, sum(amount) as revenue
      from sold where day = p_day group by 1 order by 1
  ),
  fb as (
    select count(*) filter (where feedback = 'up') as up, count(*) filter (where feedback = 'down') as down
      from sold where day = p_day
  ),
  notes as (
    select token, feedback_note as note from sold
     where day = p_day and feedback = 'down' and coalesce(feedback_note, '') <> ''
     order by paid_at desc limit 10
  )
  select json_build_object(
    'day', p_day,
    'today', (select json_build_object('orders', coalesce(orders, 0), 'revenue', coalesce(revenue, 0)) from (select 1) x left join totals on totals.day = p_day),
    'yesterday', (select json_build_object('orders', coalesce(orders, 0), 'revenue', coalesce(revenue, 0)) from (select 1) x left join totals on totals.day = p_day - 1),
    'last_week', (select json_build_object('orders', coalesce(orders, 0), 'revenue', coalesce(revenue, 0)) from (select 1) x left join totals on totals.day = p_day - 7),
    'split', (select json_build_object(
        'cash', coalesce(sum(amount) filter (where payment_mode = 'cash'), 0),
        'online', coalesce(sum(amount) filter (where payment_mode <> 'cash'), 0)) from sold where day = p_day),
    'cash_pending', (select json_build_object('orders', count(*), 'amount', coalesce(sum(amount), 0)) from public.orders
        where shop_id = p_shop_id and day = p_day and status = 'paid' and payment_mode = 'cash' and cash_received_at is null),
    'items', coalesce((select json_agg(items) from items), '[]'::json),
    'hours', coalesce((select json_agg(hours) from hours), '[]'::json),
    'feedback', (select row_to_json(fb) from fb),
    'complaints', coalesce((select json_agg(notes) from notes), '[]'::json)
  ) into result;
  return result;
end $$;
revoke all on function public.sales_report(uuid, date) from public, anon;
grant execute on function public.sales_report(uuid, date) to authenticated;

create or replace function public.daily_summaries(p_day date)
returns table (shop_id uuid, shop_name text, phone text, orders bigint, revenue bigint, cups bigint,
               top_item text, busy_hour int, yesterday_revenue bigint)
language sql stable security definer set search_path = public as $$
  select s.id, s.name, s.summary_phone,
    (select count(*) from orders o where o.shop_id = s.id and o.day = p_day and o.status in ('paid', 'handed_over') and (o.payment_mode <> 'cash' or o.cash_received_at is not null)),
    (select coalesce(sum(amount), 0) from orders o where o.shop_id = s.id and o.day = p_day and o.status in ('paid', 'handed_over') and (o.payment_mode <> 'cash' or o.cash_received_at is not null)),
    (select coalesce(sum((i->>'qty')::int), 0) from orders o, jsonb_array_elements(o.items) i
      where o.shop_id = s.id and o.day = p_day and o.status in ('paid', 'handed_over') and (o.payment_mode <> 'cash' or o.cash_received_at is not null)),
    (select i->>'name' from orders o, jsonb_array_elements(o.items) i
      where o.shop_id = s.id and o.day = p_day and o.status in ('paid', 'handed_over') and (o.payment_mode <> 'cash' or o.cash_received_at is not null)
      group by 1 order by sum((i->>'qty')::int) desc, 1 limit 1),
    (select extract(hour from paid_at at time zone 'Asia/Kolkata')::int from orders o
      where o.shop_id = s.id and o.day = p_day and o.status in ('paid', 'handed_over') and (o.payment_mode <> 'cash' or o.cash_received_at is not null)
      group by 1 order by count(*) desc, 1 limit 1),
    (select coalesce(sum(amount), 0) from orders o where o.shop_id = s.id and o.day = p_day - 1 and o.status in ('paid', 'handed_over') and (o.payment_mode <> 'cash' or o.cash_received_at is not null))
  from shops s
  where s.summary_enabled and s.summary_phone <> '' and (s.summary_last_sent is null or s.summary_last_sent < p_day);
$$;
revoke all on function public.daily_summaries(date) from public, anon, authenticated;
grant execute on function public.daily_summaries(date) to service_role;

create or replace function public.public_stats()
returns table (orders_served bigint, live_shops bigint, orders_today bigint)
language sql stable security definer set search_path = public as $$
  select
    count(*) filter (where o.status in ('paid', 'handed_over')),
    count(distinct o.shop_id) filter (where o.status in ('paid', 'handed_over') and o.paid_at > now() - interval '30 days'),
    count(*) filter (where o.status in ('paid', 'handed_over') and (o.paid_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date)
  from public.orders o
  where o.payment_mode <> 'test' and (o.payment_mode <> 'cash' or o.cash_received_at is not null);
$$;
revoke all on function public.public_stats() from public, anon, authenticated;
grant execute on function public.public_stats() to service_role;

-- ===== 014_admin_tools.sql =====
-- Team console tools: invoice numbers, renewal reminders, activity log, and each client's sales.

-- ---------- Invoices: every client payment gets its own number (PT-2026-0001 ...) ----------
alter table public.client_payments add column if not exists invoice_seq bigint generated by default as identity;
alter table public.client_payments add column if not exists period_from date;
alter table public.client_payments add column if not exists period_to date;
create unique index if not exists client_payments_invoice_idx on public.client_payments (invoice_seq);

-- ---------- Renewal reminders: which plan end date we last reminded about ----------
alter table public.shops add column if not exists renewal_reminded_for date;
alter table public.shops add column if not exists renewal_reminded_at timestamptz;
alter table public.shops add column if not exists renewal_reminded_by text not null default '';

-- Owners must not be able to change these from their dashboard.
create or replace function public.protect_reminder_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') = 'authenticated' then
    new.renewal_reminded_for := old.renewal_reminded_for;
    new.renewal_reminded_at := old.renewal_reminded_at;
    new.renewal_reminded_by := old.renewal_reminded_by;
  end if;
  return new;
end $$;
drop trigger if exists shops_protect_reminder on public.shops;
create trigger shops_protect_reminder before update on public.shops
  for each row execute function public.protect_reminder_fields();

-- ---------- Activity log: who did what in the team console ----------
create table if not exists public.admin_activity (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  actor_id uuid,
  actor_email text not null default '' check (char_length(actor_email) <= 200),
  action text not null check (char_length(action) <= 60),
  target_type text not null default '' check (char_length(target_type) <= 30),
  target_id text not null default '' check (char_length(target_id) <= 60),
  target_name text not null default '' check (char_length(target_name) <= 120),
  details text not null default '' check (char_length(details) <= 500)
);
create index if not exists admin_activity_at_idx on public.admin_activity (at desc);
create index if not exists admin_activity_target_idx on public.admin_activity (target_id, at desc);
alter table public.admin_activity enable row level security;
revoke all on public.admin_activity from anon, authenticated;
grant select, insert on public.admin_activity to service_role;

-- ---------- Each client's sales, to spot shops that stopped using Paytoken ----------
-- Counts money really received (online, or cash once collected). For the team console only.
create or replace function public.client_usage()
returns table (
  shop_id uuid, orders_7 integer, revenue_7 integer, orders_prev_7 integer,
  orders_30 integer, revenue_30 integer, last_order_at timestamptz, daily integer[]
)
language sql stable security definer set search_path = public as $$
  with today as (select public.india_today() as d),
  sold as (
    select o.shop_id, o.day, o.amount, o.paid_at
      from public.orders o, today
     where o.status in ('paid', 'handed_over')
       and (o.payment_mode <> 'cash' or o.cash_received_at is not null)
       and o.payment_mode <> 'test'
       and o.day > today.d - 30
  ),
  last_any as (
    select o.shop_id, max(o.paid_at) as last_at from public.orders o
     where o.status in ('paid', 'handed_over') and o.payment_mode <> 'test' group by o.shop_id
  )
  select s.id,
    (select count(*)::int from sold x, today where x.shop_id = s.id and x.day > today.d - 7),
    (select coalesce(sum(amount), 0)::int from sold x, today where x.shop_id = s.id and x.day > today.d - 7),
    (select count(*)::int from sold x, today where x.shop_id = s.id and x.day <= today.d - 7 and x.day > today.d - 14),
    (select count(*)::int from sold x where x.shop_id = s.id),
    (select coalesce(sum(amount), 0)::int from sold x where x.shop_id = s.id),
    (select l.last_at from last_any l where l.shop_id = s.id),
    (select array_agg((select count(*)::int from sold x where x.shop_id = s.id and x.day = g.d::date) order by g.d)
       from today, generate_series(today.d - 13, today.d, interval '1 day') as g(d))
  from public.shops s;
$$;
revoke all on function public.client_usage() from public, anon, authenticated;
grant execute on function public.client_usage() to service_role;

-- ===== 015_billing.sql =====
-- Billing: how often each shop pays (monthly / yearly) and what each payment was for.
alter table public.shops add column if not exists billing_cycle text not null default 'monthly';
alter table public.shops drop constraint if exists shops_billing_cycle_check;
alter table public.shops add constraint shops_billing_cycle_check check (billing_cycle in ('monthly', 'yearly'));

alter table public.client_payments add column if not exists kind text not null default 'plan';
alter table public.client_payments drop constraint if exists client_payments_kind_check;
alter table public.client_payments add constraint client_payments_kind_check check (kind in ('plan', 'setup', 'other'));

-- Owners can't change their own billing cycle.
create or replace function public.protect_billing_cycle()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') = 'authenticated' then
    if tg_op = 'INSERT' then new.billing_cycle := 'monthly'; else new.billing_cycle := old.billing_cycle; end if;
  end if;
  return new;
end $$;
drop trigger if exists shops_protect_billing on public.shops;
create trigger shops_protect_billing before insert or update on public.shops
  for each row execute function public.protect_billing_cycle();

-- ===== 016_plans.sql =====
-- Subscription plans, managed by the Paytoken team in the admin panel and shown on the website's pricing page.
-- A price left empty shows as "Price on request".
create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  name text not null check (char_length(name) between 2 and 40),
  tagline text not null default '' check (char_length(tagline) <= 100),
  monthly_price integer check (monthly_price is null or monthly_price between 0 and 1000000),
  yearly_price integer check (yearly_price is null or yearly_price between 0 and 10000000),
  setup_fee integer check (setup_fee is null or setup_fee between 0 and 1000000),
  features text[] not null default '{}' check (cardinality(features) <= 15),
  badge text not null default '' check (char_length(badge) <= 30),
  highlight boolean not null default false,
  show_on_website boolean not null default true,
  active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.plans enable row level security;
revoke all on public.plans from anon, authenticated;
grant select, insert, update, delete on public.plans to service_role;

-- Starting plans (no prices yet; set them in the admin panel).
insert into public.plans (key, name, tagline, features, badge, highlight, show_on_website, sort) values
  ('chai', 'Chai', 'For tea stalls and juice shops',
   array['QR menu in Telugu, Hindi and English', 'UPI and cash-at-counter orders', 'Token numbers and counter (KOT) screen', 'Daily sales report', 'Money straight to your bank'], '', false, true, 1),
  ('busy', 'Busy shop', 'For tiffin centres, bakeries and fast food',
   array['Everything in Chai', 'Item options (less sugar, no onion…)', 'Printed order slips', 'Daily WhatsApp summary', 'Busiest-hour and top-item reports'], 'Most popular', true, true, 2),
  ('founding', 'Founding shop', 'Special price for our first 10 shops',
   array['Everything in Busy shop', 'Price locked for life', 'First month free'], 'First 10 shops', false, false, 3)
on conflict (key) do nothing;

-- Which plan a shop picked on the website when booking a demo.
alter table public.leads add column if not exists plan_key text not null default '' check (char_length(plan_key) <= 40);
alter table public.leads add column if not exists billing_cycle text not null default '' check (billing_cycle in ('', 'monthly', 'yearly'));

-- ===== 017_plan_features.sql =====
-- Plan features: each plan unlocks some features, and each shop gets the features of its plan.
-- Core features (QR menu, UPI/cash orders, tokens, KOT screen, daily report) are in every plan.
alter table public.plans add column if not exists unlocks text[] not null default '{}';
alter table public.plans drop constraint if exists plans_unlocks_check;
alter table public.plans add constraint plans_unlocks_check check (unlocks <@ array['options', 'print', 'wa_summary', 'insights']::text[]);
-- Starting plans: Chai = core only; Busy shop and Founding shop = everything.
update public.plans set unlocks = array['options', 'print', 'wa_summary', 'insights']
 where key in ('busy', 'founding') and unlocks = '{}';

alter table public.shops add column if not exists plan_key text not null default '' check (char_length(plan_key) <= 40);
-- Existing shops keep every feature until the team puts them on a plan.
alter table public.shops add column if not exists features text[] not null default array['options', 'print', 'wa_summary', 'insights'];
alter table public.shops drop constraint if exists shops_features_check;
alter table public.shops add constraint shops_features_check check (features <@ array['options', 'print', 'wa_summary', 'insights']::text[]);

-- Owners can't give themselves features or change their plan.
create or replace function public.protect_plan_features()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') = 'authenticated' then
    if tg_op = 'INSERT' then
      new.plan_key := '';
      new.features := array['options', 'print', 'wa_summary', 'insights'];
    else
      new.plan_key := old.plan_key;
      new.features := old.features;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists shops_protect_plan_features on public.shops;
create trigger shops_protect_plan_features before insert or update on public.shops
  for each row execute function public.protect_plan_features();

-- ===== 018_autopay.sql =====
-- AutoPay for the Paytoken plan fee: the shop owner approves a UPI AutoPay (or eNACH/card) mandate once,
-- Cashfree charges the plan amount every month/year, and each successful charge is recorded here automatically.
alter table public.shops add column if not exists autopay_subscription_id text not null default '' check (char_length(autopay_subscription_id) <= 120);
alter table public.shops add column if not exists autopay_session_id text not null default '' check (char_length(autopay_session_id) <= 400);
alter table public.shops add column if not exists autopay_key text not null default '' check (char_length(autopay_key) <= 64);
-- NONE, LINK_SENT (waiting for the owner to approve), ACTIVE, ON_HOLD, BANK_APPROVAL_PENDING, PAYMENT_FAILED,
-- CANCELLED, CUSTOMER_CANCELLED, CUSTOMER_PAUSED, EXPIRED, LINK_EXPIRED, COMPLETED
alter table public.shops add column if not exists autopay_status text not null default 'NONE' check (char_length(autopay_status) <= 40);
alter table public.shops add column if not exists autopay_amount integer check (autopay_amount is null or (autopay_amount > 0 and autopay_amount <= 10000000));
alter table public.shops add column if not exists autopay_next_date date;
alter table public.shops add column if not exists autopay_note text not null default '' check (char_length(autopay_note) <= 200);
alter table public.shops add column if not exists autopay_updated_at timestamptz;

-- Owners can't fake or change AutoPay state from their dashboard.
create or replace function public.protect_autopay()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') = 'authenticated' then
    if tg_op = 'INSERT' then
      new.autopay_subscription_id := ''; new.autopay_session_id := ''; new.autopay_key := '';
      new.autopay_status := 'NONE'; new.autopay_amount := null; new.autopay_next_date := null;
      new.autopay_note := ''; new.autopay_updated_at := null;
    else
      new.autopay_subscription_id := old.autopay_subscription_id; new.autopay_session_id := old.autopay_session_id;
      new.autopay_key := old.autopay_key; new.autopay_status := old.autopay_status; new.autopay_amount := old.autopay_amount;
      new.autopay_next_date := old.autopay_next_date; new.autopay_note := old.autopay_note; new.autopay_updated_at := old.autopay_updated_at;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists shops_protect_autopay on public.shops;
create trigger shops_protect_autopay before insert or update on public.shops
  for each row execute function public.protect_autopay();

-- A charge Cashfree reports twice (webhook retries) must only be recorded once.
alter table public.client_payments add column if not exists ref text not null default '' check (char_length(ref) <= 120);
create unique index if not exists client_payments_ref_uniq on public.client_payments (ref) where ref <> '';

-- ===== 019_agreement.sql =====
-- Shop service agreement: each owner accepts it online once per version. Written only by the server.
create table if not exists public.agreement_acceptances (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  user_id uuid not null,
  user_email text not null default '' check (char_length(user_email) <= 200),
  version text not null check (char_length(version) <= 20),
  signer_name text not null check (char_length(signer_name) between 2 and 80),
  plan_summary text not null default '' check (char_length(plan_summary) <= 200),
  user_agent text not null default '' check (char_length(user_agent) <= 300),
  accepted_at timestamptz not null default now(),
  unique (shop_id, version)
);
alter table public.agreement_acceptances enable row level security;
revoke all on public.agreement_acceptances from anon, authenticated;
grant select, insert on public.agreement_acceptances to service_role;

-- ===== 020_tables_schedule.sql =====
-- Table service and order-for-later.
-- shops.table_count: how many tables have their own QR (0 = counter only). Owners set it themselves.
alter table public.shops add column if not exists table_count integer not null default 0 check (table_count between 0 and 100);

-- orders.table_no: the table whose QR the customer scanned (null = counter / takeaway).
-- orders.pickup_at: when the customer wants the order ready (null = now).
alter table public.orders add column if not exists table_no integer check (table_no between 1 and 100);
alter table public.orders add column if not exists pickup_at timestamptz;

-- "Call waiter" from a table. Customers never write here directly: the server inserts after checks.
create table if not exists public.waiter_calls (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  table_no integer not null check (table_no between 1 and 100),
  reason text not null default 'waiter' check (reason in ('waiter', 'water', 'bill')),
  client_hash text not null default '' check (char_length(client_hash) <= 80),
  created_at timestamptz not null default now(),
  attended_at timestamptz
);
create index if not exists waiter_calls_shop_open_idx on public.waiter_calls (shop_id, created_at desc) where attended_at is null;
alter table public.waiter_calls enable row level security;

drop policy if exists "owner reads waiter calls" on public.waiter_calls;
create policy "owner reads waiter calls" on public.waiter_calls
  for select to authenticated
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = (select auth.uid())));

revoke all on public.waiter_calls from anon, authenticated;
grant select on public.waiter_calls to authenticated;
grant select, insert, update on public.waiter_calls to service_role;

-- Staff tap "Done" on a call. Only the shop's owner login can, and only for open calls.
create or replace function public.attend_waiter_call(p_call_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare c public.waiter_calls;
begin
  select * into c from public.waiter_calls where id = p_call_id;
  if c.id is null or not exists (select 1 from public.shops s where s.id = c.shop_id and s.owner_id = auth.uid()) then
    raise exception 'not your shop';
  end if;
  update public.waiter_calls set attended_at = coalesce(attended_at, now()) where id = p_call_id;
  return json_build_object('ok', true);
end $$;
revoke all on function public.attend_waiter_call(uuid) from public, anon;
grant execute on function public.attend_waiter_call(uuid) to authenticated;

-- Live "Table 5 is calling" on the KOT screen.
do $$
begin
  alter publication supabase_realtime add table public.waiter_calls;
exception when duplicate_object or undefined_object then null;
end $$;

-- ===== 021_new_feature_keys.sql =====
-- Allow the newer plan features (table ordering, order for later) on plans and shops.
-- Without this, ticking them in the team console is refused by the database.
alter table public.plans drop constraint if exists plans_unlocks_check;
alter table public.plans add constraint plans_unlocks_check
  check (unlocks <@ array['options', 'print', 'wa_summary', 'insights', 'tables', 'schedule', 'staff', 'stock']::text[]);
alter table public.shops drop constraint if exists shops_features_check;
alter table public.shops add constraint shops_features_check
  check (features <@ array['options', 'print', 'wa_summary', 'insights', 'tables', 'schedule', 'staff', 'stock']::text[]);
-- Busy shop and Founding shop include them, as on the website.
update public.plans set unlocks = array(select distinct unnest(unlocks || array['tables', 'schedule']::text[]))
 where key in ('busy', 'founding');
update public.shops s set features = array(select distinct unnest(s.features || array['tables', 'schedule']::text[]))
 where s.plan_key in ('busy', 'founding');


-- ===== 022_dinein_staff_stock.sql =====
-- Dine-in (tables with one running bill, GST bill, reservations), staff logins, menu details and daily stock.
-- Safe to run more than once.

-- ---------- Plan features ----------
alter table public.plans drop constraint if exists plans_unlocks_check;
alter table public.plans add constraint plans_unlocks_check
  check (unlocks <@ array['options', 'print', 'wa_summary', 'insights', 'tables', 'schedule', 'staff', 'stock']::text[]);
alter table public.shops drop constraint if exists shops_features_check;
alter table public.shops add constraint shops_features_check
  check (features <@ array['options', 'print', 'wa_summary', 'insights', 'tables', 'schedule', 'staff', 'stock']::text[]);

-- ---------- Bill details (GST) ----------
alter table public.shops add column if not exists gstin text not null default '' check (gstin = '' or gstin ~ '^[0-9]{2}[A-Z0-9]{13}$');
alter table public.shops add column if not exists gst_percent numeric(4,2) not null default 0 check (gst_percent in (0, 5, 12, 18));
alter table public.shops add column if not exists prices_include_gst boolean not null default true;
alter table public.shops add column if not exists bill_name text not null default '' check (char_length(bill_name) <= 80);
alter table public.shops add column if not exists bill_address text not null default '' check (char_length(bill_address) <= 200);
alter table public.shops add column if not exists bill_phone text not null default '' check (char_length(bill_phone) <= 20);
alter table public.shops add column if not exists bill_footer text not null default '' check (char_length(bill_footer) <= 120);
alter table public.shops add column if not exists bill_seq integer not null default 0 check (bill_seq >= 0);

-- ---------- Menu details ----------
alter table public.menu_items add column if not exists diet text check (diet in ('veg', 'nonveg', 'egg'));
alter table public.menu_items add column if not exists spice boolean not null default false;
alter table public.menu_items add column if not exists description text not null default '' check (char_length(description) <= 140);
alter table public.menu_items add column if not exists stock integer check (stock between 0 and 100000);

-- ---------- Dine-in table sessions ----------
create table if not exists public.table_sessions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  table_no integer not null check (table_no between 1 and 100),
  status text not null default 'open' check (status in ('open', 'billed', 'paid', 'closed')),
  guest_name text not null default '' check (char_length(guest_name) <= 60),
  guests smallint check (guests between 1 and 50),
  opened_at timestamptz not null default now(),
  billed_at timestamptz,
  paid_at timestamptz,
  closed_at timestamptz,
  bill_no integer,
  pay_method text check (pay_method in ('cash', 'upi', 'card')),
  subtotal numeric(10,2),
  cgst numeric(10,2),
  sgst numeric(10,2),
  round_off numeric(6,2),
  total integer
);
create unique index if not exists table_sessions_one_live on public.table_sessions (shop_id, table_no) where status in ('open', 'billed', 'paid');
create index if not exists table_sessions_shop_idx on public.table_sessions (shop_id, opened_at desc);

alter table public.orders add column if not exists session_id uuid references public.table_sessions(id) on delete set null;
alter table public.orders add column if not exists settled_by text check (settled_by in ('cash', 'upi', 'card'));
create index if not exists orders_session_idx on public.orders (session_id) where session_id is not null;
alter table public.orders drop constraint if exists orders_payment_mode_check;
alter table public.orders add constraint orders_payment_mode_check check (payment_mode in ('test', 'phonepe', 'cashfree', 'cash', 'table'));

-- ---------- Reservations ----------
create table if not exists public.table_reservations (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  table_no integer check (table_no between 1 and 100),
  name text not null check (char_length(name) between 1 and 60),
  phone text not null default '' check (phone = '' or phone ~ '^[0-9]{10}$'),
  guests smallint not null default 2 check (guests between 1 and 50),
  reserve_at timestamptz not null,
  note text not null default '' check (char_length(note) <= 200),
  status text not null default 'booked' check (status in ('booked', 'seated', 'cancelled', 'no_show')),
  created_at timestamptz not null default now()
);
create index if not exists table_reservations_shop_idx on public.table_reservations (shop_id, reserve_at);

-- ---------- Staff ----------
create table if not exists public.shop_members (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  user_id uuid not null,
  email text not null default '' check (char_length(email) <= 200),
  name text not null default '' check (char_length(name) <= 60),
  role text not null check (role in ('manager', 'cashier', 'waiter', 'kitchen')),
  created_at timestamptz not null default now(),
  unique (shop_id, user_id)
);

-- The shop's owner, or a staff member (optionally only these roles).
create or replace function public.is_shop_staff(p_shop uuid, p_roles text[] default null)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.shops where id = p_shop and owner_id = auth.uid())
      or exists (select 1 from public.shop_members where shop_id = p_shop and user_id = auth.uid()
                  and (p_roles is null or role = any(p_roles)));
$$;
revoke all on function public.is_shop_staff(uuid, text[]) from public, anon;
grant execute on function public.is_shop_staff(uuid, text[]) to authenticated;

alter table public.shop_members enable row level security;
alter table public.table_sessions enable row level security;
alter table public.table_reservations enable row level security;

drop policy if exists "staff see their team" on public.shop_members;
create policy "staff see their team" on public.shop_members for select to authenticated
  using (user_id = (select auth.uid()) or exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = (select auth.uid())));
drop policy if exists "staff read shop" on public.shops;
create policy "staff read shop" on public.shops for select to authenticated using (public.is_shop_staff(id));
drop policy if exists "staff read orders" on public.orders;
create policy "staff read orders" on public.orders for select to authenticated using (public.is_shop_staff(shop_id));
drop policy if exists "staff update menu" on public.menu_items;
create policy "staff update menu" on public.menu_items for update to authenticated
  using (public.is_shop_staff(shop_id, array['manager', 'cashier', 'kitchen'])) with check (public.is_shop_staff(shop_id, array['manager', 'cashier', 'kitchen']));
drop policy if exists "owner reads waiter calls" on public.waiter_calls;
create policy "owner reads waiter calls" on public.waiter_calls for select to authenticated using (public.is_shop_staff(shop_id));
drop policy if exists "staff read table sessions" on public.table_sessions;
create policy "staff read table sessions" on public.table_sessions for select to authenticated using (public.is_shop_staff(shop_id));
drop policy if exists "staff manage reservations" on public.table_reservations;
create policy "staff manage reservations" on public.table_reservations for all to authenticated
  using (public.is_shop_staff(shop_id, array['manager', 'cashier', 'waiter'])) with check (public.is_shop_staff(shop_id, array['manager', 'cashier', 'waiter']));

revoke all on public.shop_members, public.table_sessions from anon, authenticated;
grant select on public.shop_members, public.table_sessions to authenticated;
revoke all on public.table_reservations from anon;
grant select, insert, update, delete on public.table_reservations to authenticated;
grant select, insert, update, delete on public.shop_members, public.table_sessions, public.table_reservations to service_role;

-- ---------- Staff can work the counter (same checks, owner or staff) ----------
create or replace function public.hand_over(p_shop_id uuid, p_token integer, p_pin text default null)
returns json
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  if not public.is_shop_staff(p_shop_id) then
    raise exception 'not your shop';
  end if;
  select * into o from public.orders
   where shop_id = p_shop_id and day = public.india_today() and token = p_token
   for update;
  if not found then
    return json_build_object('ok', false, 'message', format('Token #%s has no order today. Do not hand over.', p_token));
  end if;
  if o.status = 'handed_over' then
    return json_build_object('ok', false, 'message', format('Token #%s was already handed over at %s. Do not hand over again.',
      p_token, to_char(o.handed_over_at at time zone 'Asia/Kolkata', 'HH12:MI AM')));
  end if;
  if o.status <> 'paid' then
    return json_build_object('ok', false, 'message', format('Token #%s is not paid.', p_token));
  end if;
  if o.payment_mode = 'cash' and o.cash_received_at is null then
    return json_build_object('ok', false, 'cash_due', true, 'message',
      format('Token #%s is a CASH order. Collect Rs %s first, tap "Cash received", then hand over.', p_token, o.amount));
  end if;
  if p_pin is not null and o.pickup_pin is not null and p_pin <> o.pickup_pin then
    return json_build_object('ok', false, 'message', format('PIN does not match token #%s. Do not hand over.', p_token));
  end if;
  update public.orders set status = 'handed_over', handed_over_at = now() where id = o.id;
  return json_build_object('ok', true, 'message', format('Matched. Token #%s handed over.', p_token), 'items', o.items);
end $$;
revoke all on function public.hand_over(uuid, integer, text) from public, anon;
grant execute on function public.hand_over(uuid, integer, text) to authenticated;

create or replace function public.mark_ready(p_shop_id uuid, p_token integer)
returns json
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  if not public.is_shop_staff(p_shop_id) then
    raise exception 'not your shop';
  end if;
  select * into o from public.orders
   where shop_id = p_shop_id and day = public.india_today() and token = p_token
   for update;
  if not found or o.status <> 'paid' then
    return json_build_object('ok', false, 'message', format('Token #%s is not a pending paid order.', p_token));
  end if;
  update public.orders set ready_at = coalesce(ready_at, now()) where id = o.id;
  return json_build_object('ok', true, 'message', format('Token #%s marked ready.', p_token));
end $$;
revoke all on function public.mark_ready(uuid, integer) from public, anon;
grant execute on function public.mark_ready(uuid, integer) to authenticated;

create or replace function public.mark_cash_received(p_shop_id uuid, p_token integer)
returns json
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  if not public.is_shop_staff(p_shop_id) then
    raise exception 'not your shop';
  end if;
  select * into o from public.orders
   where shop_id = p_shop_id and day = public.india_today() and token = p_token
   for update;
  if not found or o.status <> 'paid' or o.payment_mode <> 'cash' then
    return json_build_object('ok', false, 'message', format('Token #%s is not an open cash order.', p_token));
  end if;
  update public.orders set cash_received_at = coalesce(cash_received_at, now()) where id = o.id;
  return json_build_object('ok', true, 'message', format('Cash Rs %s received for token #%s. You can hand it over now.', o.amount, p_token));
end $$;
revoke all on function public.mark_cash_received(uuid, integer) from public, anon;
grant execute on function public.mark_cash_received(uuid, integer) to authenticated;

create or replace function public.cancel_cash_order(p_shop_id uuid, p_token integer)
returns json
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  if not public.is_shop_staff(p_shop_id) then
    raise exception 'not your shop';
  end if;
  select * into o from public.orders
   where shop_id = p_shop_id and day = public.india_today() and token = p_token
   for update;
  if not found or o.status not in ('paid', 'handed_over') or o.payment_mode not in ('cash', 'table') or o.cash_received_at is not null
     or (o.payment_mode = 'cash' and o.status <> 'paid') then
    return json_build_object('ok', false, 'message', format('Token #%s can''t be cancelled here.', p_token));
  end if;
  update public.orders set status = 'cancelled' where id = o.id;
  return json_build_object('ok', true, 'message', case when o.payment_mode = 'table'
    then format('Token #%s cancelled and removed from Table %s''s bill.', p_token, o.table_no)
    else format('Token #%s cancelled (cash not paid).', p_token) end);
end $$;
revoke all on function public.cancel_cash_order(uuid, integer) from public, anon;
grant execute on function public.cancel_cash_order(uuid, integer) to authenticated;

create or replace function public.sales_report(p_shop_id uuid, p_day date)
returns json
language plpgsql stable security definer set search_path = public as $$
declare
  result json;
begin
  if not public.is_shop_staff(p_shop_id, array['manager']) then
    raise exception 'not your shop';
  end if;

  with sold as (
    select * from public.orders
     where shop_id = p_shop_id and status in ('paid', 'handed_over')
       and (payment_mode not in ('cash', 'table') or cash_received_at is not null)
       and day in (p_day, p_day - 1, p_day - 7)
  ),
  totals as (
    select day, count(*) as orders, coalesce(sum(amount), 0) as revenue
      from sold group by day
  ),
  items as (
    select i->>'name' as name, sum((i->>'qty')::int) as qty, sum((i->>'qty')::int * (i->>'price')::int) as revenue
      from sold, jsonb_array_elements(sold.items) i
     where sold.day = p_day
     group by 1 order by 2 desc, 1
  ),
  hours as (
    select extract(hour from paid_at at time zone 'Asia/Kolkata')::int as hour, count(*) as orders, sum(amount) as revenue
      from sold where day = p_day group by 1 order by 1
  ),
  fb as (
    select count(*) filter (where feedback = 'up') as up, count(*) filter (where feedback = 'down') as down
      from sold where day = p_day
  ),
  notes as (
    select token, feedback_note as note from sold
     where day = p_day and feedback = 'down' and coalesce(feedback_note, '') <> ''
     order by paid_at desc limit 10
  )
  select json_build_object(
    'day', p_day,
    'today', (select json_build_object('orders', coalesce(orders, 0), 'revenue', coalesce(revenue, 0)) from (select 1) x left join totals on totals.day = p_day),
    'yesterday', (select json_build_object('orders', coalesce(orders, 0), 'revenue', coalesce(revenue, 0)) from (select 1) x left join totals on totals.day = p_day - 1),
    'last_week', (select json_build_object('orders', coalesce(orders, 0), 'revenue', coalesce(revenue, 0)) from (select 1) x left join totals on totals.day = p_day - 7),
    'split', (select json_build_object(
        'cash', coalesce(sum(amount) filter (where payment_mode = 'cash' or settled_by = 'cash'), 0),
        'online', coalesce(sum(amount) filter (where payment_mode <> 'cash' and coalesce(settled_by, '') <> 'cash'), 0)) from sold where day = p_day),
    'open_tables', (select json_build_object('tables', count(distinct session_id), 'amount', coalesce(sum(amount), 0)) from public.orders
        where shop_id = p_shop_id and day = p_day and status in ('paid', 'handed_over') and payment_mode = 'table' and cash_received_at is null),
    'cash_pending', (select json_build_object('orders', count(*), 'amount', coalesce(sum(amount), 0)) from public.orders
        where shop_id = p_shop_id and day = p_day and status = 'paid' and payment_mode = 'cash' and cash_received_at is null),
    'items', coalesce((select json_agg(items) from items), '[]'::json),
    'hours', coalesce((select json_agg(hours) from hours), '[]'::json),
    'feedback', (select row_to_json(fb) from fb),
    'complaints', coalesce((select json_agg(notes) from notes), '[]'::json)
  ) into result;
  return result;
end $$;
revoke all on function public.sales_report(uuid, date) from public, anon;
grant execute on function public.sales_report(uuid, date) to authenticated;

create or replace function public.attend_waiter_call(p_call_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare c public.waiter_calls;
begin
  select * into c from public.waiter_calls where id = p_call_id;
  if c.id is null or not public.is_shop_staff(c.shop_id) then raise exception 'not your shop'; end if;
  update public.waiter_calls set attended_at = coalesce(attended_at, now()) where id = p_call_id;
  return json_build_object('ok', true);
end $$;

-- ---------- Table bill ----------
-- Works out the bill from every order at the table (cancelled ones left out), with CGST and SGST.
create or replace function public.table_bill_data(p_session uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  s public.table_sessions;
  sh public.shops;
  amt integer;
  r numeric;
  taxable numeric; c numeric; g numeric; exact numeric; grand integer;
begin
  select * into s from public.table_sessions where id = p_session;
  if s.id is null or not public.is_shop_staff(s.shop_id) then raise exception 'not your shop'; end if;
  select * into sh from public.shops where id = s.shop_id;
  select coalesce(sum(amount), 0) into amt from public.orders where session_id = s.id and status in ('paid', 'handed_over');
  r := sh.gst_percent;
  if r = 0 then
    taxable := amt; c := 0; g := 0; grand := amt;
  elsif sh.prices_include_gst then
    taxable := round(amt / (1 + r / 100), 2);
    c := round((amt - taxable) / 2, 2); g := (amt - taxable) - c; grand := amt;
  else
    taxable := amt; c := round(amt * r / 200, 2); g := c;
    grand := round(amt + c + g);
  end if;
  exact := taxable + c + g;
  return json_build_object(
    'session', s.id, 'table', s.table_no, 'status', s.status, 'bill_no', s.bill_no, 'guest_name', s.guest_name, 'guests', s.guests,
    'opened_at', s.opened_at, 'billed_at', s.billed_at, 'paid_at', s.paid_at, 'pay_method', s.pay_method,
    'shop', json_build_object('name', coalesce(nullif(sh.bill_name, ''), sh.name), 'address', coalesce(nullif(sh.bill_address, ''), sh.area, ''),
        'phone', coalesce(nullif(sh.bill_phone, ''), sh.owner_phone, ''), 'gstin', sh.gstin, 'footer', sh.bill_footer),
    'gst_percent', r, 'prices_include_gst', sh.prices_include_gst,
    'items', coalesce((select json_agg(x order by x.first_at, x.name) from (
        select i->>'name' as name, (i->>'price')::int as price, sum((i->>'qty')::int) as qty,
               sum((i->>'qty')::int * (i->>'price')::int) as amount, min(o.paid_at) as first_at
          from public.orders o, jsonb_array_elements(o.items) i
         where o.session_id = s.id and o.status in ('paid', 'handed_over')
         group by 1, 2) x), '[]'::json),
    'orders', (select count(*) from public.orders where session_id = s.id and status in ('paid', 'handed_over')),
    'item_total', amt, 'taxable', taxable, 'cgst', c, 'sgst', g, 'round_off', grand - exact, 'total', grand);
end $$;
revoke all on function public.table_bill_data(uuid) from public, anon;
grant execute on function public.table_bill_data(uuid) to authenticated, service_role;

-- "Print bill": gives the bill its number (once) and locks in the totals. More orders later reopen the table.
create or replace function public.table_bill(p_session uuid)
returns json language plpgsql security definer set search_path = public as $$
declare s public.table_sessions; b json; n integer;
begin
  select * into s from public.table_sessions where id = p_session for update;
  if s.id is null or not public.is_shop_staff(s.shop_id, array['manager', 'cashier', 'waiter']) then raise exception 'not your shop'; end if;
  if s.status not in ('open', 'billed') then return public.table_bill_data(p_session); end if;
  if not exists (select 1 from public.orders where session_id = s.id and status in ('paid', 'handed_over')) then
    raise exception 'no orders on this table yet';
  end if;
  n := s.bill_no;
  if n is null then
    update public.shops set bill_seq = bill_seq + 1 where id = s.shop_id returning bill_seq into n;
  end if;
  b := public.table_bill_data(p_session);
  update public.table_sessions set status = 'billed', billed_at = now(), bill_no = n,
    subtotal = (b->>'taxable')::numeric, cgst = (b->>'cgst')::numeric, sgst = (b->>'sgst')::numeric,
    round_off = (b->>'round_off')::numeric, total = (b->>'total')::int
   where id = p_session;
  return public.table_bill_data(p_session);
end $$;
revoke all on function public.table_bill(uuid) from public, anon;
grant execute on function public.table_bill(uuid) to authenticated;

-- "Payment received": the whole table is paid (cash, UPI or card). Its orders count in sales from now.
create or replace function public.table_settle(p_session uuid, p_method text)
returns json language plpgsql security definer set search_path = public as $$
declare s public.table_sessions;
begin
  if p_method not in ('cash', 'upi', 'card') then raise exception 'pay method'; end if;
  select * into s from public.table_sessions where id = p_session;
  if s.id is null or not public.is_shop_staff(s.shop_id, array['manager', 'cashier']) then raise exception 'not your shop'; end if;
  if s.status = 'paid' then return public.table_bill_data(p_session); end if;
  if s.status not in ('open', 'billed') then raise exception 'table already closed'; end if;
  perform public.table_bill(p_session); -- always settle against a fresh, numbered bill
  update public.table_sessions set status = 'paid', paid_at = now(), pay_method = p_method where id = p_session;
  update public.orders set cash_received_at = now(), settled_by = p_method
   where session_id = p_session and status in ('paid', 'handed_over') and cash_received_at is null;
  return public.table_bill_data(p_session);
end $$;
revoke all on function public.table_settle(uuid, text) from public, anon;
grant execute on function public.table_settle(uuid, text) to authenticated;

-- "Table cleared": the table shows as empty again. Only once paid, or if nobody ordered.
create or replace function public.table_clear(p_session uuid)
returns json language plpgsql security definer set search_path = public as $$
declare s public.table_sessions;
begin
  select * into s from public.table_sessions where id = p_session for update;
  if s.id is null or not public.is_shop_staff(s.shop_id) then raise exception 'not your shop'; end if;
  if s.status = 'closed' then return json_build_object('ok', true); end if;
  if s.status <> 'paid' and exists (select 1 from public.orders where session_id = s.id and status in ('paid', 'handed_over')) then
    return json_build_object('ok', false, 'message', format('Table %s has an unpaid bill. Take the payment first.', s.table_no));
  end if;
  update public.table_sessions set status = 'closed', closed_at = now() where id = p_session;
  return json_build_object('ok', true);
end $$;
revoke all on function public.table_clear(uuid) from public, anon;
grant execute on function public.table_clear(uuid) to authenticated;

-- Staff seat guests (walk-in or a reservation): the table shows as taken before anyone orders.
create or replace function public.table_open(p_shop uuid, p_table integer, p_name text default '', p_guests integer default null, p_reservation uuid default null)
returns json language plpgsql security definer set search_path = public as $$
declare sid uuid; cnt integer;
begin
  if not public.is_shop_staff(p_shop, array['manager', 'cashier', 'waiter']) then raise exception 'not your shop'; end if;
  select table_count into cnt from public.shops where id = p_shop;
  if p_table is null or p_table < 1 or p_table > coalesce(cnt, 0) then raise exception 'no such table'; end if;
  select id into sid from public.table_sessions where shop_id = p_shop and table_no = p_table and status in ('open', 'billed', 'paid');
  if sid is not null then return json_build_object('ok', false, 'message', format('Table %s is already taken.', p_table)); end if;
  insert into public.table_sessions (shop_id, table_no, guest_name, guests)
  values (p_shop, p_table, left(coalesce(p_name, ''), 60), case when p_guests between 1 and 50 then p_guests end)
  returning id into sid;
  if p_reservation is not null then
    update public.table_reservations set status = 'seated', table_no = p_table where id = p_reservation and shop_id = p_shop;
  end if;
  return json_build_object('ok', true, 'session', sid);
end $$;
revoke all on function public.table_open(uuid, integer, text, integer, uuid) from public, anon;
grant execute on function public.table_open(uuid, integer, text, integer, uuid) to authenticated;

-- ---------- Daily stock ----------
-- When an order goes to the kitchen, its items come off the stock count; at 0 the item shows as sold out.
create or replace function public.use_stock()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'paid' and (tg_op = 'INSERT' or old.status is distinct from 'paid') then
    update public.menu_items m
       set stock = greatest(m.stock - x.qty, 0),
           available = case when m.stock - x.qty <= 0 then false else m.available end
      from (select (i->>'item_id')::uuid as id, sum((i->>'qty')::int) as qty
              from jsonb_array_elements(new.items) i
             where (i->>'item_id') ~ '^[0-9a-f-]{36}$' group by 1) x
     where m.id = x.id and m.shop_id = new.shop_id and m.stock is not null;
  end if;
  return null;
end $$;
drop trigger if exists orders_use_stock on public.orders;
create trigger orders_use_stock after insert or update of status on public.orders for each row execute function public.use_stock();

-- ---------- Live screens ----------
do $$ begin alter publication supabase_realtime add table public.table_sessions; exception when duplicate_object or undefined_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.table_reservations; exception when duplicate_object or undefined_object then null; end $$;

-- ---------- Plans: Busy shop and Founding include the new features; website text mentions them ----------
update public.plans set unlocks = array(select distinct unnest(unlocks || array['tables', 'schedule', 'staff', 'stock']::text[]))
 where key in ('busy', 'founding');
update public.shops s set features = array(select distinct unnest(s.features || array['tables', 'schedule', 'staff', 'stock']::text[]))
 where s.plan_key in ('busy', 'founding');
update public.plans set features = (select array_agg(f) from (select f from unnest(features || array['Veg / non-veg filters and spice level']::text[]) with ordinality as t(f, n) group by f order by min(n) limit 15) x)
 where key = 'chai' and not ('Veg / non-veg filters and spice level' = any(features));
update public.plans set features = (select array_agg(f) from (select f from unnest(features || array['Dine-in tables: table QR, running bill, GST bill, reservations', 'Staff logins (manager, cashier, waiter, kitchen)', 'Daily stock count', 'Order for later']::text[]) with ordinality as t(f, n) group by f order by min(n) limit 15) x)
 where key = 'busy' and not ('Staff logins (manager, cashier, waiter, kitchen)' = any(features));

-- ===== 023_menu_photos.sql =====
-- Food photos on the menu. Owners upload through Paytoken (the server checks and saves the picture).
alter table public.menu_items add column if not exists photo_url text
  check (photo_url is null or (photo_url ~ '^https://' and char_length(photo_url) <= 500));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('menu-photos', 'menu-photos', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- ===== 024_plan_prices.sql =====
-- Plan prices (Dec 2026): Chai ₹899, Busy shop ₹1,499, Pro ₹2,999, Founding ₹299 (first 10 shops).
-- Yearly = 10 months (2 months free). Tables and staff logins move to Pro. Safe to run again.
-- Shops already on a plan keep the features they have today.
insert into public.plans (key, name, tagline, monthly_price, yearly_price, features, badge, highlight, show_on_website, sort, unlocks) values
  ('chai', 'Chai', 'For tea stalls and juice shops', 899, 8990,
   array['QR menu in Telugu, Hindi and English', 'Food photos, veg / non-veg filters, spice level', 'UPI and cash-at-counter orders', 'Token numbers and counter (KOT) screen', 'Daily sales report', 'Money straight to your bank'],
   '', false, true, 1, array[]::text[]),
  ('busy', 'Busy shop', 'For tiffin centres, bakeries and fast food', 1499, 14990,
   array['Everything in Chai', 'Item options (less sugar, no onion…)', 'Printed KOT slips (thermal printer, auto-print)', 'Daily WhatsApp summary', 'Busiest-hour and top-item reports', 'Order for later', 'Daily stock count'],
   'Most popular', true, true, 2, array['options', 'print', 'wa_summary', 'insights', 'schedule', 'stock']),
  ('pro', 'Pro', 'For restaurants with tables and staff', 2999, 29990,
   array['Everything in Busy shop', 'Dine-in tables: table QR, running bill, call waiter', 'GST bills on thermal printer', 'Table reservations', 'Staff logins (manager, cashier, waiter, kitchen)'],
   'For restaurants', false, true, 3, array['options', 'print', 'wa_summary', 'insights', 'schedule', 'stock', 'tables', 'staff']),
  ('founding', 'Founding shop', 'Special price for our first 10 shops', 299, 2990,
   array['Everything in Pro', 'Price locked for life', 'First month free'],
   'First 10 shops', false, false, 4, array['options', 'print', 'wa_summary', 'insights', 'schedule', 'stock', 'tables', 'staff'])
on conflict (key) do update set
  name = excluded.name, tagline = excluded.tagline, monthly_price = excluded.monthly_price, yearly_price = excluded.yearly_price,
  features = excluded.features, badge = excluded.badge, highlight = excluded.highlight, show_on_website = excluded.show_on_website,
  sort = excluded.sort, unlocks = excluded.unlocks, active = true;

-- ===== 025_table_online_pay.sql =====
-- Pay the table bill from the table QR (online, checked with the payment gateway). Safe to run again.
-- A table is marked paid only after the gateway confirms the money and the amount: no screenshots, no "I paid" buttons.

alter table public.table_sessions add column if not exists paid_online boolean not null default false;
alter table public.table_sessions add column if not exists pay_ref text check (pay_ref is null or char_length(pay_ref) <= 80);

create table if not exists public.table_payments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  session_id uuid not null references public.table_sessions(id) on delete cascade,
  amount integer not null check (amount between 1 and 1000000),
  mode text not null check (mode in ('test', 'cashfree', 'phonepe')),
  status text not null default 'awaiting' check (status in ('awaiting', 'paid', 'failed')),
  access_code text not null default encode(extensions.gen_random_bytes(12), 'hex'),
  payment_ref text check (payment_ref is null or char_length(payment_ref) <= 80),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists table_payments_session_idx on public.table_payments (session_id, created_at desc);
alter table public.table_payments enable row level security;
revoke all on public.table_payments from anon, authenticated;
grant select on public.table_payments to authenticated;
grant select, insert, update on public.table_payments to service_role;
drop policy if exists table_payments_staff_read on public.table_payments;
create policy table_payments_staff_read on public.table_payments for select to authenticated using (public.is_shop_staff(shop_id));

-- Server only: number and freeze the bill before the customer pays it (same as table_bill, without a staff login).
create or replace function public.table_freeze_bill(p_session uuid)
returns json language plpgsql security definer set search_path = public as $$
declare s public.table_sessions; b json; n integer;
begin
  select * into s from public.table_sessions where id = p_session for update;
  if s.id is null then raise exception 'no such table bill'; end if;
  if s.status not in ('open', 'billed') then return public.table_bill_data(p_session); end if;
  if not exists (select 1 from public.orders where session_id = s.id and status in ('paid', 'handed_over')) then
    raise exception 'no orders on this table yet';
  end if;
  n := s.bill_no;
  if n is null then update public.shops set bill_seq = bill_seq + 1 where id = s.shop_id returning bill_seq into n; end if;
  b := public.table_bill_data(p_session);
  update public.table_sessions set status = 'billed', billed_at = coalesce(billed_at, now()), bill_no = n,
    subtotal = (b->>'taxable')::numeric, cgst = (b->>'cgst')::numeric, sgst = (b->>'sgst')::numeric,
    round_off = (b->>'round_off')::numeric, total = (b->>'total')::int
   where id = p_session;
  return public.table_bill_data(p_session);
end $$;
revoke all on function public.table_freeze_bill(uuid) from public, anon, authenticated;
grant execute on function public.table_freeze_bill(uuid) to service_role;

-- Server only, after the gateway confirmed the money: records the payment and, when the whole bill is
-- covered, marks the table paid (UPI, online). Calling it twice changes nothing.
create or replace function public.table_pay_confirm(p_payment uuid, p_ref text)
returns json language plpgsql security definer set search_path = public as $$
declare p public.table_payments; s public.table_sessions; total integer; paid integer;
begin
  select * into p from public.table_payments where id = p_payment for update;
  if p.id is null then raise exception 'no such payment'; end if;
  select * into s from public.table_sessions where id = p.session_id for update;
  if p.status <> 'paid' then
    update public.table_payments set status = 'paid', paid_at = now(), payment_ref = left(coalesce(p_ref, ''), 80) where id = p.id;
  end if;
  select coalesce(sum(amount), 0) into total from public.orders where session_id = s.id and status in ('paid', 'handed_over');
  select coalesce(sum(amount), 0) into paid from public.table_payments where session_id = s.id and status = 'paid';
  if s.status in ('open', 'billed') and paid >= total and total > 0 then
    perform public.table_freeze_bill(s.id);
    update public.table_sessions set status = 'paid', paid_at = now(), pay_method = 'upi', paid_online = true, pay_ref = left(coalesce(p_ref, ''), 80)
     where id = s.id;
    update public.orders set cash_received_at = now(), settled_by = 'upi'
     where session_id = s.id and status in ('paid', 'handed_over') and cash_received_at is null;
    return json_build_object('ok', true, 'status', 'paid', 'due', 0);
  end if;
  select status into s.status from public.table_sessions where id = s.id;
  return json_build_object('ok', true, 'status', s.status, 'due', greatest(total - paid, 0));
end $$;
revoke all on function public.table_pay_confirm(uuid, text) from public, anon, authenticated;
grant execute on function public.table_pay_confirm(uuid, text) to service_role;

do $$ begin alter publication supabase_realtime add table public.table_payments; exception when duplicate_object or undefined_object then null; end $$;

-- Website plan card: mention paying from the table QR on Pro (only if the plan text hasn't got it yet).
update public.plans set features = array_append(features, 'Guests pay the bill from the table QR (bank-confirmed)')
 where key = 'pro' and not ('Guests pay the bill from the table QR (bank-confirmed)' = any(features)) and coalesce(array_length(features, 1), 0) < 15;

-- ===== 026_usage.sql =====
-- Usage meter for the Paytoken team console: database size, photo storage, orders. Safe to run again.
create or replace function public.system_usage()
returns json language plpgsql stable security definer set search_path = public as $$
declare files bigint := 0; photos bigint := 0;
begin
  begin
    select coalesce(sum((metadata->>'size')::bigint), 0), count(*) filter (where bucket_id = 'menu-photos')
      into files, photos from storage.objects;
  exception when others then files := 0; photos := 0;
  end;
  return json_build_object(
    'db_bytes', pg_database_size(current_database()),
    'files_bytes', files,
    'photos', photos,
    'orders', (select greatest(reltuples, 0)::bigint from pg_class where oid = 'public.orders'::regclass),
    'orders_30d', (select count(*) from public.orders where created_at > now() - interval '30 days'),
    'shops', (select count(*) from public.shops));
end $$;
revoke all on function public.system_usage() from public, anon, authenticated;
grant execute on function public.system_usage() to service_role;

-- ===== 027_cash_tally.sql =====
-- Daily cash check: at closing, the counter counts the cash drawer without seeing the expected amount ("blind count"),
-- then Paytoken compares it with the cash the app recorded. Shortfalls show at once. Safe to run again.
create table if not exists public.cash_tallies (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  day date not null,
  opening integer not null default 0 check (opening between 0 and 10000000),
  counted integer not null check (counted between 0 and 10000000),
  expected_sales integer not null,
  difference integer not null,
  note text not null default '' check (char_length(note) <= 200),
  by_user uuid,
  by_name text not null default '' check (char_length(by_name) <= 200),
  by_role text not null default '' check (char_length(by_role) <= 20),
  created_at timestamptz not null default now()
);
create index if not exists cash_tallies_shop_day_idx on public.cash_tallies (shop_id, day desc, created_at desc);
alter table public.cash_tallies enable row level security;
revoke all on public.cash_tallies from anon, authenticated;
grant select on public.cash_tallies to authenticated;
grant select, insert on public.cash_tallies to service_role;
drop policy if exists cash_tallies_read on public.cash_tallies;
create policy cash_tallies_read on public.cash_tallies for select to authenticated
  using (public.is_shop_staff(shop_id, array['manager', 'cashier']));

-- Cash the app recorded today: counter cash orders marked "cash received", and table bills settled in cash.
create or replace function public.cash_sales_today(p_shop uuid)
returns integer language sql stable security definer set search_path = public as $$
  select coalesce(sum(amount), 0)::int from public.orders
   where shop_id = p_shop and status <> 'cancelled' and cash_received_at is not null
     and (payment_mode = 'cash' or settled_by = 'cash')
     and cash_received_at >= ((now() at time zone 'Asia/Kolkata')::date)::timestamp at time zone 'Asia/Kolkata'
     and cash_received_at < ((now() at time zone 'Asia/Kolkata')::date + 1)::timestamp at time zone 'Asia/Kolkata';
$$;
revoke all on function public.cash_sales_today(uuid) from public, anon, authenticated;
grant execute on function public.cash_sales_today(uuid) to service_role;

-- Save a count. The expected amount is worked out here, on the server, so nobody can change it.
create or replace function public.cash_tally_save(p_shop uuid, p_opening integer, p_counted integer, p_note text default '')
returns json language plpgsql security definer set search_path = public as $$
declare exp integer; r public.cash_tallies; role text;
begin
  if not public.is_shop_staff(p_shop, array['manager', 'cashier']) then raise exception 'only the owner, manager or cashier can count cash'; end if;
  if p_opening is null or p_counted is null or p_opening < 0 or p_counted < 0 or p_opening > 10000000 or p_counted > 10000000 then
    raise exception 'enter amounts in rupees';
  end if;
  select case when exists (select 1 from public.shops where id = p_shop and owner_id = auth.uid()) then 'owner'
              else (select m.role from public.shop_members m where m.shop_id = p_shop and m.user_id = auth.uid()) end into role;
  exp := public.cash_sales_today(p_shop);
  insert into public.cash_tallies (shop_id, day, opening, counted, expected_sales, difference, note, by_user, by_name, by_role)
  values (p_shop, (now() at time zone 'Asia/Kolkata')::date, p_opening, p_counted, exp, p_counted - (p_opening + exp),
          left(coalesce(p_note, ''), 200), auth.uid(), coalesce((select email from auth.users where id = auth.uid()), ''), coalesce(role, ''))
  returning * into r;
  return row_to_json(r);
end $$;
revoke all on function public.cash_tally_save(uuid, integer, integer, text) from public, anon;
grant execute on function public.cash_tally_save(uuid, integer, integer, text) to authenticated;

-- Website plan cards (only if the text isn't there yet).
update public.plans set features = array_append(features, 'Closing cash check (catches shortfalls)')
 where key = 'chai' and not ('Closing cash check (catches shortfalls)' = any(features)) and coalesce(array_length(features, 1), 0) < 15;
update public.plans set features = array_replace(features, 'Order for later', 'Order for later or "on my way"') where key = 'busy';

-- ===== 028_purge_shop.sql =====
-- Delete a shop's data when it leaves Paytoken or asks for its data to be erased (privacy law). Safe to run again.
-- Removes orders, menu, tables, bills, reservations, staff logins' access, cash counts and personal details.
-- Keeps only what the law needs Paytoken to keep: its payments to Paytoken (invoices) and the signed shop agreement.
-- Food photos are removed by the server through the storage API (Supabase doesn't allow deleting files from SQL).
create or replace function public.admin_purge_shop(p_shop uuid, p_new_owner uuid)
returns json language plpgsql security definer set search_path = public as $$
declare n_orders int; n_items int; s public.shops;
begin
  select * into s from public.shops where id = p_shop for update;
  if s.id is null then raise exception 'no such shop'; end if;
  if s.autopay_status = 'ACTIVE' then raise exception 'cancel AutoPay first'; end if;
  delete from public.orders where shop_id = p_shop; get diagnostics n_orders = row_count;
  delete from public.menu_items where shop_id = p_shop; get diagnostics n_items = row_count;
  delete from public.token_counters where shop_id = p_shop;
  delete from public.waiter_calls where shop_id = p_shop;
  delete from public.table_sessions where shop_id = p_shop;      -- also removes its table bill payments
  delete from public.table_reservations where shop_id = p_shop;
  delete from public.shop_members where shop_id = p_shop;
  delete from public.cash_tallies where shop_id = p_shop;
  update public.shops set
    owner_id = p_new_owner,                       -- the old owner's login no longer opens it
    name = 'Deleted shop', area = '', slug = null, accepting_orders = false, suspended = true, show_on_website = false,
    owner_phone = '', summary_phone = '', summary_enabled = false, google_review_url = null, upsell_item_id = null,
    bill_name = '', bill_address = '', bill_phone = '', bill_footer = '', admin_note = 'Data deleted on ' || to_char(now() at time zone 'Asia/Kolkata', 'DD Mon YYYY'),
    table_count = 0, cf_vendor_id = null
  where id = p_shop;
  return json_build_object('orders', n_orders, 'items', n_items);
end $$;
revoke all on function public.admin_purge_shop(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_purge_shop(uuid, uuid) to service_role;

-- ===== 029_new_prices.sql =====
-- New plan prices (Dec 2026): Chai ₹2,000, Busy shop ₹3,800, Pro ₹4,599 a month. No yearly discount any more:
-- plans are monthly only. Shops already on a plan keep what they pay today until you change it. Safe to run again.
update public.plans set monthly_price = 2000, yearly_price = null where key = 'chai';
update public.plans set monthly_price = 3800, yearly_price = null where key = 'busy';
update public.plans set monthly_price = 4599, yearly_price = null where key = 'pro';
update public.plans set yearly_price = null where key = 'founding';
