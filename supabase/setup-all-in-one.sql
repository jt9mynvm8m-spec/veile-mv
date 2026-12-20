-- Veilé Mv: complete database setup. Paste ALL of this into Supabase → SQL Editor → New query → Run.
-- Before running, change the email on the LAST line to the email of your admin user
-- (create that user first: Authentication → Users → Add user → Create new user, tick Auto Confirm).

-- Veilé Mv shop: catalogue, settings, admins, image storage and security rules.
-- Everyone (including visitors who are not logged in) can READ the catalogue and settings.
-- Only users listed in public.admins can WRITE anything. This is enforced by the database
-- itself (Row Level Security), so it holds no matter what code runs in the browser.

-- ---------- Admins ----------
create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
-- A logged-in user may only see whether they themselves are an admin. Nobody can add admins
-- through the website: that is done in the Supabase dashboard (see README).
create policy "see own admin row" on public.admins for select to authenticated
  using (user_id = (select auth.uid()));
revoke insert, update, delete, truncate on public.admins from anon, authenticated;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;
revoke execute on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- ---------- Helpers ----------
create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end; $$;

-- Image addresses: an uploaded photo (http/https URL) or one of the site's own photos (img/...).
create or replace function public.ok_image(u text) returns boolean
language sql immutable set search_path = '' as $$
  select u is null or (length(u) <= 500 and u ~ '^(https?://[^\s"''<>]+|img/[A-Za-z0-9._/-]+)$');
$$;

-- ---------- Settings (one row) ----------
create table public.settings (
  id int primary key default 1 check (id = 1),
  brand_name text not null default 'Veilé Mv' check (length(brand_name) between 1 and 60),
  tagline text not null default '' check (length(tagline) <= 120),
  brand_description text not null default '' check (length(brand_description) <= 600),
  hero_title text not null default '' check (length(hero_title) <= 80),
  hero_text text not null default '' check (length(hero_text) <= 400),
  hero_image_url text check (public.ok_image(hero_image_url)),
  intro_title text not null default '' check (length(intro_title) <= 80),
  intro_text text not null default '' check (length(intro_text) <= 1200),
  announcement text not null default '' check (length(announcement) <= 160),
  currency text not null default 'MVR' check (length(currency) between 1 and 8),
  instagram_username text not null default '' check (instagram_username ~ '^[A-Za-z0-9._]{0,30}$'),
  whatsapp_number text not null default '' check (whatsapp_number ~ '^[0-9]{0,15}$'),
  phone text not null default '' check (length(phone) <= 30),
  email text not null default '' check (length(email) <= 120),
  location text not null default '' check (length(location) <= 160),
  delivery_info text not null default '' check (length(delivery_info) <= 600),
  facebook_url text not null default '' check (facebook_url = '' or facebook_url ~ '^https://[^\s"''<>]{1,300}$'),
  tiktok_url text not null default '' check (tiktok_url = '' or tiktok_url ~ '^https://[^\s"''<>]{1,300}$'),
  order_channel text not null default 'both' check (order_channel in ('whatsapp','instagram','both')),
  bank_name text not null default '' check (length(bank_name) <= 80),
  bank_account_name text not null default '' check (length(bank_account_name) <= 80),
  bank_account_number text not null default '' check (bank_account_number ~ '^[0-9A-Za-z -]{0,40}$'),
  payment_note text not null default '' check (length(payment_note) <= 400),
  updated_at timestamptz not null default now()
);

-- ---------- Categories ----------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 60),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60),
  description text not null default '' check (length(description) <= 400),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- ---------- Products ----------
create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  name text not null check (length(name) between 1 and 80),
  category_id uuid references public.categories(id) on delete set null,
  description text not null default '' check (length(description) <= 2000),
  details text not null default '' check (length(details) <= 1000),
  price numeric(10,2) check (price is null or price >= 0),
  status text not null default 'in_stock' check (status in ('in_stock','out_of_stock','coming_soon')),
  stock_qty int check (stock_qty is null or stock_qty >= 0),
  featured boolean not null default false,
  new_arrival boolean not null default false,
  best_seller boolean not null default false,
  sort_order int not null default 0,
  images text[] not null default '{}' check (cardinality(images) <= 12),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.products (category_id);

create or replace function public.check_product_images() returns trigger
language plpgsql set search_path = '' as $$
declare u text;
begin
  foreach u in array new.images loop
    if not public.ok_image(u) then raise exception 'invalid image address'; end if;
  end loop;
  return new;
end; $$;
create trigger products_images before insert or update on public.products
  for each row execute function public.check_product_images();

-- ---------- Colours / variants ----------
create table public.product_colours (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  name text not null check (length(name) between 1 and 40),
  hex text not null default '#d4b392' check (hex ~ '^#[0-9a-fA-F]{6}$'),
  image_url text check (public.ok_image(image_url)),
  status text not null default 'in_stock' check (status in ('in_stock','out_of_stock','coming_soon')),
  stock_qty int check (stock_qty is null or stock_qty >= 0),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index on public.product_colours (product_id);

create trigger settings_touch before update on public.settings for each row execute function public.touch_updated_at();
create trigger products_touch before update on public.products for each row execute function public.touch_updated_at();

-- ---------- Row Level Security ----------
alter table public.settings enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_colours enable row level security;

do $$
declare t text;
begin
  foreach t in array array['settings','categories','products','product_colours'] loop
    execute format('create policy "anyone can read" on public.%I for select to anon, authenticated using (true)', t);
    execute format('create policy "admins can add" on public.%I for insert to authenticated with check ((select public.is_admin()))', t);
    execute format('create policy "admins can change" on public.%I for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t);
    execute format('create policy "admins can delete" on public.%I for delete to authenticated using ((select public.is_admin()))', t);
    execute format('revoke insert, update, delete, truncate on public.%I from anon', t);
  end loop;
end $$;
-- The single settings row can never be deleted.
drop policy "admins can delete" on public.settings;

-- ---------- Image storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 8388608, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- Admins can see the files (Storage needs this to replace or delete them). Visitors load photos by
-- their public URL and cannot list the bucket.
create policy "admins see images" on storage.objects for select to authenticated
  using (bucket_id = 'product-images' and (select public.is_admin()));
create policy "admins upload images" on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and (select public.is_admin()));
create policy "admins replace images" on storage.objects for update to authenticated
  using (bucket_id = 'product-images' and (select public.is_admin()));
create policy "admins delete images" on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and (select public.is_admin()));
-- Public bucket: photos are served to everyone by URL; listing the bucket is not allowed.

-- Starting content: Veilé Mv's real collection as it is on the current website.
-- Prices are left empty ("Price on request") until you add them in the admin panel.
-- Run once, after the migration. Safe to run again: it only adds what is missing.

insert into public.settings (id, brand_name, tagline, brand_description, hero_title, hero_text, hero_image_url,
  intro_title, intro_text, currency, instagram_username, order_channel)
values (1, 'Veilé Mv', 'Your everyday veil ♡',
  'Hijabs · Scarves · Shawls. Soft, elegant veils for every day, chosen with care in the Maldives.',
  'Veilé Mv',
  'Zera organza shimmer in eight soft shades and Zera printed modal cotton in twelve prints, plus Moja chiffon and printed cotton. Browse the collection, then order with one message.',
  'img/shimmer-all.jpg',
  'Your everyday veil',
  'Veilé is a small hijab label from the Maldives. We choose fabrics that feel light, drape beautifully and stay comfortable from morning to night: shimmering organza for special days, breathable modal and chiffon for every day. Pick your favourites here and send us one message to order.',
  'MVR', 'veile.mv', 'both')
on conflict (id) do nothing;

insert into public.categories (name, slug, description, sort_order) values
  ('Organza', 'organza', 'Light organza with a soft shimmer.', 1),
  ('Printed modal', 'printed-modal', 'Soft modal cotton in painterly prints.', 2),
  ('Chiffon', 'chiffon', 'Lightweight, breathable everyday chiffon.', 3),
  ('Cotton', 'cotton', 'Natural cotton that grips and stays put.', 4)
on conflict (slug) do nothing;

insert into public.products (slug, name, category_id, description, details, status, featured, sort_order, images)
select v.slug, v.name, c.id, v.description, v.details, 'in_stock', v.featured, v.sort_order, v.images
from (values
  ('zera-organza-shimmer', 'Zera organza shimmer', 'organza',
   'Light organza with a shimmering finish that catches the light. It drapes softly and suits everyday wear and special occasions alike.',
   'Steam rather than iron. Hand wash in cool water and don''t wring.', true, 1,
   array['img/shimmer-all.jpg']),
  ('zera-printed-modal-cotton', 'Zera printed modal cotton', 'printed-modal',
   'Soft modal cotton with painterly marble, tie-dye and watercolour prints. It breathes well, drapes beautifully and is easy to style every day. Twelve prints, each named for its main colour.',
   'Iron on the reverse at a low setting. Dry in the shade so prints stay rich.', true, 2,
   array['img/zera-group.jpg']),
  ('moja-chiffon', 'Moja chiffon', 'chiffon',
   'Lightweight, breathable chiffon with a gentle drape, easy to pin and style every day. Message us for the colours available right now.',
   'Hand wash gently in cool water. Steam rather than iron.', false, 3, array[]::text[]),
  ('printed-cotton', 'Printed cotton', 'cotton',
   'Natural cotton with a matte finish that grips well and stays put through the day. Message us for the designs available right now.',
   'Iron on the reverse at a medium setting.', false, 4, array[]::text[])
) as v(slug, name, cat, description, details, featured, sort_order, images)
join public.categories c on c.slug = v.cat
on conflict (slug) do nothing;

insert into public.product_colours (product_id, name, hex, image_url, sort_order)
select p.id, v.name, v.hex, v.img, v.ord
from (values
  ('zera-organza-shimmer','Ruby','#a3171f','img/shimmer-ruby.jpg',1),
  ('zera-organza-shimmer','Rose brown','#b0705f','img/shimmer-rose-brown.jpg',2),
  ('zera-organza-shimmer','Mauve','#8f4f55','img/shimmer-mauve.jpg',3),
  ('zera-organza-shimmer','Blush','#e8c9c6','img/shimmer-blush.jpg',4),
  ('zera-organza-shimmer','Champagne','#d8cdb9','img/shimmer-champagne.jpg',5),
  ('zera-organza-shimmer','Burnt orange','#d0773f','img/shimmer-burnt-orange.jpg',6),
  ('zera-organza-shimmer','Peach','#f2b679','img/shimmer-peach.jpg',7),
  ('zera-organza-shimmer','Berry','#8e3a55','img/shimmer-berry.jpg',8),
  ('zera-printed-modal-cotton','Maroon','#a3243a','img/zera-maroon.jpg',1),
  ('zera-printed-modal-cotton','Earth','#6b4a2f','img/zera-earth.jpg',2),
  ('zera-printed-modal-cotton','Lime','#7d8070','img/zera-lime.jpg',3),
  ('zera-printed-modal-cotton','Coffee','#9a5a24','img/zera-coffee.jpg',4),
  ('zera-printed-modal-cotton','Forest','#6f7a52','img/zera-forest.jpg',5),
  ('zera-printed-modal-cotton','Navy','#1d2747','img/zera-navy.jpg',6),
  ('zera-printed-modal-cotton','Umber','#6a4225','img/zera-umber.jpg',7),
  ('zera-printed-modal-cotton','Blue','#2f3c8a','img/zera-blue.jpg',8),
  ('zera-printed-modal-cotton','Brown','#3a2420','img/zera-brown.jpg',9),
  ('zera-printed-modal-cotton','Leaf','#2f5a3c','img/zera-leaf.jpg',10),
  ('zera-printed-modal-cotton','Wine','#6e1f33','img/zera-wine.jpg',11),
  ('zera-printed-modal-cotton','Silver','#8a93a6','img/zera-silver.jpg',12)
) as v(slug, name, hex, img, ord)
join public.products p on p.slug = v.slug
where not exists (select 1 from public.product_colours pc where pc.product_id = p.id and pc.name = v.name);

-- Make your account an admin (change the email):
insert into public.admins (user_id) select id from auth.users where email = 'YOUR-EMAIL@example.com' on conflict do nothing;

-- ===== Added 2026-12-20: bank transfer + online orders =====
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
