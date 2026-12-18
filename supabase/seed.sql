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
