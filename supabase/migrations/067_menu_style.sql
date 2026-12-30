-- Customer menu style: the shop owner turns each part of the new menu on or off (Settings → Customer menu).
-- A missing key means "on". Small JSON object only. Safe to run again.
alter table public.shops add column if not exists menu_opts jsonb not null default '{}'::jsonb;
alter table public.shops drop constraint if exists shops_menu_opts_check;
alter table public.shops add constraint shops_menu_opts_check check (jsonb_typeof(menu_opts) = 'object' and length(menu_opts::text) <= 1000);
notify pgrst, 'reload schema';
