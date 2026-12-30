import { el, api, photoUrl, portrait } from './common.js';

const app = document.getElementById('app'), toastBox = document.getElementById('toast');
let data, me, tab = 'players', search = '';

const toast = (message, bad) => {
  toastBox.textContent = message; toastBox.className = 'show' + (bad ? ' bad' : '');
  clearTimeout(toast.t); toast.t = setTimeout(() => toastBox.className = '', bad ? 6000 : 2500);
};

// ---------- Passwords ----------
// Stretch the password on this device; only the result is sent (see src/worker.js).
const stretch = async (user, password) => {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('a-crew-v1:' + user.trim().toLowerCase()), iterations: 600000 }, base, 256);
  return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
};
const checkNew = (a, b) => {
  if (a.length < 10) throw new Error('Please use a password of at least 10 characters.');
  if (a !== b) throw new Error('The two passwords are not the same.');
};

// ---------- Form building ----------
let uid = 0;
const field = (label, input, hint) => {
  input.id ||= 'f' + ++uid;
  const h = hint && el('small', { id: input.id + 'h' }, hint);
  if (h) input.setAttribute('aria-describedby', h.id);
  return el('div', { class: 'field' }, el('label', { for: input.id }, label), input, h);
};
const input = (name, value, attrs) => el('input', { name, value: value ?? '', ...attrs });
const number = (name, value, attrs) => el('input', { name, type: 'number', inputmode: 'numeric', min: 0, max: 9999, step: 1, value: value ?? '', ...attrs });

// A form that shows its own errors, blocks double-clicks and reports what happened.
const form = (kids, onsave, { label = 'Save', done, extra } = {}) => {
  const err = el('p', { class: 'error', role: 'alert' });
  const btn = el('button', { class: 'btn', type: 'submit' }, label);
  const f = el('form', { onsubmit: async e => {
    e.preventDefault();
    if (btn.disabled) return;
    err.textContent = ''; btn.disabled = true; btn.textContent = 'Please wait…';
    try { await onsave(f.elements, f); if (done) toast(done); }
    catch (x) { if (x.status === 401 && me) return signedOut(); err.textContent = x.message; }
    finally { btn.disabled = false; btn.textContent = label; }
  } }, kids, err, el('div', { class: 'actions' }, btn, extra));
  return f;
};
const dialog = (title, make) => {
  const d = el('dialog', { 'aria-label': title, onclose: () => d.remove() });
  const close = () => d.close();
  d.append(el('header', {}, el('h2', {}, title), el('button', { class: 'x', type: 'button', 'aria-label': 'Close', onclick: close }, '×')), make(close));
  document.body.append(d); d.showModal();
  return d;
};
const cancel = close => el('button', { class: 'btn ghost', type: 'button', onclick: close }, 'Cancel');
const confirmDelete = (title, message, action, done) => dialog(title, close => {
  const f = form(el('p', {}, message), async () => { await action(); close(); await reload(); }, { label: title, done, extra: cancel(close) });
  f.querySelector('.btn').classList.add('danger');
  return f;
});

// ---------- Photos ----------
// Shrinks and crops the chosen photo on this device, so uploads are quick even from a phone.
const shrink = async file => {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error("That file couldn't be opened as a photo. Please use a JPG, PNG or WebP."); });
  const c = document.createElement('canvas'), k = Math.min(1, bmp.width / 800, bmp.height / 1000);   // 4:5, never enlarged
  c.width = Math.max(1, Math.round(800 * k)); c.height = Math.max(1, Math.round(1000 * k));
  const s = Math.max(c.width / bmp.width, c.height / bmp.height), w = bmp.width * s, h = bmp.height * s;
  const g = c.getContext('2d'); g.fillStyle = '#1f2222'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, (c.width - w) / 2, (c.height - h) * .3, w, h);
  const [type, data] = c.toDataURL('image/jpeg', .84).slice(5).split(';base64,');
  return { type, data };
};
// Returns {node, value}: value() is undefined (unchanged), null (removed) or the new photo.
const photoPicker = (current, blank) => {
  let value;
  const view = el('div', { class: 'pick-view' });
  const status = el('small', {});
  const file = el('input', { type: 'file', accept: 'image/*', class: 'sr', onchange: async () => {
    if (!file.files[0]) return;
    status.textContent = 'Preparing photo…';
    try { value = await shrink(file.files[0]); status.textContent = 'New photo ready. Press save to keep it.'; draw(); }
    catch (e) { status.textContent = e.message; }
    file.value = '';
  } });
  const choose = el('button', { class: 'btn ghost', type: 'button', onclick: () => file.click() });
  const remove = el('button', { class: 'text', type: 'button', onclick: () => { value = null; status.textContent = 'Photo will be removed when you save.'; draw(); } }, 'Remove photo');
  const draw = () => {
    const src = value ? `data:${value.type};base64,${value.data}` : value === null ? null : photoUrl(current);
    view.replaceChildren(src ? el('img', { src, alt: '' }) : blank());
    choose.textContent = src ? 'Change photo' : 'Choose photo'; remove.hidden = !src;
  };
  draw();
  return { node: el('div', { class: 'field pick' }, el('span', { class: 'label' }, 'Photo (optional)'), view, el('div', {}, file, choose, remove, status)), value: () => value };
};

// ---------- Loading ----------
const reload = async () => {
  data = await api('GET', 'data');
  render();
};
const signedOut = () => { me = null; document.querySelectorAll('dialog').forEach(d => d.close()); login('You were signed out. Please sign in again.'); };

// ---------- Sign in ----------
const authPage = (title, note, ...kids) => app.replaceChildren(el('main', { class: 'auth' }, el('a', { class: 'brand', href: '/' }, el('img', { src: '/img/icon.svg', alt: '' }), 'A CREW'), el('h1', {}, title), note && el('p', { class: 'note' }, note), kids));
const enter = async r => { me = r.username; tab = 'players'; await reload(); };
const login = note => authPage('Admin login', note, form([
  field('Username', input('username', '', { autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true })),
  field('Password', input('password', '', { type: 'password', autocomplete: 'current-password', required: true }))
], async f => enter(await api('POST', 'login', { username: f.username.value, key: await stretch(f.username.value, f.password.value) })), { label: 'Sign in' }),
  el('button', { class: 'text', onclick: recover }, 'First time here, or forgot your password?'));
const recover = () => authPage('Set your password', 'Enter the private recovery code for this website, then choose your username and password. If the username already exists, its password is replaced.', form([
  field('Recovery code', input('code', '', { autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', required: true })),
  field('Username', input('username', '', { autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true }), '3 to 30 letters, numbers, dots or dashes.'),
  ...newPassword()
], async f => {
  checkNew(f.password.value, f.again.value);
  await enter(await api('POST', 'recover', { code: f.code.value, username: f.username.value, key: await stretch(f.username.value, f.password.value) }));
}, { label: 'Save and sign in' }), el('button', { class: 'text', onclick: () => login() }, 'Back to login'));
const newPassword = () => [
  field('New password', input('password', '', { type: 'password', autocomplete: 'new-password', required: true }), 'At least 10 characters.'),
  field('New password again', input('again', '', { type: 'password', autocomplete: 'new-password', required: true }))];

// ---------- Players ----------
const pending = new Map();                                  // unsent + / − clicks, by player and statistic
const flush = async key => {
  const job = pending.get(key);
  if (!job || job.busy) return;
  clearTimeout(job.timer); job.busy = true;
  const sent = job.value;
  try {
    await api('PUT', `players/${job.id}/stats`, { [job.stat]: sent }, { keepalive: true });
    job.busy = false;
    if (job.value !== sent) return flush(key);              // clicked again while saving
    pending.delete(key);
    if (!pending.size) { await refreshRows(); toast('Saved'); }
  } catch (e) {
    pending.delete(key);
    if (e.status === 401) return signedOut();
    toast(e.message, true); await reload().catch(() => {});
  }
};
addEventListener('pagehide', () => { for (const k of pending.keys()) flush(k); });

// Update the numbers in place: redrawing the list would wipe a number being typed in another row.
let shown = [];
const refreshRows = async () => {
  data = await api('GET', 'data');
  const fresh = new Map(data.players.map(p => [p.id, p]));
  for (const p of shown) {
    Object.assign(p, fresh.get(p.id));
    for (const stat of ['goals', 'wins']) {
      const box = document.getElementById(`s-${p.id}-${stat}`);
      if (box && box !== document.activeElement && !pending.has(`${p.id}:${stat}`)) box.value = p[stat];
    }
  }
};
const stepper = (p, stat, label) => {
  const key = `${p.id}:${stat}`;
  const box = el('input', { type: 'number', inputmode: 'numeric', min: 0, max: 9999, step: 1, value: pending.get(key)?.value ?? p[stat], 'aria-label': `${label} for ${p.name}`, id: `s-${p.id}-${stat}` });
  const set = (v, wait) => {
    if (!Number.isInteger(v) || v < 0 || v > 9999) { toast(`${label} must be a whole number, 0 or more.`, true); box.value = pending.get(key)?.value ?? p[stat]; return; }
    box.value = v;
    const job = pending.get(key) || { id: p.id, stat };
    job.value = v; pending.set(key, job); clearTimeout(job.timer);
    job.timer = setTimeout(() => flush(key), wait);
  };
  box.addEventListener('change', () => set(box.value === '' ? NaN : +box.value, 0));
  const btn = (sign, d) => el('button', { type: 'button', id: `b-${p.id}-${stat}-${d}`, 'aria-label': `${d > 0 ? 'Add' : 'Take away'} one: ${label.toLowerCase()} for ${p.name}`,
    onclick: () => { const v = +box.value + d; if (v >= 0) set(v, 600); } }, sign);
  return el('div', { class: 'step' }, el('span', {}, label), el('div', {}, btn('−', -1), box, btn('+', 1)));
};

const playerForm = p => dialog(p ? `Edit ${p.name}` : 'Add a player', close => {
  const pic = photoPicker(p?.photo, () => portrait({ name: p?.name || 'Player' }));
  return form([
    field('Player name', input('pname', p?.name, { required: true, maxlength: 40, autocomplete: 'off' })),
    el('div', { class: 'row' }, field('Goals', number('goals', p?.goals ?? 0, { required: true })), field('Wins', number('wins', p?.wins ?? 0, { required: true }))),
    pic.node
  ], async f => {
    const body = { name: f.pname.value, goals: +f.goals.value, wins: +f.wins.value, photo: pic.value() };
    await (p ? api('PUT', 'players/' + p.id, body) : api('POST', 'players', body));
    close(); await reload();
  }, { label: p ? 'Save changes' : 'Add player', done: p ? 'Player saved' : 'Player added', extra: cancel(close) });
});

const playersTab = () => {
  const list = el('ul', { class: 'rows' }), all = shown = data.players;
  const draw = () => {
    const q = search.trim().toLowerCase();
    const hits = all.filter(p => !q || p.name.toLowerCase().includes(q));
    list.replaceChildren(...hits.map(p => el('li', { class: 'prow' },
      portrait(p, 'thumb'),
      el('div', { class: 'pname' }, el('b', {}, p.name)),
      el('div', { class: 'steps' }, stepper(p, 'goals', 'Goals'), stepper(p, 'wins', 'Wins')),
      el('div', { class: 'tools' },
        el('button', { class: 'btn ghost', 'aria-label': `Edit ${p.name}`, onclick: () => playerForm(p) }, 'Edit'),
        el('button', { class: 'text danger', 'aria-label': `Delete ${p.name}`, onclick: () => confirmDelete('Delete player', `${p.name} and their goals, wins and photo will be removed. This can't be undone.`, () => api('DELETE', 'players/' + p.id), 'Player deleted') }, 'Delete')))));
    if (!hits.length) list.append(el('li', { class: 'empty' }, el('strong', {}, all.length ? 'No player matches that search' : 'No players yet'), el('p', {}, all.length ? 'Check the spelling or clear the search.' : 'Press "Add player" to begin.')));
  };
  draw();
  return [bar('Players', el('button', { class: 'btn', onclick: () => playerForm() }, 'Add player')),
    all.length > 0 && el('p', { class: 'note' }, 'Press + or −, or type a number. It saves by itself.'),
    all.length > 0 && el('input', { class: 'search', id: 'search', type: 'search', placeholder: 'Search players', 'aria-label': 'Search players', value: search, oninput: e => { search = e.target.value; draw(); } }), list];
};

// ---------- Logins ----------
const accountTab = () => {
  const list = el('ul', { class: 'rows' }, el('li', { class: 'note' }, 'Loading…'));
  const draw = async () => {
    const admins = await api('GET', 'admins');
    list.replaceChildren(...admins.map(a => el('li', { class: 'mrow' }, el('div', { class: 'pname' }, el('b', {}, a.username), a.username === me && el('small', {}, 'This is you')),
      a.username !== me && el('button', { class: 'text danger', onclick: () => confirmDelete('Remove admin', `${a.username} will be signed out and can no longer change anything.`, () => api('DELETE', 'admins/' + a.id), 'Admin removed') }, 'Remove'))));
  };
  draw().catch(e => e.status === 401 ? signedOut() : toast(e.message, true));
  const current = () => field('Your current password', input('current', '', { type: 'password', autocomplete: 'current-password', required: true }));
  return [bar('Logins'),
    el('section', { class: 'panel' }, el('h2', {}, 'Who can change things'), list),
    el('section', { class: 'panel' }, el('h2', {}, 'Change your password'), form([current(), ...newPassword()], async (f, node) => {
      checkNew(f.password.value, f.again.value);
      await api('PUT', 'password', { current_key: await stretch(me, f.current.value), key: await stretch(me, f.password.value) }); node.reset();
    }, { label: 'Change password', done: 'Password changed' })),
    el('section', { class: 'panel' }, el('h2', {}, 'Add another admin'), el('p', { class: 'note' }, 'They can change everything, just like you. Tell them the username and password privately.'), form([
      field('Their username', input('username', '', { autocomplete: 'off', autocapitalize: 'none', required: true }), '3 to 30 letters, numbers, dots or dashes.'), ...newPassword(), current()
    ], async (f, node) => {
      checkNew(f.password.value, f.again.value);
      await api('POST', 'admins', { username: f.username.value, key: await stretch(f.username.value, f.password.value), current_key: await stretch(me, f.current.value) }); node.reset(); await draw();
    }, { label: 'Add admin', done: 'Admin added' }))];
};

// ---------- Layout ----------
const bar = (title, action) => el('div', { class: 'bar' }, el('h1', {}, title), action);
const tabs = { players: ['Players', playersTab], logins: ['Logins', accountTab] };
const render = () => {
  const focus = document.activeElement?.id, y = scrollY, [, page] = tabs[tab];
  app.replaceChildren(
    el('header', { class: 'top' }, el('a', { class: 'brand', href: '/' }, el('img', { src: '/img/icon.svg', alt: '' }), 'A CREW'),
      el('div', { class: 'who-am-i' }, el('a', { href: '/' }, 'View website'), el('button', { class: 'text', onclick: async () => { await Promise.all([...pending.keys()].map(flush)); await api('POST', 'logout', {}).catch(() => {}); me = null; login(); } }, 'Sign out'))),
    el('div', { class: 'subnav', role: 'navigation', 'aria-label': 'Admin' }, Object.entries(tabs).map(([k, [n]]) => el('button', { type: 'button', 'aria-current': k === tab ? 'page' : null, onclick: () => { tab = k; render(); scrollTo(0, 0); } }, n))),
    el('main', {}, page()));
  scrollTo(0, y);
  if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
};

(async () => {
  try { const r = await api('GET', 'me'); r.username ? await enter(r) : login(); }
  catch (e) { app.replaceChildren(el('main', { class: 'auth' }, el('p', {}, e.message), el('button', { class: 'btn', onclick: () => location.reload() }, 'Try again'))); }
})();
