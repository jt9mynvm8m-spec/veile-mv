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
      el('div', {}, el('h3', { text: bank() ? 'We confirm, you pay' : 'We confirm' }), el('p', { text: (bank() ? 'We reply to confirm your total. Pay by bank transfer and send us the slip. ' : '') + (S().delivery_info || (bank() ? '' : 'We reply to confirm availability, your total and delivery details.')) })))));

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
            bank() ? el('details', { class: 'acc' }, el('summary', { text: 'Payment' }), bankBox(true)) : null,
            el('details', { class: 'acc' }, el('summary', { text: 'How ordering works' }), el('p', { text: bank() ? 'Your message includes the product, colour, quantity and price. We reply to confirm availability and your total, then you pay by bank transfer and we arrange delivery.' : 'Your message includes the product, colour, quantity and price. We reply to confirm availability and your total, then arrange payment and delivery with you directly.' }))))),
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
    bank() ? el('section', { class: 'band', style: { background: 'var(--ivory)', paddingTop: 0 } }, el('div', { class: 'wrap narrowPay' }, bankBox(false))) : null,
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

  // ---------- Bank transfer ----------
  const bank = () => { const s = S(); return s.bank_account_number ? { bank: s.bank_name || '', name: s.bank_account_name || '', number: s.bank_account_number, note: s.payment_note || (canCheckout() ? 'Place your order on the website first, then transfer the total and upload your slip.' : 'Please transfer after we confirm your order, then send the transfer slip in the chat.'), custom: !!s.payment_note } : null; };
  const bankBox = (compact, opts = {}) => {
    const b = bank(); if (!b) return null;
    const copyBtn = el('button', { class: 'copyNo', type: 'button', onclick: async () => {
      const ok = await copyText(b.number.replace(/\s/g, ''));
      copyBtn.textContent = ok ? 'Copied ✓' : 'Copy'; toast(ok ? 'Account number copied' : 'Couldn’t copy. Please write it down.');
      setTimeout(() => { copyBtn.textContent = 'Copy'; }, 2200);
    }, text: 'Copy' });
    return el(compact === 'fold' ? 'details' : 'div', { class: 'bankBox' + (compact ? ' compact' : '') + (compact === 'fold' ? ' fold' : '') },
      el(compact === 'fold' ? 'summary' : 'span', { class: 'bkT', text: compact === 'fold' ? 'Payment: bank transfer' : 'Pay by bank transfer' }),
      el('dl', {},
        b.bank ? [el('dt', { text: 'Bank' }), el('dd', { text: b.bank })] : null,
        b.name ? [el('dt', { text: 'Account name' }), el('dd', { text: b.name })] : null,
        el('dt', { text: 'Account no.' }), el('dd', { class: 'accNo' }, el('span', { text: b.number }), copyBtn)),
      opts.noDefaultNote && !b.custom ? null : el('p', { text: b.note }));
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
      bank() ? 'Payment: bank transfer' : '',
      '\nCould you confirm availability? Thank you!'].filter(x => x !== '').join('\n');
  };
  const sendOrder = (via, items, name, area) => {
    const text = orderMessage(items, name, area);
    deliver(via, text);
  };
  const sendEnquiry = (via, p, colour) => deliver(via, `Hi ${S().brand_name || 'Veilé Mv'}! Could you let me know when ${p.name}${colour ? ' in ' + colour : ''} is available? Thank you!`);
  const deliver = (via, text) => {
    if (via === 'whatsapp') { window.open(waUrl(text), '_blank', 'noopener'); return; }
    // Instagram can't receive a pre-written message from a website. So we copy the order first
    // (while the customer's tap still counts), then show it with an "Open Instagram" button.
    copyText(text).then(ok => igSheet(text, ok));
  };
  const igSheet = (text, copied) => {
    const close = () => { box.remove(); sc.remove(); document.body.classList.remove('lock'); };
    const sc = el('div', { class: 'scrim open', onclick: close });
    const ta = el('textarea', { class: 'igmsg', readonly: true, rows: '7', 'aria-label': 'Your order message' }); ta.value = text;
    const state = el('p', { class: 'igstate' + (copied ? ' ok' : ''), text: copied ? '✓ Your order message is copied' : 'Tap “Copy message”, then open Instagram' });
    const copyBtn = el('button', { class: 'btn ghost block', type: 'button', onclick: async () => {
      const ok = await copyText(text); if (!ok) { ta.focus(); ta.select(); }
      state.textContent = ok ? '✓ Your order message is copied' : 'Select the message above and copy it'; state.classList.toggle('ok', ok);
    } }, 'Copy message');
    const box = el('div', { class: 'a2sheet igsheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'igt' },
      el('h2', { id: 'igt', text: 'Send your order on Instagram' }),
      state,
      el('ol', {},
        el('li', {}, el('span', { class: 'si', text: '1' }), el('span', { text: 'Tap “Open Instagram chat” below.' })),
        el('li', {}, el('span', { class: 'si', text: '2' }), el('span', { text: 'In the chat, tap the message box, hold, and choose “Paste”.' })),
        el('li', {}, el('span', { class: 'si', text: '3' }), el('span', { text: 'Press send. We’ll reply to confirm.' }))),
      ta,
      el('a', { class: 'btn block', href: igDm(), target: '_blank', rel: 'noopener', onclick: () => setTimeout(close, 400) }, svg(ICON.ig), 'Open Instagram chat'),
      copyBtn);
    document.body.append(sc, box); document.body.classList.add('lock');
    addEventListener('keydown', function k(e) { if (e.key === 'Escape') { close(); removeEventListener('keydown', k); } });
  };
  const copyText = async text => {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
    try { const t = el('textarea', { style: { position: 'fixed', opacity: '0' } }); t.value = text; document.body.append(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok; } catch (e) { return false; }
  };

  // ---------- Checkout: place an order online and pay by bank transfer ----------
  // Prices and stock are checked again by the database (place_order), never trusted from the browser.
  const ORDERS = 'veile-orders-1';
  const canCheckout = () => !!(S().bank_account_number && V.sb() && D && D.source !== 'built-in');
  const myOrders = () => { try { const a = JSON.parse(localStorage.getItem(ORDERS) || '[]'); return Array.isArray(a) ? a.filter(o => o && /^[0-9a-f-]{36}$/.test(o.id) && /^[0-9a-f-]{36}$/.test(o.token)).slice(0, 10) : []; } catch (e) { return []; } };
  const rememberOrder = o => { try { localStorage.setItem(ORDERS, JSON.stringify([{ id: o.id, token: o.token, no: o.order_no, at: Date.now() }, ...myOrders().filter(x => x.id !== o.id)].slice(0, 10))); } catch (e) {} };
  const CO = { name: '', phone: '', address: '', note: '', busy: false, err: '' };
  try { const c = JSON.parse(localStorage.getItem('veile-customer-1') || '{}'); Object.assign(CO, { name: c.name || '', phone: c.phone || '', address: c.address || '' }); } catch (e) {}
  const rpcError = e => {
    const m = (e && (e.message || e.details)) || '';
    if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Can’t reach the shop right now. Check your connection and try again.';
    if (/function .* does not exist|schema cache|Could not find the function/i.test(m)) return 'Online checkout isn’t switched on yet. Please send your order by message instead.';
    return m.length < 160 ? m : 'Something went wrong. Please try again or message us.';
  };
  const bagReady = () => bagLines().filter(l => l.ok);
  const lineTotal = (price, qty) => price !== null && price !== undefined ? money(price * qty, cur()) : 'Price to confirm';

  const viewCheckout = () => {
    if (!canCheckout()) { location.replace('#/order'); return []; }
    const lines = bagReady();
    if (!lines.length) return [el('section', { class: 'wrap band empty' }, el('h2', { text: 'Your bag is empty' }), el('p', { text: 'Add a hijab to your bag, then come back to check out.' }), el('a', { class: 'btn', href: '#/shop', text: 'Shop the collection' }))];
    const priced = lines.every(l => l.p.price !== null && l.p.price !== undefined);
    const sub = lines.reduce((t, l) => t + (l.p.price || 0) * l.i.qty, 0);
    const inp = (k, attrs) => { const n = el(attrs.tag || 'input', { ...attrs, tag: null, id: 'co_' + k }); n.value = CO[k]; n.addEventListener('input', () => { CO[k] = n.value; if (CO.err) { CO.err = ''; const e = n.form?.querySelector('.coerr'); if (e) e.textContent = ''; } }); return n; };
    const fld = (label, n, hint) => el('label', { class: 'cofld' }, el('span', { text: label }), n, hint ? el('small', { text: hint }) : null);
    const err = el('p', { class: 'coerr', role: 'alert', text: CO.err });
    const btn = el('button', { class: 'btn block', type: 'submit', disabled: CO.busy ? true : null, text: CO.busy ? 'Placing your order…' : 'Place order' });
    const form = el('form', { class: 'coform', novalidate: true, onsubmit: async e => {
      e.preventDefault(); if (CO.busy) return;
      const name = CO.name.trim(), phone = CO.phone.trim(), address = CO.address.trim();
      const bad = !name ? ['name', 'Please enter your name.'] : !/^[0-9+ -]{7,20}$/.test(phone) ? ['phone', 'Please enter a valid phone number, e.g. 7771234.'] : !address ? ['address', 'Please enter your delivery address.'] : null;
      if (bad) { CO.err = bad[1]; err.textContent = bad[1]; $('co_' + bad[0])?.focus(); return; }
      CO.busy = true; CO.err = ''; err.textContent = ''; btn.disabled = true; btn.textContent = 'Placing your order…';
      const items = bagReady().map(l => ({ product_id: l.p.id, colour_id: l.c ? l.c.id : null, qty: l.i.qty }));
      const { data, error } = await V.sb().rpc('place_order', { p_items: items, p_name: name, p_phone: phone, p_address: address, p_note: CO.note.trim() });
      CO.busy = false;
      if (error || !data) { CO.err = rpcError(error); err.textContent = CO.err; btn.disabled = false; btn.textContent = 'Place order'; refresh(); return; }
      try { localStorage.setItem('veile-customer-1', JSON.stringify({ name, phone, address })); } catch (e) {}
      rememberOrder(data); CO.note = '';
      bag = []; saveBag();
      location.hash = `#/thanks/${data.id}/${data.token}`;
      refresh();
    } },
      el('h2', { text: 'Your details' }),
      fld('Full name', inp('name', { autocomplete: 'name', maxlength: '80', required: true })),
      fld('Phone / WhatsApp', inp('phone', { type: 'tel', autocomplete: 'tel', inputmode: 'tel', maxlength: '20', required: true, placeholder: '7xx xxxx' }), 'We’ll contact you on this number about your order.'),
      fld('Delivery address', inp('address', { tag: 'textarea', autocomplete: 'street-address', maxlength: '300', rows: '3', required: true, placeholder: 'House / flat, street, island' })),
      fld('Note (optional)', inp('note', { tag: 'textarea', maxlength: '500', rows: '2', placeholder: 'Anything we should know?' })),
      el('h2', { text: 'Payment' }),
      el('div', { class: 'payopt' }, el('span', { class: 'radio', 'aria-hidden': 'true' }), el('div', {}, el('b', { text: 'Bank transfer' }), el('small', { text: 'After you place your order we show the account details. Transfer the total and upload your slip.' }))),
      err, btn,
      el('p', { class: 'hint', text: 'Your pieces are reserved for you as soon as you place the order.' }));
    const summary = el('aside', { class: 'cosum' },
      el('h2', { text: 'Order summary' }),
      lines.map(l => el('div', { class: 'coline' },
        el('div', { class: 'th' }, (imgUrl(l.c?.image_url) || firstImage(l.p)) ? el('img', { src: imgUrl(l.c?.image_url) || firstImage(l.p), alt: '' }) : mono(l.p.name)),
        el('div', {}, el('b', { text: l.p.name }), el('small', { text: [l.i.colour, '× ' + l.i.qty].filter(Boolean).join(' · ') })),
        el('span', { text: lineTotal(l.p.price, l.i.qty) }))),
      el('div', { class: 'cotot' }, el('span', { text: 'Subtotal' }), el('b', { text: priced ? money(sub, cur()) : (sub ? money(sub, cur()) + ' + items to confirm' : 'To confirm') })),
      el('p', { class: 'hint', text: [S().delivery_info, priced ? '' : 'Some prices aren’t listed yet: we’ll message you the final total before you pay.'].filter(Boolean).join(' ') }),
      el('a', { class: 'link', href: '#/shop', text: '← Keep shopping' }));
    return [el('section', { class: 'shopHead' }, el('div', { class: 'wrap' }, el('span', { class: 'eyebrow', text: 'Secure checkout' }), el('h1', { text: 'Checkout' }))),
      el('section', { class: 'wrap checkout' }, form, summary)];
  };

  // ---------- After ordering: pay and upload the slip ----------
  const TY = {};   // order id -> { data, err, busy, msg }
  const loadOrder = async (id, token) => {
    const st = TY[id] || (TY[id] = {});
    const { data, error } = await V.sb().rpc('order_for_customer', { p_id: id, p_token: token });
    st.data = data || null; st.err = error ? rpcError(error) : (!data ? 'We couldn’t find this order.' : '');
    if (route().name === 'thanks') render();
  };
  const shrinkSlip = file => new Promise(res => {
    if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type)) return res(file);
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const sc = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      c.toBlob(b => res(b || file), 'image/jpeg', 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(url); res(file); };
    img.src = url;
  });
  const uploadSlip = async (id, token, file) => {
    const st = TY[id];
    if (!file || st.busy) return;
    if (!/^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/i.test(file.type) && !/\.(jpe?g|png|webp|heic|heif|pdf)$/i.test(file.name)) { st.msg = 'Please choose a photo or PDF of your slip.'; render(); return; }
    st.busy = true; st.msg = ''; render();
    try {
      const blob = await shrinkSlip(file);
      if (blob.size > 6 * 1024 * 1024) throw new Error('This file is too big (over 6 MB). Try a screenshot instead.');
      const type = blob.type || file.type || 'image/jpeg', ext = /pdf/.test(type) ? 'pdf' : /png/.test(type) ? 'png' : /webp/.test(type) ? 'webp' : /hei/.test(type) ? 'heic' : 'jpg';
      const path = `${id}/${token}/${crypto.randomUUID ? crypto.randomUUID() : Date.now()}.${ext}`;
      const up = await V.sb().storage.from('payment-slips').upload(path, blob, { contentType: type, upsert: false });
      if (up.error) throw up.error;
      const { error } = await V.sb().rpc('attach_slip', { p_id: id, p_token: token, p_path: path });
      if (error) throw error;
      toast('Slip received. Thank you! ♡');
      await loadOrder(id, token);
    } catch (e) { st.msg = rpcError(e); }
    st.busy = false; render();
  };
  const ORDER_STATUS = { awaiting_payment: 'Waiting for payment', slip_received: 'Slip received, checking payment', paid: 'Paid, preparing your order', shipped: 'On its way', completed: 'Delivered', cancelled: 'Cancelled' };
  const viewThanks = (id, token) => {
    if (!V.sb()) { location.replace('#/'); return []; }
    const st = TY[id] || (TY[id] = {});
    if (!st.data && !st.err && !st.loading) { st.loading = true; loadOrder(id, token).finally(() => { st.loading = false; }); }
    if (st.err) return [el('section', { class: 'wrap band empty' }, el('h2', { text: 'Order not found' }), el('p', { text: st.err }), el('a', { class: 'btn', href: '#/', text: 'Back to the shop' }))];
    if (!st.data) return [el('section', { class: 'wrap band' }, el('div', { class: 'skel', style: { height: '320px' } }))];
    const o = st.data, b = bank(), total = Number(o.subtotal || 0);
    const amount = o.has_unpriced ? (total ? money(total, o.currency) + ' + items we’ll confirm' : 'We’ll message you the total') : money(total, o.currency);
    const waitingPay = o.status === 'awaiting_payment';
    const slipMsg = `Hi ${S().brand_name || 'Veilé Mv'}! Here is the transfer slip for order ${o.order_no}.`;
    const file = el('input', { type: 'file', accept: 'image/*,application/pdf', id: 'slipFile', class: 'vh', onchange: e => uploadSlip(id, token, e.target.files[0]) });
    const uploadBox = (o.status === 'awaiting_payment' || o.status === 'slip_received') ? el('div', { class: 'slipbox' },
      o.slip_uploaded ? el('p', { class: 'ok' }, '✓ Slip received. We’ll check your payment and confirm soon.') : null,
      el('label', { class: 'btn block' + (o.slip_uploaded ? ' ghost' : ''), for: 'slipFile', 'aria-disabled': st.busy ? 'true' : null }, st.busy ? 'Uploading…' : o.slip_uploaded ? 'Upload a different slip' : 'Upload transfer slip'), file,
      st.msg ? el('p', { class: 'coerr', role: 'alert', text: st.msg }) : null,
      el('small', { class: 'hint' }, 'A screenshot or photo of the transfer works. ',
        channels()[0] === 'whatsapp' ? el('a', { href: waUrl(slipMsg), target: '_blank', rel: 'noopener', text: 'Or send it on WhatsApp' }) : igUser() ? el('a', { href: igDm(), target: '_blank', rel: 'noopener', text: 'Or send it on Instagram' }) : null)) : null;
    return [
      el('section', { class: 'shopHead' }, el('div', { class: 'wrap' }, el('span', { class: 'eyebrow', text: 'Order ' + o.order_no }),
        el('h1', { text: waitingPay ? `Thank you, ${o.customer_name.split(' ')[0]}!` : 'Your order' }),
        el('p', { class: 'lead', text: waitingPay ? 'Your order is placed and your pieces are reserved. Complete the bank transfer to confirm it.' : ORDER_STATUS[o.status] }))),
      el('section', { class: 'wrap checkout thanks' },
        el('div', {},
          el('div', { class: 'ostatus st-' + o.status }, el('span', { text: 'Status' }), el('b', { text: ORDER_STATUS[o.status] || o.status })),
          (waitingPay || o.status === 'slip_received') && b ? [
            el('div', { class: 'paystep' }, el('span', { class: 'n', text: '1' }), el('div', {}, el('h3', { text: 'Transfer ' + amount }), o.has_unpriced ? el('p', { class: 'hint', text: 'Some prices aren’t listed yet, so we’ll message you the final total first.' }) : el('p', { class: 'hint', text: 'Please use your order number ' + o.order_no + ' as the reference.' }), bankBox(false, { noDefaultNote: true }))),
            el('div', { class: 'paystep' }, el('span', { class: 'n', text: '2' }), el('div', {}, el('h3', { text: 'Upload your slip' }), uploadBox)),
            el('div', { class: 'paystep' }, el('span', { class: 'n', text: '3' }), el('div', {}, el('h3', { text: 'We confirm & deliver' }), el('p', { class: 'hint', text: S().delivery_info || 'We’ll message you to arrange delivery.' })))] : null),
        el('aside', { class: 'cosum' }, el('h2', { text: 'Order ' + o.order_no }),
          o.items.map(i => el('div', { class: 'coline noimg' }, el('div', {}, el('b', { text: i.name }), el('small', { text: [i.colour, '× ' + i.qty].filter(Boolean).join(' · ') })), el('span', { text: i.unit_price !== null ? money(i.unit_price * i.qty, o.currency) : 'To confirm' }))),
          el('div', { class: 'cotot' }, el('span', { text: 'Total' }), el('b', { text: amount })),
          el('p', { class: 'hint', text: 'Bookmark this page or find it again in your bag under “Your orders”.' }),
          el('a', { class: 'link', href: '#/shop', text: '← Keep shopping' })))];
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
    const mine = V.sb() ? myOrders() : [];
    if (mine.length) items.append(el('div', { class: 'myorders' }, el('span', { class: 'eyebrow', text: 'Your orders' }),
      mine.slice(0, 5).map(o => el('a', { href: `#/thanks/${o.id}/${o.token}`, onclick: closeBag }, el('b', { text: o.no || 'Order' }), el('small', { text: new Date(o.at).toLocaleDateString() }), el('span', { text: 'View →' })))));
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
    const ch = channels(), co = canCheckout();
    $('bag').classList.toggle('co', co);
    $('bagPay').replaceChildren(...[ok.length && !co ? bankBox('fold') : null].filter(Boolean));
    $('bagHint').textContent = co ? 'Pay by bank transfer after you place your order.' : 'We\'ll reply to confirm availability, total and delivery.';
    const go = via => () => sendOrder(via, ok, $('oName').value.trim(), $('oArea').value.trim());
    if (co) {
      send.append(el('button', { class: 'btn block', type: 'button', disabled: !ok.length, onclick: () => { closeBag(); location.hash = '#/checkout'; } }, 'Checkout'));
      const alt = [ch.includes('whatsapp') ? el('button', { class: 'link', type: 'button', disabled: !ok.length, onclick: go('whatsapp') }, 'WhatsApp') : null,
        ch.includes('instagram') ? el('button', { class: 'link', type: 'button', disabled: !ok.length, onclick: go('instagram') }, 'Instagram') : null].filter(Boolean);
      if (alt.length) send.append(el('p', { class: 'altorder' }, 'Prefer to order by message? ', alt.flatMap((a, i) => i ? [' or ', a] : [a])));
    } else {
      if (ch.includes('whatsapp')) send.append(el('button', { class: 'btn wa block', type: 'button', disabled: !ok.length, onclick: go('whatsapp') }, svg(ICON.wa), 'Send order on WhatsApp'));
      if (ch.includes('instagram')) send.append(el('button', { class: 'btn block' + (ch.includes('whatsapp') ? ' ghost' : ''), type: 'button', disabled: !ok.length, style: { marginTop: '8px' }, onclick: go('instagram') }, svg(ICON.ig), 'Send order via Instagram'));
    }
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
    if (parts[0] === 'checkout') return { name: 'checkout' };
    if (parts[0] === 'thanks' && /^[0-9a-f-]{36}$/.test(parts[1] || '') && /^[0-9a-f-]{36}$/.test(parts[2] || '')) return { name: 'thanks', slug: parts[1], token: parts[2] };
    return { name: 'home' };
  };
  let lastRoute = '';
  const render = () => {
    if (!D) return;
    const r = route(), key = r.name + (r.slug || '');
    const focused = document.activeElement?.id, selStart = document.activeElement?.selectionStart;
    document.title = `${S().brand_name || 'Veilé Mv'} · Hijabs, Scarves & Shawls`;
    const nodes = r.name === 'shop' ? viewShop() : r.name === 'product' ? viewProduct(r.slug) : r.name === 'about' ? viewAbout() : r.name === 'order' ? viewOrder() : r.name === 'checkout' ? viewCheckout() : r.name === 'thanks' ? viewThanks(r.slug, r.token) : viewHome();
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
