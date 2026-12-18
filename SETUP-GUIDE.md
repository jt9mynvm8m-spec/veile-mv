# Veilé Mv website

A boutique website for Veilé Mv with a private admin dashboard.

* **`website/`** is the website itself: plain HTML, CSS and JavaScript with no build step. Upload this folder to any static host.
* **`supabase/`** holds the database: tables, security rules and image storage (`migrations/`), plus your starting products (`seed.sql`).

Customers browse the collection, filter it by category, colour and availability, search, open a page for each product, and order through WhatsApp or Instagram. You manage everything at **`yourdomain.com/admin/`**: products, photos, prices, colours, stock, categories, the homepage and contact details. Changes appear on the website as soon as you save. Shoppers who already have the website open see them within about 90 seconds.

---

## One-time setup (about 20 minutes)

### 1. Create the database (Supabase, free plan)

1. Go to **supabase.com**, create an account, then create a **New project**. A region close to the Maldives, such as *Singapore* or *Mumbai*, keeps the site fast. Save the database password somewhere safe.
2. Open **SQL Editor**, then **New query**. Paste the whole of `supabase/migrations/20261218000000_shop.sql` and press **Run**.
3. Start another new query. Paste `supabase/seed.sql` and press **Run**. This adds your four product lines, their 20 colours and your homepage text.

### 2. Create your admin login

1. Go to **Authentication → Sign In / Providers**. Under **Email**, turn **off** "Allow new users to sign up". Only accounts you create yourself can then exist.
2. Go to **Authentication → Users → Add user → Create new user**. Enter your email and a strong password, tick **Auto Confirm User**, then save.
3. In **SQL Editor**, run this line with your own email:

   ```sql
   insert into public.admins (user_id) select id from auth.users where email = 'you@example.com';
   ```

   To add a second admin later, repeat steps 2 and 3 with their email. To remove one:
   `delete from public.admins where user_id = (select id from auth.users where email = 'them@example.com');`

### 3. Connect the website to the database

1. In Supabase, open **Project Settings → API**, or press **Connect**. Copy the **Project URL** and the **anon / publishable** key.
2. Open `website/js/config.js` and paste both values in place of the placeholders.

   > Only ever use the **anon / publishable** key. It is designed to be public, and the database's security rules limit it to reading the catalogue. **Never** put the `service_role` / `secret` key in the website.

### 4. Put the website online

Any static host works. The simplest options:

* **Netlify:** go to app.netlify.com/drop and drag the **`website`** folder onto the page. Then use **Domain settings** to add your own domain.
* **Cloudflare Pages:** create a project with **Upload assets**, then upload the `website` folder.

Both hosts read the `website/_headers` file automatically and apply its security settings.

### 5. Tell Supabase your web address (needed for "Forgot password")

Go to **Authentication → URL Configuration**:

* Set **Site URL** to your website address, for example `https://veile.mv`.
* Under **Redirect URLs**, add `https://veile.mv/admin/`.

### 6. First things to do in the admin dashboard

Open `https://yourdomain/admin/` and sign in.

* **Settings:** add your **WhatsApp number** with country code, digits only, e.g. `9607771234`. Until you do, orders go through Instagram only.
* **Products:** add **prices**. Products without one show "Price on request".
* **Products:** add photos for Moja chiffon and Printed cotton. Until then they show an elegant "V" placeholder.
* **Homepage:** choose your *New arrivals* and *Best sellers*. Empty sections stay hidden.

---

## How ordering works

* Each product page has **Order now on WhatsApp**. It opens WhatsApp with the message already written: product, colour, quantity and price.
* **Order via Instagram:** Instagram can't pre-fill messages, so the website copies the message and opens your DM. The customer pastes it and sends.
* Customers can also add several pieces to a **bag** and send one combined order with their name and delivery area.
* **Out of stock** and **Coming soon** items, and individual colours with those statuses, can't be ordered. They show an "Ask when it's back" button instead.
* In **Settings → Order buttons** you choose WhatsApp, Instagram or both.

## Security

* Visitors can only **read** the catalogue. Every change (products, colours, categories, settings, photos) is checked **by the database itself** against the `admins` list, so the website code can't be used to get around it. Nobody can add themselves as an admin through the website.
* Sign-ups are off, so only accounts you create can log in. Passwords are handled by Supabase Auth.
* Photos live in Supabase Storage. Anyone can view a photo by its link, but only admins can upload, replace or delete photos.
* The database also rejects invalid values: negative prices, unsafe image links, and social links that don't start with `https://`.
* The admin pages are excluded from search engines. The `_headers` file adds a strict Content Security Policy and blocks other sites from embedding yours in a frame.

## Changing things later

| You want to… | Where |
|---|---|
| Add, edit or delete a hijab, its photos, colours, price or stock | Admin → Products |
| Mark something out of stock or back in stock | Admin → Products (availability menu on each row) |
| Add or rename categories | Admin → Categories |
| Change the banner photo, homepage text or announcement bar | Admin → Homepage |
| Change WhatsApp, Instagram, phone, email, currency or social links | Admin → Settings |
| Change your password | Admin → Settings → Your account, or "Forgot password?" on the login page |

## For developers

* Run it locally with the [Supabase CLI](https://supabase.com/docs/guides/local-development): `supabase start` (applies the migration and seed), then `python3 -m http.server 8080` inside `website/`. Point `js/config.js` at the local API URL and anon key that the CLI prints.
* `website/js/fallback.js` is a copy of the seed catalogue. The site shows it only until `config.js` is filled in, or if the database can't be reached on a first visit.
* `website/vendor/supabase.js` is supabase-js 2.120.1 (UMD build), served from your own host so the site doesn't depend on a third-party CDN.
