-- Veilé Mv: bank transfer details + online orders. Paste all of this into Supabase > SQL Editor and press Run. Safe to run more than once.
-- Bank transfer details shown to customers on the order bag, "How to order" and product pages.
alter table public.settings
  add column if not exists bank_name text not null default '' check (length(bank_name) <= 80),
  add column if not exists bank_account_name text not null default '' check (length(bank_account_name) <= 80),
  add column if not exists bank_account_number text not null default '' check (bank_account_number ~ '^[0-9A-Za-z -]{0,40}$'),
  add column if not exists payment_note text not null default '' check (length(payment_note) <= 400);
-- Online orders paid by bank transfer.
-- Customers never read or write the orders tables directly. They go through three functions that
-- check everything on the server: place_order (prices and stock come from the database, not the
-- browser), order_for_customer and attach_slip (both need the order's secret token, which only the
-- customer who placed the order receives). Only admins can see or change orders.

create sequence if not exists public.order_no_seq start 1001;

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique default ('VM' || nextval('public.order_no_seq')),
  access_token uuid not null default gen_random_uuid(),
  status text not null default 'awaiting_payment'
    check (status in ('awaiting_payment','slip_received','paid','shipped','completed','cancelled')),
  customer_name text not null check (length(customer_name) between 1 and 80),
  phone text not null check (phone ~ '^[0-9+ -]{7,20}$'),
  address text not null check (length(address) between 1 and 300),
  note text not null default '' check (length(note) <= 500),
  subtotal numeric(10,2) not null default 0,
  has_unpriced boolean not null default false,
  currency text not null default 'MVR',
  slip_path text,
  slip_uploaded_at timestamptz,
  admin_note text not null default '' check (length(admin_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orders_created_idx on public.orders (created_at desc);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  colour_id uuid references public.product_colours(id) on delete set null,
  product_name text not null,
  colour_name text,
  unit_price numeric(10,2),
  qty int not null check (qty between 1 and 20),
  stock_from text check (stock_from in ('colour','product'))  -- which stock count this line took from
);
create index if not exists order_items_order_idx on public.order_items (order_id);

drop trigger if exists orders_touch on public.orders;
create trigger orders_touch before update on public.orders for each row execute function public.touch_updated_at();

alter table public.orders enable row level security;
alter table public.order_items enable row level security;
drop policy if exists "admins read orders" on public.orders;
drop policy if exists "admins update orders" on public.orders;
drop policy if exists "admins read order items" on public.order_items;
create policy "admins read orders" on public.orders for select to authenticated using ((select public.is_admin()));
create policy "admins update orders" on public.orders for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admins read order items" on public.order_items for select to authenticated using ((select public.is_admin()));
revoke all on public.orders, public.order_items from anon;
revoke insert, delete, truncate on public.orders, public.order_items from authenticated;
revoke update on public.order_items from authenticated;

-- Admins may only change an order's status and notes. Cancelling puts the pieces back in stock;
-- a cancelled order stays cancelled.
create or replace function public.orders_guard() returns trigger
language plpgsql set search_path = '' as $$
declare it record;
begin
  if current_user in ('authenticated', 'anon') then
    if (new.id, new.order_no, new.access_token, new.customer_name, new.phone, new.address, new.note, new.subtotal, new.has_unpriced, new.currency, new.created_at)
       is distinct from (old.id, old.order_no, old.access_token, old.customer_name, old.phone, old.address, old.note, old.subtotal, old.has_unpriced, old.currency, old.created_at) then
      raise exception 'only the status and notes of an order can be changed';
    end if;
  end if;
  if old.status = 'cancelled' and new.status <> 'cancelled' then
    raise exception 'a cancelled order can''t be reopened';
  end if;
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    for it in select * from public.order_items where order_id = new.id loop
      if it.stock_from = 'colour' then
        update public.product_colours set stock_qty = stock_qty + it.qty where id = it.colour_id and stock_qty is not null;
      elsif it.stock_from = 'product' then
        update public.products set stock_qty = stock_qty + it.qty where id = it.product_id and stock_qty is not null;
      end if;
    end loop;
  end if;
  return new;
end; $$;
drop trigger if exists orders_guard on public.orders;
create trigger orders_guard before update on public.orders for each row execute function public.orders_guard();

-- ---------- Place an order ----------
-- p_items: [{"product_id": "...", "colour_id": "..." or null, "qty": 1}, ...]
create or replace function public.place_order(p_items jsonb, p_name text, p_phone text, p_address text, p_note text default '')
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders; it jsonb; p public.products; c public.product_colours;
  q int; n int := 0; total numeric(10,2) := 0; unpriced boolean := false; src text;
  has_colours boolean; recent int;
begin
  p_name := btrim(coalesce(p_name, '')); p_phone := btrim(coalesce(p_phone, ''));
  p_address := btrim(coalesce(p_address, '')); p_note := btrim(coalesce(p_note, ''));
  if p_name = '' or length(p_name) > 80 then raise exception 'Please enter your name.'; end if;
  if p_phone !~ '^[0-9+ -]{7,20}$' then raise exception 'Please enter a valid phone number.'; end if;
  if p_address = '' or length(p_address) > 300 then raise exception 'Please enter your delivery address.'; end if;
  if length(p_note) > 500 then raise exception 'Your note is too long.'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Your bag is empty.'; end if;
  if jsonb_array_length(p_items) > 20 then raise exception 'Too many items in one order.'; end if;

  -- A simple brake on fake orders: at most 3 unpaid orders per phone number, and 30 orders a minute overall.
  select count(*) into recent from public.orders where phone = p_phone and status = 'awaiting_payment';
  if recent >= 3 then raise exception 'You already have unpaid orders. Please pay or message us first.'; end if;
  select count(*) into recent from public.orders where created_at > now() - interval '1 minute';
  if recent >= 30 then raise exception 'We''re very busy right now. Please try again in a minute.'; end if;

  insert into public.orders (customer_name, phone, address, note, currency)
  values (p_name, p_phone, p_address, p_note, coalesce((select currency from public.settings where id = 1), 'MVR'))
  returning * into o;

  for it in select * from jsonb_array_elements(p_items) loop
    q := coalesce((it->>'qty')::int, 0);
    if q < 1 or q > 20 then raise exception 'Quantities must be between 1 and 20.'; end if;
    select * into p from public.products where id = (it->>'product_id')::uuid for update;
    if not found then raise exception 'A product in your bag is no longer available.'; end if;
    if p.status <> 'in_stock' or p.stock_qty = 0 then raise exception '% is not available right now.', p.name; end if;
    has_colours := exists (select 1 from public.product_colours where product_id = p.id);
    c := null; src := null;
    if nullif(it->>'colour_id', '') is not null then
      select * into c from public.product_colours where id = (it->>'colour_id')::uuid and product_id = p.id for update;
      if not found then raise exception 'A colour in your bag is no longer available.'; end if;
      if c.status <> 'in_stock' or c.stock_qty = 0 then raise exception '% in % is sold out.', p.name, c.name; end if;
    elsif has_colours then
      raise exception 'Please choose a colour for %.', p.name;
    end if;
    if c.id is not null and c.stock_qty is not null then
      if c.stock_qty < q then raise exception 'Only % left of % in %.', c.stock_qty, p.name, c.name; end if;
      update public.product_colours set stock_qty = stock_qty - q where id = c.id; src := 'colour';
    elsif p.stock_qty is not null then
      if p.stock_qty < q then raise exception 'Only % left of %.', p.stock_qty, p.name; end if;
      update public.products set stock_qty = stock_qty - q where id = p.id; src := 'product';
      p.stock_qty := p.stock_qty - q;
    end if;
    insert into public.order_items (order_id, product_id, colour_id, product_name, colour_name, unit_price, qty, stock_from)
    values (o.id, p.id, c.id, p.name, c.name, p.price, q, src);
    if p.price is null then unpriced := true; else total := total + p.price * q; end if;
    n := n + 1;
  end loop;

  update public.orders set subtotal = total, has_unpriced = unpriced where id = o.id;
  return jsonb_build_object('id', o.id, 'token', o.access_token, 'order_no', o.order_no,
    'subtotal', total, 'has_unpriced', unpriced, 'currency', o.currency);
end; $$;

-- ---------- The customer's view of their own order ----------
create or replace function public.order_for_customer(p_id uuid, p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', o.id, 'order_no', o.order_no, 'status', o.status, 'subtotal', o.subtotal,
    'has_unpriced', o.has_unpriced, 'currency', o.currency, 'created_at', o.created_at,
    'customer_name', o.customer_name, 'slip_uploaded', o.slip_path is not null,
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', i.product_name, 'colour', i.colour_name, 'qty', i.qty, 'unit_price', i.unit_price) order by i.product_name)
                       from public.order_items i where i.order_id = o.id), '[]'::jsonb))
  from public.orders o where o.id = p_id and o.access_token = p_token;
$$;

-- ---------- Payment slips ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-slips', 'payment-slips', false, 6291456, array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf'])
on conflict (id) do nothing;

-- Slips are stored as <order id>/<order token>/<file>. Uploading needs the order's token.
create or replace function public.can_upload_slip(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.orders o
    where o.id::text = split_part(p_name, '/', 1) and o.access_token::text = split_part(p_name, '/', 2)
      and o.status in ('awaiting_payment', 'slip_received'));
$$;
revoke execute on function public.can_upload_slip(text) from public;
grant execute on function public.can_upload_slip(text) to anon, authenticated;

drop policy if exists "customers upload slips" on storage.objects;
drop policy if exists "admins see slips" on storage.objects;
create policy "customers upload slips" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'payment-slips' and public.can_upload_slip(name));
create policy "admins see slips" on storage.objects for select to authenticated
  using (bucket_id = 'payment-slips' and (select public.is_admin()));

create or replace function public.attach_slip(p_id uuid, p_token uuid, p_path text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_id and access_token = p_token for update;
  if not found then raise exception 'Order not found.'; end if;
  if o.status not in ('awaiting_payment', 'slip_received') then raise exception 'This order can''t take a slip any more.'; end if;
  if split_part(p_path, '/', 1) <> o.id::text or split_part(p_path, '/', 2) <> o.access_token::text
     or not exists (select 1 from storage.objects where bucket_id = 'payment-slips' and name = p_path) then
    raise exception 'Slip upload not found. Please try again.';
  end if;
  update public.orders set slip_path = p_path, slip_uploaded_at = now(), status = 'slip_received' where id = o.id;
  return jsonb_build_object('ok', true);
end; $$;

revoke execute on function public.place_order(jsonb, text, text, text, text) from public;
revoke execute on function public.order_for_customer(uuid, uuid) from public;
revoke execute on function public.attach_slip(uuid, uuid, text) from public;
revoke execute on function public.orders_guard() from public;
grant execute on function public.place_order(jsonb, text, text, text, text) to anon, authenticated;
grant execute on function public.order_for_customer(uuid, uuid) to anon, authenticated;
grant execute on function public.attach_slip(uuid, uuid, text) to anon, authenticated;
