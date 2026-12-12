// Further North — the page. Pure logic lives in north-logic.js.
import * as L from './north-logic.js';

const $ = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: play on, unsaved */ } },
};

let W = null, C = [];
let game = null; // { key, day, practice, pairs, picks }

// `past` is an earlier day's ten (from ?day=): saved, shareable, outside the streak.
function start(practice, past = null) {
  const day = past || L.dayKey();
  const key = practice ? `practice-${Date.now().toString(36)}` : day;
  C = L.poolFor(W.cities, key).map(L.city);
  game = { key, day, practice, past: !!past && !practice, pairs: L.pairsFor(L.poolFor(W.cities, key), key), picks: practice ? [] : store.get('fn:' + day, []) };
  $('daily').hidden = !practice && !game.past;
  render();
}

function save() {
  if (game.practice) return;
  store.set('fn:' + game.day, game.picks);
  if (game.picks.length === game.pairs.length && !game.past) {
    const days = store.get('fn:days', []);
    if (!days.includes(game.day)) { days.push(game.day); store.set('fn:days', days.slice(-400)); }
  }
}

const pairAt = (k) => game.pairs[k].map((i) => C[i]);
const marks = () => game.picks.map((p, k) => { const [a, b] = pairAt(k); return L.isRight(a, b, p); });

function render() {
  const k = game.picks.length, done = k >= game.pairs.length;
  // A finished round stays on screen until Next; `showing` is the round whose answer is up.
  const showing = game.showing ?? null;
  $('play').hidden = done && showing == null;
  $('end').hidden = !($('play').hidden);
  drawMarks(showing ?? k);
  if (!$('play').hidden) drawRound(showing ?? k, showing != null);
  if (!$('end').hidden) drawEnd();
}

function drawMarks(now) {
  const m = marks();
  $('marks').replaceChildren(...game.pairs.map((_, k) => {
    const li = document.createElement('li');
    if (k < m.length) { li.className = m[k] ? 'y' : 'n'; li.title = m[k] ? 'right' : 'wrong'; }
    if (k === now) li.classList.add('now');
    return li;
  }));
  $('marks').setAttribute('aria-label', `${m.filter(Boolean).length} right of ${m.length} so far`);
}

function drawRound(k, answered) {
  const [a, b] = pairAt(k);
  $('round').textContent = `${game.practice ? 'Practice · ' : game.past ? `${game.day} · ` : ''}Round ${k + 1} of ${game.pairs.length}`;
  const btns = [...$('pick').querySelectorAll('button')];
  [a, b].forEach((c, i) => {
    const el = btns[i];
    el.querySelector('b').textContent = c.name;
    el.querySelector('small').textContent = c.country;
    el.querySelector('.lat').textContent = answered ? L.fmtLat(c.lat) : '';
    el.disabled = answered;
    el.classList.toggle('right', answered && L.northIndex(a, b) === i);
    el.classList.toggle('wrong', answered && game.picks[k] === i && !L.isRight(a, b, i));
    el.setAttribute('aria-label', answered ? `${c.name}, ${c.country}: ${L.fmtLat(c.lat)}` : `${c.name}, ${c.country}`);
  });
  if (answered) {
    const right = L.isRight(a, b, game.picks[k]);
    $('out').replaceChildren();
    const tag = document.createElement('b');
    tag.className = right ? 'y' : 'n';
    tag.textContent = right ? 'Right. ' : 'Not quite. ';
    $('out').append(tag, L.verdict(a, b));
    drawMap(a, b);
    $('map').hidden = false;
    $('next').hidden = false;
    $('next').textContent = k + 1 >= game.pairs.length ? 'See your score' : 'Next';
  } else {
    $('out').textContent = '';
    $('map').hidden = true;
    $('next').hidden = true;
  }
}

function pick(i) {
  if (!game || game.showing != null || game.picks.length >= game.pairs.length) return;
  game.showing = game.picks.length;
  game.picks.push(i);
  save();
  render();
  $('next').focus({ preventScroll: true });
}

function next() {
  if (game.showing == null) return;
  game.showing = null;
  render();
  const first = $('pick').querySelector('button');
  if (!$('play').hidden) first.focus({ preventScroll: true }); else $('share').focus({ preventScroll: true });
}

function drawMap(a, b) { $('map').replaceChildren(mapSvg(a, b)); }

// The map, zoomed to the pair: a line at each city's latitude makes the answer visible.
function mapSvg(a, b) {
  const { x, y, w, h, ax, bx } = L.mapView(a, b);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Map: ${a.name} at ${L.fmtLat(a.lat)}, ${b.name} at ${L.fmtLat(b.lat)}`);
  const el = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); svg.append(e); return e; };
  el('rect', { class: 'sea', x, y, width: w, height: h });
  // the land path is drawn for one world; repeat it either side so a zoom near the
  // dateline is not cut off at the edge
  for (const dx of [-360, 0, 360]) el('path', { class: 'land', d: W.land, transform: `translate(${dx} 0)` });
  if (y < 0 && y + h > 0) el('line', { class: 'eq', x1: x, x2: x + w, y1: 0, y2: 0 });
  const fs = w / 26, r = w / 110;
  const north = L.northIndex(a, b);
  [a, b].forEach((c, i) => {
    const cls = i ? 'b' : 'a';
    const [, cy] = L.xy(c), cx = i ? bx : ax;
    el('line', { class: 'll ' + cls, x1: x, x2: x + w, y1: cy, y2: cy });
    el('circle', { class: cls, cx, cy, r });
    const lab = L.labelAt(c, cx, i === north, { x, y, w, h });
    const t = el('text', { class: cls, x: lab.x, y: lab.y, 'font-size': fs, 'stroke-width': fs / 5, 'text-anchor': lab.anchor });
    t.textContent = `${c.name} ${L.fmtLat(c.lat)}`;
  });
  // a close pair's two lines draw as one: a corner box pulls them apart, with the gap
  const z = L.insetView(a, b, { x, y, w, h, ax, bx });
  if (z) {
    const g = el('g', { class: 'zoom' });
    const add = (tag, attrs, text) => { const e = el(tag, attrs); g.append(e); if (text) e.textContent = text; return e; };
    const zs = fs * 0.8, bxx = z.x + z.w * 0.2;
    add('rect', { x: z.x, y: z.y, width: z.w, height: z.h, rx: z.w / 30 });
    [[north, z.yn], [1 - north, z.ys]].forEach(([i, ly]) => add('line', { class: 'zl ' + (i ? 'b' : 'a'), x1: z.x, x2: z.x + z.w, y1: ly, y2: ly }));
    add('path', { class: 'br', d: `M${bxx - zs / 3} ${z.yn}H${bxx}V${z.ys}H${bxx - zs / 3}` });
    add('text', { class: 'z', x: bxx + zs / 3, y: (z.yn + z.ys) / 2 + zs * 0.35, 'font-size': zs, 'stroke-width': zs / 5 }, L.gapKm(a, b));
    add('text', { class: 'z k', x: z.x + z.w - zs / 3, y: z.y + z.h - zs / 3, 'font-size': zs * 0.9, 'stroke-width': zs / 5, 'text-anchor': 'end' }, `zoom ×${z.k}`);
  }
  const e = L.equatorLabel(a, b, { x, y, w, h, ax, bx }, z);
  if (e) el('text', { class: 'eqt', x: e.x, y: e.y, 'font-size': e.fs, 'stroke-width': e.fs / 5, 'text-anchor': e.anchor }).textContent = 'Equator';
  return svg;
}

function drawEnd() {
  const m = marks(), score = m.filter(Boolean).length;
  // finished after midnight: yesterday's ten, still saved and counted, but no longer today's
  const late = !game.practice && !game.past && game.day < L.dayKey();
  $('endday').textContent = game.practice ? 'Practice ten' : `${game.past ? 'Earlier' : late ? 'Yesterday\'s' : 'Today\'s'} ten · ${game.day}`;
  $('score').textContent = `${score} / ${m.length}`;
  const s = L.streak(store.get('fn:days', []), game.day);
  const run = `${s === 1 ? 'First day of a streak' : `${s}-day streak`}.`;
  const next = () => `${run} A new ten ${L.untilText(L.msToNext(new Date()))}.`;
  $('streak').textContent = game.practice ? 'Practice rounds do not count toward your streak.'
    : game.past ? 'Earlier days do not count toward your streak.'
    : late ? `${run} Today's ten is ready.` : next();
  // The countdown ticks while it is on screen, rewriting that line only (a full redraw would
  // close any pair the player has opened). Past midnight, one redraw says today's is ready.
  clearInterval(drawEnd.tick);
  if (!game.practice && !game.past && !late) {
    const day = game.day;
    drawEnd.tick = setInterval(() => {
      if ($('end').hidden || game.day !== day) return clearInterval(drawEnd.tick);
      if (L.dayKey() !== day) drawEnd(); else $('streak').textContent = next();
    }, 5000);
  }
  if (late) $('daily').hidden = false;
  $('share').hidden = game.practice;
  $('share').textContent = shareWay() === 'sheet' ? 'Share result' : 'Copy result';
  drawRecord(score);
  const miss = game.practice ? null : L.missedDay(game.day, (k) => store.get('fn:' + k, []).length >= game.pairs.length);
  $('earlier').hidden = !miss;
  if (miss) { $('earlier').href = `?day=${miss}`; $('earlier').textContent = miss === L.prevDay(L.dayKey()) ? "Missed yesterday? Play yesterday's ten" : `Play the ten from ${miss}`; }
  $('copied').textContent = '';
  $('recap').replaceChildren(...game.pairs.map((_, k) => {
    const [a, b] = pairAt(k);
    const li = document.createElement('li');
    const mk = document.createElement('span'); mk.className = 'm ' + (m[k] ? 'y' : 'n'); mk.textContent = m[k] ? '✓' : '✗';
    mk.setAttribute('aria-label', m[k] ? 'right' : 'wrong');
    const [n, so] = L.northIndex(a, b) === 0 ? [a, b] : [b, a];
    const t = document.createElement('span'); t.className = 't'; t.textContent = `${n.name} is north of ${so.name}`;
    const d = document.createElement('span'); d.className = 'd'; d.textContent = `${L.fmtLat(n.lat)} vs ${L.fmtLat(so.lat)}`;
    // Tap a row to see the pair again: who is where, and the map that made the round.
    const det = document.createElement('details');
    const sum = document.createElement('summary');
    sum.append(mk, t, d);
    const why = document.createElement('div'); why.className = 'why map';
    det.append(sum, why);
    det.addEventListener('toggle', () => {
      if (!det.open || why.firstChild) return;
      const p = document.createElement('p');
      p.textContent = `${a.name}, ${a.country} · ${b.name}, ${b.country}. ${L.verdict(a, b)}`;
      why.append(p, mapSvg(a, b));
    });
    li.append(det);
    return li;
  }));
  drawArchive();
}

// Every earlier day as a link, with this device's score or how far it got: on a phone
// the address bar is no way to reach ?day=.
function drawArchive() {
  const n = game.pairs.length;
  const A = L.archive(L.dayKey(), n, (d) => store.get('fn:' + d, null), (d, p) => L.dayScore(L.poolFor(W.cities, d), d, p));
  $('arch').hidden = !A.length;
  const left = A.filter((e) => e.state !== 'done').length;
  $('archsum').textContent = `Every earlier ten (${A.length}${left ? `, ${left} not finished` : ''})`;
  const fmt = (d) => new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const mon = (m) => new Date(m + '-15T12:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  $('archlist').replaceChildren(...L.archiveMonths(A, game.past ? game.day : null).map((g) => month(g)));
  function month(g) {
    const det = document.createElement('details');
    det.className = 'mg';
    det.open = g.open;
    const ol = document.createElement('ol');
    ol.append(...g.entries.map(tile));
    det.append(monthHead(g, mon), ol);
    return det;
  }
  function tile(e) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = `?day=${e.day}`;
    a.className = e.state;
    if (game.past && e.day === game.day) a.setAttribute('aria-current', 'page');
    const t = document.createElement('span'); t.textContent = fmt(e.day);
    const s = document.createElement('span'); s.className = 's'; s.textContent = L.archiveNote(e, n);
    a.title = e.day;
    a.append(t, s);
    li.append(a);
    return li;
  }
}

// A month's heading, tapped to fold it: the month and how much of it this device has finished.
function monthHead(g, mon) {
  const li = document.createElement('summary');
  li.className = 'mo';
  const t = document.createElement('span'); t.textContent = mon(g.month);
  const s = document.createElement('span'); s.className = 's'; s.textContent = `${g.done} of ${g.entries.length} finished`;
  li.append(t, s);
  return li;
}

// Every daily ten finished on this device (today's, or an earlier one via ?day=), with
// the score this ten got highlighted. Practice tens are not part of it.
function drawRecord(score) {
  $('rec').hidden = game.practice;
  if (game.practice) return;
  const scores = [], marks = [];
  for (let d = L.dayKey(); d >= L.FIRST_DAY; d = L.prevDay(d)) {
    const m = L.dayMarks(L.poolFor(W.cities, d), d, store.get('fn:' + d, null));
    if (m) { marks.push(m); scores.push(m.filter(Boolean).length); }
  }
  const r = L.record(scores, game.pairs.length);
  const best = L.bestStreak(store.get('fn:days', []));
  $('recline').textContent = `${r.played} played · average ${r.avg.toFixed(1)} · best streak ${best}`;
  const top = Math.max(1, ...r.dist);
  $('dist').replaceChildren(...r.dist.map((c, s) => {
    const li = document.createElement('li');
    if (s === score) li.className = 'me';
    li.title = `${c} ${c === 1 ? 'ten' : 'tens'} scored ${s}`;
    li.setAttribute('aria-label', li.title);
    const bar = document.createElement('i'); bar.style.height = `${(c / top) * 70}%`;
    const n = document.createElement('span'); n.textContent = String(s);
    li.append(bar, n);
    return li;
  }));
  // Right, by round: where the eye runs out. Hidden until a few tens make it more than noise.
  const R = L.byRound(marks, game.pairs.length);
  $('byround').hidden = r.played < L.BY_ROUND_MIN;
  $('rounds').replaceChildren(...R.map(({ right, of }, k) => {
    const li = document.createElement('li'), pct = of ? Math.round((100 * right) / of) : 0;
    li.style.setProperty('--p', String(pct / 100));
    li.title = `Round ${k + 1}: right in ${right} of ${of}`;
    li.setAttribute('aria-label', li.title);
    const v = document.createElement('b'); v.textContent = `${pct}`;
    const n = document.createElement('span'); n.textContent = String(k + 1);
    li.append(v, n);
    return li;
  }));
}

// Asked at the click, not once at load: a convertible can change its pointer mid-session.
const shareWay = () => L.shareWay(typeof navigator.share === 'function', matchMedia('(pointer: coarse)').matches);
async function share() {
  const text = L.shareText(game.day, marks()) + '\n' + L.shareUrl(game.day);
  if (shareWay() === 'sheet') {
    // the link rides inside text, not as `url`: some targets print a separate url twice
    try { await navigator.share({ text }); $('copied').textContent = ''; return; }
    catch (e) { if (e.name === 'AbortError') return; }  // closed the sheet: nothing to say; any other failure copies instead
  }
  try { await navigator.clipboard.writeText(text); $('copied').textContent = 'Copied.'; }
  catch { $('copied').textContent = text; }
}

$('pick').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) pick(Number(b.dataset.i)); });
$('next').addEventListener('click', next);
$('share').addEventListener('click', share);
$('practice').addEventListener('click', () => start(true));
$('daily').addEventListener('click', () => { if (location.search) history.replaceState(null, '', location.pathname); start(false); });
document.addEventListener('keydown', (e) => {
  if (!game || e.metaKey || e.ctrlKey || e.altKey) return;
  if (game.showing == null && !$('play').hidden) {
    if (e.key === 'ArrowLeft' || e.key === '1') { e.preventDefault(); pick(0); }
    else if (e.key === 'ArrowRight' || e.key === '2') { e.preventDefault(); pick(1); }
  } else if (game.showing != null && (e.key === 'Enter' || e.key === ' ')) {
    // handled here even when Next has focus, so Enter is one path, not a click that may or may not fire
    e.preventDefault(); next();
  }
});

// Coming back to a tab left open overnight: deal today's ten rather than show yesterday's
// as today's. A ten in progress is left to finish; its end screen then offers today's.
function freshen() {
  if (!game || document.visibilityState === 'hidden') return;
  const r = L.rollover({ ...game, picks: game.picks.length, n: game.pairs.length }, L.dayKey());
  if (r === 'switch') start(false);
}
document.addEventListener('visibilitychange', freshen);
window.addEventListener('pageshow', freshen);
window.addEventListener('focus', freshen);

fetch('data/world.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((w) => {
  W = w;
  $('count').textContent = String(L.poolFor(w.cities, L.dayKey()).length);
  start(false, L.pastDay(new URLSearchParams(location.search).get('day'), L.dayKey()));
}).catch((e) => {
  $('round').textContent = '';
  $('out').textContent = `Could not load the cities (${e.message}). Reload to try again.`;
});
