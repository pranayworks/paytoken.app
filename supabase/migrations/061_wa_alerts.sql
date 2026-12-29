-- WhatsApp alerts to the shop owner (low stock, wallet money-back requests, plan paused). Off until the owner turns it on.
-- Safe to run again.
alter table public.shops add column if not exists wa_alerts boolean not null default false;
notify pgrst, 'reload schema';
