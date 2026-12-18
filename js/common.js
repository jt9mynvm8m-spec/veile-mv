// Shared helpers for the shop and the admin dashboard.
(() => {
  const script = document.currentScript;
  const ROOT = new URL('..', script.src);          // the website's root folder, wherever it is hosted
  const CFG = window.VEILE_CONFIG || {};
  const configured = !!(CFG.supabaseUrl && CFG.supabaseAnonKey && !/YOUR-/.test(CFG.supabaseUrl + CFG.supabaseAnonKey));

  let client = null;
  const sb = () => {
    if (!configured) return null;
    if (!client) client = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'veile-admin-auth' }
    });
    return client;
  };

  // Image addresses are either uploaded photos (full URL) or the site's own photos (img/...).
  const imgUrl = u => {
    if (!u || typeof u !== 'string') return '';
    if (/^https?:\/\//.test(u)) return u;
    if (/^img\/[\w./-]+$/.test(u)) return new URL(u, ROOT).href;
    return '';
  };
  const safeLink = u => (typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u)) ? u : '';

  // ---------- Availability ----------
  const STATUS = { in_stock: 'In stock', out_of_stock: 'Out of stock', coming_soon: 'Coming soon' };
  const productStatus = p => {
    if (p.status !== 'in_stock') return p.status;
    if (p.stock_qty === 0) return 'out_of_stock';
    const cs = p.colours || [];
    if (cs.length) {
      const st = cs.map(c => colourOwnStatus(c));
      if (!st.includes('in_stock')) return st.includes('coming_soon') ? 'coming_soon' : 'out_of_stock';
    }
    return 'in_stock';
  };
  const colourOwnStatus = c => c.status !== 'in_stock' ? c.status : (c.stock_qty === 0 ? 'out_of_stock' : 'in_stock');
  const colourStatus = (p, c) => p.status !== 'in_stock' ? p.status : (p.stock_qty === 0 ? 'out_of_stock' : colourOwnStatus(c));

  // ---------- Formatting ----------
  const money = (v, cur) => {
    if (v === null || v === undefined || v === '' || isNaN(+v)) return '';
    const n = +v;
    return `${cur || 'MVR'} ${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
  };
  const slugify = s => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'item';

  // Tiny DOM builder: el('div', {class:'x', onclick:fn}, child, 'text', ...). Text is always set as text.
  const el = (tag, attrs, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
      else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else if (k === 'dataset') Object.assign(n.dataset, v);
      else if (v === true) n.setAttribute(k, '');
      else n.setAttribute(k, v);
    }
    for (const k of kids.flat(Infinity)) if (k !== null && k !== undefined && k !== false) n.append(k.nodeType ? k : String(k));
    return n;
  };

  // ---------- Data ----------
  const SELECT_PRODUCTS = 'id,slug,name,category_id,description,details,price,status,stock_qty,featured,new_arrival,best_seller,sort_order,images,created_at,updated_at,product_colours(id,name,hex,image_url,status,stock_qty,sort_order)';
  const shape = (settings, categories, products) => ({
    settings: settings || {},
    categories: (categories || []).slice().sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)),
    products: (products || []).map(p => ({
      ...p,
      images: Array.isArray(p.images) ? p.images : [],
      colours: (p.product_colours || p.colours || []).slice().sort((a, b) => a.sort_order - b.sort_order)
    })).sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
  });
  const loadCatalogue = async () => {
    const c = sb();
    if (!c) {
      const f = window.VEILE_FALLBACK;
      if (!f) throw new Error('not-configured');
      return { ...shape(f.settings, f.categories, f.products), source: 'built-in' };
    }
    const [s, cats, prods] = await Promise.all([
      c.from('settings').select('*').eq('id', 1).maybeSingle(),
      c.from('categories').select('*'),
      c.from('products').select(SELECT_PRODUCTS)
    ]);
    const err = s.error || cats.error || prods.error;
    if (err) throw err;
    return { ...shape(s.data, cats.data, prods.data), source: 'live' };
  };

  window.Veile = { ROOT, CFG, configured, sb, imgUrl, safeLink, STATUS, productStatus, colourStatus, colourOwnStatus, money, slugify, el, loadCatalogue, SELECT_PRODUCTS, shape };
})();
