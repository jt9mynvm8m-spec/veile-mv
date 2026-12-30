import { el, svg, api, photoUrl, plural, date, RESULT, summary, ranking, portrait } from './common.js';

const $ = s => document.querySelector(s);
const main = $('#main'), seasonSelect = $('#season');
let data, season, search = '', firstPaint = true;

const sum = () => summary(data, season);
const seasonName = () => season === 'all' ? 'all seasons' : data.seasons.find(s => s.id === season)?.name;
const head = (title, note) => el('div', { class: 'head' }, el('h1', {}, title), note && el('p', {}, note));
const empty = (title, note) => el('div', { class: 'empty' }, el('strong', {}, title), el('p', {}, note));
const more = (href, label) => el('a', { class: 'more', href }, label);
const badge = r => el('span', { class: 'res res-' + r, title: RESULT[r] }, r);

// ---------- Pieces ----------
const playerCard = p => el('a', { class: 'card', href: '#/player/' + p.id, 'aria-label': `${p.name}, number ${p.number}` },
  portrait(p),
  el('span', { class: 'card-no', 'aria-hidden': 'true' }, p.number),
  el('div', { class: 'card-body' },
    el('h3', {}, p.name), el('p', { class: 'pos' }, p.position || 'Player'),
    el('dl', {}, [['Goals', p.goals], ['Wins', p.wins], ['Played', p.played]].map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v))))));

const matchRow = m => {
  const names = m.lineup.filter(l => l.goals).map(l => [data.players.find(p => p.id === l.p)?.name, l.goals]).filter(x => x[0]);
  return el('li', { class: 'match' },
    badge(m.result),
    el('div', { class: 'match-teams' },
      el('span', {}, data.settings.team_name), el('b', { class: 'score' }, `${m.our_score}–${m.their_score}`), el('span', {}, m.opponent)),
    el('p', { class: 'match-info' }, [date(m.date), m.venue, m.competition].filter(Boolean).join(', ')),
    names.length > 0 && el('p', { class: 'scorers' }, 'Goals: ' + names.map(([n, g]) => g > 1 ? `${n} (${g})` : n).join(', ')));
};

const board = (title, key, unit, limit) => {
  const list = ranking(sum().players, key).filter(p => p[key] > 0).slice(0, limit);
  const top = list[0]?.[key];
  return el('section', { class: 'board' }, el('h2', {}, title),
    !list.length ? empty(`No ${unit}s yet`, `This table fills in as soon as a ${unit} is recorded.`) :
      el('ol', {}, list.map((p, i) => el('li', { class: i === 0 ? 'first' : '' },
        el('a', { href: '#/player/' + p.id, vars: { '--share': p[key] / top } },
          i === 0 && portrait(p),
          el('span', { class: 'rank' }, p.rank),
          el('span', { class: 'who' }, el('b', {}, p.name), el('small', {}, `No. ${p.number}` + (p.played ? `, ${plural(p.played, 'match', 'matches')}` : ''))),
          el('span', { class: 'val' }, p[key], el('small', {}, ' ' + (p[key] === 1 ? unit : unit + 's'))))))));
};

const leader = (label, key, unit) => {
  const [p, next] = ranking(sum().players, key);
  if (!p || !p[key]) return null;
  const tied = next && next[key] === p[key] ? sum().players.filter(x => x[key] === p[key]).length - 1 : 0;
  return el('a', { class: 'leader leader-' + key, href: '#/player/' + p.id }, portrait(p),
    el('div', {}, el('p', {}, label), el('h3', {}, p.name), el('p', { class: 'big' }, p[key], el('small', {}, ' ' + unit(p[key]))),
      tied > 0 && el('p', { class: 'tied' }, `Level with ${plural(tied, 'other player')}`)));
};

const pitch = () => svg('svg', { class: 'pitch', viewBox: '0 0 1200 700', preserveAspectRatio: 'xMaxYMid slice', 'aria-hidden': 'true' },
  ...['M620 -10V710', 'M620 200a150 150 0 1 1 -.1 0', 'M1210 130H960V570H1210', 'M1210 240H1100V460H1210', 'M960 270a100 100 0 0 0 0 160']
    .map(d => svg('path', { d, pathLength: 1 })), svg('circle', { cx: 620, cy: 350, r: 5 }), svg('circle', { cx: 1035, cy: 350, r: 5 }));

// ---------- Pages ----------
const home = () => {
  const { team, matches, players } = sum(), s = data.settings;
  const form = matches.slice(0, 5);
  const leaders = [
    leader('Top goal scorer', 'goals', n => n === 1 ? 'goal' : 'goals'),
    leader('Most wins', 'wins', n => n === 1 ? 'win' : 'wins'),
    leader('Most appearances', 'played', n => n === 1 ? 'match' : 'matches')].filter(Boolean);
  const stat = (label, v, suffix = '') => el('div', {}, el('dt', {}, label), el('dd', {}, el('span', { 'data-count': v }, v), suffix));
  return [
    el('section', { class: 'hero' + (s.hero_photo ? ' has-photo' : '') },
      s.hero_photo ? el('img', { class: 'hero-photo', src: photoUrl(s.hero_photo), alt: '' }) : pitch(),
      el('div', { class: 'hero-text' },
        el('h1', { vars: { '--len': Math.max(6, s.team_name.length) } }, s.team_name),
        s.tagline && el('p', { class: 'tagline' }, s.tagline),
        el('div', { class: 'hero-row' },
          el('a', { class: 'btn', href: '#/squad' }, 'Meet the squad'), el('a', { class: 'btn ghost', href: '#/rankings' }, 'See the rankings'),
          form.length > 0 && el('div', { class: 'form' }, el('span', {}, form.length > 1 ? 'Latest results' : 'Latest result'), form.map(m => badge(m.result)))))),
    el('dl', { class: 'scoreboard', 'aria-label': 'Team statistics, ' + seasonName() },
      stat('Matches won', team.won), stat('Goals scored', team.goals), stat('Matches played', team.played), stat('Win rate', team.winPct, '%'), stat('Players', team.players)),
    leaders.length > 0 && el('section', { class: 'wrap' }, el('h2', {}, 'Leading the crew'), el('div', { class: 'leaders' }, leaders)),
    el('section', { class: 'wrap split' },
      el('div', {}, el('h2', {}, 'Recent results'),
        matches.length ? [el('ul', { class: 'matches' }, matches.slice(0, 5).map(matchRow)), more('#/matches', 'All matches')]
          : empty('No matches recorded yet', 'Results appear here after the first match.')),
      el('div', {}, board('Top scorers', 'goals', 'goal', 5), players.length > 0 && more('#/rankings', 'Full rankings'))),
    players.length > 0 && el('section', { class: 'wrap' }, el('h2', {}, 'The squad'),
      el('div', { class: 'cards strip' }, players.slice(0, 8).map(playerCard)), more('#/squad', `See all ${plural(players.length, 'player')}`))
  ];
};

const squad = () => {
  const { players } = sum(), grid = el('div', { class: 'cards' });
  const draw = () => {
    const q = search.trim().toLowerCase();
    const hits = players.filter(p => !q || p.name.toLowerCase().includes(q) || String(p.number) === q || p.position.toLowerCase().includes(q));
    grid.replaceChildren(...(hits.length ? hits.map(playerCard) : [empty(players.length ? 'No player matches that search' : 'The squad is being put together',
      players.length ? 'Try a name, jersey number or position.' : 'Players appear here as soon as they are added.')]));
  };
  draw();
  return [el('section', { class: 'wrap page' }, head('Squad', `${plural(players.length, 'player')}. Statistics for ${seasonName()}.`),
    players.length > 0 && el('input', { class: 'search', id: 'search', type: 'search', placeholder: 'Search by name, number or position', 'aria-label': 'Search players', value: search, oninput: e => { search = e.target.value; draw(); } }),
    grid)];
};

const rankings = () => [el('section', { class: 'wrap page' }, head('Rankings', `Statistics for ${seasonName()}.`),
  el('div', { class: 'boards' }, board('Goals', 'goals', 'goal'), board('Wins', 'wins', 'win')))];

const matchesPage = () => {
  const { matches, team } = sum();
  return [el('section', { class: 'wrap page' }, head('Matches', `Results for ${seasonName()}.`),
    el('dl', { class: 'record' }, [['Played', team.played], ['Won', team.won], ['Drawn', team.drawn], ['Lost', team.lost]].map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))),
    team.played > matches.length && matches.length > 0 && el('p', { class: 'note' }, `Totals include ${plural(team.played - matches.length, 'earlier match', 'earlier matches')} not listed below.`),
    matches.length ? el('ul', { class: 'matches full' }, matches.map(matchRow)) : empty('No matches recorded yet', 'Results appear here after the first match.'))];
};

const about = () => {
  const s = data.settings;
  const facts = [['Founded', s.founded], ['Home ground', s.home_ground], ['Coach', s.coach], ['Captain', s.captain]].filter(f => f[1]);
  return [el('section', { class: 'wrap page about' }, head(s.about_title || 'About the team'),
    s.hero_photo && el('img', { class: 'about-photo', src: photoUrl(s.hero_photo), alt: '' }),
    el('div', { class: 'about-text' }, (s.about_text || `Welcome to the official home of ${s.team_name}. Follow our players, goals, wins and results here all season.`).split(/\n+/).map(t => el('p', {}, t))),
    facts.length > 0 && el('dl', { class: 'facts' }, facts.map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))),
    s.email && el('p', {}, 'Contact us: ', el('a', { href: 'mailto:' + s.email }, s.email)))];
};

const playerPage = id => {
  const p = sum().players.find(x => x.id === +id);
  if (!p) return [el('section', { class: 'wrap page' }, empty('Player not found', 'They may have left the squad.'), more('#/squad', 'Back to the squad'))];
  const rows = data.seasons.map(s => [s.name, summary(data, s.id).players.find(x => x.id === p.id)]).filter(([, x]) => x.goals || x.wins || x.played);
  const apps = sum().matches.filter(m => m.lineup.some(l => l.p === p.id));
  return [el('section', { class: 'wrap page profile' },
    portrait(p),
    el('div', { class: 'profile-main' },
      el('p', { class: 'profile-no' }, p.number), el('h1', {}, p.name), p.position && el('p', { class: 'pos' }, p.position),
      el('dl', { class: 'record' }, [['Goals', p.goals], ['Wins', p.wins], ['Played', p.played]].map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))),
      el('p', { class: 'note' }, `Statistics for ${seasonName()}.`),
      rows.length > 1 && [el('h2', {}, 'By season'), el('table', {}, el('thead', {}, el('tr', {}, ['Season', 'Goals', 'Wins', 'Played'].map(t => el('th', { scope: 'col' }, t)))),
        el('tbody', {}, rows.map(([n, x]) => el('tr', {}, [n, x.goals, x.wins, x.played].map(v => el('td', {}, v))))))],
      apps.length > 0 && [el('h2', {}, 'Matches'), el('ul', { class: 'matches' }, apps.slice(0, 10).map(matchRow))],
      more('#/squad', 'Back to the squad')))];
};

// ---------- Rendering ----------
const pages = { '': ['', home], squad: ['Squad', squad], rankings: ['Rankings', rankings], matches: ['Matches', matchesPage], about: ['About', about], player: ['Squad', playerPage] };
const render = () => {
  const [name = '', id] = location.hash.replace(/^#\/?/, '').split('/');
  const [title, page] = pages[name] || pages[''];
  const s = data.settings;
  for (const n of document.querySelectorAll('[data-team]')) n.textContent = s.team_name;
  document.title = (title ? title + ' | ' : '') + s.team_name + (title ? '' : ' | Official team site');
  $('#logo').src = photoUrl(s.logo_photo) || '/img/icon.svg';
  for (const a of document.querySelectorAll('nav a')) {
    const on = a.hash === '#/' + (name === 'player' ? 'squad' : pages[name] ? name : '');
    on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  }
  $('#social').replaceChildren(...[['Instagram', s.instagram_url], ['Facebook', s.facebook_url], ['TikTok', s.tiktok_url]].filter(x => x[1]).map(([n, u]) => el('a', { href: u, target: '_blank', rel: 'noopener' }, n)));
  const opts = [...data.seasons.map(x => [x.id, x.name]), ...(data.seasons.length > 1 ? [['all', 'All seasons']] : [])];
  seasonSelect.replaceChildren(...opts.map(([v, n]) => el('option', { value: v, selected: v === season }, n)));
  const searching = document.activeElement?.id === 'search' && document.activeElement.selectionStart;
  main.replaceChildren(...page(id).filter(Boolean));
  if (typeof searching === 'number') { const i = $('#search'); i?.focus(); i?.setSelectionRange(searching, searching); }
};

const animate = () => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  main.classList.remove('enter'); void main.offsetWidth; main.classList.add('enter');
  if (!firstPaint) return;
  firstPaint = false;
  const start = performance.now(), nodes = [...document.querySelectorAll('[data-count]')];
  const step = t => {
    const k = Math.min(1, Math.max(0, t - start) / 900), e = 1 - (1 - k) ** 3;
    for (const n of nodes) n.textContent = Math.round(+n.dataset.count * e);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
};

const load = async () => {
  const wasCurrent = data && season === data.seasons.find(s => s.is_current)?.id;
  data = await api('GET', 'data');
  if (season === undefined || wasCurrent || (season !== 'all' && !data.seasons.some(s => s.id === season))) season = data.seasons.find(s => s.is_current)?.id ?? 'all';
  render();
};

addEventListener('hashchange', () => { if (data) { render(); scrollTo(0, 0); animate(); main.focus({ preventScroll: true }); } });
seasonSelect.addEventListener('change', () => { season = seasonSelect.value === 'all' ? 'all' : +seasonSelect.value; render(); });

// Pick up changes made in the admin panel: every 15 seconds, and whenever someone returns to the page.
const check = async () => {
  if (document.hidden || !data) return;
  try { if ((await api('GET', 'version')).version !== data.version) await load(); } catch { /* try again next time */ }
};
setInterval(check, 15000);
document.addEventListener('visibilitychange', check);

const start = async () => {
  try { await load(); animate(); } catch (e) {
    main.replaceChildren(el('section', { class: 'wrap page' }, empty("The team page couldn't load", e.message), el('button', { class: 'btn', onclick: start }, 'Try again')));
  }
};
start();
