-- Counter clean-up: cash orders nobody came for, and tokens staff forgot to hand over.
--   no_show:     a cash order cancelled because the customer never came to pay (by staff, or by itself after 30 min)
--   auto_closed: a paid token closed by itself (2 hours old, or the shop closed) because nobody tapped "Hand over"
alter table public.orders add column if not exists no_show boolean not null default false;
alter table public.orders add column if not exists auto_closed boolean not null default false;
create index if not exists orders_open_idx on public.orders (status, paid_at) where status = 'paid';
create index if not exists orders_noshow_idx on public.orders (shop_id, client_hash, created_at) where no_show;

notify pgrst, 'reload schema';
