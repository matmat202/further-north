// Further North — the page's pure logic. No DOM; imported by app.js and the test.

export const ROUNDS = 10;
// Latitude gap (degrees) for each round of a day: easy first, a hair's breadth last.
export const BANDS = [
  [10, 18], [7, 12], [5, 9], [4, 7], [3, 5.5], [2, 4], [1.5, 3], [1, 2.2], [0.5, 1.5], [0.15, 0.9],
];
// Two cities on the same meridian are easy; the game is in comparing across the map.
export const MIN_LON_GAP = 35;
export const KM_PER_DEG = 111.2;

// FNV-1a: a date string to a 32-bit seed.
export function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

// mulberry32: small, fast, and the same sequence in every browser.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The pool a ten is drawn from. world.json rows end in a bitmask of the pools a city is in
// (build.py): 1 = the launch pool, 2 = the pool from POOL_SWITCH on, which has Toronto,
// Milan and Osaka (the launch rule's alternate-name count was truncated in GeoNames' dump).
// Days before the switch were played, and ?day= and the record re-deal them from the date,
// so they keep the launch pool. Practice tens use the newest pool: "practice-…" sorts after
// every date.
export const POOL_SWITCH = '2026-11-18';
export function poolFor(cities, key) {
  const bit = key < POOL_SWITCH ? 1 : 2;
  return cities.filter((r) => r[5] & bit);
}

export const city = (r) => ({ name: r[0], country: r[1], lat: r[2], lon: r[3], pop: r[4] });

export function lonGap(a, b) {
  const d = Math.abs(a.lon - b.lon) % 360;
  return d > 180 ? 360 - d : d;
}

export function fits(a, b, [lo, hi]) {
  const d = Math.abs(a.lat - b.lat);
  return a.country !== b.country && d >= lo && d <= hi && lonGap(a, b) >= MIN_LON_GAP;
}

// The day's pairs. Each pair is [i, j] into `cities`, in the order shown (left, right).
// No city appears twice in a day. A band nothing fits (a tiny pool) widens until one does.
export function pairsFor(cities, seedStr, n = ROUNDS) {
  const r = rng(hash(seedStr));
  const C = cities.map(city);
  const used = new Set();
  const out = [];
  for (let k = 0; k < n; k++) {
    let [lo, hi] = BANDS[Math.min(k, BANDS.length - 1)];
    let pair = null;
    for (let widen = 0; !pair && widen < 6; widen++) {
      for (let t = 0; t < 4000 && !pair; t++) {
        const i = Math.floor(r() * C.length), j = Math.floor(r() * C.length);
        if (i === j || used.has(i) || used.has(j)) continue;
        if (fits(C[i], C[j], [lo, hi])) pair = [i, j];
      }
      lo /= 2; hi *= 2;
    }
    if (!pair) break;
    used.add(pair[0]); used.add(pair[1]);
    out.push(pair);
  }
  return out;
}

// Which side is further north: 0 (left) or 1 (right). Exact ties never get picked by
// pairsFor (the smallest band starts above zero), but count a tie as either side right.
export function northIndex(a, b) { return a.lat >= b.lat ? 0 : 1; }
export function isRight(a, b, pick) { return a.lat === b.lat || northIndex(a, b) === pick; }

export function fmtLat(lat) {
  const v = Math.abs(lat).toFixed(1);
  return lat > 0 ? `${v}°N` : lat < 0 ? `${v}°S` : '0.0°';
}

// "about 130 km" — the gap a player is told after each answer.
export function gapKm(a, b) {
  const km = Math.abs(a.lat - b.lat) * KM_PER_DEG;
  if (km < 10) return `${Math.round(km)} km`;
  if (km < 1000) return `${Math.round(km / 10) * 10} km`;
  return `${(Math.round(km / 100) * 100).toLocaleString('en-US')} km`;
}

export function verdict(a, b) {
  const [n, s] = northIndex(a, b) === 0 ? [a, b] : [b, a];
  return `${n.name} is about ${gapKm(a, b)} further north than ${s.name}.`;
}

// Local calendar date, so "today's ten" turns over at the player's midnight.
export function dayKey(d = new Date()) {
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// The first day a daily ten was served. ?day= plays any day from here up to yesterday.
export const FIRST_DAY = '2026-10-26';

export function prevDay(key) {
  const d = new Date(key + 'T12:00:00');
  d.setDate(d.getDate() - 1);
  return dayKey(d);
}

// A ?day= worth honouring: a real calendar date, FIRST_DAY or later and before `today`.
// Anything else is null, and the page plays today's ten.
export function pastDay(param, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(param || '')) return null;
  const d = new Date(param + 'T12:00:00');
  if (Number.isNaN(d.getTime()) || dayKey(d) !== param) return null;
  return param >= FIRST_DAY && param < today ? param : null;
}

// The latest day before `from` whose ten is unfinished, back to FIRST_DAY; null if none.
// `done(day)` says whether that day's ten was played to the end.
export function missedDay(from, done) {
  for (let d = prevDay(from); d >= FIRST_DAY; d = prevDay(d)) if (!done(d)) return d;
  return null;
}

// Every day before `today` back to FIRST_DAY, newest first, for the archive on the end
// screen. `picksOf(day)` gives that day's saved picks (or [] / null); `scoreOf(day, picks)`
// scores a finished ten. Each entry says what tapping it means: replay a scored day,
// finish a started one, or play one never opened.
export function archive(today, n, picksOf, scoreOf) {
  const out = [];
  for (let d = prevDay(today); d >= FIRST_DAY; d = prevDay(d)) {
    const p = picksOf(d) || [];
    out.push(p.length >= n ? { day: d, state: 'done', score: scoreOf(d, p) }
      : p.length > 0 ? { day: d, state: 'started', at: p.length } : { day: d, state: 'new' });
  }
  return out;
}

// What an archive entry says next to its date.
export const archiveNote = (e, n) => e.state === 'done' ? `${e.score}/${n}` : e.state === 'started' ? `${e.at} of ${n}` : 'Play';

// The archive cut into calendar months, newest first, each with how many of its days are
// finished: by December the list is forty tiles of "Play", and a month heading is what
// makes it something to scan. `month` is 'YYYY-MM'; entries keep the archive's order.
// Only the newest month, and the month of `current` (the earlier day being played), start
// `open`: the list grows by thirty tiles a month, and a phone should not scroll past last
// spring to reach this week.
export function archiveMonths(A, current = null) {
  const out = [];
  for (const e of A) {
    const month = e.day.slice(0, 7);
    if (!out.length || out[out.length - 1].month !== month) out.push({ month, entries: [], done: 0, open: !out.length || month === (current || '').slice(0, 7) });
    const g = out[out.length - 1];
    g.entries.push(e);
    if (e.state === 'done') g.done++;
  }
  return out;
}

// A page left open past midnight (a phone tab restored the next morning) still holds
// yesterday's ten, labelled as today's. On return: 'switch' to today's ten when yesterday's
// was untouched or already scored; 'finish' — let them end it — when a round is in hand;
// null when nothing is stale. Practice and ?day= tens never roll over.
export function rollover(g, today) {
  if (g.practice || g.past || g.day >= today) return null;
  const mid = g.showing != null || (g.picks > 0 && g.picks < g.n);
  return mid ? 'finish' : 'switch';
}

export function shareText(day, marks) {
  const score = marks.filter(Boolean).length;
  return `Further North ${day}: ${score}/${marks.length}\n${marks.map((m) => (m ? '🟩' : '🟥')).join('')}`;
}

// The link under a shared result opens that same ten, today or any later day: ?day= is
// ignored while it is still today (pastDay), and plays it as an earlier ten after that.
export const SITE = 'https://matmat202.github.io/further-north/';
export function shareUrl(day) { return `${SITE}?day=${day}`; }

// How the result leaves the page. A phone gets its share sheet (Messages, WhatsApp), which is
// where a daily score goes; there "Copy result" was copy, switch app, paste. A desktop browser
// that has navigator.share too (Chrome on Windows and macOS) still copies: a share dialog is
// a detour on a desktop, where the paste target is usually already open.
export function shareWay(canShare, coarse) { return canShare && coarse ? 'sheet' : 'copy'; }

// Consecutive days played, ending today or yesterday. `days` is a list of dayKeys.
export function streak(days, today) {
  const have = new Set(days);
  const d = new Date(today + 'T12:00:00');
  if (!have.has(today)) d.setDate(d.getDate() - 1);
  let n = 0;
  while (have.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

// The longest run of consecutive days in `days` (a list of dayKeys, any order).
export function bestStreak(days) {
  const have = new Set(days);
  let best = 0;
  for (const d of have) {
    if (have.has(prevDay(d))) continue; // not the start of a run
    let n = 0;
    for (let k = d; have.has(k); k = nextDay(k)) n++;
    best = Math.max(best, n);
  }
  return best;
}

// How long until the next ten: the player's next local midnight, built from the calendar
// (not now + 24 h) so a day that gains or loses an hour to daylight saving is still right.
export function msToNext(now) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now;
}

// "in 3 h 12 min" for the end screen. Minutes round up, so it never reads "in 0 min" while
// the ten is still a minute away, and never says it is here before it is.
export function untilText(ms) {
  const m = Math.ceil(ms / 60000);
  if (m <= 1) return 'in under a minute';
  const h = Math.floor(m / 60), r = m % 60;
  return h === 0 ? `in ${r} min` : r === 0 ? `in ${h} h` : `in ${h} h ${r} min`;
}

export function nextDay(key) {
  const d = new Date(key + 'T12:00:00');
  d.setDate(d.getDate() + 1);
  return dayKey(d);
}

// A player's record over every daily ten they finished (today's or an earlier ?day=).
// `scores` is a list of right-answer counts; dist[s] is how many tens scored s of `n`.
export function record(scores, n = ROUNDS) {
  const dist = Array(n + 1).fill(0);
  for (const s of scores) dist[s]++;
  const played = scores.length;
  const avg = played ? scores.reduce((a, b) => a + b, 0) / played : 0;
  return { played, avg: Math.round(avg * 10) / 10, dist };
}

// A finished day's ten as right/wrong per round, in order; null if that day is unfinished.
export function dayMarks(cities, day, picks) {
  const P = pairsFor(cities, day);
  if (!picks || picks.length < P.length) return null;
  const C = cities.map(city);
  return P.map(([i, j], k) => isRight(C[i], C[j], picks[k]));
}

// How many of a finished day's picks were right; null if that day's ten is unfinished.
export function dayScore(cities, day, picks) {
  const m = dayMarks(cities, day, picks);
  return m && m.filter(Boolean).length;
}

// Where a player's eye runs out: for each round k, how many finished tens got it right
// out of how many reached it. `marks` is a list of dayMarks() results.
export function byRound(marks, n = ROUNDS) {
  const out = Array.from({ length: n }, () => ({ right: 0, of: 0 }));
  for (const m of marks) m.forEach((ok, k) => { if (k < n) { out[k].of++; if (ok) out[k].right++; } });
  return out;
}
// Shown once a player has this many finished tens: below it one miss moves a round by 50%.
export const BY_ROUND_MIN = 3;

// Map position in the land path's viewBox (-180 -90 360 180).
export const xy = (c) => [c.lon, -c.lat];

// The reveal map's window, zoomed to the pair: x y w h in xy()'s space, plus each city's
// x inside it. A pair more than 180° apart is framed the short way, across the dateline
// (Kobe and Fort Worth meet over the Pacific), so one city's x is shifted by 360 and the
// window may run past 180 — the page repeats the land either side to fill it.
export function mapView(a, b) {
  let ax = a.lon, bx = b.lon;
  if (Math.abs(ax - bx) > 180) { if (ax < bx) ax += 360; else bx += 360; }
  const lo = Math.min(ax, bx), hi = Math.max(ax, bx);
  const w = Math.min(360, Math.max(70, hi - lo + 40));
  let x = (lo + hi) / 2 - w / 2;
  if (hi <= 180) x = Math.max(-180, Math.min(180 - w, x));
  const h = w / 2;
  const y = Math.max(-85, Math.min(85 - h, -(a.lat + b.lat) / 2 - h / 2));
  return { x, y, w, h, ax, bx };
}

// Where a city's name goes on the map: above its line for the north city, below for the
// south, anchored by where the city sits across the window. `box` estimates the text's
// extent (0.6 em a character) so the magnifier can stay off it.
export function labelAt(c, cx, isNorth, v) {
  const fs = v.w / 26, cy = -c.lat;
  const y = isNorth ? cy - fs * 0.7 : cy + fs * 1.3;
  const anchor = cx < v.x + v.w * 0.25 ? 'start' : cx > v.x + v.w * 0.75 ? 'end' : 'middle';
  const tw = 0.6 * fs * `${c.name} ${fmtLat(c.lat)}`.length;
  const x0 = anchor === 'start' ? cx : anchor === 'end' ? cx - tw : cx - tw / 2;
  return { x: cx, y, anchor, fs, box: [x0, y - fs * 0.8, x0 + tw, y + fs * 0.2] };
}

// The equator's name, on its dotted line (2026-12-02): about half of all rounds (1,738 of
// a year's 3,650) frame the equator, and it drew as an unexplained dotted line. Tried at
// each end of the line, above it then below, inside the window and clear of both dots,
// both labels and the magnifier `z` if there is one; null when it is out of view or
// nowhere fits (a city on the equator, Kampala or Quito, takes the spot it would use).
export function equatorLabel(a, b, v = mapView(a, b), z = null) {
  if (!(v.y < 0 && v.y + v.h > 0)) return null;
  const fs = v.w / 26 * 0.85, tw = 0.6 * fs * 'Equator'.length, pad = v.w * 0.015, r = v.w / 110;
  const nA = a.lat >= b.lat;
  const keep = [[a, v.ax, nA], [b, v.bx, !nA]].flatMap(([c, cx, n]) =>
    [[cx - r, -c.lat - r, cx + r, -c.lat + r], labelAt(c, cx, n, v).box]);
  if (z) keep.push([z.x, z.y, z.x + z.w, z.y + z.h]);
  for (const y of [-fs * 0.4, fs * 1.1]) {
    for (const anchor of ['end', 'start']) {
      const x = anchor === 'end' ? v.x + v.w - pad : v.x + pad;
      const x0 = anchor === 'end' ? x - tw : x;
      const box = [x0, y - fs * 0.8, x0 + tw, y + fs * 0.2];
      if (box[1] < v.y || box[3] > v.y + v.h) continue;
      if (keep.every(([k0, k1, k2, k3]) => !(k2 > box[0] && k0 < box[2] && k3 > box[1] && k1 < box[3]))) return { x, y, anchor, fs, box };
    }
  }
  return null;
}

// The magnifier for a close pair (2026-11-23). In rounds 8-10 the two latitudes are often
// a few pixels apart on the map, so the two lines draw as one and the map cannot show who
// won. When the gap is under INSET_MIN of the map's height, a small box in a corner redraws
// the two lines pulled apart to INSET_SPREAD of its height, with how much it magnified.
// Corners in order of preference: the half of the map away from the lines, on the other
// side from the one label that shares that half (the south city's hangs below its line,
// the north city's sits above); the first corner clear of both dots and both labels wins.
// Returns null when no box is needed; otherwise the box (in mapView's space), the y of the
// north and south line in it, and k, the magnification.
export const INSET_MIN = 0.04, INSET_SPREAD = 0.3;
export function insetView(a, b, v = mapView(a, b)) {
  const gap = Math.abs(a.lat - b.lat);
  if (gap >= INSET_MIN * v.h) return null;
  const w = v.w * 0.32, h = v.h * 0.34, pad = v.w * 0.02;
  const nA = a.lat >= b.lat;
  const keep = [[a, v.ax, nA], [b, v.bx, !nA]].flatMap(([c, cx, n]) => {
    const r = v.w / 110;
    return [[cx - r, -c.lat - r, cx + r, -c.lat + r], labelAt(c, cx, n, v).box];
  });
  const top = (-a.lat - b.lat) / 2 > v.y + v.h / 2; // lines in the lower half: box up top
  const sideX = (t) => (t ? (nA ? v.ax : v.bx) : (nA ? v.bx : v.ax)) > v.x + v.w / 2;
  const corners = [[top, sideX(top)], [top, !sideX(top)], [!top, sideX(!top)], [!top, !sideX(!top)]];
  const place = ([t, l]) => ({ x: l ? v.x + pad : v.x + v.w - pad - w, y: t ? v.y + pad : v.y + v.h - pad - h });
  const clear = (p) => keep.every(([x0, y0, x1, y1]) => !(x1 > p.x && x0 < p.x + w && y1 > p.y && y0 < p.y + h));
  const { x, y } = corners.map(place).find(clear) || place(corners[0]);
  const yn = y + h * (0.5 - INSET_SPREAD / 2), ys = y + h * (0.5 + INSET_SPREAD / 2);
  return { x, y, w, h, yn, ys, k: Math.round((ys - yn) / gap) };
}
