-- 053: Shop photo on the customer menu, and customers asking for a table from the menu.
-- Shop photo: uploaded by the owner or manager through the server (Settings → Shop photo).
alter table public.shops add column if not exists cover_url text
  check (cover_url is null or (char_length(cover_url) <= 500 and cover_url ~ '^https?://'));
-- "Reserve a table" on the customer menu (only for shops with dine-in tables). On by default.
alter table public.shops add column if not exists bookings_on boolean not null default true;

-- A customer's request waits as "requested" until the shop confirms (booked) or declines (cancelled).
alter table public.table_reservations drop constraint if exists table_reservations_status_check;
alter table public.table_reservations add constraint table_reservations_status_check
  check (status in ('requested', 'booked', 'seated', 'cancelled', 'no_show'));
alter table public.table_reservations add column if not exists source text not null default 'staff' check (source in ('staff', 'customer'));
alter table public.table_reservations add column if not exists client_hash text;
alter table public.table_reservations add column if not exists access_code text not null default encode(extensions.gen_random_bytes(12), 'hex');
create index if not exists table_reservations_requested_idx on public.table_reservations (shop_id, status) where status = 'requested';

-- Owners can't set the photo link to anything from the app; it is set by the server after an upload.
create or replace function public.protect_cover_url() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.role() = 'authenticated' and new.cover_url is distinct from old.cover_url then
    new.cover_url := old.cover_url;
  end if;
  return new;
end $$;
drop trigger if exists shops_protect_cover_url on public.shops;
create trigger shops_protect_cover_url before update on public.shops for each row execute function public.protect_cover_url();
