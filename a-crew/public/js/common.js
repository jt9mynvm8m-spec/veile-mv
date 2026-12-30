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
// Highest first. Equal totals share a position; the other statistic decides who is listed first.
export const ranking = (players, key) => {
  const other = key === 'goals' ? 'wins' : 'goals';
  const list = players.map(p => ({ ...p })).sort((a, b) => b[key] - a[key] || b[other] - a[other] || a.name.localeCompare(b.name));
  list.forEach((p, i) => { p.rank = i && list[i - 1][key] === p[key] ? list[i - 1].rank : i + 1; });
  return list;
};

// A player's photo, or the back of their shirt when there isn't one.
let shirts = 0;
export const portrait = (p, cls = 'portrait') => {
  if (p.photo) return el('div', { class: cls }, el('img', { src: photoUrl(p.photo), alt: '', loading: 'lazy' }));
  const id = 'arc' + ++shirts, last = p.name.trim().split(/\s+/).pop().toUpperCase();
  return el('div', { class: cls + ' shirt', 'aria-hidden': 'true' }, svg('svg', { viewBox: '0 0 240 240' },
    svg('path', { class: 'shirt-body', d: 'M86 22c10 12 58 12 68 0l36 14c12 5 20 14 24 27l16 50-40 14-8-20v133H58V107l-8 20-40-14 16-50c4-13 12-22 24-27z' }),
    svg('path', { class: 'shirt-trim', d: 'M86 22c10 12 58 12 68 0M12 107l40 14M228 107l-40 14' }),
    svg('path', { id, d: 'M58 98q62-20 124 0', fill: 'none' }),
    svg('text', { class: 'shirt-name', 'text-anchor': 'middle', 'font-size': Math.min(24, 142 / Math.max(last.length, 1)) }, svg('textPath', { href: '#' + id, startOffset: '50%' }, last))));
};
