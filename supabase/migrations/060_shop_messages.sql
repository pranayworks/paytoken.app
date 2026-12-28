-- 060: Messages from the shop to the customer about one order ("Your order is ready, come collect",
-- "5 more minutes"), shown on the customer's token page and sent to their phone. Staff send them from Live orders.
alter table public.orders add column if not exists shop_msgs jsonb not null default '[]'::jsonb;
