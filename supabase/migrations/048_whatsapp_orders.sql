-- Order on WhatsApp (a plan feature, "wa_order").
-- 0) Allow the new feature on plans and shops (ticking it in the team console is refused without this).
--    Not added to any plan by itself: tick it per plan or per client in the console.
alter table public.plans drop constraint if exists plans_unlocks_check;
alter table public.plans add constraint plans_unlocks_check
  check (unlocks <@ array['options', 'print', 'wa_summary', 'insights', 'tables', 'schedule', 'staff', 'stock', 'wa_order']::text[]);
alter table public.shops drop constraint if exists shops_features_check;
alter table public.shops add constraint shops_features_check
  check (features <@ array['options', 'print', 'wa_summary', 'insights', 'tables', 'schedule', 'staff', 'stock', 'wa_order']::text[]);

-- 1) The shop's own WhatsApp number: the token page shows "Next time, order on WhatsApp" with a link to it.
alter table public.shops add column if not exists wa_order_phone text;
do $$ begin
  alter table public.shops add constraint shops_wa_order_phone_ok check (wa_order_phone is null or wa_order_phone ~ '^[6-9][0-9]{9}$');
exception when duplicate_object then null; end $$;

-- 2) Automatic replies from Paytoken's WhatsApp number: which shop a customer ordered from last,
--    so "Hi" next time gets that shop's menu link. The phone number itself is never stored, only a one-way code.
--    Server only (no policies): customers and owners can't read it.
create table if not exists public.wa_customers (
  phone_key text primary key,
  shop_id uuid not null references public.shops (id) on delete cascade,
  last_msg_id text,
  replied_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.wa_customers enable row level security;

notify pgrst, 'reload schema';
