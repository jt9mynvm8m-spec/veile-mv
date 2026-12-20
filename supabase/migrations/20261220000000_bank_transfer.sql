-- Bank transfer details shown to customers on the order bag, "How to order" and product pages.
alter table public.settings
  add column if not exists bank_name text not null default '' check (length(bank_name) <= 80),
  add column if not exists bank_account_name text not null default '' check (length(bank_account_name) <= 80),
  add column if not exists bank_account_number text not null default '' check (bank_account_number ~ '^[0-9A-Za-z -]{0,40}$'),
  add column if not exists payment_note text not null default '' check (length(payment_note) <= 400);
