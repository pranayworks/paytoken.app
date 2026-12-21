-- Plan prices (21 Dec 2026): Chai ₹799, Busy shop ₹1,799, Pro ₹3,799 a month. Safe to run again.
-- Shops already on a plan keep what they pay today until you change their plan in the admin console.
update public.plans set monthly_price = 799, yearly_price = null where key = 'chai';
update public.plans set monthly_price = 1799, yearly_price = null where key = 'busy';
update public.plans set monthly_price = 3799, yearly_price = null where key = 'pro';
