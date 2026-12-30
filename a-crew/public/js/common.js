// Shared by the public site and the admin panel.

// el('div', {class: 'x', onclick: fn}, child, 'text'): text is always inserted as text, never as HTML.
export const el = (tag, attrs, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'class') n.className = v;
    else if (k === 'vars') for (const [p, x] of Object.entries(v)) n.style.setProperty(p, x);
    else if (k === 'value') n.value = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.flat(9).filter(k => k !== null && k !== undefined && k !== false));
  return n;
};
const SVG = 'http://www.w3.org/2000/svg';
export const svg = (tag, attrs, ...kids) => {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
  n.append(...kids);
  return n;
};

export const api = async (method, path, body, opts = {}) => {
  let res;
  try {
    res = await fetch('/api/' + path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, ...opts });
  } catch { throw new Error('No connection. Check your internet and try again.'); }
  const data = await res.json().catch(() => ({ error: 'The server did not answer properly. Please try again.' }));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { status: res.status });
  return data;
};

export const photoUrl = id => id ? '/photo/' + id : null;
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const date = (iso, o = { day: 'numeric', month: 'short', year: 'numeric' }) => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', o);
export const RESULT = { W: 'Win', D: 'Draw', L: 'Loss' };

// All statistics for one season (or 'all'), worked out from the saved records.
export const summary = (data, season) => {
  const inSeason = id => season === 'all' || id === season;
  const matches = data.matches.filter(m => inSeason(m.season_id));
  const players = data.players.map(p => {
    const t = { ...p, goals: 0, wins: 0, played: 0, mg: 0, mw: 0, mp: 0 };
    for (const s of data.stats) if (s.p === p.id && inSeason(s.s)) for (const k of ['goals', 'wins', 'played', 'mg', 'mw', 'mp']) t[k] += s[k];
    return t;
  });
  const team = { players: players.length, goals: 0, won: 0, drawn: 0, lost: 0 };
  for (const s of data.seasons.filter(s => inSeason(s.id))) {
    const byPlayers = data.stats.filter(x => x.s === s.id).reduce((n, x) => n + x.goals, 0);
    const ms = matches.filter(m => m.season_id === s.id);
    const byScores = ms.reduce((n, m) => n + m.our_score, 0);
    // The same goal can be in a match score and in a player's total, so use whichever count is
    // more complete instead of adding them together.
    team.goals += Math.max(byPlayers, byScores) + s.extra_goals;
    team.won += s.earlier_won + ms.filter(m => m.result === 'W').length;
    team.drawn += s.earlier_drawn + ms.filter(m => m.result === 'D').length;
    team.lost += s.earlier_lost + ms.filter(m => m.result === 'L').length;
  }
  team.played = team.won + team.drawn + team.lost;
  team.winPct = team.played ? Math.round(team.won / team.played * 100) : 0;
  return { players, matches, team };
};

// Highest first. Equal totals share a position; fewer matches played is listed first.
export const ranking = (players, key) => {
  const list = players.slice().sort((a, b) => b[key] - a[key] || (a.played || 1e9) - (b.played || 1e9) || a.name.localeCompare(b.name));
  list.forEach((p, i) => { p = list[i] = { ...p }; p.rank = i && list[i - 1][key] === p[key] ? list[i - 1].rank : i + 1; });
  return list;
};

// A player's photo, or the back of their shirt when there isn't one.
let clip = 0;
export const portrait = (p, cls = 'portrait') => {
  if (p.photo) return el('div', { class: cls }, el('img', { src: photoUrl(p.photo), alt: '', loading: 'lazy' }));
  const id = 'arc' + ++clip, last = p.name.trim().split(/\s+/).pop().toUpperCase();
  const label = svg('text', { class: 'shirt-name', 'text-anchor': 'middle', 'font-size': Math.min(19, 128 / Math.max(last.length, 1)) },
    svg('textPath', { href: '#' + id, startOffset: '50%' }, last));
  return el('div', { class: cls + ' shirt', 'aria-hidden': 'true' }, svg('svg', { viewBox: '0 0 240 240' },
    svg('path', { class: 'shirt-body', d: 'M86 22c10 12 58 12 68 0l36 14c12 5 20 14 24 27l16 50-40 14-8-20v133H58V107l-8 20-40-14 16-50c4-13 12-22 24-27z' }),
    svg('path', { class: 'shirt-trim', d: 'M86 22c10 12 58 12 68 0M12 107l40 14M228 107l-40 14' }),
    svg('path', { id, d: 'M66 78q54-16 108 0', fill: 'none' }), label,
    svg('text', { class: 'shirt-number', x: 120, y: 172, 'font-size': p.number > 9 ? 80 : 96, 'text-anchor': 'middle' }, String(p.number))));
};
