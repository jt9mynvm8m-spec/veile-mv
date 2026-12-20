// Veilé Mv admin dashboard. Everything here goes through Supabase with the logged-in admin's session;
// the database's security rules reject any change from someone who is not in the admins list.
(() => {
  const V = window.Veile, { el, imgUrl, money, productStatus, STATUS, slugify } = V;
  const root = document.getElementById('root');
  const BUCKET = V.CFG.imageBucket || 'product-images';
  const sb = V.sb();
  let user = null, D = null, recovering = false;

  const toast = (msg, ms = 2800) => { const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms); };
  const svg = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
  const mono = n => el('div', { class: 'mono' }, el('span', { text: (n || 'V').charAt(0).toUpperCase() }));
  const field = (label, input, hint) => el('label', { class: 'field' }, el('span', { text: label }), input, hint ? el('small', { text: hint }) : null);
  const friendly = e => {
    const m = (e && (e.message || e.error_description || e.msg)) || String(e || '');
    if (/products_slug_key|categories_slug_key|duplicate key/i.test(m)) return 'Another item already uses this web address (slug). Change the slug and try again.';
    if (/row-level security|permission denied|not authorized|unauthorized|jwt/i.test(m)) return 'Your account isn’t allowed to make this change. Sign out and sign in again with an admin account.';
    if (/check constraint|violates/i.test(m)) return 'One of the values isn’t valid. Check lengths, prices and links (links must start with https://).';
    if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Can’t reach the server. Check your internet connection and try again.';
    if (/Invalid login credentials/i.test(m)) return 'Email or password is incorrect.';
    return m || 'Something went wrong. Please try again.';
  };
  const ICONS = {
    dashboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/></svg>',
    orders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
    inventory: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/></svg>',
    products: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M5 8h14l-1.2 12H6.2z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>',
    categories: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
    homepage: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 11 12 4l9 7v9H3z"/><path d="M9 20v-6h6v6"/></svg>',
    settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    site: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/></svg>',
    out: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11"/></svg>'
  };

  // ---------- Images ----------
  const shrink = (file, max = 1600) => new Promise((res, rej) => {
    if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) && !/\.(jpe?g|png|webp|heic)$/i.test(file.name)) return rej(new Error('Please choose a JPG, PNG or WebP photo.'));
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      c.toBlob(b => b ? res(b) : rej(new Error('Couldn’t read this photo.')), 'image/jpeg', 0.86);
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Couldn’t read this photo. Try a JPG or PNG.')); };
    img.src = url;
  });
  const uploadImage = async (file, folder = 'products') => {
    const blob = await shrink(file);
    const path = `${folder}/${(crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2))}.jpg`;
    const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
    if (error) throw error;
    return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  };
  const ownPath = u => {
    const pre = sb.storage.from(BUCKET).getPublicUrl('').data.publicUrl.replace(/\/$/, '') + '/';
    return typeof u === 'string' && u.startsWith(pre) ? decodeURIComponent(u.slice(pre.length)) : null;
  };
  const removeImages = async urls => {
    const paths = [...new Set(urls.map(ownPath).filter(Boolean))];
    if (!paths.length) return;
    // Don't delete a photo that something else still uses.
    const inUse = new Set([...D.products.flatMap(p => [...p.images, ...p.colours.map(c => c.image_url)]), D.settings.hero_image_url].map(ownPath).filter(Boolean));
    const del = paths.filter(p => !inUse.has(p));
    if (del.length) await sb.storage.from(BUCKET).remove(del);
  };

  // ---------- Data ----------
  const reload = async () => { D = await V.loadCatalogue(); return D; };
  const catName = id => D.categories.find(c => c.id === id)?.name || 'No category';

  // ---------- Auth screens ----------
  const loginScreen = (msg) => {
    const email = el('input', { type: 'email', autocomplete: 'username', required: true, id: 'email' });
    const pass = el('input', { type: 'password', autocomplete: 'current-password', required: true, id: 'password' });
    const err = el('p', { class: 'err', role: 'alert', text: msg || '' });
    const btn = el('button', { class: 'btn block', type: 'submit', text: 'Sign in' });
    const form = el('form', { onsubmit: async e => {
      e.preventDefault(); err.textContent = ''; btn.disabled = true; btn.textContent = 'Signing in…';
      const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
      btn.disabled = false; btn.textContent = 'Sign in';
      if (error) { err.textContent = friendly(error); pass.value = ''; pass.focus(); }
    } }, field('Email', email), field('Password', pass), err, btn,
      el('button', { class: 'link', type: 'button', style: { marginTop: '16px', alignSelf: 'center' }, onclick: async () => {
        if (!email.value.trim()) { err.textContent = 'Type your email above first, then press “Forgot password”.'; email.focus(); return; }
        const { error } = await sb.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: location.href.split('#')[0] });
        err.textContent = error ? friendly(error) : 'If this email belongs to an admin, a reset link is on its way. Check your inbox.';
      } }, 'Forgot password?'));
    root.replaceChildren(el('div', { class: 'center-screen' }, el('div', { class: 'login' },
      el('img', { src: '../img/logo-lily.png', alt: '' }), el('h1', { text: 'Veilé admin' }), el('p', { class: 'muted', text: 'Sign in to manage your shop.' }), form,
      el('p', { style: { marginTop: '22px', fontSize: '14px' } }, el('a', { href: '../', class: 'muted', text: '← Back to the website' })))));
    email.focus();
  };
  const recoveryScreen = () => {
    const p1 = el('input', { type: 'password', autocomplete: 'new-password', minlength: '10', required: true });
    const p2 = el('input', { type: 'password', autocomplete: 'new-password', minlength: '10', required: true });
    const err = el('p', { class: 'err', role: 'alert' });
    root.replaceChildren(el('div', { class: 'center-screen' }, el('div', { class: 'login' },
      el('img', { src: '../img/logo-lily.png', alt: '' }), el('h1', { text: 'New password' }), el('p', { class: 'muted', text: 'Choose a new password for your admin account.' }),
      el('form', { onsubmit: async e => {
        e.preventDefault();
        if (p1.value.length < 10) { err.textContent = 'Use at least 10 characters.'; return; }
        if (p1.value !== p2.value) { err.textContent = 'The two passwords don’t match.'; return; }
        const { error } = await sb.auth.updateUser({ password: p1.value });
        if (error) { err.textContent = friendly(error); return; }
        recovering = false; toast('Password changed'); start();
      } }, field('New password', p1, 'At least 10 characters'), field('Repeat new password', p2), err, el('button', { class: 'btn block', type: 'submit', text: 'Save password' })))));
  };
  const notAdminScreen = () => root.replaceChildren(el('div', { class: 'center-screen' }, el('div', { class: 'login' },
    el('img', { src: '../img/logo-lily.png', alt: '' }), el('h1', { text: 'No access' }),
    el('p', { class: 'muted', text: `You’re signed in as ${user.email}, but this account isn’t an admin of this shop.` }),
    el('button', { class: 'btn block', type: 'button', onclick: () => sb.auth.signOut(), text: 'Sign out' }))));

  // ---------- Shell ----------
  const NAV = [['dashboard', 'Dashboard'], ['orders', 'Orders'], ['inventory', 'Inventory'], ['products', 'Products'], ['categories', 'Categories'], ['homepage', 'Homepage'], ['settings', 'Settings']];
  const routeA = () => {
    const [a, b] = location.hash.replace(/^#\/?/, '').split('/');
    return { page: NAV.some(n => n[0] === a) || a === 'product' ? a : 'dashboard', id: b ? decodeURIComponent(b) : '' };
  };
  const shell = (content) => {
    const r = routeA(), cur = r.page === 'product' ? 'products' : r.page;
    const signOut = async () => { await sb.auth.signOut(); };
    return el('div', { class: 'shell' },
      el('aside', { class: 'side' },
        el('a', { class: 'brandA', href: '#dashboard' }, el('img', { src: '../img/logo-lily.png', alt: '' }), el('div', {}, el('b', { text: 'Veilé' }), el('small', { text: 'Admin' }))),
        NAV.map(([k, t]) => el('a', { class: 'nav', href: '#' + k, 'aria-current': k === cur ? 'page' : null }, svg(ICONS[k]), t)),
        el('div', { class: 'bottom' },
          el('a', { class: 'nav', href: '../', target: '_blank', rel: 'noopener' }, svg(ICONS.site), 'View website'),
          el('button', { class: 'nav', type: 'button', onclick: signOut, id: 'signOut' }, svg(ICONS.out), 'Sign out'),
          el('div', { class: 'who', text: user.email }))),
      el('div', {},
        el('div', { class: 'mobBar' },
          el('div', { class: 'row1' }, el('b', {}, el('img', { src: '../img/logo-lily.png', alt: '' }), 'Veilé admin'),
            el('div', { style: { display: 'flex', gap: '6px' } }, el('a', { href: '../', target: '_blank', rel: 'noopener', text: 'Website' }), el('button', { type: 'button', onclick: signOut, text: 'Sign out' }))),
          el('nav', {}, NAV.map(([k, t]) => el('a', { href: '#' + k, 'aria-current': k === cur ? 'page' : null, text: t })))),
        el('main', { class: 'mainA' }, content)));
  };
  const top = (title, sub, ...actions) => el('div', { class: 'topA' }, el('div', {}, el('h1', { text: title }), sub ? el('p', { text: sub }) : null), actions.length ? el('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } }, actions) : null);
  const thumb = p => { const u = imgUrl(p.images[0]) || imgUrl(p.colours.find(c => c.image_url)?.image_url); return el('div', { class: 'th' }, u ? el('img', { src: u, alt: '', loading: 'lazy' }) : mono(p.name)); };
  const statusTag = p => { const s = productStatus(p); return el('span', { class: 'tag ' + (s === 'out_of_stock' ? 'out' : s === 'coming_soon' ? 'soon' : ''), text: STATUS[s] }); };

  // ---------- Pages ----------
  let dirty = false;
  const pageDashboard = () => {
    const ps = D.products, cnt = s => ps.filter(p => productStatus(p) === s).length;
    const attention = ps.filter(p => productStatus(p) !== 'in_stock' || (p.stock_qty !== null && p.stock_qty <= 3) || p.colours.some(c => c.status !== 'in_stock' || c.stock_qty === 0));
    const noPrice = ps.filter(p => p.price === null);
    return [
      top(`Welcome back`, 'Here’s your shop at a glance. Changes you save appear on the website straight away.', el('a', { class: 'btn', href: '#product/new', text: '+ Add product' })),
      el('div', { class: 'stats' },
        el('a', { class: 'stat', href: '#products' }, el('b', { text: ps.length }), el('span', { text: 'Products' })),
        el('a', { class: 'stat in', href: '#products' }, el('b', { text: cnt('in_stock') }), el('span', { text: 'In stock' })),
        el('a', { class: 'stat out', href: '#products' }, el('b', { text: cnt('out_of_stock') }), el('span', { text: 'Out of stock' })),
        el('a', { class: 'stat soon', href: '#products' }, el('b', { text: cnt('coming_soon') }), el('span', { text: 'Coming soon' }))),
      openOrders().length ? el('a', { class: 'panel ordAlert', href: '#orders' }, el('b', { text: `${openOrders().length} order${openOrders().length > 1 ? 's' : ''} to handle` }),
        el('span', { class: 'muted', text: [['slip_received', 'slip to check'], ['awaiting_payment', 'waiting for payment'], ['paid', 'paid, to send']].map(([k, t]) => [openOrders().filter(o => o.status === k).length, t]).filter(([n]) => n).map(([n, t]) => `${n} ${t}`).join(' · ') }), el('span', { class: 'sbtn', text: 'Open orders →' })) : null,
      el('div', { class: 'grid2' },
        el('div', { class: 'panel' }, el('h2', { text: 'Stock to check' }),
          attention.length ? el('div', { class: 'att' }, attention.map(p => {
            const outC = p.colours.filter(c => c.status !== 'in_stock' || c.stock_qty === 0).map(c => c.name);
            return el('a', { href: '#product/' + p.id }, thumb(p), el('div', {}, el('b', { text: p.name }),
              el('small', { class: 'muted', text: outC.length ? `Unavailable colours: ${outC.join(', ')}` : p.stock_qty !== null ? `${p.stock_qty} left` : '' })), statusTag(p));
          })) : el('p', { class: 'muted', text: 'Everything is in stock.' })),
        el('div', {},
          el('div', { class: 'panel' }, el('h2', { text: 'Quick links' }),
            el('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
              el('a', { class: 'sbtn', href: '#inventory', text: 'Update stock counts' }),
              el('a', { class: 'sbtn', href: '#product/new', text: 'Add a new hijab' }),
              el('a', { class: 'sbtn', href: '#homepage', text: 'Change homepage banner & announcement' }),
              el('a', { class: 'sbtn', href: '#settings', text: 'WhatsApp, Instagram & contact details' }),
              el('a', { class: 'sbtn', href: '../', target: '_blank', rel: 'noopener', text: 'Open the website ↗' }))),
          noPrice.length ? el('div', { class: 'panel' }, el('h2', { text: 'Missing prices' }), el('p', { class: 'muted', text: 'These show “Price on request” on the website:' }),
            el('div', { class: 'att' }, noPrice.map(p => el('a', { href: '#product/' + p.id }, thumb(p), el('b', { text: p.name }), el('span', { class: 'sbtn', text: 'Add price' }))))) : null))
    ];
  };

  const pageProducts = () => {
    const q = el('input', { class: 'inp', type: 'search', placeholder: 'Search products', 'aria-label': 'Search products', id: 'pSearch' });
    const fc = el('select', { class: 'inp', 'aria-label': 'Category' }, el('option', { value: '', text: 'All categories' }), D.categories.map(c => el('option', { value: c.id, text: c.name })));
    const fs = el('select', { class: 'inp', 'aria-label': 'Availability' }, el('option', { value: '', text: 'Any availability' }), Object.entries(STATUS).map(([k, t]) => el('option', { value: k, text: t })));
    const list = el('div', { class: 'plist' });
    const draw = () => {
      const s = q.value.trim().toLowerCase();
      const ps = D.products.filter(p => (!s || p.name.toLowerCase().includes(s)) && (!fc.value || p.category_id === fc.value) && (!fs.value || productStatus(p) === fs.value));
      list.replaceChildren(...ps.map(p => {
        const sel = el('select', { class: 'stsel', 'aria-label': `Availability of ${p.name}`, onchange: async e => {
          const v = e.target.value; e.target.disabled = true;
          const { error } = await sb.from('products').update({ status: v }).eq('id', p.id);
          e.target.disabled = false;
          if (error) { toast(friendly(error)); e.target.value = p.status; return; }
          p.status = v; toast(`${p.name}: ${STATUS[v]}`); draw();
        } }, Object.entries(STATUS).map(([k, t]) => el('option', { value: k, selected: k === p.status ? true : null, text: t })));
        return el('div', { class: 'prow' }, thumb(p),
          el('div', {}, el('b', { text: p.name }), el('small', { text: `${catName(p.category_id)} · ${p.price !== null ? money(p.price, D.settings.currency) : 'No price'}${p.colours.length ? ` · ${p.colours.length} colours` : ''}` }),
            el('div', { class: 'tags' }, statusTag(p), p.featured ? el('span', { class: 'tag', text: 'Featured' }) : null, p.new_arrival ? el('span', { class: 'tag', text: 'New' }) : null, p.best_seller ? el('span', { class: 'tag', text: 'Best seller' }) : null)),
          sel,
          el('div', { class: 'acts' }, el('a', { class: 'sbtn', href: '#product/' + p.id, text: 'Edit' }), el('button', { class: 'sbtn danger', type: 'button', onclick: () => deleteProduct(p), text: 'Delete' })));
      }));
      if (!ps.length) list.append(el('p', { class: 'muted', text: D.products.length ? 'No products match.' : 'No products yet. Add your first one.' }));
    };
    [q, fc, fs].forEach(x => x.addEventListener('input', draw));
    draw();
    return [top('Products', `${D.products.length} products. Change availability right from the list.`, el('a', { class: 'btn', href: '#product/new', text: '+ Add product' })),
      el('div', { class: 'panel' }, el('div', { class: 'bar' }, q, fc, fs), list)];
  };
  const deleteProduct = async p => {
    if (!confirm(`Delete “${p.name}”? It will disappear from the website. This can’t be undone.`)) return;
    const urls = [...p.images, ...p.colours.map(c => c.image_url)].filter(Boolean);
    const { error } = await sb.from('products').delete().eq('id', p.id);
    if (error) { toast(friendly(error)); return; }
    await reload(); await removeImages(urls).catch(() => {});
    toast('Product deleted'); if (routeA().page === 'product') location.hash = '#products'; else show();
  };

  const pageProduct = id => {
    const isNew = id === 'new';
    const orig = isNew ? null : D.products.find(p => p.id === id);
    if (!isNew && !orig) return [top('Product not found', 'It may have been deleted.'), el('a', { class: 'btn', href: '#products', text: 'Back to products' })];
    const p = orig ? JSON.parse(JSON.stringify(orig)) : { name: '', slug: '', category_id: D.categories[0]?.id || null, description: '', details: '', price: null, status: 'in_stock', stock_qty: null, featured: false, new_arrival: true, best_seller: false, sort_order: (Math.max(0, ...D.products.map(x => x.sort_order)) + 1), images: [], colours: [] };
    let slugTouched = !isNew;
    const msg = el('span', { class: 'msg', role: 'status' });
    const mark = () => { dirty = true; msg.textContent = 'Unsaved changes'; msg.className = 'msg'; };

    const name = el('input', { maxlength: '80', required: true, value: p.name, oninput: e => { p.name = e.target.value; if (!slugTouched) { slug.value = slugify(p.name); p.slug = slug.value; } mark(); } });
    const slug = el('input', { maxlength: '80', value: p.slug, oninput: e => { slugTouched = true; p.slug = e.target.value; mark(); } });
    const cat = el('select', { onchange: e => { p.category_id = e.target.value || null; mark(); } }, el('option', { value: '', text: 'No category' }), D.categories.map(c => el('option', { value: c.id, selected: c.id === p.category_id ? true : null, text: c.name })));
    const price = el('input', { type: 'number', min: '0', step: '0.01', inputmode: 'decimal', placeholder: 'Leave empty for “Price on request”', value: p.price ?? '', oninput: e => { p.price = e.target.value === '' ? null : +e.target.value; mark(); } });
    const desc = el('textarea', { maxlength: '2000', oninput: e => { p.description = e.target.value; mark(); } }); desc.value = p.description;
    const det = el('textarea', { maxlength: '1000', style: { minHeight: '80px' }, oninput: e => { p.details = e.target.value; mark(); } }); det.value = p.details;
    const status = el('select', { onchange: e => { p.status = e.target.value; mark(); } }, Object.entries(STATUS).map(([k, t]) => el('option', { value: k, selected: k === p.status ? true : null, text: t })));
    const qty = el('input', { type: 'number', min: '0', step: '1', inputmode: 'numeric', placeholder: 'Not tracked', value: p.stock_qty ?? '', oninput: e => { p.stock_qty = e.target.value === '' ? null : Math.max(0, Math.floor(+e.target.value)); mark(); } });
    const flag = (k, t) => el('label', { class: 'chk' }, el('input', { type: 'checkbox', checked: p[k] ? true : null, onchange: e => { p[k] = e.target.checked; mark(); } }), t);

    // Photos
    const imgs = el('div', { class: 'imgs' });
    const drawImgs = () => {
      imgs.replaceChildren(...p.images.map((u, i) => el('div', { class: 'im' }, el('img', { src: imgUrl(u), alt: '' }), i === 0 ? el('span', { class: 'first', text: 'Main' }) : null,
        el('div', { class: 'ctl' },
          el('button', { type: 'button', 'aria-label': 'Move left', disabled: i === 0 ? true : null, onclick: () => { [p.images[i - 1], p.images[i]] = [p.images[i], p.images[i - 1]]; drawImgs(); mark(); } }, '←'),
          el('button', { type: 'button', 'aria-label': 'Remove photo', onclick: () => { p.images.splice(i, 1); drawImgs(); mark(); } }, '✕'),
          el('button', { type: 'button', 'aria-label': 'Move right', disabled: i === p.images.length - 1 ? true : null, onclick: () => { [p.images[i + 1], p.images[i]] = [p.images[i], p.images[i + 1]]; drawImgs(); mark(); } }, '→')))),
        p.images.length < 12 ? el('label', { class: 'upload' }, el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true, id: 'pUpload', onchange: async e => {
          const files = [...e.target.files].slice(0, 12 - p.images.length); e.target.value = '';
          for (const f of files) {
            msg.textContent = `Uploading ${f.name}…`;
            try { p.images.push(await uploadImage(f)); drawImgs(); mark(); msg.textContent = 'Photo uploaded. Press Save to publish it.'; }
            catch (err) { msg.textContent = friendly(err); msg.className = 'msg err'; }
          }
        } }), el('span', { text: '+ Add photos' })) : null);
    };
    drawImgs();

    // Colours
    const cols = el('div');
    const drawCols = () => {
      cols.replaceChildren(...p.colours.map((c, i) => el('div', { class: 'crow' },
        el('label', { class: 'cimg', title: 'Photo for this colour' }, c.image_url ? el('img', { src: imgUrl(c.image_url), alt: '' }) : 'Photo',
          el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', 'aria-label': `Photo for ${c.name || 'colour'}`, onchange: async e => {
            const f = e.target.files[0]; e.target.value = ''; if (!f) return;
            msg.textContent = 'Uploading photo…';
            try { c.image_url = await uploadImage(f); drawCols(); mark(); msg.textContent = 'Photo uploaded. Press Save to publish it.'; } catch (err) { msg.textContent = friendly(err); msg.className = 'msg err'; }
          } })),
        el('input', { class: 'inp', maxlength: '40', placeholder: 'Colour name', 'aria-label': 'Colour name', value: c.name, oninput: e => { c.name = e.target.value; mark(); } }),
        el('input', { type: 'color', value: c.hex, 'aria-label': 'Swatch colour', oninput: e => { c.hex = e.target.value; mark(); } }),
        el('select', { class: 'stsel cst', 'aria-label': 'Colour availability', onchange: e => { c.status = e.target.value; mark(); } }, Object.entries(STATUS).map(([k, t]) => el('option', { value: k, selected: k === c.status ? true : null, text: t }))),
        el('input', { class: 'inp cq', type: 'number', min: '0', placeholder: 'Qty', 'aria-label': 'Quantity in stock', value: c.stock_qty ?? '', oninput: e => { c.stock_qty = e.target.value === '' ? null : Math.max(0, Math.floor(+e.target.value)); mark(); } }),
        el('div', { class: 'crm', style: { display: 'flex', gap: '4px' } },
          c.image_url ? el('button', { class: 'sbtn', type: 'button', title: 'Remove photo', onclick: () => { c.image_url = null; drawCols(); mark(); } }, 'No photo') : null,
          el('button', { class: 'sbtn danger', type: 'button', 'aria-label': `Remove colour ${c.name}`, onclick: () => { p.colours.splice(i, 1); drawCols(); mark(); } }, 'Remove')))),
        el('button', { class: 'sbtn', type: 'button', style: { marginTop: '12px' }, onclick: () => { p.colours.push({ id: crypto.randomUUID(), name: '', hex: '#d4b392', image_url: null, status: 'in_stock', stock_qty: null, sort_order: p.colours.length + 1, _new: true }); drawCols(); mark(); cols.querySelectorAll('.crow .inp')[cols.querySelectorAll('.crow').length * 2 - 2]?.focus(); } }, '+ Add colour'));
    };
    drawCols();

    const saveBtn = el('button', { class: 'btn', type: 'button', id: 'pSave', text: isNew ? 'Create product' : 'Save changes' });
    saveBtn.addEventListener('click', async () => {
      p.name = p.name.trim(); p.slug = slugify(p.slug || p.name); slug.value = p.slug;
      const bad = !p.name ? 'Give the product a name.' : p.price !== null && (isNaN(p.price) || p.price < 0) ? 'Price must be a positive number.' : p.colours.some(c => !c.name.trim()) ? 'Every colour needs a name (or remove the empty one).' : new Set(p.colours.map(c => c.name.trim().toLowerCase())).size !== p.colours.length ? 'Two colours have the same name.' : '';
      if (bad) { msg.textContent = bad; msg.className = 'msg err'; return; }
      saveBtn.disabled = true; msg.textContent = 'Saving…'; msg.className = 'msg';
      const row = { name: p.name, slug: p.slug, category_id: p.category_id || null, description: p.description.trim(), details: p.details.trim(), price: p.price, status: p.status, stock_qty: p.stock_qty, featured: p.featured, new_arrival: p.new_arrival, best_seller: p.best_seller, sort_order: p.sort_order, images: p.images };
      try {
        let saved;
        if (isNew) { const r = await sb.from('products').insert(row).select('id').single(); if (r.error) throw r.error; saved = r.data.id; }
        else { const r = await sb.from('products').update(row).eq('id', p.id).select('id').single(); if (r.error) throw r.error; saved = p.id; }
        const keep = p.colours.map((c, i) => ({ id: c.id, product_id: saved, name: c.name.trim(), hex: c.hex, image_url: c.image_url || null, status: c.status, stock_qty: c.stock_qty, sort_order: i + 1 }));
        const gone = (orig?.colours || []).filter(c => !keep.some(k => k.id === c.id)).map(c => c.id);
        if (gone.length) { const r = await sb.from('product_colours').delete().in('id', gone); if (r.error) throw r.error; }
        if (keep.length) { const r = await sb.from('product_colours').upsert(keep, { onConflict: 'id' }); if (r.error) throw r.error; }
        const before = orig ? [...orig.images, ...orig.colours.map(c => c.image_url)] : [];
        await reload();
        const now = [...p.images, ...p.colours.map(c => c.image_url)];
        removeImages(before.filter(u => u && !now.includes(u))).catch(() => {});
        dirty = false; toast(isNew ? 'Product created' : 'Saved. The website is updated.');
        if (isNew) location.hash = '#product/' + saved; else { msg.textContent = 'Saved ✓'; msg.className = 'msg ok'; }
      } catch (e) { msg.textContent = friendly(e); msg.className = 'msg err'; }
      saveBtn.disabled = false;
    });

    return [
      top(isNew ? 'New product' : p.name, isNew ? 'Fill in the details and press Create.' : `Last updated ${orig.updated_at ? new Date(orig.updated_at).toLocaleString() : ''}`,
        el('a', { class: 'sbtn', href: '#products', text: '← All products' }),
        !isNew ? el('a', { class: 'sbtn', href: `../#/product/${encodeURIComponent(orig.slug)}`, target: '_blank', rel: 'noopener', text: 'View on website ↗' }) : null),
      el('div', { class: 'panel' }, el('h2', { text: 'Details' }),
        el('div', { class: 'form2' },
          field('Product name', name), field('Category', cat),
          field('Price (' + (D.settings.currency || 'MVR') + ')', price, 'Empty = “Price on request”'), field('Web address (slug)', slug, 'Used in the link: …/#/product/' + (p.slug || 'name')),
          el('div', { class: 'span2' }, field('Description', desc)),
          el('div', { class: 'span2' }, field('Fabric & care (optional)', det)))),
      el('div', { class: 'panel' }, el('h2', { text: 'Availability' }),
        el('div', { class: 'form2' }, field('Status', status, 'Out of stock and Coming soon can’t be ordered.'), field('Quantity in stock (optional)', qty, 'At 0 the product shows as Out of stock.'))),
      el('div', { class: 'panel' }, el('h2', { text: 'Photos' }), el('p', { class: 'muted', text: 'The first photo is the main one. Photos are resized automatically.' }), imgs),
      el('div', { class: 'panel' }, el('h2', { text: 'Colours & variants' }), el('p', { class: 'muted', text: 'Each colour can have its own photo, availability and quantity. Leave empty if colours vary (customers will ask).' }), cols),
      el('div', { class: 'panel' }, el('h2', { text: 'Show on homepage' }), el('div', { class: 'checks' }, flag('featured', 'Featured'), flag('new_arrival', 'New arrival'), flag('best_seller', 'Best seller'))),
      el('div', { class: 'savebar' }, msg, el('div', { style: { display: 'flex', gap: '8px' } }, !isNew ? el('button', { class: 'sbtn danger', type: 'button', onclick: () => deleteProduct(orig), text: 'Delete product' }) : null, saveBtn))
    ];
  };

  const pageCategories = () => {
    const list = el('div');
    const row = c => {
      const isNew = !c;
      const v = c ? { ...c } : { name: '', slug: '', description: '', sort_order: D.categories.length + 1 };
      const n = el('input', { maxlength: '60', value: v.name, placeholder: 'e.g. Jersey', oninput: e => { v.name = e.target.value; if (isNew) s.value = slugify(v.name); } });
      const s = el('input', { maxlength: '60', value: v.slug, placeholder: 'jersey' });
      const d = el('input', { maxlength: '400', value: v.description, placeholder: 'Short description (optional)' });
      const o = el('input', { type: 'number', value: v.sort_order, 'aria-label': 'Order' });
      const count = c ? D.products.filter(p => p.category_id === c.id).length : 0;
      const save = async () => {
        const body = { name: n.value.trim(), slug: slugify(s.value || n.value), description: d.value.trim(), sort_order: parseInt(o.value || '0', 10) };
        if (!body.name) { toast('Give the category a name'); return; }
        const r = isNew ? await sb.from('categories').insert(body) : await sb.from('categories').update(body).eq('id', c.id);
        if (r.error) { toast(friendly(r.error)); return; }
        await reload(); toast(isNew ? 'Category added' : 'Category saved'); show();
      };
      const del = async () => {
        if (!confirm(`Delete category “${c.name}”?${count ? ` Its ${count} product(s) will stay, without a category.` : ''}`)) return;
        const r = await sb.from('categories').delete().eq('id', c.id);
        if (r.error) { toast(friendly(r.error)); return; }
        await reload(); toast('Category deleted'); show();
      };
      return el('div', { class: 'catrow' }, field('Name', n), field('Slug', s), field('Order', o),
        el('div', { style: { display: 'flex', gap: '6px', paddingBottom: '14px' } }, el('button', { class: isNew ? 'btn' : 'sbtn', type: 'button', onclick: save, text: isNew ? 'Add' : 'Save' }), !isNew ? el('button', { class: 'sbtn danger', type: 'button', onclick: del, text: 'Delete' }) : null),
        el('div', { style: { gridColumn: '1/-1' } }, field(isNew ? 'Description' : `Description · ${count} product${count === 1 ? '' : 's'}`, d)));
    };
    list.append(...D.categories.map(row));
    return [top('Categories', 'Group your hijabs by fabric or style. Customers filter the shop by these.'),
      el('div', { class: 'panel' }, el('h2', { text: 'Add a category' }), row(null)),
      el('div', { class: 'panel' }, el('h2', { text: 'Your categories' }), D.categories.length ? list : el('p', { class: 'muted', text: 'No categories yet.' }))];
  };

  // Shared settings form builder
  const settingsForm = (fields, title, after) => {
    const s = { ...D.settings }; const msg = el('span', { class: 'msg', role: 'status' });
    const inputs = fields.map(([k, label, opt = {}]) => {
      let inp;
      if (opt.type === 'textarea') { inp = el('textarea', { maxlength: opt.max || '600' }); inp.value = s[k] || ''; }
      else if (opt.options) inp = el('select', {}, opt.options.map(([v, t]) => el('option', { value: v, selected: v === s[k] ? true : null, text: t })));
      else inp = el('input', { value: s[k] || '', maxlength: opt.max || '160', placeholder: opt.ph || '', inputmode: opt.mode || null, type: opt.inType || 'text' });
      inp.dataset.k = k; inp.addEventListener('input', () => { dirty = true; msg.textContent = 'Unsaved changes'; msg.className = 'msg'; });
      return el('div', { class: opt.wide ? 'span2' : '' }, field(label, inp, opt.hint));
    });
    const btn = el('button', { class: 'btn', type: 'button', text: 'Save' });
    btn.addEventListener('click', async () => {
      const body = {};
      inputs.forEach(w => { const i = w.querySelector('[data-k]'); body[i.dataset.k] = i.value.trim(); });
      if ('instagram_username' in body) body.instagram_username = body.instagram_username.replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/\/.*$/, '');
      if ('whatsapp_number' in body) body.whatsapp_number = body.whatsapp_number.replace(/\D/g, '');
      if ('bank_account_number' in body) body.bank_account_number = body.bank_account_number.replace(/\s+/g, ' ');
      if (body.bank_account_number && !/^[0-9A-Za-z -]{1,40}$/.test(body.bank_account_number)) { msg.textContent = 'The account number can only have letters, numbers, spaces and dashes.'; msg.className = 'msg err'; return; }
      if ('currency' in body && !body.currency) body.currency = 'MVR';
      if ('brand_name' in body && !body.brand_name) body.brand_name = 'Veilé Mv';
      for (const k of ['facebook_url', 'tiktok_url']) if (k in body && body[k] && !/^https:\/\//.test(body[k])) { msg.textContent = 'Social links must start with https://'; msg.className = 'msg err'; return; }
      if ('whatsapp_number' in body && body.whatsapp_number && body.whatsapp_number.length < 7) { msg.textContent = 'Enter the full WhatsApp number with country code, e.g. 9607771234.'; msg.className = 'msg err'; return; }
      btn.disabled = true; msg.textContent = 'Saving…';
      const { error } = await sb.from('settings').update(body).eq('id', 1);
      btn.disabled = false;
      if (error) { msg.textContent = /bank_|payment_note|schema cache|column/i.test(error.message || '') ? 'Bank transfer isn’t set up in the database yet. Run the bank transfer SQL in Supabase first.' : friendly(error); msg.className = 'msg err'; return; }
      await reload(); dirty = false; msg.textContent = 'Saved ✓'; msg.className = 'msg ok'; toast('Saved. The website is updated.');
      inputs.forEach(w => { const i = w.querySelector('[data-k]'); i.value = D.settings[i.dataset.k] ?? ''; });
    });
    return el('div', { class: 'panel' }, el('h2', { text: title }), el('div', { class: 'form2' }, inputs), after || null, el('div', { class: 'savebar' }, msg, btn));
  };

  const pageHomepage = () => {
    const prev = el('div', { class: 'hero-prev' });
    const drawPrev = () => prev.replaceChildren(imgUrl(D.settings.hero_image_url) ? el('img', { src: imgUrl(D.settings.hero_image_url), alt: 'Homepage banner' }) : mono('V'));
    drawPrev();
    const setHero = async url => {
      const old = D.settings.hero_image_url;
      const { error } = await sb.from('settings').update({ hero_image_url: url }).eq('id', 1);
      if (error) { toast(friendly(error)); return; }
      await reload(); show(); toast('Banner updated'); removeImages([old].filter(u => u && u !== url)).catch(() => {});
    };
    const heroPanel = el('div', { class: 'panel' }, el('h2', { text: 'Banner image' }), prev,
      el('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
        el('label', { class: 'btn', style: { position: 'relative' } }, 'Upload new banner', el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', id: 'heroUpload', style: { position: 'absolute', opacity: 0, width: '1px', height: '1px' }, onchange: async e => {
          const f = e.target.files[0]; e.target.value = ''; if (!f) return; toast('Uploading…', 10000);
          try { await setHero(await uploadImage(f, 'homepage')); } catch (err) { toast(friendly(err)); }
        } })),
        D.settings.hero_image_url !== 'img/shimmer-all.jpg' ? el('button', { class: 'sbtn', type: 'button', onclick: () => setHero('img/shimmer-all.jpg'), text: 'Use original photo' }) : null),
      el('p', { class: 'muted', style: { marginTop: '10px', fontSize: '14px' }, text: 'Portrait photos (taller than wide) look best.' }));

    const flags = [['featured', 'Featured'], ['new_arrival', 'New arrival'], ['best_seller', 'Best seller']];
    const table = el('table', { class: 'ftable' }, el('thead', {}, el('tr', {}, el('th', { text: 'Product' }), flags.map(([, t]) => el('th', { class: 'c', text: t })))),
      el('tbody', {}, D.products.map(p => el('tr', {}, el('td', { text: p.name }), flags.map(([k, t]) => el('td', { class: 'c' }, el('input', { type: 'checkbox', 'aria-label': `${t}: ${p.name}`, checked: p[k] ? true : null, onchange: async e => {
        const v = e.target.checked; e.target.disabled = true;
        const { error } = await sb.from('products').update({ [k]: v }).eq('id', p.id);
        e.target.disabled = false;
        if (error) { e.target.checked = !v; toast(friendly(error)); return; }
        p[k] = v; toast(`${p.name} ${v ? 'added to' : 'removed from'} ${t.toLowerCase()}s`);
      } })))))));

    return [top('Homepage', 'Banner, welcome text, announcement and which products appear on the homepage.'),
      el('div', { class: 'grid2' },
        settingsForm([
          ['announcement', 'Announcement bar', { wide: true, hint: 'Shown at the very top of every page. Leave empty to hide.', ph: 'e.g. New Zera prints just arrived ♡' }],
          ['hero_title', 'Banner heading', { max: '80' }], ['tagline', 'Tagline', { max: '120' }],
          ['hero_text', 'Banner text', { type: 'textarea', max: '400', wide: true }],
          ['intro_title', 'Introduction heading', { max: '80', wide: true }],
          ['intro_text', 'Introduction text', { type: 'textarea', max: '1200', wide: true }]
        ], 'Text'),
        heroPanel),
      el('div', { class: 'panel' }, el('h2', { text: 'Homepage sections' }), el('p', { class: 'muted', text: 'Tick products to show them in each homepage section. Empty sections are hidden. Changes save instantly.' }), el('div', { style: { overflowX: 'auto' } }, table))];
  };

  const pageSettings = () => {
    const p1 = el('input', { type: 'password', autocomplete: 'new-password', minlength: '10' });
    const pmsg = el('span', { class: 'msg', role: 'status' });
    return [top('Settings', 'Contact details, ordering and brand information.'),
      settingsForm([
        ['whatsapp_number', 'WhatsApp number', { mode: 'tel', ph: '960 7xx xxxx', hint: 'With country code, digits only (e.g. 9607771234). Leave empty to order via Instagram only.' }],
        ['instagram_username', 'Instagram username', { ph: 'veile.mv' }],
        ['order_channel', 'Order buttons', { options: [['both', 'WhatsApp and Instagram'], ['whatsapp', 'WhatsApp only'], ['instagram', 'Instagram only']] }],
        ['currency', 'Currency', { max: '8' }],
        ['phone', 'Phone (shown in footer)', { max: '30', mode: 'tel' }], ['email', 'Email (shown in footer)', { max: '120', inType: 'email' }],
        ['location', 'Location', { max: '160', ph: 'e.g. Malé, Maldives', wide: true }],
        ['delivery_info', 'Delivery information', { type: 'textarea', wide: true, hint: 'Shown on product pages and in “How to order”.' }]
      ], 'Ordering & contact'),
      settingsForm([
        ['bank_name', 'Bank', { max: '80', ph: 'Bank of Maldives' }],
        ['bank_account_name', 'Account name', { max: '80' }],
        ['bank_account_number', 'Account number', { max: '40', mode: 'numeric', hint: 'Leave empty to hide bank transfer on the website.' }],
        ['payment_note', 'Payment instructions', { type: 'textarea', max: '400', wide: true, hint: 'Optional. Shown under the bank details. If empty: “Please transfer after we confirm your order, then send the transfer slip in the chat.”' }]
      ], 'Bank transfer payment'),
      settingsForm([
        ['brand_name', 'Brand name', { max: '60' }], ['facebook_url', 'Facebook link', { ph: 'https://facebook.com/…' }],
        ['tiktok_url', 'TikTok link', { ph: 'https://tiktok.com/@…' }], ['brand_description', 'Brand description (footer)', { type: 'textarea', wide: true }]
      ], 'Brand'),
      el('div', { class: 'panel' }, el('h2', { text: 'Your account' }), el('p', { class: 'muted', text: 'Signed in as ' + user.email }),
        el('div', { class: 'form2' }, field('New password', p1, 'At least 10 characters')),
        el('div', { style: { display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' } },
          el('button', { class: 'sbtn', type: 'button', onclick: async () => {
            if (p1.value.length < 10) { pmsg.textContent = 'Use at least 10 characters.'; return; }
            const { error } = await sb.auth.updateUser({ password: p1.value });
            pmsg.textContent = error ? friendly(error) : 'Password changed ✓'; p1.value = '';
          }, text: 'Change password' }), pmsg))];
  };


  // ---------- Orders (placed online, paid by bank transfer) ----------
  const OSTAT = { awaiting_payment: 'Waiting for payment', slip_received: 'Slip received', paid: 'Paid', shipped: 'Shipped', completed: 'Delivered', cancelled: 'Cancelled' };
  const OF = { show: 'open', q: '' };
  let ORD = null, ordErr = '';
  const loadOrders = async () => {
    const { data, error } = await sb.from('orders').select('*, order_items(*)').order('created_at', { ascending: false }).limit(300);
    if (error) { ordErr = /relation .*orders|does not exist|schema cache/i.test(error.message || '') ? 'missing' : friendly(error); ORD = []; return; }
    ordErr = ''; ORD = data;
  };
  const openOrders = () => (ORD || []).filter(o => o.status === 'awaiting_payment' || o.status === 'slip_received' || o.status === 'paid');
  const pageOrders = () => {
    const list = el('div');
    if (ORD === null) { loadOrders().then(() => { if (routeA().page === 'orders') show(); }); return [top('Orders'), el('p', { class: 'muted', text: 'Loading orders…' })]; }
    if (ordErr === 'missing') return [top('Orders'), el('div', { class: 'panel' }, el('h2', { text: 'Online orders aren’t switched on yet' }), el('p', { class: 'muted', text: 'Run the “online orders” SQL in Supabase (SQL Editor), then reload this page.' }))];
    const q = el('input', { class: 'inp', type: 'search', placeholder: 'Search order no., name or phone', 'aria-label': 'Search orders', value: OF.q, oninput: e => { OF.q = e.target.value; draw(); } });
    const fs = el('select', { class: 'inp', 'aria-label': 'Show', onchange: e => { OF.show = e.target.value; draw(); } },
      [['open', 'To do (unpaid, slip, paid)'], ['', 'All orders'], ...Object.entries(OSTAT)].map(([v, t]) => el('option', { value: v, text: t, selected: OF.show === v ? true : null })));
    const money2 = (v, c) => money(v, c || D.settings.currency);
    const card = o => {
      const items = o.order_items || [];
      const amount = o.has_unpriced ? `${money2(o.subtotal, o.currency)} + items to price` : money2(o.subtotal, o.currency);
      const sel = el('select', { class: 'stsel', 'aria-label': 'Order status', disabled: o.status === 'cancelled' ? true : null, onchange: async e => {
        const v = e.target.value;
        if (v === 'cancelled' && !confirm(`Cancel order ${o.order_no}? Its ${items.reduce((n, i) => n + i.qty, 0)} piece(s) go back into stock. This can’t be undone.`)) { e.target.value = o.status; return; }
        const { error } = await sb.from('orders').update({ status: v }).eq('id', o.id);
        if (error) { toast(friendly(error)); e.target.value = o.status; return; }
        o.status = v; toast(`${o.order_no}: ${OSTAT[v]}`);
        if (v === 'cancelled') { try { await reload(); } catch {} }
        draw();
      } }, Object.entries(OSTAT).map(([k, t]) => el('option', { value: k, text: t, selected: k === o.status ? true : null })));
      const phoneDigits = o.phone.replace(/\D/g, ''), wa = phoneDigits.length <= 7 ? '960' + phoneDigits : phoneDigits;
      const note = el('textarea', { class: 'inp onote', maxlength: '1000', rows: '2', placeholder: 'Private note (only admins see this)' }); note.value = o.admin_note || '';
      const saveNote = el('button', { class: 'sbtn', type: 'button', onclick: async () => {
        const { error } = await sb.from('orders').update({ admin_note: note.value.trim() }).eq('id', o.id);
        if (error) return toast(friendly(error)); o.admin_note = note.value.trim(); toast('Note saved');
      } }, 'Save note');
      return el('article', { class: 'panel ocard st-' + o.status },
        el('div', { class: 'ohead' },
          el('div', {}, el('h3', { text: o.order_no }), el('small', { class: 'muted', text: new Date(o.created_at).toLocaleString() })),
          el('span', { class: 'ostag', text: OSTAT[o.status] }), sel),
        el('div', { class: 'obody' },
          el('div', { class: 'ocust' },
            el('b', { text: o.customer_name }),
            el('div', {}, el('a', { href: 'tel:' + o.phone.replace(/[^\d+]/g, ''), text: o.phone }), ' · ', el('a', { href: `https://wa.me/${wa}?text=${encodeURIComponent(`Hi ${o.customer_name}! About your Veilé order ${o.order_no}: `)}`, target: '_blank', rel: 'noopener', text: 'WhatsApp' })),
            el('p', { text: o.address }), o.note ? el('p', { class: 'muted' }, el('i', { text: '“' + o.note + '”' })) : null),
          el('div', { class: 'oitems' },
            items.map(i => el('div', {}, el('span', { text: `${i.product_name}${i.colour_name ? ' · ' + i.colour_name : ''} × ${i.qty}` }), el('span', { text: i.unit_price !== null ? money2(i.unit_price * i.qty, o.currency) : 'to price' }))),
            el('div', { class: 'otot' }, el('span', { text: 'Total' }), el('b', { text: amount })))),
        el('div', { class: 'ofoot' },
          o.slip_path ? el('button', { class: 'sbtn', type: 'button', onclick: async () => {
            const w = window.open('', '_blank');
            const { data, error } = await sb.storage.from('payment-slips').createSignedUrl(o.slip_path, 600);
            if (error || !data) { w?.close(); return toast(friendly(error)); }
            if (w) w.location = data.signedUrl; else location.href = data.signedUrl;
          } }, '🧾 View transfer slip') : el('span', { class: 'muted', text: o.status === 'awaiting_payment' ? 'No slip yet' : '' }),
          el('div', { class: 'onotew' }, note, saveNote)));
    };
    const draw = () => {
      const term = OF.q.trim().toLowerCase();
      const rows = ORD.filter(o => (OF.show === 'open' ? ['awaiting_payment', 'slip_received', 'paid'].includes(o.status) : !OF.show || o.status === OF.show)
        && (!term || [o.order_no, o.customer_name, o.phone].some(x => (x || '').toLowerCase().includes(term))));
      list.replaceChildren(...(rows.length ? rows.map(card) : [el('div', { class: 'panel' }, el('p', { class: 'muted', text: ORD.length ? 'No orders match.' : 'No orders yet. When a customer checks out on the website, the order appears here.' }))]));
    };
    draw();
    const cnt = s => ORD.filter(o => o.status === s).length;
    return [top('Orders', 'Orders placed on the website. Check the slip against your bank app, then mark the order Paid, then Shipped. Cancelling puts the pieces back in stock.',
      el('button', { class: 'sbtn', type: 'button', onclick: async () => { await loadOrders(); show(); toast('Orders refreshed'); } }, '↻ Refresh')),
      el('div', { class: 'stats' },
        el('div', { class: 'stat soon' }, el('b', { text: cnt('slip_received') }), el('span', { text: 'Slips to check' })),
        el('div', { class: 'stat' }, el('b', { text: cnt('awaiting_payment') }), el('span', { text: 'Waiting for payment' })),
        el('div', { class: 'stat in' }, el('b', { text: cnt('paid') }), el('span', { text: 'Paid, to send' })),
        el('div', { class: 'stat' }, el('b', { text: cnt('shipped') }), el('span', { text: 'Shipped' }))),
      el('div', { class: 'bar' }, q, fs), list];
  };

  // ---------- Inventory: how many pieces of each colour are on hand ----------
  const LOW = 3;
  const INV = { pending: new Map(), filter: { q: '', cat: '', show: '' } };
  const countOf = items => items.reduce((n, x) => n + (x.stock_qty || 0), 0);
  // The rows that hold a count: a product's colours, or the product itself when it has no colours.
  const stockRows = p => p.colours.length ? [...p.colours].sort((a, b) => a.sort_order - b.sort_order).map(c => ({ kind: 'colour', p, c, obj: c })) : [{ kind: 'product', p, c: null, obj: p }];
  const rowState = r => {
    const q = r.obj.stock_qty;
    if (r.obj.status === 'coming_soon') return 'soon';
    if (q === null || q === undefined) return 'none';
    if (q === 0) return 'out';
    return q <= LOW ? 'low' : 'ok';
  };
  const STATE_TXT = { ok: 'In stock', low: 'Low', out: 'Sold out', none: 'Not counted', soon: 'Coming soon' };
  const saveCount = (r, onDone) => {
    const key = r.obj.id;
    clearTimeout(INV.pending.get(key));
    INV.pending.set(key, setTimeout(async () => {
      const q = r.obj.stock_qty, patch = { stock_qty: q };
      // Adding stock to something marked "Out of stock" makes it orderable again.
      if (q > 0 && r.obj.status === 'out_of_stock') patch.status = 'in_stock';
      const { error } = await sb.from(r.kind === 'colour' ? 'product_colours' : 'products').update(patch).eq('id', key);
      INV.pending.delete(key);
      if (error) { toast(friendly(error)); try { await reload(); } catch {} show(); return; }
      if (patch.status) r.obj.status = patch.status;
      onDone();
    }, 500));
  };

  const pageInventory = () => {
    const F = INV.filter;
    const list = el('div');
    const stats = el('div', { class: 'stats inv' });
    const q = el('input', { class: 'inp', type: 'search', placeholder: 'Search product or colour', 'aria-label': 'Search', value: F.q, oninput: e => { F.q = e.target.value; draw(); } });
    const fc = el('select', { class: 'inp', 'aria-label': 'Category', onchange: e => { F.cat = e.target.value; draw(); } },
      el('option', { value: '', text: 'All categories' }), D.categories.map(c => el('option', { value: c.id, text: c.name, selected: F.cat === c.id ? true : null })));
    const fs = el('select', { class: 'inp', 'aria-label': 'Show', onchange: e => { F.show = e.target.value; draw(); } },
      [['', 'Everything'], ['low', `Low (${LOW} or fewer)`], ['out', 'Sold out'], ['none', 'Not counted yet']].map(([v, t]) => el('option', { value: v, text: t, selected: F.show === v ? true : null })));

    const drawStats = () => {
      const rows = D.products.flatMap(stockRows), st = rows.map(rowState);
      stats.replaceChildren(
        el('div', { class: 'stat' }, el('b', { text: countOf(rows.map(r => r.obj)) }), el('span', { text: 'Hijabs in stock' })),
        el('button', { class: 'stat soon', type: 'button', onclick: () => { F.show = 'low'; fs.value = 'low'; draw(); } }, el('b', { text: st.filter(s => s === 'low').length }), el('span', { text: 'Running low' })),
        el('button', { class: 'stat out', type: 'button', onclick: () => { F.show = 'out'; fs.value = 'out'; draw(); } }, el('b', { text: st.filter(s => s === 'out').length }), el('span', { text: 'Sold out' })),
        el('button', { class: 'stat', type: 'button', onclick: () => { F.show = 'none'; fs.value = 'none'; draw(); } }, el('b', { text: st.filter(s => s === 'none').length }), el('span', { text: 'Not counted' })));
    };

    const stepper = (r, refresh) => {
      const inp = el('input', { class: 'qn', type: 'number', min: '0', max: '99999', step: '1', inputmode: 'numeric', placeholder: '?', 'aria-label': `How many ${r.c ? r.c.name : r.p.name}`, value: r.obj.stock_qty ?? '' });
      const set = v => {
        r.obj.stock_qty = v; inp.value = v ?? ''; minus.disabled = !(v > 0);
        refresh(); saveCount(r, () => { tick.classList.add('on'); clearTimeout(tick.t); tick.t = setTimeout(() => tick.classList.remove('on'), 1400); });
      };
      const minus = el('button', { class: 'qb', type: 'button', 'aria-label': 'One less', disabled: !(r.obj.stock_qty > 0) ? true : null, onclick: () => set(Math.max(0, (r.obj.stock_qty || 0) - 1)) }, '−');
      const plus = el('button', { class: 'qb', type: 'button', 'aria-label': 'One more', onclick: () => set(Math.min(99999, (r.obj.stock_qty || 0) + 1)) }, '+');
      inp.addEventListener('change', () => { const t = inp.value.trim(); set(t === '' ? null : Math.min(99999, Math.max(0, Math.floor(+t) || 0))); });
      inp.addEventListener('focus', () => inp.select());
      const tick = el('span', { class: 'tick', 'aria-hidden': 'true', text: '✓' });
      return el('div', { class: 'qstep' }, minus, inp, plus, tick);
    };

    const draw = () => {
      drawStats();
      const term = F.q.trim().toLowerCase();
      const cats = [...D.categories.map(c => ({ id: c.id, name: c.name })), { id: null, name: 'No category' }].filter(c => !F.cat || c.id === F.cat);
      const out = [];
      for (const cat of cats) {
        const prods = D.products.filter(p => (p.category_id || null) === cat.id);
        if (!prods.length) continue;
        const blocks = [];
        for (const p of prods) {
          let rows = stockRows(p);
          const hitP = !term || p.name.toLowerCase().includes(term) || cat.name.toLowerCase().includes(term);
          rows = rows.filter(r => (hitP || (r.c && r.c.name.toLowerCase().includes(term))) && (!F.show || rowState(r) === F.show));
          if (!rows.length) continue;
          const pTotal = el('span', { class: 'ptot' });
          const setPTotal = () => { const all = stockRows(p).map(x => x.obj); pTotal.textContent = all.some(x => x.stock_qty !== null) ? `${countOf(all)} in stock` : 'Not counted yet'; };
          setPTotal();
          const lines = rows.map(r => {
            const tag = el('span');
            const setTag = () => { const s = rowState(r); tag.className = 'tag st-' + s; tag.textContent = STATE_TXT[s]; };
            setTag();
            const sw = r.c ? el('span', { class: 'sw', style: { background: r.c.hex || '#d4b392' } }, imgUrl(r.c.image_url) ? el('img', { src: imgUrl(r.c.image_url), alt: '', loading: 'lazy' }) : null) : thumb(p);
            return el('div', { class: 'irow' }, sw,
              el('div', { class: 'iname' }, el('b', { text: r.c ? r.c.name : 'All pieces' }), tag),
              stepper(r, () => { setTag(); setPTotal(); drawStats(); catTotal(); }));
          });
          blocks.push(el('div', { class: 'iprod' },
            el('div', { class: 'ihead' }, el('div', {}, el('h3', { text: p.name }), pTotal),
              el('a', { class: 'sbtn', href: '#product/' + p.id, text: p.colours.length ? 'Edit' : '+ Add colours' })),
            p.colours.length && p.stock_qty !== null ? el('p', { class: 'inote' }, `A whole-product count of ${p.stock_qty} is also set. `, el('button', { class: 'linkb', type: 'button', onclick: async () => {
              const { error } = await sb.from('products').update({ stock_qty: null }).eq('id', p.id);
              if (error) return toast(friendly(error)); p.stock_qty = null; toast('Now counted by colour'); draw();
            }, text: 'Count by colour only' })) : null,
            lines));
        }
        if (!blocks.length) continue;
        const ct = el('span', { class: 'ctot' });
        const catTotal = () => { ct.textContent = `${countOf(prods.flatMap(stockRows).map(r => r.obj))} pieces`; };
        catTotal();
        out.push(el('section', { class: 'panel icat' }, el('div', { class: 'ihead' }, el('h2', { text: cat.name }), ct), blocks));
      }
      list.replaceChildren(...(out.length ? out : [el('div', { class: 'panel' }, el('p', { class: 'muted', text: 'Nothing matches. Try another search or filter.' }))]));
    };
    draw();
    return [
      top('Inventory', `Tap − when you sell a hijab, + when new stock arrives. It saves by itself. At 0 a colour shows “Out of stock” and can’t be ordered.`),
      stats, el('div', { class: 'bar' }, q, fc, fs), list];
  };

  // ---------- Render ----------
  const show = () => {
    if (!user || !D) return;
    const r = routeA();
    if (r.page !== show.lastPage && ['dashboard', 'orders', 'inventory'].includes(r.page)) {
      show.lastPage = r.page;
      // Orders change stock, so fetch fresh numbers whenever one of these pages is opened.
      Promise.all([reload().catch(() => {}), loadOrders()]).then(() => { if (routeA().page === r.page && !dirty) show(); });
    } else if (r.page !== show.lastPage) show.lastPage = r.page;
    const content = r.page === 'orders' ? pageOrders() : r.page === 'inventory' ? pageInventory() : r.page === 'products' ? pageProducts() : r.page === 'product' ? pageProduct(r.id) : r.page === 'categories' ? pageCategories() : r.page === 'homepage' ? pageHomepage() : r.page === 'settings' ? pageSettings() : pageDashboard();
    root.replaceChildren(shell(content));
    document.title = `${NAV.find(n => n[0] === r.page)?.[1] || 'Product'} · Veilé admin`;
    scrollTo(0, 0); dirty = false;
  };
  let lastHash = location.hash;
  addEventListener('hashchange', () => {
    if (dirty && !confirm('You have unsaved changes. Leave without saving?')) { history.replaceState(null, '', lastHash); return; }
    lastHash = location.hash; show();
  });
  addEventListener('beforeunload', e => { if (dirty || INV.pending.size) { e.preventDefault(); e.returnValue = ''; } });

  const start = async () => {
    if (recovering) return recoveryScreen();
    const { data } = await sb.auth.getSession();
    user = data.session?.user || null;
    if (!user) return loginScreen();
    const { data: adm, error } = await sb.from('admins').select('user_id').eq('user_id', user.id).maybeSingle();
    if (error) return loginScreen(friendly(error));
    if (!adm) return notAdminScreen();
    try { await reload(); } catch (e) { root.replaceChildren(el('div', { class: 'center-screen' }, el('p', { class: 'err', text: friendly(e) }), el('button', { class: 'btn', type: 'button', onclick: start, text: 'Try again' }))); return; }
    show();
  };

  if (!sb) {
    root.replaceChildren(el('div', { class: 'center-screen' }, el('div', { class: 'login' }, el('img', { src: '../img/logo-lily.png', alt: '' }), el('h1', { text: 'Almost ready' }),
      el('p', { class: 'muted', text: 'The admin dashboard isn’t connected to a database yet. Add your Supabase project URL and anon key to js/config.js (see README.md), then reload this page.' }))));
    return;
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register(new URL('sw.js', V.ROOT).href).catch(() => {});
  let started = false;
  sb.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') { recovering = true; recoveryScreen(); return; }
    if (event === 'SIGNED_OUT') { user = null; D = null; loginScreen(); return; }
    if (event === 'SIGNED_IN' && !user) setTimeout(start, 0);
    if (event === 'INITIAL_SESSION' && !started) { started = true; setTimeout(start, 0); }
  });
})();
