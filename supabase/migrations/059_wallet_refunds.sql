-- 059: Wallet money back. A customer asks for the unused money they PAID IN (the shop's bonus is not refunded).
-- The owner approves: money added by UPI goes back to the same UPI (Cashfree refund), money added in cash is
-- handed back at the counter. While a request is open the wallet can't be spent. Only the server touches these.

alter table public.wallet_moves drop constraint if exists wallet_moves_kind_check;
alter table public.wallet_moves add constraint wallet_moves_kind_check
  check (kind in ('topup', 'cash_topup', 'spend', 'refund', 'payout', 'bonus_void'));

create table if not exists public.wallet_refunds (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  wallet_id uuid not null references public.wallets(id) on delete cascade,
  amount integer not null check (amount >= 0),          -- what the customer gets back (worked out again on approval)
  upi_amount integer not null default 0,
  cash_amount integer not null default 0,
  bonus_void integer not null default 0,                -- bonus left in the wallet that is not refunded
  parts jsonb not null default '[]'::jsonb,             -- [{ topup_id, amount, refund_id, ref, status }]
  status text not null default 'requested' check (status in ('requested', 'done', 'rejected', 'cancelled')),
  reason text not null default '' check (char_length(reason) <= 200),
  decided_by uuid,
  decided_name text not null default '',
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index if not exists wallet_refunds_one_open on public.wallet_refunds (wallet_id) where status = 'requested';
create index if not exists wallet_refunds_shop_idx on public.wallet_refunds (shop_id, created_at desc);
alter table public.wallet_refunds enable row level security;

-- How much of a wallet can be given back: money paid in (UPI + cash, no bonus) minus money spent (net of
-- order refunds) minus money already given back. Spending uses paid money first; the bonus is used last.
create or replace function public.wallet_refundable(p_wallet uuid)
returns json
language plpgsql stable security definer set search_path = public as $$
declare
  w public.wallets;
  paid_upi integer; paid_cash integer; spent integer; back integer; paid_out integer; refundable integer;
begin
  select * into w from public.wallets where id = p_wallet;
  if not found then return null; end if;
  select coalesce(sum(amount - bonus) filter (where kind = 'topup'), 0), coalesce(sum(amount - bonus) filter (where kind = 'cash_topup'), 0),
         coalesce(-sum(amount) filter (where kind = 'spend'), 0), coalesce(sum(amount) filter (where kind = 'refund'), 0),
         coalesce(-sum(amount) filter (where kind = 'payout'), 0)
    into paid_upi, paid_cash, spent, back, paid_out
    from public.wallet_moves where wallet_id = p_wallet;
  refundable := greatest(0, least(w.balance, paid_upi + paid_cash - (spent - back) - paid_out));
  return json_build_object('refundable', refundable, 'balance', w.balance, 'bonus_left', w.balance - refundable);
end $$;

-- Finishes an approved refund: takes the refunded money and the leftover bonus out of the wallet, once.
create or replace function public.wallet_payout(p_refund uuid, p_amount integer, p_upi integer, p_cash integer, p_parts jsonb, p_by uuid, p_by_name text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  r public.wallet_refunds;
  w public.wallets;
  bal integer;
  bonus_left integer;
begin
  select * into r from public.wallet_refunds where id = p_refund for update;
  if not found or r.status <> 'requested' then return json_build_object('ok', false, 'message', 'This request is already closed.'); end if;
  select * into w from public.wallets where id = r.wallet_id for update;
  if p_amount < 0 or p_amount > w.balance or p_upi + p_cash <> p_amount then return json_build_object('ok', false, 'message', 'Amount changed. Open the request again.'); end if;
  bal := w.balance - p_amount;
  if p_amount > 0 then
    insert into public.wallet_moves (wallet_id, shop_id, kind, amount, balance_after, by_user, by_name)
    values (w.id, w.shop_id, 'payout', -p_amount, bal, p_by, left(coalesce(p_by_name, ''), 60));
  end if;
  bonus_left := bal;
  if bonus_left > 0 then
    insert into public.wallet_moves (wallet_id, shop_id, kind, amount, balance_after, by_user, by_name)
    values (w.id, w.shop_id, 'bonus_void', -bonus_left, 0, p_by, left(coalesce(p_by_name, ''), 60));
  end if;
  update public.wallets set balance = 0, updated_at = now() where id = w.id;
  update public.wallet_refunds set status = 'done', amount = p_amount, upi_amount = p_upi, cash_amount = p_cash, bonus_void = bonus_left,
         parts = coalesce(p_parts, '[]'::jsonb), decided_by = p_by, decided_name = left(coalesce(p_by_name, ''), 60), decided_at = now()
   where id = r.id;
  return json_build_object('ok', true, 'amount', p_amount, 'bonus_void', bonus_left);
end $$;

-- No spending from a wallet while its money-back request is open.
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
  if exists (select 1 from public.wallet_refunds where wallet_id = p_wallet and status = 'requested') then
    return json_build_object('ok', false, 'code', 'refundOpen', 'message', 'A money-back request is open for this wallet.');
  end if;
  update public.wallets set balance = balance - o.amount, updated_at = now()
   where id = p_wallet and shop_id = o.shop_id and balance >= o.amount returning balance into bal;
  if not found then return json_build_object('ok', false, 'code', 'lowBalance', 'message', 'Not enough balance.'); end if;
  insert into public.wallet_moves (wallet_id, shop_id, kind, amount, balance_after, order_id)
  values (p_wallet, o.shop_id, 'spend', -o.amount, bal, o.id);
  t := public.mark_order_paid(o.id, 'wallet', 'WALLET');
  return json_build_object('ok', true, 'token', t, 'balance', bal);
end $$;

revoke all on function public.wallet_refundable(uuid) from public, anon, authenticated;
revoke all on function public.wallet_payout(uuid, integer, integer, integer, jsonb, uuid, text) from public, anon, authenticated;
revoke all on function public.wallet_pay(uuid, uuid) from public, anon, authenticated;
grant execute on function public.wallet_refundable(uuid) to service_role;
grant execute on function public.wallet_payout(uuid, integer, integer, integer, jsonb, uuid, text) to service_role;
grant execute on function public.wallet_pay(uuid, uuid) to service_role;

-- "Pay cash at the counter": the customer asks from their phone, the owner/manager taps "Cash received".
alter table public.wallet_topups drop constraint if exists wallet_topups_mode_check;
alter table public.wallet_topups add constraint wallet_topups_mode_check check (mode in ('cashfree', 'test', 'counter'));
alter table public.wallet_topups drop constraint if exists wallet_topups_amount_check;
alter table public.wallet_topups add constraint wallet_topups_amount_check check (amount between 10 and 5000);
create index if not exists wallet_topups_open_idx on public.wallet_topups (shop_id, status, mode, created_at desc);
