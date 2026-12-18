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
