-- 051: "Need anything?" on WhatsApp orders: spoon, tissue, pack well, extra plate, and a short note for the staff.
alter table public.orders add column if not exists requests text[] not null default '{}';
alter table public.orders add column if not exists request_note text;

alter table public.orders drop constraint if exists orders_requests_check;
alter table public.orders add constraint orders_requests_check
  check (requests <@ array['spoon','tissue','pack','plate']::text[] and cardinality(requests) <= 4);
alter table public.orders drop constraint if exists orders_request_note_check;
alter table public.orders add constraint orders_request_note_check
  check (request_note is null or char_length(request_note) between 1 and 60);
