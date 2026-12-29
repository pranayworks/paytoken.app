-- Owner verification (KYC): before a new shop's owner portal opens, the owner gives their photo, an ID photo,
-- a shop photo and contact details. The Paytoken team approves or rejects it. Written only by the server.
-- Photos sit in a PRIVATE storage bucket: only the server (and so only the Paytoken team) can open them.
-- Only the last 4 characters of the ID number are stored.
create table if not exists public.shop_kyc (
  shop_id uuid primary key references public.shops(id) on delete cascade,
  user_id uuid not null,
  owner_name text not null check (char_length(owner_name) between 2 and 80),
  owner_phone text not null check (owner_phone ~ '^[6-9][0-9]{9}$'),
  shop_address text not null check (char_length(shop_address) between 10 and 300),
  id_type text not null check (id_type in ('pan', 'aadhaar', 'voter', 'dl', 'passport')),
  id_last4 text not null check (id_last4 ~ '^[A-Za-z0-9]{4}$'),
  business_proof text not null default '' check (char_length(business_proof) <= 40),
  selfie_path text check (selfie_path is null or char_length(selfie_path) <= 200),
  id_path text check (id_path is null or char_length(id_path) <= 200),
  shop_photo_path text check (shop_photo_path is null or char_length(shop_photo_path) <= 200),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reject_reason text not null default '' check (char_length(reject_reason) <= 300),
  submitted_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by text not null default '' check (char_length(decided_by) <= 200),
  ip text not null default '' check (char_length(ip) <= 64),
  user_agent text not null default '' check (char_length(user_agent) <= 300)
);
alter table public.shop_kyc enable row level security;
revoke all on public.shop_kyc from anon, authenticated;
grant select, insert, update, delete on public.shop_kyc to service_role;

-- Private bucket (public = false): no public links, only short-lived signed links made by the server.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('owner-kyc', 'owner-kyc', false, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false;
