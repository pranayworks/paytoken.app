-- New plan prices (Dec 2026): Chai ₹2,000, Busy shop ₹3,800, Pro ₹4,599 a month. No yearly discount any more:
-- plans are monthly only. Shops already on a plan keep what they pay today until you change it. Safe to run again.
update public.plans set monthly_price = 2000, yearly_price = null where key = 'chai';
update public.plans set monthly_price = 3800, yearly_price = null where key = 'busy';
update public.plans set monthly_price = 4599, yearly_price = null where key = 'pro';
update public.plans set yearly_price = null where key = 'founding';
