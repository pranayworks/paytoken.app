-- 056: "Cash only for now": the owner or manager can switch off UPI payments for a while (a problem with Cashfree,
-- the internet, anything). Customers can still order by QR and pay at the counter. Set by the server only.
alter table public.shops add column if not exists upi_paused boolean not null default false;
