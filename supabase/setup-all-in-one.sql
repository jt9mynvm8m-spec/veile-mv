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
