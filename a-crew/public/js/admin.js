import { el, api, photoUrl, plural, date, RESULT, summary, portrait } from './common.js';

const app = document.getElementById('app'), toastBox = document.getElementById('toast');
let data, me, season, tab = 'players', search = '';

const toast = (message, bad) => {
  toastBox.textContent = message; toastBox.className = 'show' + (bad ? ' bad' : '');
  clearTimeout(toast.t); toast.t = setTimeout(() => toastBox.className = '', bad ? 6000 : 2500);
};
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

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
const select = (name, value, options, attrs) => el('select', { name, ...attrs }, options.map(([v, t]) => el('option', { value: v, selected: v === value }, t)));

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
const shrink = async (file, w, h, png) => {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error("That file couldn't be opened as a photo. Please use a JPG, PNG or WebP."); });
  const k = png ? Math.min(1, w / Math.max(bmp.width, bmp.height)) : Math.min(1, bmp.width / w, bmp.height / h);   // never enlarge
  const c = document.createElement('canvas');
  if (png) { c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k)); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); }
  else {
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    const s = Math.max(c.width / bmp.width, c.height / bmp.height), dw = bmp.width * s, dh = bmp.height * s;
    c.getContext('2d').drawImage(bmp, (c.width - dw) / 2, (c.height - dh) * .3, dw, dh);
  }
  const [type, data] = c.toDataURL(png ? 'image/png' : 'image/jpeg', .84).slice(5).split(';base64,');
  return { type, data };
};
// Returns {node, value}: value() is undefined (unchanged), null (removed) or the new photo.
const photoPicker = (label, current, { w, h, png, blank }) => {
  let value;
  const view = el('div', { class: 'pick-view' + (w > h ? ' wide' : '') });
  const status = el('small', {});
  const file = el('input', { type: 'file', accept: 'image/*', class: 'sr', onchange: async () => {
    if (!file.files[0]) return;
    status.textContent = 'Preparing photo…';
    try { value = await shrink(file.files[0], w, h, png); status.textContent = 'New photo ready. Press save to keep it.'; draw(); }
    catch (e) { status.textContent = e.message; }
    file.value = '';
  } });
  const choose = el('button', { class: 'btn ghost', type: 'button', onclick: () => file.click() });
  const remove = el('button', { class: 'text', type: 'button', onclick: () => { value = null; status.textContent = 'Photo will be removed when you save.'; draw(); } }, 'Remove photo');
  const draw = () => {
    const src = value ? `data:${value.type};base64,${value.data}` : value === null ? null : photoUrl(current);
    view.replaceChildren(src ? el('img', { src, alt: '' }) : blank ? blank() : el('span', {}, 'No photo'));
    choose.textContent = src ? 'Change photo' : 'Choose photo'; remove.hidden = !src;
  };
  draw();
  return { node: el('div', { class: 'field pick' }, el('span', { class: 'label' }, label), view, el('div', {}, file, choose, remove, status)), value: () => value };
};

// ---------- Loading ----------
const reload = async () => {
  data = await api('GET', 'data');
  if (!data.seasons.some(s => s.id === season)) season = data.seasons.find(s => s.is_current)?.id ?? data.seasons[0]?.id;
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
    await api('PUT', `players/${job.id}/stats`, { season_id: job.season, [job.stat]: sent }, { keepalive: true });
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
  const fresh = new Map(summary(data, season).players.map(p => [p.id, p]));
  for (const p of shown) {
    Object.assign(p, fresh.get(p.id));
    for (const stat of ['goals', 'wins', 'played']) {
      const box = document.getElementById(`s-${p.id}-${stat}`);
      if (box && box !== document.activeElement && !pending.has(`${p.id}:${season}:${stat}`)) box.value = p[stat];
    }
  }
};
const stepper = (p, stat, label) => {
  const key = `${p.id}:${season}:${stat}`;
  const box = el('input', { type: 'number', inputmode: 'numeric', min: 0, max: 9999, step: 1, value: pending.get(key)?.value ?? p[stat], 'aria-label': `${label} for ${p.name}`, id: `s-${p.id}-${stat}` });
  const set = (v, wait) => {
    if (!Number.isInteger(v) || v < 0 || v > 9999) { toast(`${label} must be a whole number, 0 or more.`, true); box.value = pending.get(key)?.value ?? p[stat]; return; }
    box.value = v;
    const job = pending.get(key) || { id: p.id, season, stat };
    job.value = v; pending.set(key, job); clearTimeout(job.timer);
    job.timer = setTimeout(() => flush(key), wait);
  };
  box.addEventListener('change', () => set(box.value === '' ? NaN : +box.value, 0));
  const btn = (sign, d) => el('button', { type: 'button', id: `b-${p.id}-${stat}-${d}`, 'aria-label': `${d > 0 ? 'Add' : 'Take away'} one: ${label.toLowerCase()} for ${p.name}`,
    onclick: () => { const v = +box.value + d; if (v >= 0) set(v, 600); } }, sign);
  return el('div', { class: 'step' }, el('span', {}, label), el('div', {}, btn('−', -1), box, btn('+', 1)));
};

const playerForm = p => dialog(p ? `Edit ${p.name}` : 'Add a player', close => {
  const pic = photoPicker('Photo (optional)', p?.photo, { w: 800, h: 1000, blank: () => portrait({ name: p?.name || 'Player', number: p?.number ?? '?' }) });
  return form([
    field('Player name', input('pname', p?.name, { required: true, maxlength: 40, autocomplete: 'off' })),
    el('div', { class: 'row' },
      field('Jersey number', number('number', p?.number, { required: true, max: 99 })),
      field('Position (optional)', select('position', p?.position || '', [['', 'Not set'], ...['Goalkeeper', 'Defender', 'Midfielder', 'Forward'].map(x => [x, x])]))),
    pic.node,
    el('fieldset', {}, el('legend', {}, `Statistics for ${seasonName()}`), el('div', { class: 'row' },
      field('Goals', number('goals', p?.goals ?? 0, { required: true })), field('Wins', number('wins', p?.wins ?? 0, { required: true })), field('Matches played', number('played', p ? p.played : '', { placeholder: 'Optional' }))))
  ], async f => {
    const stats = { season_id: season, goals: +f.goals.value, wins: +f.wins.value };
    if (f.played.value !== '' && !(p && +f.played.value === p.played)) stats.played = +f.played.value;   // unchanged: may rise along with wins
    const body = { name: f.pname.value, number: +f.number.value, position: f.position.value, photo: pic.value(), stats };
    await (p ? api('PUT', 'players/' + p.id, body) : api('POST', 'players', body));
    close(); await reload();
  }, { label: p ? 'Save changes' : 'Add player', done: p ? 'Player saved' : 'Player added', extra: cancel(close) });
});

const playersTab = () => {
  const list = el('ul', { class: 'rows' }), all = shown = summary(data, season).players;
  const draw = () => {
    const q = search.trim().toLowerCase();
    const hits = all.filter(p => !q || p.name.toLowerCase().includes(q) || String(p.number) === q);
    list.replaceChildren(...hits.map(p => el('li', { class: 'prow' },
      portrait(p, 'thumb'),
      el('div', { class: 'pname' }, el('b', {}, p.name), el('small', {}, `No. ${p.number}${p.position ? ', ' + p.position : ''}`)),
      el('div', { class: 'steps' }, stepper(p, 'goals', 'Goals'), stepper(p, 'wins', 'Wins'), stepper(p, 'played', 'Played')),
      el('div', { class: 'tools' },
        el('button', { class: 'btn ghost', 'aria-label': `Edit ${p.name}`, onclick: () => playerForm(p) }, 'Edit'),
        el('button', { class: 'text danger', 'aria-label': `Delete ${p.name}`, onclick: () => confirmDelete('Delete player', `${p.name} and all their goals, wins and appearances will be removed from every season. This can't be undone.`, () => api('DELETE', 'players/' + p.id), 'Player deleted') }, 'Delete')))));
    if (!hits.length) list.append(el('li', { class: 'empty' }, el('strong', {}, all.length ? 'No player matches that search' : 'No players yet'), el('p', {}, all.length ? 'Try a name or jersey number.' : 'Press "Add player" to build your squad.')));
  };
  draw();
  return [bar('Players', el('button', { class: 'btn', onclick: () => playerForm() }, 'Add player')),
    all.length > 0 && el('p', { class: 'note' }, 'Press + or − to update a statistic. It saves by itself. Adding a win also adds a match played if needed.'),
    all.length > 0 && el('input', { class: 'search', id: 'search', type: 'search', placeholder: 'Search players', 'aria-label': 'Search players', value: search, oninput: e => { search = e.target.value; draw(); } }), list];
};

// ---------- Matches ----------
const matchForm = m => dialog(m ? 'Edit match' : 'Record a match', close => {
  const us = number('our', m?.our_score, { required: true, max: 99 }), them = number('their', m?.their_score, { required: true, max: 99 });
  const outcome = el('p', { class: 'outcome', role: 'status' }), left = el('p', { class: 'note' });
  const rows = data.players.map(p => {
    const l = m?.lineup.find(x => x.p === p.id);
    const goals = number('g' + p.id, l?.goals || 0, { max: 99, 'aria-label': `Goals by ${p.name}`, disabled: !l });
    const tick = el('input', { type: 'checkbox', checked: !!l, id: 'pl' + p.id, onchange: () => { goals.disabled = !tick.checked; if (!tick.checked) goals.value = 0; show(); } });
    return { p, goals, tick, node: el('li', {}, tick, el('label', { for: tick.id }, `${p.number}  ${p.name}`), goals) };
  });
  const show = () => {
    const a = us.value, b = them.value, ready = a !== '' && b !== '';
    const r = +a > +b ? 'W' : +a === +b ? 'D' : 'L';
    outcome.replaceChildren(...(ready ? [el('span', { class: 'res res-' + r }, r), RESULT[r]] : ['Type both scores and the result is worked out for you.']));
    const n = rows.reduce((s, x) => s + +x.goals.value, 0), free = +a - n;
    left.textContent = !ready ? '' : free < 0 ? `The scorers add up to ${n}, more than our score of ${a}.` : free ? `${plural(free, 'goal')} without a scorer. That's fine for own goals.` : '';
  };
  const f = form([
    el('div', { class: 'row' },
      field('Season', select('season', m?.season_id ?? season, data.seasons.map(s => [s.id, s.name]))),
      field('Date', input('date', m?.date ?? today(), { type: 'date', required: true }))),
    field('Opponent', input('opponent', m?.opponent, { required: true, maxlength: 40, autocomplete: 'off' })),
    el('div', { class: 'row' }, field(`${data.settings.team_name} goals`, us), field('Opponent goals', them)), outcome,
    el('div', { class: 'row' },
      field('Venue (optional)', select('venue', m?.venue || '', [['', 'Not set'], ['Home', 'Home'], ['Away', 'Away'], ['Neutral', 'Neutral']])),
      field('Competition (optional)', input('competition', m?.competition, { maxlength: 40, placeholder: 'e.g. League or Friendly' }))),
    rows.length > 0 && el('fieldset', {}, el('legend', {}, 'Who played? (optional)'),
      el('p', { class: 'note' }, "Tick each player and type their goals. Their goals, wins and matches played are then updated for you, so don't add them again on the Players page."),
      el('ul', { class: 'lineup' }, rows.map(r => r.node)), left)
  ], async e => {
    const body = { season_id: +e.season.value, date: e.date.value, opponent: e.opponent.value, venue: e.venue.value, competition: e.competition.value,
      our_score: +us.value, their_score: +them.value, lineup: rows.filter(r => r.tick.checked).map(r => ({ p: r.p.id, goals: +r.goals.value })) };
    await (m ? api('PUT', 'matches/' + m.id, body) : api('POST', 'matches', body));
    season = body.season_id;                                // show the season the match went into
    close(); await reload();
  }, { label: m ? 'Save changes' : 'Save match', done: 'Match saved', extra: cancel(close) });
  f.addEventListener('input', show); show();
  return f;
});
const matchesTab = () => {
  const { matches } = summary(data, season);
  return [bar('Matches', el('button', { class: 'btn', onclick: () => matchForm() }, 'Record a match')),
    el('ul', { class: 'rows' }, matches.length ? matches.map(m => el('li', { class: 'mrow' },
      el('span', { class: 'res res-' + m.result, title: RESULT[m.result] }, m.result),
      el('div', { class: 'pname' }, el('b', {}, `${m.our_score}–${m.their_score} against ${m.opponent}`), el('small', {}, [date(m.date), m.venue, m.competition, m.lineup.length && plural(m.lineup.length, 'player')].filter(Boolean).join(', '))),
      el('div', { class: 'tools' }, el('button', { class: 'btn ghost', 'aria-label': `Edit match against ${m.opponent}`, onclick: () => matchForm(m) }, 'Edit'),
        el('button', { class: 'text danger', 'aria-label': `Delete match against ${m.opponent}`, onclick: () => confirmDelete('Delete match', `The match against ${m.opponent} on ${date(m.date)} will be removed, along with the goals and wins players earned in it.`, () => api('DELETE', 'matches/' + m.id), 'Match deleted') }, 'Delete'))))
      : el('li', { class: 'empty' }, el('strong', {}, `No matches recorded for ${seasonName()}`), el('p', {}, 'Press "Record a match" after your next game.')))];
};

// ---------- Team & seasons ----------
const teamTab = () => {
  const s = data.seasons.find(x => x.id === season), { team, matches } = summary(data, season);
  return [bar('Team statistics'),
    el('dl', { class: 'record' }, [['Goals', team.goals], ['Played', team.played], ['Won', team.won], ['Drawn', team.drawn], ['Lost', team.lost], ['Win rate', team.winPct + '%']].map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))),
    el('p', { class: 'note' }, 'These totals update by themselves from your recorded matches and player goals.'),
    el('section', { class: 'panel' }, el('h2', {}, `Season ${s.name}`), form([
      field('Season name', input('sname', s.name, { required: true, maxlength: 30 })),
      el('fieldset', {}, el('legend', {}, 'Matches not recorded on this website'),
        el('p', { class: 'note' }, `Did the team play before you started recording matches here? Add those results as totals. They are counted on top of the ${plural(matches.length, 'recorded match', 'recorded matches')}.`),
        el('div', { class: 'row' }, field('Won', number('won', s.earlier_won, { required: true })), field('Drawn', number('drawn', s.earlier_drawn, { required: true })), field('Lost', number('lost', s.earlier_lost, { required: true }))),
        field('Extra team goals', number('extra', s.extra_goals, { required: true }), 'Goals that are in no match score and no player total. Usually 0.')),
      el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'current', checked: !!s.is_current, disabled: !!s.is_current }), s.is_current ? 'This is the current season (shown first on the website)' : 'Make this the current season (shown first on the website)')
    ], async f => {
      await api('PUT', 'seasons/' + s.id, { name: f.sname.value, earlier_won: +f.won.value, earlier_drawn: +f.drawn.value, earlier_lost: +f.lost.value, extra_goals: +f.extra.value, is_current: f.current.checked });
      await reload();
    }, { label: 'Save season', done: 'Season saved', extra: !s.is_current && el('button', { class: 'text danger', type: 'button', onclick: () => confirmDelete('Delete season', `Season ${s.name}, its ${plural(matches.length, 'match', 'matches')} and all player statistics from it will be removed. This can't be undone.`, () => api('DELETE', 'seasons/' + s.id), 'Season deleted') }, 'Delete season') })),
    el('section', { class: 'panel' }, el('h2', {}, 'Start a new season'), el('p', { class: 'note' }, 'Everyone starts again from zero. Earlier seasons stay saved, and visitors can still look at them.'), form([
      field('New season name', input('nname', '', { required: true, maxlength: 30, placeholder: 'e.g. 2027/28', autocomplete: 'off' }))
    ], async f => { await api('POST', 'seasons', { name: f.nname.value }); season = undefined; await reload(); }, { label: 'Start season', done: 'New season started' }))];
};

// ---------- Website ----------
const websiteTab = () => {
  const s = data.settings;
  const logo = photoPicker('Team logo', s.logo_photo, { w: 400, h: 400, png: true, blank: () => el('img', { src: '/img/icon.svg', alt: '' }) });
  const hero = photoPicker('Homepage photo', s.hero_photo, { w: 1800, h: 1100 });
  const t = (label, name, max, attrs, hint) => field(label, input(name, s[name], { maxlength: max, ...attrs }), hint);
  const https = { type: 'url', placeholder: 'https://' };
  return [bar('Website'), form([
    el('section', { class: 'panel' }, el('h2', {}, 'Homepage'), t('Team name', 'team_name', 24, { required: true }), t('Tagline', 'tagline', 100), hero.node, logo.node),
    el('section', { class: 'panel' }, el('h2', {}, 'About the team'), t('Heading', 'about_title', 60),
      field('Text', el('textarea', { name: 'about_text', rows: 7, maxlength: 4000, value: s.about_text }), 'Press Enter to start a new paragraph.'),
      el('div', { class: 'row' }, t('Founded', 'founded', 30), t('Home ground', 'home_ground', 60)), el('div', { class: 'row' }, t('Coach', 'coach', 60), t('Captain', 'captain', 60)), el('p', { class: 'note' }, 'Anything left empty is hidden on the website.')),
    el('section', { class: 'panel' }, el('h2', {}, 'Contact and social media'), t('Email', 'email', 120, { type: 'email' }), t('Instagram link', 'instagram_url', 300, https), t('Facebook link', 'facebook_url', 300, https), t('TikTok link', 'tiktok_url', 300, https))
  ], async f => {
    const body = { hero_photo: hero.value(), logo_photo: logo.value() };
    for (const k of ['team_name', 'tagline', 'about_title', 'about_text', 'founded', 'home_ground', 'coach', 'captain', 'email', 'instagram_url', 'facebook_url', 'tiktok_url']) body[k] = f[k].value;
    await api('PUT', 'settings', body); await reload();
  }, { label: 'Save website', done: 'Website saved' })];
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
const seasonName = () => data.seasons.find(s => s.id === season)?.name;
const tabs = { players: ['Players', playersTab, true], matches: ['Matches', matchesTab, true], team: ['Team & seasons', teamTab, true], website: ['Website', websiteTab], logins: ['Logins', accountTab] };
const render = () => {
  const focus = document.activeElement?.id, y = scrollY, [, page, perSeason] = tabs[tab];
  app.replaceChildren(
    el('header', { class: 'top' }, el('a', { class: 'brand', href: '/' }, el('img', { src: photoUrl(data.settings.logo_photo) || '/img/icon.svg', alt: '' }), data.settings.team_name),
      el('div', { class: 'who-am-i' }, el('a', { href: '/' }, 'View website'), el('button', { class: 'text', onclick: async () => { await Promise.all([...pending.keys()].map(flush)); await api('POST', 'logout', {}).catch(() => {}); me = null; login(); } }, 'Sign out'))),
    el('div', { class: 'subnav', role: 'navigation', 'aria-label': 'Admin' }, Object.entries(tabs).map(([k, [n]]) => el('button', { type: 'button', 'aria-current': k === tab ? 'page' : null, onclick: () => { tab = k; render(); scrollTo(0, 0); } }, n))),
    el('main', {}, perSeason && data.seasons.length > 1 && el('div', { class: 'season-pick' }, field('Season you are editing', select('season', season, data.seasons.map(s => [s.id, s.name + (s.is_current ? ' (current)' : '')]), { onchange: e => { season = +e.target.value; render(); } }))), page()));
  app.querySelector('.subnav [aria-current]').scrollIntoView({ block: 'nearest', inline: 'center' });
  scrollTo(0, y);
  if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
};

(async () => {
  try { const r = await api('GET', 'me'); r.username ? await enter(r) : login(); }
  catch (e) { app.replaceChildren(el('main', { class: 'auth' }, el('p', {}, e.message), el('button', { class: 'btn', onclick: () => location.reload() }, 'Try again'))); }
})();
