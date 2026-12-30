import { el, api, ranking, portrait } from './common.js';

const cards = document.querySelector('.cards'), boards = document.querySelector('.boards');
let version = null;

const empty = (title, note) => el('div', { class: 'empty' }, el('strong', {}, title), el('p', {}, note));

const card = p => el('article', { class: 'card' }, portrait(p),
  el('div', { class: 'card-body' }, el('h3', {}, p.name),
    el('dl', {}, el('div', {}, el('dt', {}, 'Goals'), el('dd', {}, p.goals)), el('div', {}, el('dt', {}, 'Wins'), el('dd', {}, p.wins)))));

const board = (players, title, key, unit) => {
  const list = ranking(players, key), top = list[0][key];
  return el('section', { class: 'board' }, el('h2', {}, title), el('ol', {}, list.map(p => {
    const first = p.rank === 1 && top > 0;
    return el('li', { class: first ? 'first' : '', vars: { '--share': top ? p[key] / top : 0 } }, first && portrait(p),
      el('span', { class: 'rank' }, p.rank), el('span', { class: 'who' }, p.name),
      el('span', { class: 'val' }, p[key], el('small', {}, ' ' + unit + (p[key] === 1 ? '' : 's'))));
  })));
};

const load = async () => {
  const data = await api('GET', 'data');
  const { players } = data;
  cards.replaceChildren(...(players.length ? players.map(card) : [empty('No players yet', 'Players appear here as soon as they are added.')]));
  boards.replaceChildren(...(players.length ? [board(players, 'Top Goal Scorers', 'goals', 'goal'), board(players, 'Most Wins', 'wins', 'win')] : []));
  version = data.version;
};

// Pick up changes made in the admin panel: every 15 seconds, and whenever someone returns to the page.
const check = async () => {
  if (document.hidden || version === null) return;
  try { if ((await api('GET', 'version')).version !== version) await load(); } catch { /* try again next time */ }
};
setInterval(check, 15000);
document.addEventListener('visibilitychange', check);

const start = async () => {
  try {
    await load();
    cards.classList.add('enter'); setTimeout(() => cards.classList.remove('enter'), 900);     // animate the first time only
    if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  } catch (e) { cards.replaceChildren(empty("The players couldn't load", e.message), el('button', { class: 'btn', onclick: start }, 'Try again')); }
};
start();
