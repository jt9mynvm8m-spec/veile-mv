// Veilé Mv storefront: home, shop, product pages, order bag and WhatsApp / Instagram ordering.
(() => {
  const V = window.Veile, { el, imgUrl, money, productStatus, colourStatus, STATUS } = V;
  const $ = id => document.getElementById(id);
  const app = $('app');
  const CACHE = 'veile-catalogue-v1', BAG = 'veile-bag-1';

  let D = null;            // { settings, categories, products, source }
  let lastJSON = '';
  let loadError = null;

  // ---------- Settings helpers ----------
  const S = () => D?.settings || {};
  const cur = () => S().currency || 'MVR';
  const igUser = () => (S().instagram_username || '').replace(/^@/, '');
  const igUrl = () => igUser() ? `https://www.instagram.com/${encodeURIComponent(igUser())}/` : '';
  const igDm = () => igUser() ? `https://ig.me/m/${encodeURIComponent(igUser())}` : '';
  const waNum = () => (S().whatsapp_number || '').replace(/\D/g, '');
  const waUrl = text => waNum() ? `https://wa.me/${waNum()}${text ? '?text=' + encodeURIComponent(text) : ''}` : '';
  const channels = () => {
    const ch = S().order_channel || 'both', out = [];
    if (ch !== 'instagram' && waNum()) out.push('whatsapp');
    if (ch !== 'whatsapp' && igUser()) out.push('instagram');
    if (!out.length) { if (waNum()) out.push('whatsapp'); else if (igUser()) out.push('instagram'); }
    return out;
  };
  const catById = id => D.categories.find(c => c.id === id);
  const visible = () => D.products;

  // ---------- Small UI pieces ----------
  const ICON = {
    wa: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4a.5.5 0 0 0 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.3c0-.1-.2-.2-.5-.3Z"/></svg>',
    ig: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.4" cy="6.6" r=".9" fill="currentColor"/></svg>',
    fb: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M14 8h3V4h-3a4 4 0 0 0-4 4v2H8v4h2v8h4v-8h3l1-4h-4V8.5c0-.3.2-.5.5-.5Z"/></svg>',
    tt: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.6 3c.3 2.2 1.6 3.6 3.9 3.8v3.1a7 7 0 0 1-3.9-1.2v6.2A5.9 5.9 0 1 1 10.7 9v3.2a2.8 2.8 0 1 0 2.8 2.8V3Z"/></svg>'
  };
  const svg = html => { const t = document.createElement('template'); t.innerHTML = html; return t.content.firstChild; };
  const toast = (msg, ms = 3200) => { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms); };
  const mono = (name, label) => el('div', { class: 'mono', 'aria-hidden': 'true' }, el('span', { text: (name || 'V').trim().charAt(0).toUpperCase() }), label ? el('small', { text: label }) : null);
  const firstImage = p => imgUrl(p.images[0]) || imgUrl((p.colours.find(c => c.image_url) || {}).image_url);
  const secondImage = p => {
    const all = [...p.images, ...p.colours.map(c => c.image_url)].map(imgUrl).filter(Boolean);
    return all.find(u => u !== firstImage(p)) || '';
  };
  const priceText = p => p.price !== null && p.price !== undefined ? money(p.price, cur()) : 'Price on request';
  const statusBadge = p => {
    const st = productStatus(p);
    if (st === 'out_of_stock') return el('span', { class: 'badge out', text: 'Out of stock' });
    if (st === 'coming_soon') return el('span', { class: 'badge soon', text: 'Coming soon' });
    return null;
  };

  const card = p => {
    const st = productStatus(p), a = firstImage(p), b = secondImage(p);
    const sw = p.colours.slice(0, 6).map(c => el('i', { style: { background: c.hex }, title: c.name }));
    return el('a', { class: 'card reveal' + (st !== 'in_stock' ? ' dim' : ''), href: `#/product/${encodeURIComponent(p.slug)}` },
      el('div', { class: 'pic' },
        statusBadge(p),
        p.new_arrival && st === 'in_stock' ? el('span', { class: 'badge new', text: 'New' }) : null,
        a ? el('img', { src: a, alt: p.name, loading: 'lazy', decoding: 'async' }) : mono(p.name, 'Photos soon'),
        b ? el('img', { class: 'alt', src: b, alt: '', loading: 'lazy', decoding: 'async' }) : null),
      el('div', { class: 'meta' },
        el('h3', { text: p.name }),
        el('span', { class: 'price', text: priceText(p) }),
        p.colours.length ? el('div', { class: 'sw' }, sw, p.colours.length > 6 ? el('small', { text: `+${p.colours.length - 6}` }) : null,
          el('small', { text: ` ${p.colours.length} ${p.colours.length === 1 ? 'colour' : 'colours'}` })) : null));
  };

  const sectionHead = (eyebrow, title, link) => el('div', { class: 'shead' },
    el('div', {}, el('span', { class: 'eyebrow', text: eyebrow }), el('h2', { text: title })),
    link ? el('a', { class: 'link', href: link.href, text: link.text }) : null);

  // ---------- Reveal on scroll ----------
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' }) : null;
  const observe = () => app.querySelectorAll('.reveal:not(.in)').forEach(n => io ? io.observe(n) : n.classList.add('in'));

  // ---------- Views ----------
  const viewHome = () => {
    const s = S(), ps = visible();
    const hero = el('section', { class: 'hero' }, el('div', { class: 'wrap' },
      el('div', {},
        el('span', { class: 'eyebrow', text: 'Hijabs · Scarves · Shawls' }),
        el('h1', { text: s.hero_title || s.brand_name || 'Veilé Mv' }),
        s.tagline ? el('p', { class: 'tag', text: s.tagline }) : null,
        s.hero_text ? el('p', { class: 'lead', text: s.hero_text }) : null,
        el('div', { class: 'cta' },
          el('a', { class: 'btn', href: '#/shop', text: 'Shop the collection' }),
          orderContactButton('ghost')),
        A2HS.button('soft')),
      el('figure', { class: 'heroPic' },
        imgUrl(s.hero_image_url) ? el('img', { src: imgUrl(s.hero_image_url), alt: `${s.brand_name || 'Veilé'} hijabs`, fetchpriority: 'high' }) : mono(s.brand_name),
        igUser() ? el('span', { class: 'heroNote', text: '@' + igUser() }) : null)));

    const intro = (s.intro_title || s.intro_text) ? el('section', { class: 'band intro' }, el('div', { class: 'wrap reveal' },
      el('span', { class: 'eyebrow', text: 'Welcome to ' + (s.brand_name || 'Veilé') }),
      el('h2', { text: s.intro_title || '' }),
      el('span', { class: 'orn' }),
      el('p', { class: 'lead', text: s.intro_text || '' }),
      el('div', { class: 'values' },
        el('div', {}, el('b', { text: 'Soft fabrics' }), el('span', { text: 'Organza, modal, chiffon and cotton' })),
        el('div', {}, el('b', { text: 'Everyday elegance' }), el('span', { text: 'Easy to style, comfortable all day' })),
        el('div', {}, el('b', { text: 'Simple ordering' }), el('span', { text: 'One message on WhatsApp or Instagram' }))))) : null;

    const block = (eyebrow, title, list, bg) => list.length ? el('section', { class: 'band', style: bg ? { background: 'var(--cream)' } : null }, el('div', { class: 'wrap' },
      sectionHead(eyebrow, title, { href: '#/shop', text: 'View all' }),
      el('div', { class: list.length > 4 ? 'rail' : 'grid' }, list.map(card)))) : null;

    const cats = D.categories.map(c => ({ c, items: ps.filter(p => p.category_id === c.id) })).filter(x => x.items.length);
    const catSec = cats.length ? el('section', { class: 'band', style: { paddingTop: 0 } }, el('div', { class: 'wrap' },
      sectionHead('Collections', 'Shop by fabric'),
      el('div', { class: 'cats' }, cats.map(({ c, items }) => {
        const im = items.map(firstImage).find(Boolean);
        return el('a', { class: 'cat reveal', href: `#/shop?category=${encodeURIComponent(c.slug)}` },
          im ? el('img', { src: im, alt: '', loading: 'lazy' }) : mono(c.name),
          el('div', { class: 'ct' }, el('span', { text: `${items.length} ${items.length === 1 ? 'style' : 'styles'}` }), el('h3', { text: c.name })));
      })))) : null;

    const pics = [...new Set(ps.flatMap(p => [...p.images, ...p.colours.map(c => c.image_url)]).map(imgUrl).filter(Boolean))].slice(0, 6);
    const igSec = igUser() ? el('section', { class: 'band igband center' }, el('div', { class: 'wrap reveal' },
      el('span', { class: 'eyebrow', text: 'Instagram' }),
      el('h2', { text: '@' + igUser() }),
      el('p', { class: 'lead', text: 'New arrivals, styling ideas and restocks are posted on Instagram first.' }),
      el('a', { class: 'btn ghost', href: igUrl(), target: '_blank', rel: 'noopener' }, svg(ICON.ig), 'Follow us'),
      pics.length ? el('div', { class: 'igstrip' }, pics.map(u => el('a', { href: igUrl(), target: '_blank', rel: 'noopener', 'aria-label': 'Open Instagram' }, el('img', { src: u, alt: '', loading: 'lazy' })))) : null)) : null;

    return [hero, intro,
      block('Just in', 'New arrivals', ps.filter(p => p.new_arrival)),
      block('Most loved', 'Best sellers', ps.filter(p => p.best_seller), true),
      block('Our edit', 'Featured', ps.filter(p => p.featured)),
      catSec, orderSteps(), igSec];
  };

  const orderSteps = () => el('section', { class: 'band', style: { background: 'var(--ivory)' } }, el('div', { class: 'wrap reveal' },
    sectionHead('Ordering', 'How to order'),
    el('div', { class: 'steps' },
      el('div', {}, el('h3', { text: 'Choose your hijabs' }), el('p', { text: 'Pick a style and colour, then tap “Order now”, or add several pieces to your bag.' })),
      el('div', {}, el('h3', { text: 'Send one message' }), el('p', { text: channels().includes('whatsapp') ? 'Your order opens in WhatsApp with the product, colour and price already written for you.' : 'Your order message is copied for you. Paste it into our Instagram DM.' })),
      el('div', {}, el('h3', { text: 'We confirm' }), el('p', { text: S().delivery_info || 'We reply to confirm availability, your total and delivery details.' })))));

  const orderContactButton = (cls) => {
    const ch = channels();
    if (ch[0] === 'whatsapp') return el('a', { class: 'btn ' + cls, href: waUrl(`Hi ${S().brand_name || 'Veilé'}! I'd like to ask about your hijabs.`), target: '_blank', rel: 'noopener' }, svg(ICON.wa), 'Message us');
    if (ch[0] === 'instagram') return el('a', { class: 'btn ' + cls, href: igDm(), target: '_blank', rel: 'noopener' }, svg(ICON.ig), 'DM on Instagram');
    return null;
  };

  // ----- Shop -----
  const shopState = () => {
    const q = new URLSearchParams((location.hash.split('?')[1] || ''));
    return { category: q.get('category') || '', q: q.get('q') || '', colour: q.get('colour') || '', avail: q.get('avail') || '', sort: q.get('sort') || '' };
  };
  const setShopState = st => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(st)) if (v) q.set(k, v);
    const h = '#/shop' + (q.toString() ? '?' + q : '');
    history.replaceState(null, '', h);
  };
  const filterProducts = st => {
    const cat = D.categories.find(c => c.slug === st.category);
    const q = st.q.trim().toLowerCase();
    let list = visible().filter(p =>
      (!st.category || (cat && p.category_id === cat.id)) &&
      (!q || p.name.toLowerCase().includes(q) || p.colours.some(c => c.name.toLowerCase().includes(q)) || (catById(p.category_id)?.name || '').toLowerCase().includes(q)) &&
      (!st.colour || p.colours.some(c => c.name.toLowerCase() === st.colour.toLowerCase())) &&
      (!st.avail || productStatus(p) === st.avail));
    const byPrice = (a, b, dir) => ((a.price ?? Infinity) - (b.price ?? Infinity)) * dir;
    if (st.sort === 'price-asc') list = list.slice().sort((a, b) => byPrice(a, b, 1));
    if (st.sort === 'price-desc') list = list.slice().sort((a, b) => ((b.price ?? -1) - (a.price ?? -1)));
    if (st.sort === 'newest') list = list.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    return list;
  };
  const viewShop = () => {
    const st = shopState();
    const cat = D.categories.find(c => c.slug === st.category);
    const colours = [...new Map(visible().flatMap(p => p.colours).map(c => [c.name.toLowerCase(), c])).values()].sort((a, b) => a.name.localeCompare(b.name));
    const grid = el('div', { class: 'grid', id: 'shopGrid' });
    const count = el('span', { id: 'shopCount' });
    const draw = () => {
      const s2 = shopState(), list = filterProducts(s2);
      grid.replaceChildren(...list.map(card));
      count.textContent = `${list.length} ${list.length === 1 ? 'style' : 'styles'}`;
      if (!list.length) grid.replaceChildren(el('div', { class: 'empty', style: { gridColumn: '1/-1' } },
        el('h3', { text: 'Nothing matches yet' }), el('p', { text: 'Try another colour or clear the filters.' }),
        el('button', { class: 'btn ghost', type: 'button', onclick: () => { setShopState({}); render(); } }, 'Clear filters')));
      chips.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.slug === s2.category)));
      observe();
    };
    const update = patch => { setShopState({ ...shopState(), ...patch }); draw(); };
    const search = el('input', { type: 'search', id: 'shopSearch', placeholder: 'Search by name or colour', 'aria-label': 'Search products', value: st.q, oninput: e => update({ q: e.target.value }) });
    const sel = (id, label, opts, val, key) => el('select', { class: 'sel', id, 'aria-label': label, onchange: e => update({ [key]: e.target.value }) },
      opts.map(([v, t]) => el('option', { value: v, selected: v === val ? true : null, text: t })));
    const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Category' },
      [{ slug: '', name: 'All' }, ...D.categories.filter(c => visible().some(p => p.category_id === c.id))].map(c =>
        el('button', { type: 'button', 'data-slug': c.slug, 'aria-pressed': String(c.slug === st.category), onclick: () => update({ category: c.slug }), text: c.name })));
    const out = [
      el('section', { class: 'shopHead' }, el('div', { class: 'wrap' },
        el('span', { class: 'eyebrow', text: 'The collection' }),
        el('h1', { text: cat ? cat.name : 'Shop all hijabs' }),
        el('p', { class: 'lead', text: cat?.description || 'Every style we have, with live availability. Choose a colour and order in one message.' }))),
      el('div', { class: 'toolbar' }, el('div', { class: 'wrap' },
        el('label', { class: 'search' }, svg('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>'), search),
        sel('fColour', 'Colour', [['', 'All colours'], ...colours.map(c => [c.name, c.name])], colours.find(c => c.name.toLowerCase() === st.colour.toLowerCase())?.name || '', 'colour'),
        sel('fAvail', 'Availability', [['', 'Any availability'], ['in_stock', 'In stock'], ['coming_soon', 'Coming soon'], ['out_of_stock', 'Out of stock']], st.avail, 'avail'),
        sel('fSort', 'Sort', [['', 'Featured'], ['newest', 'Newest'], ['price-asc', 'Price: low to high'], ['price-desc', 'Price: high to low']], st.sort, 'sort'))),
      el('section', { class: 'wrap' }, chips, el('div', { class: 'resultBar' }, count), grid, el('div', { style: { height: '80px' } }))
    ];
    queueMicrotask(draw);
    return out;
  };

  // ----- Product page -----
  let pdpSel = { slug: '', colour: null, qty: 1, img: 0 };
  const viewProduct = slug => {
    const p = visible().find(x => x.slug === slug);
    if (!p) return [el('section', { class: 'band wrap empty' }, el('h1', { text: 'This hijab isn’t available' }), el('p', { text: 'It may have been removed from the collection.' }), el('a', { class: 'btn', href: '#/shop', text: 'Back to the shop' }))];
    if (pdpSel.slug !== slug) {
      const firstOk = p.colours.find(c => colourStatus(p, c) === 'in_stock') || p.colours[0];
      pdpSel = { slug, colour: firstOk ? firstOk.name : null, qty: 1, img: 0 };
    }
    if (pdpSel.colour && !p.colours.some(c => c.name === pdpSel.colour)) pdpSel.colour = p.colours[0]?.name || null;
    const cat = catById(p.category_id);
    const st = productStatus(p);
    const selC = p.colours.find(c => c.name === pdpSel.colour) || null;
    const cst = selC ? colourStatus(p, selC) : st;
    const canOrder = cst === 'in_stock';

    // gallery: product photos, then colour photos
    const gal = [...p.images.map(u => ({ u: imgUrl(u), c: null })), ...p.colours.filter(c => c.image_url).map(c => ({ u: imgUrl(c.image_url), c: c.name }))].filter(g => g.u);
    if (selC && selC.image_url) { const i = gal.findIndex(g => g.c === selC.name); if (i >= 0 && pdpSel.colourChanged) { pdpSel.img = i; } }
    pdpSel.colourChanged = false;
    if (pdpSel.img >= gal.length) pdpSel.img = 0;
    const main = el('div', { class: 'gMain' }, statusBadge(p),
      gal.length ? el('img', { src: gal[pdpSel.img].u, alt: `${p.name}${gal[pdpSel.img].c ? ' in ' + gal[pdpSel.img].c : ''}`, fetchpriority: 'high' }) : mono(p.name, 'Photos coming soon'));
    const thumbs = gal.length > 1 ? el('div', { class: 'thumbs', role: 'group', 'aria-label': 'Photos' }, gal.map((g, i) =>
      el('button', { type: 'button', 'aria-label': g.c ? `Photo: ${g.c}` : `Photo ${i + 1}`, 'aria-current': String(i === pdpSel.img), onclick: () => { pdpSel.img = i; if (g.c) pdpSel.colour = g.c; render(); } },
        el('img', { src: g.u, alt: '', loading: 'lazy' })))) : null;

    const msgItem = { p, colour: selC?.name || null, qty: pdpSel.qty };
    const qtyMax = Math.max(1, Math.min(20, (selC?.stock_qty ?? p.stock_qty ?? 20) || 20));
    const lowQty = selC?.stock_qty ?? p.stock_qty;

    const statusLine = el('div', { class: 'pstat ' + (cst === 'out_of_stock' ? 'out' : cst === 'coming_soon' ? 'soon' : '') }, el('i'),
      STATUS[cst] + (cst === 'in_stock' && lowQty && lowQty <= 5 ? ` · only ${lowQty} left` : ''));

    const buyRow = el('div', { class: 'buy' });
    if (canOrder) {
      const ch = channels();
      const row = el('div', { class: 'row' });
      if (ch.includes('whatsapp')) row.append(el('button', { class: 'btn wa', type: 'button', onclick: () => sendOrder('whatsapp', [msgItem]) }, svg(ICON.wa), 'Order now on WhatsApp'));
      if (ch.includes('instagram')) row.append(el('button', { class: 'btn' + (ch.includes('whatsapp') ? ' ghost' : ''), type: 'button', onclick: () => sendOrder('instagram', [msgItem]) }, svg(ICON.ig), ch.includes('whatsapp') ? 'Order via Instagram' : 'Order now via Instagram'));
      if (!ch.length) row.append(el('p', { class: 'hint', text: 'Ordering opens soon.' }));
      buyRow.append(row, el('button', { class: 'btn ghost block', type: 'button', onclick: e => { addToBag(p, selC?.name || null, pdpSel.qty); e.currentTarget.textContent = 'Added to bag ✓'; } }, 'Add to bag'));
    } else {
      buyRow.append(el('button', { class: 'btn block', type: 'button', disabled: true, text: cst === 'coming_soon' ? 'Coming soon' : 'Out of stock' }));
      const ch = channels()[0];
      if (ch) buyRow.append(el('button', { class: 'btn ghost block', type: 'button', onclick: () => sendEnquiry(ch, p, selC?.name) }, cst === 'coming_soon' ? 'Ask when it arrives' : 'Ask when it’s back'));
    }

    const colourOpt = p.colours.length ? el('div', { class: 'opt' },
      el('div', { class: 'lbl' }, el('span', { text: 'Colour' }), el('b', { text: (selC?.name || '') + (selC && cst !== 'in_stock' ? ` · ${STATUS[cst].toLowerCase()}` : '') })),
      el('div', { class: 'swatches', role: 'group', 'aria-label': 'Choose a colour' }, p.colours.map(c => {
        const cs = colourStatus(p, c);
        return el('button', { type: 'button', class: cs !== 'in_stock' ? 'na' : null, style: { background: c.hex }, title: c.name + (cs !== 'in_stock' ? ` (${STATUS[cs].toLowerCase()})` : ''),
          'aria-label': c.name + (cs !== 'in_stock' ? `, ${STATUS[cs].toLowerCase()}` : ''), 'aria-pressed': String(c.name === pdpSel.colour),
          onclick: () => { pdpSel.colour = c.name; pdpSel.colourChanged = true; pdpSel.qty = 1; render(); } });
      }))) : (st === 'in_stock' ? el('p', { class: 'hint', text: 'Colours and designs change often: we’ll send you the ones available when you order.' }) : null);

    const qty = canOrder ? el('div', { class: 'opt' }, el('div', { class: 'lbl' }, el('span', { text: 'Quantity' })),
      el('div', { class: 'qty' },
        el('button', { type: 'button', 'aria-label': 'Fewer', onclick: () => { pdpSel.qty = Math.max(1, pdpSel.qty - 1); render(); } }, '−'),
        el('output', { text: String(pdpSel.qty), 'aria-live': 'polite' }),
        el('button', { type: 'button', 'aria-label': 'More', onclick: () => { pdpSel.qty = Math.min(qtyMax, pdpSel.qty + 1); render(); } }, '+'))) : null;

    const related = visible().filter(x => x.id !== p.id && (x.category_id === p.category_id || x.featured)).slice(0, 4);
    document.title = `${p.name} · ${S().brand_name || 'Veilé Mv'}`;

    return [
      el('div', { class: 'wrap crumbs' }, el('a', { href: '#/', text: 'Home' }), ' / ', el('a', { href: '#/shop', text: 'Shop' }),
        cat ? [' / ', el('a', { href: `#/shop?category=${encodeURIComponent(cat.slug)}`, text: cat.name })] : null),
      el('section', { class: 'wrap pdp' },
        el('div', { class: 'gallery' }, thumbs, main),
        el('div', { class: 'pinfo' },
          cat ? el('span', { class: 'eyebrow', text: cat.name }) : null,
          el('h1', { text: p.name }),
          el('div', { class: 'pprice' }, priceText(p), p.price === null || p.price === undefined ? el('small', { text: 'Message us and we’ll tell you the price.' }) : null),
          statusLine,
          el('p', { class: 'pdesc', text: p.description }),
          colourOpt, qty, buyRow,
          el('p', { class: 'hint', text: channels().includes('whatsapp') ? 'WhatsApp opens with your order already written: just press send.' : 'We copy your order message for you: paste it into our Instagram chat and send.' }),
          el('div', { class: 'accs' },
            p.details ? el('details', { class: 'acc' }, el('summary', { text: 'Fabric & care' }), el('p', { text: p.details })) : null,
            el('details', { class: 'acc' }, el('summary', { text: 'Delivery' }), el('p', { text: S().delivery_info || 'We confirm delivery options and charges when you order.' })),
            el('details', { class: 'acc' }, el('summary', { text: 'How ordering works' }), el('p', { text: 'Your message includes the product, colour, quantity and price. We reply to confirm availability and your total, then arrange payment and delivery with you directly.' }))))),
      related.length ? el('section', { class: 'band', style: { background: 'var(--cream)' } }, el('div', { class: 'wrap' }, sectionHead('You may also like', 'More to love'), el('div', { class: 'grid' }, related.map(card)))) : null
    ];
  };

  const viewAbout = () => {
    const s = S();
    return [
      el('section', { class: 'shopHead' }, el('div', { class: 'wrap' }, el('span', { class: 'eyebrow', text: 'Our story' }), el('h1', { text: s.brand_name || 'Veilé Mv' }), s.tagline ? el('p', { class: 'lead', text: s.tagline }) : null)),
      el('section', { class: 'band intro' }, el('div', { class: 'wrap' },
        el('h2', { text: s.intro_title || 'Your everyday veil' }), el('span', { class: 'orn' }),
        el('p', { class: 'lead', text: s.intro_text || s.brand_description || '' }),
        s.brand_description && s.intro_text ? el('p', { text: s.brand_description }) : null,
        el('div', { class: 'cta', style: { display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap', marginTop: '28px' } }, el('a', { class: 'btn', href: '#/shop', text: 'Shop the collection' }), orderContactButton('ghost')))),
      el('section', { class: 'band', style: { background: 'var(--cream)' } }, el('div', { class: 'wrap' }, sectionHead('Care', 'Caring for your hijab'),
        el('div', { class: 'care' },
          el('div', {}, el('h3', { text: 'Wash gently' }), el('p', { text: 'Hand wash in cool water with mild soap. Don’t wring organza or chiffon.' })),
          el('div', {}, el('h3', { text: 'Dry in the shade' }), el('p', { text: 'Hang to dry away from direct sun so prints and colours stay rich.' })),
          el('div', {}, el('h3', { text: 'Steam, don’t press' }), el('p', { text: 'Organza and chiffon are delicate: use a steamer or a steamy bathroom instead of a hot iron.' })),
          el('div', {}, el('h3', { text: 'Iron prints low' }), el('p', { text: 'Modal prints need a low setting; cotton can take medium heat. Iron on the reverse.' }))))),
    ];
  };
  const viewOrder = () => [
    el('section', { class: 'shopHead' }, el('div', { class: 'wrap' }, el('span', { class: 'eyebrow', text: 'Simple & personal' }), el('h1', { text: 'How to order' }),
      el('p', { class: 'lead', text: 'No checkout, no account. Choose your hijabs and send us one message: we reply personally to confirm.' }))),
    orderSteps(),
    el('section', { class: 'band', style: { background: 'var(--cream)' } }, el('div', { class: 'wrap center' },
      el('h2', { text: 'Talk to us' }), el('p', { class: 'lead', text: 'Questions about colours, sizes or delivery? We’re happy to help.' }),
      el('div', { style: { display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap', marginTop: '20px' } },
        waNum() ? el('a', { class: 'btn wa', href: waUrl(), target: '_blank', rel: 'noopener' }, svg(ICON.wa), 'WhatsApp') : null,
        igUser() ? el('a', { class: 'btn ghost', href: igDm(), target: '_blank', rel: 'noopener' }, svg(ICON.ig), 'Instagram DM') : null),
      contactList(true)))
  ];
  const contactList = (center) => {
    const s = S(), ul = el('ul', { style: center ? { listStyle: 'none', padding: 0, marginTop: '24px', color: 'var(--soft)' } : null });
    if (igUser()) ul.append(el('li', {}, el('a', { href: igUrl(), target: '_blank', rel: 'noopener', text: 'Instagram @' + igUser() })));
    if (waNum()) ul.append(el('li', {}, el('a', { href: waUrl(), target: '_blank', rel: 'noopener', text: 'WhatsApp +' + waNum() })));
    if (s.phone) ul.append(el('li', {}, el('a', { href: 'tel:' + s.phone.replace(/[^\d+]/g, ''), text: s.phone })));
    if (s.email && /^[^\s@<>]+@[^\s@<>]+$/.test(s.email)) ul.append(el('li', {}, el('a', { href: 'mailto:' + s.email, text: s.email })));
    if (s.location) ul.append(el('li', { text: s.location }));
    return ul;
  };

  // ---------- Ordering ----------
  const lineFor = it => {
    const price = it.p.price !== null && it.p.price !== undefined ? ' — ' + money(it.p.price * it.qty, cur()) : ' — price to confirm';
    return `• ${it.p.name}${it.colour ? ', ' + it.colour : ''} × ${it.qty}${price}`;
  };
  const orderMessage = (items, name, area) => {
    const total = items.every(i => i.p.price !== null && i.p.price !== undefined) ? money(items.reduce((t, i) => t + i.p.price * i.qty, 0), cur()) : 'to confirm';
    return [`Hi ${S().brand_name || 'Veilé Mv'}! I'd like to order:`, ...items.map(lineFor), `Total: ${total}`,
      name ? `\nName: ${name}` : '', area ? `Delivery area: ${area}` : '',
      '\nCould you confirm availability? Thank you!'].filter(x => x !== '').join('\n');
  };
  const sendOrder = (via, items, name, area) => {
    const text = orderMessage(items, name, area);
    deliver(via, text);
  };
  const sendEnquiry = (via, p, colour) => deliver(via, `Hi ${S().brand_name || 'Veilé Mv'}! Could you let me know when ${p.name}${colour ? ' in ' + colour : ''} is available? Thank you!`);
  const deliver = (via, text) => {
    if (via === 'whatsapp') { window.open(waUrl(text), '_blank', 'noopener'); return; }
    // Instagram DMs can't be pre-filled, so copy the message first, then open the chat.
    const w = window.open(igDm(), '_blank', 'noopener');
    copyText(text).then(ok => {
      if (ok) toast('Order message copied. Paste it into the Instagram chat and send.', 5200);
      else showMessage(text);
    });
    if (!w) location.href = igDm();
  };
  const copyText = async text => {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
    try { const t = el('textarea', { style: { position: 'fixed', opacity: '0' } }); t.value = text; document.body.append(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok; } catch (e) { return false; }
  };
  const showMessage = text => {
    const ta = el('textarea', { readonly: true, style: { width: '100%', minHeight: '180px', borderRadius: '12px', border: '1px solid var(--line)', padding: '12px' } }); ta.value = text;
    const box = el('div', { class: 'notice', role: 'dialog', style: { position: 'fixed', left: '16px', right: '16px', bottom: '16px', zIndex: 95, background: 'var(--ivory)', boxShadow: 'var(--shadow)' } },
      el('p', { text: 'Copy this message and paste it into our Instagram chat:' }), ta,
      el('div', { style: { display: 'flex', gap: '8px', marginTop: '10px', flexWrap: 'wrap' } },
        el('a', { class: 'btn', href: igDm(), target: '_blank', rel: 'noopener', text: 'Open Instagram' }),
        el('button', { class: 'btn ghost', type: 'button', onclick: () => box.remove(), text: 'Close' })));
    document.body.append(box); ta.focus(); ta.select();
  };

  // ---------- Bag ----------
  let bag = [];
  try { const b = JSON.parse(localStorage.getItem(BAG) || '[]'); if (Array.isArray(b)) bag = b.filter(i => i && typeof i.pid === 'string' && i.qty > 0).slice(0, 40); } catch (e) {}
  const saveBag = () => { try { localStorage.setItem(BAG, JSON.stringify(bag)); } catch (e) {} drawBag(); };
  const addToBag = (p, colour, qty) => {
    const ex = bag.find(i => i.pid === p.id && i.colour === colour);
    ex ? ex.qty = Math.min(20, ex.qty + qty) : bag.push({ pid: p.id, colour, qty });
    saveBag(); toast(`${p.name}${colour ? ' · ' + colour : ''} added to your bag`);
  };
  const bagLines = () => bag.map(i => {
    const p = D?.products.find(x => x.id === i.pid);
    if (!p) return { i, p: null, ok: false, why: 'No longer available' };
    const c = i.colour ? p.colours.find(x => x.name === i.colour) : null;
    if (i.colour && !c) return { i, p, ok: false, why: 'Colour no longer available' };
    const st = c ? colourStatus(p, c) : productStatus(p);
    return { i, p, c, ok: st === 'in_stock', why: st === 'in_stock' ? '' : STATUS[st] };
  });
  const drawBag = () => {
    const n = bag.reduce((t, i) => t + i.qty, 0);
    $('bagCount').hidden = !n; $('bagCount').textContent = n;
    if (!D) return;
    const lines = bagLines(), items = $('bagItems');
    items.replaceChildren();
    if (!lines.length) items.append(el('div', { class: 'none' }, el('p', { text: 'Your bag is empty.' }), el('a', { class: 'btn ghost', href: '#/shop', onclick: closeBag, text: 'Browse the collection' })));
    lines.forEach((l, idx) => {
      const im = l.p ? (imgUrl(l.c?.image_url) || firstImage(l.p)) : '';
      items.append(el('div', { class: 'item' },
        el('div', { class: 'th' }, im ? el('img', { src: im, alt: '' }) : mono(l.p?.name)),
        el('div', {}, el('b', { text: l.p?.name || 'Removed item' }),
          el('small', { text: [l.i.colour, l.p ? priceText(l.p) : ''].filter(Boolean).join(' · ') }),
          l.ok ? null : el('small', { class: 'warn', text: l.why + ' – not included in your order' }),
          l.ok ? el('div', { class: 'q' },
            el('button', { type: 'button', 'aria-label': 'Fewer', onclick: () => { l.i.qty = Math.max(1, l.i.qty - 1); saveBag(); } }, '−'),
            el('span', { text: String(l.i.qty) }),
            el('button', { type: 'button', 'aria-label': 'More', onclick: () => { l.i.qty = Math.min(20, l.i.qty + 1); saveBag(); } }, '+')) : null),
        el('button', { class: 'rm', type: 'button', onclick: () => { bag.splice(idx, 1); saveBag(); } }, 'Remove')));
    });
    const ok = lines.filter(l => l.ok).map(l => ({ p: l.p, colour: l.i.colour, qty: l.i.qty }));
    $('bagFoot').hidden = !lines.length;
    $('bagTotal').textContent = !ok.length ? '—' : ok.every(i => i.p.price !== null && i.p.price !== undefined) ? money(ok.reduce((t, i) => t + i.p.price * i.qty, 0), cur()) : 'To confirm';
    const send = $('bagSend'); send.replaceChildren();
    const ch = channels();
    const go = via => () => sendOrder(via, ok, $('oName').value.trim(), $('oArea').value.trim());
    if (ch.includes('whatsapp')) send.append(el('button', { class: 'btn wa block', type: 'button', disabled: !ok.length, onclick: go('whatsapp') }, svg(ICON.wa), 'Send order on WhatsApp'));
    if (ch.includes('instagram')) send.append(el('button', { class: 'btn block' + (ch.includes('whatsapp') ? ' ghost' : ''), type: 'button', disabled: !ok.length, style: { marginTop: '8px' }, onclick: go('instagram') }, svg(ICON.ig), 'Send order via Instagram'));
  };
  let lastFocus = null;
  const openBag = () => { lastFocus = document.activeElement; drawBag(); $('bag').classList.add('open'); $('scrim').classList.add('open'); document.body.classList.add('lock'); $('bagClose').focus(); };
  const closeBag = () => { $('bag').classList.remove('open'); $('scrim').classList.remove('open'); document.body.classList.remove('lock'); lastFocus?.focus?.(); };
  $('bagBtn').addEventListener('click', openBag); $('bagClose').addEventListener('click', closeBag); $('scrim').addEventListener('click', closeBag);
  const openMenu = () => { $('drawerNav').classList.add('open'); $('menuBtn').setAttribute('aria-expanded', 'true'); document.body.classList.add('lock'); $('menuClose').focus(); };
  const closeMenu = () => { $('drawerNav').classList.remove('open'); $('menuBtn').setAttribute('aria-expanded', 'false'); document.body.classList.remove('lock'); };
  $('menuBtn').addEventListener('click', openMenu); $('menuClose').addEventListener('click', closeMenu);
  $('drawerNav').addEventListener('click', e => { if (e.target.closest('a')) closeMenu(); });
  addEventListener('keydown', e => { if (e.key === 'Escape') { closeBag(); closeMenu(); } });
  addEventListener('scroll', () => $('hdr').classList.toggle('scrolled', scrollY > 8), { passive: true });

  // ---------- Shared chrome (header, footer) ----------
  const chrome = () => {
    const s = S();
    document.querySelectorAll('[data-s]').forEach(n => {
      const k = n.dataset.s;
      if (k === 'ig_handle') n.textContent = igUser() ? '@' + igUser() : '';
      else if (k === 'brand_name' && n.closest('.brand')) n.textContent = (s.brand_name || 'Veilé').replace(/\s+Mv$/i, '');
      else n.textContent = s[k] || '';
    });
    const a = $('announce'); a.textContent = s.announcement || ''; a.hidden = !s.announcement;
    document.querySelectorAll('[data-ig]').forEach(n => { n.hidden = !igUser(); if (igUser()) n.href = igUrl(); });
    document.querySelectorAll('[data-wa]').forEach(n => { n.hidden = !waNum(); if (waNum()) n.href = waUrl(); });
    const cats = D.categories.filter(c => D.products.some(p => p.category_id === c.id));
    $('footCats').replaceChildren(el('li', {}, el('a', { href: '#/shop', text: 'Shop all' })), ...cats.map(c => el('li', {}, el('a', { href: `#/shop?category=${encodeURIComponent(c.slug)}`, text: c.name }))),
      el('li', {}, el('a', { href: '#/order', text: 'How to order' })), el('li', {}, el('a', { href: '#/about', text: 'About & care' })));
    $('drawerCats').replaceChildren(...cats.map(c => el('a', { class: 'big', style: { fontSize: '28px', paddingLeft: '18px' }, href: `#/shop?category=${encodeURIComponent(c.slug)}`, text: c.name })));
    $('footContact').replaceChildren(...contactList().children);
    const soc = $('social'); soc.replaceChildren();
    if (igUser()) soc.append(el('a', { href: igUrl(), target: '_blank', rel: 'noopener', 'aria-label': 'Instagram' }, svg(ICON.ig)));
    if (waNum()) soc.append(el('a', { href: waUrl(), target: '_blank', rel: 'noopener', 'aria-label': 'WhatsApp' }, svg(ICON.wa)));
    if (V.safeLink(s.facebook_url)) soc.append(el('a', { href: s.facebook_url, target: '_blank', rel: 'noopener', 'aria-label': 'Facebook' }, svg(ICON.fb)));
    if (V.safeLink(s.tiktok_url)) soc.append(el('a', { href: s.tiktok_url, target: '_blank', rel: 'noopener', 'aria-label': 'TikTok' }, svg(ICON.tt)));
    $('yr').textContent = new Date().getFullYear();
  };

  // ---------- Router ----------
  const route = () => {
    const h = location.hash.replace(/^#\/?/, '');
    const [path] = h.split('?');
    const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
    if (parts[0] === 'shop') return { name: 'shop' };
    if (parts[0] === 'product' && parts[1]) return { name: 'product', slug: parts[1] };
    if (parts[0] === 'about') return { name: 'about' };
    if (parts[0] === 'order') return { name: 'order' };
    return { name: 'home' };
  };
  let lastRoute = '';
  const render = () => {
    if (!D) return;
    const r = route(), key = r.name + (r.slug || '');
    const focused = document.activeElement?.id, selStart = document.activeElement?.selectionStart;
    document.title = `${S().brand_name || 'Veilé Mv'} · Hijabs, Scarves & Shawls`;
    const nodes = r.name === 'shop' ? viewShop() : r.name === 'product' ? viewProduct(r.slug) : r.name === 'about' ? viewAbout() : r.name === 'order' ? viewOrder() : viewHome();
    const view = el('div', { class: key === lastRoute ? '' : 'view' }, nodes);
    if (loadError && D.source !== 'live') view.prepend(el('div', { class: 'notice wrap', text: 'We couldn’t refresh the latest stock just now. Availability is confirmed when you message us.' }));
    app.replaceChildren(view);
    document.querySelectorAll('[data-nav]').forEach(a => { if (a.dataset.nav === r.name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (key !== lastRoute) { scrollTo({ top: 0, behavior: 'instant' }); }
    else if (focused && $(focused)) { const f = $(focused); f.focus(); try { if (selStart != null) f.setSelectionRange(selStart, selStart); } catch (e) {} }
    lastRoute = key;
    observe(); drawBag();
  };
  addEventListener('hashchange', () => { if (route().name !== 'product') pdpSel.slug = ''; render(); });

  // ---------- Installable app (iPhone + Android) ----------
  if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register(new URL('sw.js', V.ROOT).href).catch(() => {}));
  const SHARE_I = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5"/><path d="M8 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2"/></svg>';
  const PLUS_I = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';
  const DOTS_I = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>';
  const PHONE_I = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M12 8.5v6M9 11.5h6"/></svg>';
  const A2HS = (() => {
    const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const inApp = /Instagram|FBAN|FBAV|Line\/|TikTok/i.test(ua);
    let deferred = null, installed = standalone;
    const bar = $('appbar'), how = $('appHow'), inst = $('appInstall');
    const KEY = 'veile-app-dismissed';
    const recentlyDismissed = () => { try { return Date.now() - (+localStorage.getItem(KEY) || 0) < 14 * 864e5; } catch (e) { return false; } };
    const steps = () => {
      const st = (icon, html) => el('li', {}, el('span', { class: 'si' }, icon ? svg(icon) : null), el('span', { text: html }));
      if (inApp) return [
        st(ios ? DOTS_I.replace('cx="12" cy="5"', 'cx="5" cy="12"').replace('cx="12" cy="19"', 'cx="19" cy="12"') : DOTS_I, ios ? 'Tap ••• at the top right of this screen.' : 'Tap ⋮ at the top right of this screen.'),
        st(null, ios ? 'Choose “Open in external browser” (Safari).' : 'Choose “Open in Chrome”.'),
        st(ios ? SHARE_I : PLUS_I, ios ? 'In Safari, tap Share, then “Add to Home Screen”.' : 'Then tap “Add to Home screen” or “Install app”.')];
      if (ios) return [
        st(SHARE_I, 'Tap the Share button at the bottom of Safari (or top right on iPad).'),
        st(PLUS_I, 'Scroll down and tap “Add to Home Screen”.'),
        st(null, 'Tap “Add”. The Veilé app appears on your home screen.')];
      return [
        st(DOTS_I, 'Tap the menu ⋮ in the top right corner of your browser.'),
        st(PLUS_I, 'Tap “Add to Home screen” or “Install app”.'),
        st(null, 'Tap “Install” or “Add”. The Veilé app appears on your home screen.')];
    };
    const sheet = () => {
      const close = () => { box.remove(); sc.remove(); document.body.classList.remove('lock'); };
      const sc = el('div', { class: 'scrim open', onclick: () => close() });
      const box = el('div', { class: 'a2sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'a2t' },
        el('img', { src: new URL('img/app/icon-192.png', V.ROOT).href, alt: '', width: '72', height: '72' }),
        el('h2', { id: 'a2t', text: 'Add Veilé to your Home Screen' }),
        el('p', { class: 'lead', text: 'Open the shop like an app, in one tap.' }),
        el('ol', {}, steps()),
        el('button', { class: 'btn block', type: 'button', onclick: () => close(), text: 'Got it' }));
      document.body.append(sc, box); document.body.classList.add('lock'); box.querySelector('button').focus();
      addEventListener('keydown', function k(e) { if (e.key === 'Escape') { close(); removeEventListener('keydown', k); } });
    };
    const install = async () => {
      if (deferred) {
        deferred.prompt(); const r = await deferred.userChoice.catch(() => null); deferred = null;
        bar.hidden = true; if (r?.outcome !== 'accepted') { try { localStorage.setItem(KEY, String(Date.now())); } catch (e) {} }
        return;
      }
      sheet();
    };
    const button = (cls) => installed ? null : el('button', { class: 'btn a2hs ' + (cls || ''), type: 'button', onclick: install }, svg(PHONE_I), 'Add to Home Screen');
    const refresh = () => document.querySelectorAll('[data-a2hs]').forEach(n => { n.hidden = installed; });
    const showBar = () => {
      if (installed || recentlyDismissed()) return;
      how.textContent = deferred ? 'Shop faster from your home screen.' : (ios ? 'Tap to see how to add it to your Home Screen.' : 'Add it to your home screen in two taps.');
      inst.textContent = deferred ? 'Install' : 'Show me'; bar.hidden = false;
    };
    if (!installed) {
      addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; setTimeout(showBar, 4000); });
      addEventListener('appinstalled', () => { installed = true; bar.hidden = true; refresh(); document.querySelectorAll('.a2hs').forEach(b => b.remove()); toast('Veilé app added to your home screen ♡'); });
      inst.addEventListener('click', () => { bar.hidden = true; install(); });
      $('appClose').addEventListener('click', () => { bar.hidden = true; try { localStorage.setItem(KEY, String(Date.now())); } catch (e) {} });
      document.querySelectorAll('[data-a2hs]').forEach(n => n.addEventListener('click', e => { e.preventDefault(); if (n.closest('#drawerNav')) closeMenu(); install(); }));
      if (ios || inApp) setTimeout(showBar, 6000);
    }
    refresh();
    return { button };
  })();
  // ---------- Loading ----------
  const skeleton = () => app.replaceChildren(el('section', { class: 'wrap band' }, el('div', { class: 'grid' }, [0, 1, 2, 3].map(() => el('div', { class: 'skel', style: { aspectRatio: '4/5' } })))));
  const accept = (data, persist) => {
    const json = JSON.stringify(data);
    if (json === lastJSON) return;
    lastJSON = json; D = data;
    if (persist) try { localStorage.setItem(CACHE, json); } catch (e) {}
    chrome(); render();
  };
  const refresh = async () => {
    try { const d = await V.loadCatalogue(); loadError = null; accept(d, d.source === 'live'); }
    catch (e) {
      loadError = e;
      if (!D) {
        const f = window.VEILE_FALLBACK;
        if (f) accept({ ...V.shape(f.settings, f.categories, f.products), source: 'built-in' }, false);
        else app.replaceChildren(el('section', { class: 'wrap band empty' }, el('h2', { text: 'The collection is loading slowly' }), el('p', { text: 'Please check your connection and try again.' }), el('button', { class: 'btn', type: 'button', onclick: refresh, text: 'Try again' })));
      } else render();
    }
  };
  try { const c = JSON.parse(localStorage.getItem(CACHE) || 'null'); if (c && c.products && V.configured) { c.source = 'cache'; D = c; lastJSON = ''; chrome(); render(); } } catch (e) {}
  if (!D) skeleton();
  refresh();
  // Keep availability current: refresh when the visitor comes back to the tab, and every 90 seconds.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });
  setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 90000);


  window.__veile = { orderMessage: (...a) => orderMessage(...a), data: () => D };
})();
