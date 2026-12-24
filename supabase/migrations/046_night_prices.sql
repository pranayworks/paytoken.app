-- Night prices: a shop can choose to charge a little more late at night (for example 12 am to 5 am).
-- Off unless the owner turns it on. { "on": true, "from": "00:00", "to": "05:00", "mode": "rs" | "pct", "value": 5, "cats": [] }
-- (cats empty = every item; otherwise only items in those categories).
alter table public.shops add column if not exists night_price jsonb;
do $$ begin
  alter table public.shops add constraint shops_night_price_ok check (night_price is null or (jsonb_typeof(night_price) = 'object' and char_length(night_price::text) <= 2000));
exception when duplicate_object then null; end $$;

notify pgrst, 'reload schema';
