-- Today's special for the WhatsApp tap menu: { ids: [item ids], note: text, at: "YYYY-MM-DD" (India date) }.
-- Saved when the owner sends or copies today's special; the WhatsApp menu shows it only on that day.
alter table public.shops add column if not exists wa_special jsonb;
notify pgrst, 'reload schema';
