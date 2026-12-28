-- 058: Prepaid wallet ("khata killer"). Each shop runs its own wallet: customers top up and pay from the balance.
-- Closed loop: a balance can be spent only at the shop that issued it, never withdrawn as cash,
-- and top-ups go to the shop's own payment account. Only the server (service role) touches these tables.

alter table public.shops add column if not exists wallet_on boolean not null default false;
alter table public.shops add column if not exists wallet_bonus integer not null default 0;
alter table public.shops drop constraint if exists shops_wallet_bonus_check;
alter table public.shops add constraint shops_wallet_bonus_check check (wallet_bonus between 0 and 10);

create table if not exists public.wallets (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  phone_key text not null,                         -- one-way code of the phone number (the number is never stored)
  last4 text not null default '' check (last4 ~ '^[0-9]{0,4}$'),
  name text not null default '' check (char_length(name) <= 40),
  pin_hash text not null,                          -- scrypt of the 4-digit PIN with its own salt
  balance integer not null default 0 check (balance >= 0 and balance <= 10000),
  bad_pins integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, phone_key)
);

create table if not exists public.wallet_topups (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  wallet_id uuid not null references public.wallets(id) on delete cascade,
  amount integer not null check (amount between 50 and 5000),
  bonus integer not null default 0 check (bonus >= 0),
  mode text not null check (mode in ('cashfree', 'test')),
  status text not null default 'awaiting' check (status in ('awaiting', 'paid', 'failed')),
  ref text not null default '',
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create table if not exists public.wallet_moves (
  id uuid primary key default gen_random_uuid(),
  wallet_id uuid not null references public.wallets(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  kind text not null check (kind in ('topup', 'cash_topup', 'spend', 'refund')),
  amount integer not null,                         -- + money in, - money spent
  bonus integer not null default 0,
  balance_after integer not null,
  order_id uuid,
  topup_id uuid,
  by_user uuid,
  by_name text not null default '',
  created_at timestamptz not null default now()
);
create unique index if not exists wallet_moves_topup_once on public.wallet_moves (topup_id) where topup_id is not null;
create unique index if not exists wallet_moves_spend_once on public.wallet_moves (order_id) where kind = 'spend';
create index if not exists wallet_moves_shop_idx on public.wallet_moves (shop_id, created_at desc);

alter table public.wallets enable row level security;
alter table public.wallet_topups enable row level security;
alter table public.wallet_moves enable row level security;

alter table public.orders drop constraint if exists orders_payment_mode_check;
alter table public.orders add constraint orders_payment_mode_check check (payment_mode in ('test', 'phonepe', 'cashfree', 'cash', 'table', 'wallet'));

-- A top-up whose money really arrived (checked with the gateway first): add amount + bonus once.
create or replace function public.wallet_credit(p_topup uuid, p_ref text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  t public.wallet_topups;
  bal integer;
begin
  select * into t from public.wallet_topups where id = p_topup for update;
  if not found then return json_build_object('ok', false, 'message', 'top-up not found'); end if;
  if t.status = 'paid' then
    select balance into bal from public.wallets where id = t.wallet_id;
    return json_build_object('ok', true, 'already', true, 'balance', bal);
  end if;
  if t.status <> 'awaiting' then return json_build_object('ok', false, 'message', 'top-up not open'); end if;
  update public.wallets set balance = least(10000, balance + t.amount + t.bonus), updated_at = now()
   where id = t.wallet_id returning balance into bal;
  update public.wallet_topups set status = 'paid', ref = coalesce(p_ref, ''), paid_at = now() where id = t.id;
  insert into public.wallet_moves (wallet_id, shop_id, kind, amount, bonus, balance_after, topup_id)
  values (t.wallet_id, t.shop_id, 'topup', t.amount + t.bonus, t.bonus, bal, t.id);
  return json_build_object('ok', true, 'balance', bal);
end $$;

-- Cash handed over at the counter, added by the owner or manager (logged with who did it).
create or replace function public.wallet_cash_topup(p_wallet uuid, p_amount integer, p_bonus integer, p_by uuid, p_by_name text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  w public.wallets;
  bal integer;
begin
  if p_amount < 10 or p_amount > 5000 or p_bonus < 0 then return json_build_object('ok', false, 'message', 'Amount must be ₹10 to ₹5,000.'); end if;
  select * into w from public.wallets where id = p_wallet for update;
  if not found then return json_build_object('ok', false, 'message', 'Wallet not found.'); end if;
  if w.balance + p_amount + p_bonus > 10000 then return json_build_object('ok', false, 'message', 'A wallet can hold at most ₹10,000.'); end if;
  update public.wallets set balance = balance + p_amount + p_bonus, updated_at = now() where id = w.id returning balance into bal;
  insert into public.wallet_moves (wallet_id, shop_id, kind, amount, bonus, balance_after, by_user, by_name)
  values (w.id, w.shop_id, 'cash_topup', p_amount + p_bonus, p_bonus, bal, p_by, left(coalesce(p_by_name, ''), 60));
  return json_build_object('ok', true, 'balance', bal);
end $$;

-- Pays an order from the wallet and gives its token, all at once (never both or neither half-done).
create or replace function public.wallet_pay(p_wallet uuid, p_order uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  bal integer;
  t integer;
begin
  select * into o from public.orders where id = p_order for update;
  if not found or o.status <> 'awaiting_payment' or o.payment_mode <> 'wallet' then
    return json_build_object('ok', false, 'message', 'Order not open for payment.');
  end if;
  update public.wallets set balance = balance - o.amount, updated_at = now()
   where id = p_wallet and shop_id = o.shop_id and balance >= o.amount returning balance into bal;
  if not found then return json_build_object('ok', false, 'code', 'lowBalance', 'message', 'Not enough balance.'); end if;
  insert into public.wallet_moves (wallet_id, shop_id, kind, amount, balance_after, order_id)
  values (p_wallet, o.shop_id, 'spend', -o.amount, bal, o.id);
  t := public.mark_order_paid(o.id, 'wallet', 'WALLET');
  return json_build_object('ok', true, 'token', t, 'balance', bal);
end $$;

-- Money back into the wallet (item ran out, order cancelled). Never more than was spent on that order.
create or replace function public.wallet_refund(p_order uuid, p_amount integer, p_by uuid, p_by_name text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  s public.wallet_moves;
  back integer;
  bal integer;
begin
  select * into s from public.wallet_moves where order_id = p_order and kind = 'spend' for update;
  if not found then return json_build_object('ok', false, 'message', 'This order was not paid from a wallet.'); end if;
  select coalesce(sum(amount), 0) into back from public.wallet_moves where order_id = p_order and kind = 'refund';
  if p_amount <= 0 or back + p_amount > -s.amount then return json_build_object('ok', false, 'message', 'Refund is more than was paid.'); end if;
  update public.wallets set balance = least(10000, balance + p_amount), updated_at = now() where id = s.wallet_id returning balance into bal;
  insert into public.wallet_moves (wallet_id, shop_id, kind, amount, balance_after, order_id, by_user, by_name)
  values (s.wallet_id, s.shop_id, 'refund', p_amount, bal, p_order, p_by, left(coalesce(p_by_name, ''), 60));
  return json_build_object('ok', true, 'balance', bal);
end $$;

revoke all on function public.wallet_credit(uuid, text) from public, anon, authenticated;
revoke all on function public.wallet_cash_topup(uuid, integer, integer, uuid, text) from public, anon, authenticated;
revoke all on function public.wallet_pay(uuid, uuid) from public, anon, authenticated;
revoke all on function public.wallet_refund(uuid, integer, uuid, text) from public, anon, authenticated;
grant execute on function public.wallet_credit(uuid, text) to service_role;
grant execute on function public.wallet_cash_topup(uuid, integer, integer, uuid, text) to service_role;
grant execute on function public.wallet_pay(uuid, uuid) to service_role;
grant execute on function public.wallet_refund(uuid, integer, uuid, text) to service_role;

-- Stop the app's normal logins changing wallet settings directly (only the server route does, for owners).
create or replace function public.protect_wallet_cols() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.role() in ('authenticated', 'anon') and (new.wallet_on is distinct from old.wallet_on or new.wallet_bonus is distinct from old.wallet_bonus) then
    new.wallet_on := old.wallet_on; new.wallet_bonus := old.wallet_bonus;
  end if;
  return new;
end $$;
drop trigger if exists protect_wallet_cols on public.shops;
create trigger protect_wallet_cols before update on public.shops for each row execute function public.protect_wallet_cols();
