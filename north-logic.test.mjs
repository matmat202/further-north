// node site/north-logic.test.mjs — the page's pure logic, plus the shipped data checked
// against facts read straight out of GeoNames. Exit 1 on any failure.
//   test/plant.sh   # mutates a copy of the logic three ways; each must FAIL this suite
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
const L = await import(process.env.LOGIC ? pathToFileURL(process.env.LOGIC).href : './north-logic.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log(`FAIL ${name} ${extra}`); } };
const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), `got ${JSON.stringify(a)} want ${JSON.stringify(b)}`);

// --- the pieces ------------------------------------------------------------------------
eq('hash is stable', L.hash('2026-10-26'), L.hash('2026-10-26'));
ok('hash differs by day', L.hash('2026-10-26') !== L.hash('2026-10-27'));
{
  const a = L.rng(7), b = L.rng(7), xs = Array.from({ length: 5 }, a);
  eq('rng is reproducible', xs, Array.from({ length: 5 }, b));
  ok('rng stays in [0,1)', Array.from({ length: 2000 }, L.rng(1)).every((x) => x >= 0 && x < 1));
}
const A = { name: 'A', country: 'X', lat: 41.9, lon: 12.5 }, B = { name: 'B', country: 'Y', lat: 40.7, lon: -74 };
eq('north is the higher latitude', [L.northIndex(A, B), L.northIndex(B, A)], [0, 1]);
eq('a pick is right or wrong', [L.isRight(A, B, 0), L.isRight(A, B, 1)], [true, false]);
eq('south of the equator is still compared by signed latitude',
  L.northIndex({ lat: -33.9 }, { lat: -34.6 }), 0);
eq('longitude gap wraps the dateline', L.lonGap({ lon: 170 }, { lon: -170 }), 20);
eq('fits: same country never', L.fits(A, { ...B, country: 'X' }, [0, 5]), false);
eq('fits: too close in longitude never', L.fits(A, { ...B, lon: 30 }, [0, 5]), false);
eq('fits: inside the band', L.fits(A, B, [1, 2]), true);
eq('fits: outside the band', L.fits(A, B, [2, 3]), false);
eq('latitudes format', [41.89, -33.87, 0].map(L.fmtLat), ['41.9°N', '33.9°S', '0.0°']);
eq('gap in km rounds by size', [L.gapKm({ lat: 0 }, { lat: 0.05 }), L.gapKm({ lat: 0 }, { lat: 1.2 }), L.gapKm({ lat: 0 }, { lat: 20 })],
  ['6 km', '130 km', '2,200 km']);
// 139 km: km/10 = 13.9 rounds UP, so a floor here would say 130 (bin/mutate's arith ops, 12-11)
eq('gap in km rounds to nearest ten, not down', L.gapKm({ lat: 0 }, { lat: 1.25 }), '140 km');
eq('verdict names north first', L.verdict(B, A), 'A is about 130 km further north than B.');
eq('day key is the local date', L.dayKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
eq('share text', L.shareText('2026-10-26', [true, false, true]), 'Further North 2026-10-26: 2/3\n🟩🟥🟩');
// the shared link opens the sharer's ten: today's on the day, the same one as ?day= after
const dayOf = (u) => L.pastDay(new URL(u).searchParams.get('day'), '2026-11-13');
eq('a shared link names its day', dayOf(L.shareUrl('2026-11-12')), '2026-11-12');
eq('a shared link opened the same day plays today', L.pastDay(new URL(L.shareUrl('2026-11-12')).searchParams.get('day'), '2026-11-12'), null);
ok('a shared link points at the site', L.shareUrl('2026-11-12').startsWith('https://matmat202.github.io/further-north/'));
eq('a phone with a share sheet shares', L.shareWay(true, true), 'sheet');
eq('a desktop with navigator.share still copies', L.shareWay(true, false), 'copy');
eq('a phone without navigator.share copies', L.shareWay(false, true), 'copy');
eq('neither copies', L.shareWay(false, false), 'copy');
eq('streak counts back from today', L.streak(['2026-10-24', '2026-10-25', '2026-10-26'], '2026-10-26'), 3);
eq('streak survives not having played yet today', L.streak(['2026-10-24', '2026-10-25'], '2026-10-26'), 2);
eq('streak breaks on a gap', L.streak(['2026-10-23', '2026-10-25', '2026-10-26'], '2026-10-26'), 2);
eq('streak across a month end', L.streak(['2026-09-30', '2026-10-01'], '2026-10-01'), 2);
eq('no streak', L.streak(['2026-10-20'], '2026-10-26'), 0);

// --- the record (played, average, best streak, distribution) ---------------------------
eq('best streak is the longest run, not the current one',
  L.bestStreak(['2026-10-26', '2026-10-27', '2026-10-28', '2026-11-01', '2026-11-02']), 3);
eq('best streak in any order, across a month end', L.bestStreak(['2026-11-01', '2026-10-30', '2026-10-31', '2026-10-05']), 3);
eq('best streak of nothing', L.bestStreak([]), 0);
eq('best streak counts a day once', L.bestStreak(['2026-10-26', '2026-10-26']), 1);
eq('next day crosses a month', L.nextDay('2026-10-31'), '2026-11-01');
eq('record: played, average to one place, distribution', L.record([9, 7, 9], 10),
  { played: 3, avg: 8.3, dist: [0, 0, 0, 0, 0, 0, 0, 1, 0, 2, 0] });
eq('record: average rounds to nearest tenth, not down', L.record([8, 8, 7], 10).avg, 7.7);
eq('record of nothing', L.record([], 3), { played: 0, avg: 0, dist: [0, 0, 0, 0] });
{
  const toy = [['N', 'X', 50, 0, 1], ['S', 'Y', 10, 100, 1], ['M', 'Z', 30, -100, 1], ['Q', 'W', 20, 50, 1]];
  const P = L.pairsFor(toy, 'd', 2), C = toy.map(L.city);
  const right = P.map(([i, j]) => L.northIndex(C[i], C[j]));
  eq('day score: all right', L.dayScore(toy, 'd', right.slice()).valueOf(), P.length);
  eq('day score: one wrong', L.dayScore(toy, 'd', right.map((r, k) => (k ? r : 1 - r))), P.length - 1);
  eq('day score: unfinished is null', L.dayScore(toy, 'd', right.slice(0, -1)), null);
  eq('day score: all wrong is 0, not null', L.dayScore(toy, 'd', right.map((r) => 1 - r)), 0);
  eq('day marks: in round order', L.dayMarks(toy, 'd', right.map((r, k) => (k ? r : 1 - r))), [false, true]);
  eq('day marks: unfinished is null', L.dayMarks(toy, 'd', right.slice(0, -1)), null);
}
eq('by round: right of reached, per round',
  L.byRound([[true, false, true], [true, true, false], [false, false, true]], 3),
  [{ right: 2, of: 3 }, { right: 1, of: 3 }, { right: 2, of: 3 }]);
eq('by round: a shorter day counts only the rounds it had', L.byRound([[true, true], [true]], 2),
  [{ right: 2, of: 2 }, { right: 1, of: 1 }]);
eq('by round: rounds past n are not counted', L.byRound([[true, true, true]], 2),
  [{ right: 1, of: 1 }, { right: 1, of: 1 }]);
eq('by round of nothing', L.byRound([], 2), [{ right: 0, of: 0 }, { right: 0, of: 0 }]);
// BY_ROUND_MIN's own rule: the FIRST count of finished tens at which one miss moves a round by
// less than 50%. 4 hid the table for a day it already read fine (mutwatch L271, 12-14).
ok('by round: shown from the first count where one miss moves under 50%',
  1 / L.BY_ROUND_MIN < 0.5 && 1 / (L.BY_ROUND_MIN - 1) >= 0.5, String(L.BY_ROUND_MIN));
eq('by round: rows are separate objects', (() => { const b = L.byRound([[true]], 3); return b[1]; })(), { right: 0, of: 0 });
// --- earlier days (?day=) ----------------------------------------------------------------
eq('prevDay crosses a month', [L.prevDay('2026-11-01'), L.prevDay('2027-01-01')], ['2026-10-31', '2026-12-31']);
eq('pastDay takes an earlier real day', L.pastDay('2026-10-27', '2026-10-30'), '2026-10-27');
eq('pastDay takes the first day', L.pastDay(L.FIRST_DAY, '2026-10-30'), L.FIRST_DAY);
eq('pastDay refuses before the first day', L.pastDay('2026-10-25', '2026-10-30'), null);
eq('pastDay refuses today and later', [L.pastDay('2026-10-30', '2026-10-30'), L.pastDay('2026-10-31', '2026-10-30')], [null, null]);
eq('pastDay refuses non-dates', ['2026-11-31', '2027-02-29', '2026-13-01', '26-10-27', '', null, '2026-10-27x'].map((p) => L.pastDay(p, '2027-06-01')), [null, null, null, null, null, null, null]);
const played = new Set(['2026-10-29', '2026-10-28']);
eq('missedDay skips played days', L.missedDay('2026-10-30', (d) => played.has(d)), '2026-10-27');
eq('missedDay is yesterday when unplayed', L.missedDay('2026-10-30', () => false), '2026-10-29');
eq('missedDay stops at the first day', [L.missedDay('2026-10-30', () => true), L.missedDay(L.FIRST_DAY, () => false)], [null, null]);
{ // the archive: every earlier day, newest first, each saying what a tap does
  const saved = { '2026-10-29': [0, 1, 0], '2026-10-28': [1], '2026-10-26': [] };
  const A = L.archive('2026-10-30', 3, (d) => saved[d], (d, p) => p.filter((x) => x === 0).length);
  eq('archive lists every day before today, newest first, back to the first', A.map((e) => e.day), ['2026-10-29', '2026-10-28', '2026-10-27', '2026-10-26']);
  eq('archive: a finished day carries its score', A[0], { day: '2026-10-29', state: 'done', score: 2 });
  eq('archive: a started day says how far', A[1], { day: '2026-10-28', state: 'started', at: 1 });
  eq('archive: unopened and empty days are new', [A[2].state, A[3].state], ['new', 'new']);
  eq('archive: nothing before the first day', L.archive(L.FIRST_DAY, 3, () => null, () => 0), []);
  eq('archive crosses a month', L.archive('2026-11-02', 10, () => null, () => 0).slice(0, 3).map((e) => e.day), ['2026-11-01', '2026-10-31', '2026-10-30']);
  eq('archive: one short of the end is started, not done', L.archive('2026-10-27', 3, () => [0, 0], () => 9)[0].state, 'started');
  eq('archive notes', A.map((e) => L.archiveNote(e, 3)), ['2/3', '1 of 3', 'Play', 'Play']);
  // months: a month boundary inside the list, done counted per month, started is not done
  const M = L.archiveMonths(L.archive('2026-11-03', 3, (d) => ({ '2026-11-02': [0, 0, 0], '2026-11-01': [0], '2026-10-31': [0, 0, 0], '2026-10-30': [0, 0, 0] })[d], () => 1));
  eq('archive months: newest first, cut at the 1st', M.map((g) => [g.month, g.entries.length]), [['2026-11', 2], ['2026-10', 6]]);
  eq('archive months: finished days counted per month, started ones not', M.map((g) => g.done), [1, 2]);
  eq('archive months: entries keep their order and day', M[1].entries.slice(0, 2).map((e) => e.day), ['2026-10-31', '2026-10-30']);
  eq('archive months: one month stays one group', L.archiveMonths(L.archive('2026-10-29', 3, () => null, () => 0)).map((g) => g.month), ['2026-10']);
  eq('archive months: an empty archive has no months', L.archiveMonths([]), []);
  // which months start open: the newest, and the one holding the day being played
  const O = L.archiveMonths(L.archive('2026-12-02', 3, () => null, () => 0), '2026-10-28');
  eq('archive months: newest and current month open, the rest folded', O.map((g) => [g.month, g.open]), [['2026-12', true], ['2026-11', false], ['2026-10', true]]);
  eq('archive months: no current day opens only the newest', L.archiveMonths(L.archive('2026-12-02', 3, () => null, () => 0)).map((g) => g.open), [true, false, false]);
  eq('archive months: a current day in the newest month opens nothing else', L.archiveMonths(L.archive('2026-12-02', 3, () => null, () => 0), '2026-12-01').map((g) => g.open), [true, false, false]);
}

{ // a tab left open past midnight (2026-12-01)
  const g = (o) => ({ practice: false, past: false, day: '2026-11-30', picks: 0, n: 10, showing: null, ...o });
  const T = '2026-12-01';
  { // the end screen's countdown to the next ten
  const at = (h, m, s = 0) => new Date(2026, 11, 6, h, m, s);
  eq('next ten: from 20:48 is 3 h 12 min', L.untilText(L.msToNext(at(20, 48))), 'in 3 h 12 min');
  eq('next ten: from just after midnight is nearly a day', L.untilText(L.msToNext(at(0, 0, 1))), 'in 24 h');
  eq('next ten: on the hour reads whole hours', L.untilText(L.msToNext(at(21, 0))), 'in 3 h');
  eq('next ten: under an hour drops the hours', L.untilText(L.msToNext(at(23, 15))), 'in 45 min');
  eq('next ten: 30 s before midnight', L.untilText(L.msToNext(at(23, 59, 30))), 'in under a minute');
  eq('next ten: 90 s before rounds up, not down', L.untilText(L.msToNext(at(23, 58, 30))), 'in 2 min');
  eq('next ten: 61 min reads 1 h 1 min', L.untilText(61 * 60000), 'in 1 h 1 min');
  eq('next ten: 59 min 1 s reads 60 min as 1 h', L.untilText(59 * 60000 + 1000), 'in 1 h');

  // The ms-per-minute divisor itself. Every case above uses a round number of seconds, so
  // all of them survive 60000 -> 60001 (mutwatch, L209 DIFFERS, 2026-12-06): ceil only moves
  // when ms is ONE ms past a whole minute, which is exactly where no test was looking.
  eq('next ten: exactly one minute is still under a minute', L.untilText(60000), 'in under a minute');
  eq('next ten: ONE ms past a minute rounds up', L.untilText(60001), 'in 2 min');
  eq('next ten: ONE ms past an hour rounds up', L.untilText(3600001), 'in 1 h 1 min');
  eq('next ten: across a month and a year', [L.msToNext(new Date(2026, 11, 31, 23, 0)), L.msToNext(new Date(2026, 10, 30, 12, 0))], [3600000, 12 * 3600000]);
  // daylight saving, in a zone that has it whatever this machine's is: New York's 2027-03-14
  // is 23 h long and 2027-11-07 is 25 h. A fixed 24 h would be an hour out on both.
  const mod = process.env.LOGIC ? pathToFileURL(process.env.LOGIC).href : new URL('./north-logic.js', import.meta.url).href;
  const dst = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e',
    `const L = await import(${JSON.stringify(mod)}); console.log(JSON.stringify([L.msToNext(new Date(2027, 2, 14, 0, 0)), L.msToNext(new Date(2027, 10, 7, 0, 0)), L.untilText(L.msToNext(new Date(2027, 2, 14, 1, 30)))]))`],
    { env: { ...process.env, TZ: 'America/New_York' } }).toString());
  eq('next ten: daylight saving days are 23 h and 25 h', dst, [23 * 3600000, 25 * 3600000, 'in 21 h 30 min']);
}
eq('rollover: an untouched ten from yesterday switches', L.rollover(g({}), T), 'switch');
  eq('rollover: a scored ten from yesterday switches', L.rollover(g({ picks: 10 }), T), 'switch');
  eq('rollover: a ten in progress is finished first', L.rollover(g({ picks: 4 }), T), 'finish');
  eq('rollover: one pick in is in progress', L.rollover(g({ picks: 1 }), T), 'finish');
  eq('rollover: the last answer still on screen is finished first', L.rollover(g({ picks: 10, showing: 9 }), T), 'finish');
  eq('rollover: the first answer on screen is finished first', L.rollover(g({ picks: 1, showing: 0 }), T), 'finish');
  eq('rollover: today is not stale', [L.rollover(g({ day: T }), T), L.rollover(g({ day: T, picks: 10 }), T)], [null, null]);
  eq('rollover: practice and earlier days never roll', [L.rollover(g({ practice: true }), T), L.rollover(g({ past: true }), T)], [null, null]);
  eq('rollover: across a month and a year', [L.rollover(g({ day: '2026-12-31' }), '2027-01-01'), L.rollover(g({ day: '2026-09-30' }), '2026-10-01')], ['switch', 'switch']);
}

// --- the shipped data, against GeoNames ------------------------------------------------
const here = fileURLToPath(new URL('.', import.meta.url));
const W = JSON.parse(readFileSync(process.env.WORLD || here + 'data/world.json', 'utf8'));
const by = (n, c) => W.cities.map(L.city).find((x) => x.name === n && x.country === c);
const rome = by('Rome', 'Italy'), nyc = by('New York City', 'United States'), london = by('London', 'United Kingdom');
// Read from cities15000.txt: Rome 41.89193 12.51133; New York City 40.71427 -74.00597;
// London 51.50853 -0.12574; Sydney -33.86785 151.20732.
eq('Rome is where GeoNames puts it', [rome.lat, rome.lon], [41.89, 12.51]);
eq('New York City is where GeoNames puts it', [nyc.lat, nyc.lon], [40.71, -74.01]);
eq('London is where GeoNames puts it', [london.lat, london.lon], [51.51, -0.13]);
eq('Sydney is south', by('Sydney', 'Australia').lat, -33.87);
eq('the textbook surprise holds: Rome is north of New York', L.northIndex(rome, nyc), 0);
ok('no district of a city: Puxi and Pudong are Shanghai', !W.cities.some((r) => ['Puxi', 'Pudong', 'New Territories'].includes(r[0])));
ok('a few hundred cities', W.cities.length >= 300 && W.cities.length <= 600, `got ${W.cities.length}`);
ok('every row is [name, country, lat, lon, pop, pools]', W.cities.every((r) => r.length === 6 && typeof r[0] === 'string'
  && r[0] && typeof r[1] === 'string' && Math.abs(r[2]) <= 90 && Math.abs(r[3]) <= 180 && r[4] > 0 && [1, 2, 3].includes(r[5])));
ok('one city per name and country', new Set(W.cities.map((r) => r[0] + '|' + r[1])).size === W.cities.length);
// Names as the world writes them (2026-11-14): asciiname had shown players "UEruemqi",
// "Koeln", "Lome". Each of these is GeoNames' own UTF-8 name for the city.
for (const [n, c] of [['Zürich', 'Switzerland'], ['Ürümqi', 'China'], ['Düsseldorf', 'Germany'], ['Łódź', 'Poland'],
  ['São Paulo', 'Brazil'], ['Lomé', 'Togo'], ['Bogotá', 'Colombia'], ['Iași', 'Romania']]) ok(`${n} is spelled as written`, !!by(n, c));
// (?<!q): Albuquerque is spelled that way.
ok('no asciiname transliterations left', !W.cities.some((r) => /^UE|(?<!q)ue(?:r|m|ss)|oeln|Zuer/.test(r[0])),
  W.cities.filter((r) => /^UE|(?<!q)ue(?:r|m|ss)|oeln|Zuer/.test(r[0])).map((r) => r[0]).join());
// ...unless English has its own name for the city (2026-11-21): the recap had read "Dushanbe
// is north of Sevilla", and players do not know Köln, Makkah or Ulan Bator by those names.
for (const [n, c] of [['Cologne', 'Germany'], ['Seville', 'Spain'], ['Mecca', 'Saudi Arabia'], ['Ulaanbaatar', 'Mongolia'],
  ['Washington, D.C.', 'United States'], ['Quebec City', 'Canada'], ['Montreal', 'Canada'], ['Nizhny Novgorod', 'Russia']])
  ok(`${n} has its English name`, !!by(n, c));
{
  const local = ['Köln', 'Sevilla', 'Makkah', 'Madinah', 'Ulan Bator', 'Hannover', 'Frankfurt am Main', 'Québec', 'Montréal', 'Nay Pyi Taw', 'Nizhniy Novgorod'];
  ok('no local name where English has its own', !W.cities.some((r) => local.includes(r[0])), W.cities.filter((r) => local.includes(r[0])).map((r) => r[0]).join());
}
ok('no scholarly transliteration marks (U+1E00-1EFF)', !W.cities.some((r) => /[\u1e00-\u1eff]/.test(r[0])));
ok('country codes were resolved to names', W.cities.every((r) => r[1].length > 2));
ok('both hemispheres are in the pool', W.cities.some((r) => r[2] < -30) && W.cities.some((r) => r[2] > 55));
ok('the land path is there and in the viewBox', /^M-?\d/.test(W.land) && W.land.length > 20000
  && W.land.match(/-?\d+(\.\d)?/g).every((v) => Math.abs(+v) <= 180));

// --- a day's ten, on the real pool -----------------------------------------------------
for (const day of ['2026-10-26', '2026-10-27', '2026-11-17', '2026-11-18', '2027-02-29', '2030-12-31', 'practice-1']) {
  const pool = L.poolFor(W.cities, day);
  const P = L.pairsFor(pool, day);
  const C = pool.map(L.city);
  eq(`${day}: ten rounds`, P.length, L.ROUNDS);
  ok(`${day}: no city twice`, new Set(P.flat()).size === 2 * P.length);
  ok(`${day}: every pair inside its own band`, P.every(([i, j], k) => L.fits(C[i], C[j], L.BANDS[k])),
    JSON.stringify(P.map(([i, j]) => [C[i].name, C[j].name])));
  ok(`${day}: north is not always on one side`, new Set(P.map(([i, j]) => L.northIndex(C[i], C[j]))).size === 2);
  eq(`${day}: the same day gives the same ten`, L.pairsFor(L.poolFor(W.cities, day), day), P);
}
const deal = (d) => { const p = L.poolFor(W.cities, d); return L.pairsFor(p, d).map(([i, j]) => [p[i], p[j]]); };
ok('different days give different tens', JSON.stringify(deal('2026-10-26')) !== JSON.stringify(deal('2026-10-27')));
// Days already served, pinned by name. Everyone gets the same ten on a day (the share text
// compares scores) and ?day= replays a past day against picks stored by round, so a change
// to the hash, the rng, a band or the search that re-deals a served day breaks both. These
// were read from the LIVE site on 2026-10-27 (world.json and north-logic.js byte-identical
// to these files). Names re-spelled 2026-11-14 (asciiname -> GeoNames' UTF-8 name, same
// rows in the same order; the two-year hash below proves the deal did not move). If world.json is deliberately regenerated, this is meant to fail: decide
// then what happens to the days already played. "Reproduces itself" above cannot see any of it.
const SERVED = {
  '2026-10-26': ['Peshawar|Paris', 'Bandar Abbas|Nashville', 'Haikou|Dakar', 'Shijiazhuang|Beersheba',
    'Delhi|Medina', 'São Paulo|Mbabane', "Mosul|Xi’an", 'Denver|Yinchuan', 'Algiers|Taiyuan', 'Tyumen|Gothenburg'],
  '2026-10-27': ['Wuxi|Ottawa', 'Jamshedpur|Baghdad', 'Wuhan|Tunis', 'Yuzhno-Sakhalinsk|Düsseldorf',
    'Yerevan|Nashville', 'Kremenchuk|Quebec City', 'Havana|Honolulu', 'Adıyaman|Pyongyang', 'Prague|Astana',
    'Luxembourg|Blagoveshchensk'],
  // Served since (bin/mutate survivors, 2026-11-11): the band and search constants were left
  // as "re-deal only future days" when two days were pinned, but every day since has been
  // played. Dealt by this north-logic.js and world.json, byte-identical to the live site
  // on 2026-11-11 and unchanged in git since 2026-10-27. 11-11 is served east of UTC.
  '2026-10-28': ["Honolulu|Dushanbe","Mainz|Yinchuan","Zürich|Philadelphia","Sanaa|Ho Chi Minh City","Santiago|Maseru","Ashgabat|Rabat","Grozny|Geneva","Changsha|10th of Ramadan City","Abidjan|Georgetown","Algiers|Şanlıurfa"],
  '2026-10-29': ["Tegucigalpa|Nairobi","Kuwait City|Seoul","Shijiazhuang|Florence","Astrakhan|Leipzig","Providence|Xining","Alexandria|Xi’an","Montevideo|Melbourne","Bishkek|Bucharest","Jinan|Seville","Ho Chi Minh City|Djibouti"],
  '2026-10-30': ["Las Vegas|Guangzhou","Lhasa|Diyarbakır","Doha|Haikou","Düsseldorf|Harbin","Hanover|Ulaanbaatar","Bishkek|Geneva","Busan|Tripoli","Rawalpindi|Oklahoma City","Nouakchott|Mumbai","Wuxi|Alexandria"],
  '2026-10-31': ["Yuzhno-Sakhalinsk|Damascus","Nassau|Kyoto","Edirne|Kabul","Petah Tikva|Incheon","Taiyuan|Istanbul","Dubai|Foshan","Bursa|San Jose","Little Rock|Jinan","Quito|Libreville","Bishkek|Marseille"],
  '2026-11-01': ["Zagreb|Suzhou","Paris|Tashkent","Yantai|Gaza City","Istanbul|Harbin","Nanning|Manama","Washington, D.C.|Antakya","Seoul|Bursa","Jeddah|Havana","Chattogram|Ta’if","Kabul|Gwangju"],
  '2026-11-02': ["Katowice|Tangshan","Oradea|Novosibirsk","Muscat|Guatemala City","Bratislava|Ürümqi","Oxford|Ulaanbaatar","Tunis|Srinagar","Nashville|Pyongyang","Rawalpindi|Yokohama","Qingdao|Latakia","New York City|Yerevan"],
  '2026-11-03': ["Milwaukee|Yangzhou","Nassau|Las Vegas","Jamshedpur|Fort-de-France","Jakarta|Mamoudzou","Xi’an|New Orleans","Ürümqi|Yerevan","Baku|Incheon","Lahore|Tripoli","Phoenix|Srinagar","Zhengzhou|Latakia"],
  '2026-11-04': ["Pune|Kyoto","Boston|Jalandhar","Managua|Bandar Seri Begawan","Xiamen|Kingston","Nairobi|Kuala Lumpur","Yinchuan|Plovdiv","Sofia|New York City","Santiago|Adelaide","Baghdad|Nanjing","Islamabad|Rabat"],
  '2026-11-05': ["Tangshan|Brussels","Ürümqi|Kyoto","Shijiazhuang|Ottawa","Jinan|Shymkent","London|Quebec City","Yokohama|Gaza City","Changzhou|Phoenix","San Jose|Aleppo","Seoul|Las Vegas","Xining|Nashville"],
  '2026-11-06': ["Hong Kong|Las Vegas","10th of Ramadan City|Haikou","Bridgetown|Juba","Srinagar|Philadelphia","Hangzhou|Damascus","Little Rock|Athens","Beijing|Şanlıurfa","Ahmedabad|Honolulu","Baghdad|Los Angeles","Deir ez-Zor|Busan"],
  '2026-11-07': ["Dublin|Deir ez-Zor","Vienna|Yantai","Yaoundé|Thanjavur","Fuzhou|Tripoli","Madrid|Nicosia","Quebec City|Cherkasy","Mashhad|Pyongyang","Barcelona|Grozny","Jeju City|Peshawar","Medina|Kunming"],
  '2026-11-08': ["Astana|Philadelphia","San Diego|Rome","San Francisco|Grozny","Doha|Wuhan","Tianjin|Milwaukee","Şanlıurfa|Anshan","Yerevan|Taiyuan","10th of Ramadan City|Suzhou","Jerusalem|Yangzhou","Bishkek|Skopje"],
  '2026-11-09': ["Lhasa|Salt Lake City","Aleppo|Xiamen","Islamabad|Shenyang","New Orleans|Shantou","Ashgabat|Little Rock","Rostov-on-Don|Brussels","Libreville|Mogadishu","Qingdao|Srinagar","Chicago|Pristina","Muscat|Dongguan"],
  '2026-11-10': ["Boston|Guiyang","Guatemala City|Manama","Abuja|Yangon","Gwangju|Tirana","Yaoundé|Panama City","Marseille|New York City","Dushanbe|Naples","Jinan|Little Rock","Yinchuan|Denver","Rostov-on-Don|Ulaanbaatar"],
  '2026-11-11': ["Panama City|Macau","Erzincan|Wuhan","Mashhad|Houston","Denver|Peshawar","Lviv|Novosibirsk","Los Angeles|Lanzhou","Dushanbe|Salt Lake City","Mainz|Volgograd","Little Rock|Baghdad","Hohhot|Tirana"],
};
for (const [day, want] of Object.entries(SERVED)) {
  eq(`${day}: the ten actually served, unchanged`, deal(day).map(([a, b]) => a[0] + '|' + b[0]), want);
}
// The deal is frozen, not just its served days (2026-11-11). Pinning only served days goes
// stale every midnight: on 10-27 the band constants were left as "re-deal only future days",
// and 15 days later those days had been played. A deliberate retune must start on a date not
// yet served and move the hash in the same commit — which the pool switch did (2026-11-16):
// every day from launch to the eve of POOL_SWITCH was hashed with the code and world.json as
// they were before it, and must still deal exactly that; two years from the switch are then
// pinned under the new pool.
const sha = async (days) => {
  const h = (await import('node:crypto')).createHash('sha256');
  for (const d of days) h.update(d + JSON.stringify(L.pairsFor(L.poolFor(W.cities, d), d)));
  return h.digest('hex');
};
{
  const before = []; for (let d = L.FIRST_DAY; d < L.POOL_SWITCH; d = L.nextDay(d)) before.push(d);
  eq('every launch-pool day deals what it dealt before the switch', [before.length, await sha(before)],
    [23, '7e6360770dd7ff5b2ed79984e7bb71360020753715df0129a81f757ac6d3037c']);
  const after = []; for (let d = L.POOL_SWITCH; after.length < 731; d = L.nextDay(d)) after.push(d);
  eq('two years of tens from the switch, unchanged', await sha(after), 'd13e6523449c7a79755f5b5c5d62f7e705251ffd3fffee6e0d0c5386ee563c19');
  const launch = L.poolFor(W.cities, '2026-11-17').map((r) => r.slice(0, 5));
  eq('the launch pool is the launch world.json row for row',
    (await import('node:crypto')).createHash('sha256').update(JSON.stringify(launch)).digest('hex'),
    '5ec6ea7500eee70d94c575766be7680d0d6183b8099221e1a849789987915413');
  // Re-pinned 2026-11-21 when 18 cities took their English names (Köln -> Cologne): every
  // column but the name is still the launch file's, byte for byte.
  eq('the launch pool, names aside, is unchanged since launch',
    (await import('node:crypto')).createHash('sha256').update(JSON.stringify(launch.map((r) => r.slice(1)))).digest('hex'),
    '867ef3e15b1583f5779ed16d1270e27f966e8a35d667544b5426020e1dee0380');
}
// --- the pool switch: famous cities in from POOL_SWITCH, the launch rule's oddities out ---
{
  const inPool = (d, n) => L.poolFor(W.cities, d).some((r) => r[0] === n);
  for (const n of ['Toronto', 'Milan', 'Osaka', 'Miami', 'Seattle', 'Auckland', 'Lyon', 'Manchester'])
    ok(`${n} is in the pool from the switch`, inPool(L.POOL_SWITCH, n) && inPool('practice-1', n) && !inPool('2026-11-17', n));
  for (const n of ['Thanjavur', 'Erzincan', 'Kremenchuk', 'Jamnagar'])
    ok(`${n} leaves the pool at the switch`, inPool('2026-11-17', n) && !inPool(L.POOL_SWITCH, n));
  // kept although their GeoNames id matched no Wikidata city article (under 30 = unmatched)
  for (const n of ['São Paulo', 'Hong Kong', 'Naples', 'Geneva', 'Shenzhen'])
    ok(`${n} stays in the pool`, inPool(L.POOL_SWITCH, n));
  ok('every capital is in both pools', W.cities.filter((r) => r[5] & 1 && ['Paris', 'Ottawa', 'Canberra', 'Abuja', 'Thimphu'].includes(r[0])).every((r) => r[5] === 3));
  ok('no borough of New York City', !W.cities.some((r) => r[0] === 'Manhattan'));
  const sizes = [L.poolFor(W.cities, '2026-11-17').length, L.poolFor(W.cities, L.POOL_SWITCH).length];
  ok('both pools a few hundred cities', sizes.every((n) => n >= 350 && n <= 550), JSON.stringify(sizes));
  ok('the switch is on a day no one had played when it shipped (2026-11-16)', L.POOL_SWITCH > '2026-11-17');
}

// --- boundaries the cases above never stood on (bin/mutate survivors, 2026-10-27) -------
{
  const at = (country, lat, lon) => ({ country, lat, lon });
  ok('a gap exactly at the band floor fits', L.fits(at('X', 10, 0), at('Y', 13, 100), [3, 5]));
  ok('a gap exactly at the band ceiling fits', L.fits(at('X', 10, 0), at('Y', 15, 100), [3, 5]));
  ok('a longitude gap of exactly MIN_LON_GAP fits', L.fits(at('X', 10, 0), at('Y', 14, L.MIN_LON_GAP), [3, 5]));
  ok('one degree short of MIN_LON_GAP does not', !L.fits(at('X', 10, 0), at('Y', 14, L.MIN_LON_GAP - 1), [3, 5]));
  eq('lonGap just past 180 wraps', L.lonGap({ lon: -170 }, { lon: 10.5 }), 179.5);
  eq('just north of the equator is N', L.fmtLat(0.5), '0.5°N');
  const g = (km) => L.gapKm({ lat: km / L.KM_PER_DEG }, { lat: 0 });
  eq('10.5 km rounds to tens', g(10.5), '10 km');
  eq('just over 1,000 km keeps the thousands comma', g(1000.4), '1,000 km');
  // Above 1,000 km the gap rounds to the nearest hundred, and the DIVISOR of that round was
  // unpinned: 1000.4 and 2,200 happen to give the same answer under `km / 101`, so only a
  // value whose half-hundred sits between the two divisors can see it. 1050 -> 1,100, and
  // under `/101` it would read 1,000.
  eq('1,050 km rounds up to the nearest hundred, not down', g(1050), '1,100 km');
  eq('the first day itself can be the missed one', L.missedDay('2026-10-28', () => false), '2026-10-27');
  eq('...and back to FIRST_DAY when the later ones were played',
    L.missedDay('2026-10-28', (d) => d !== L.FIRST_DAY), L.FIRST_DAY);
}
{
  const tiny = [['P', 'X', 10, 0, 1], ['Q', 'Y', 40, 100, 1], ['R', 'Z', -20, -100, 1]];
  const P = L.pairsFor(tiny, 'd', 3);
  ok('a tiny pool widens the band rather than hang', P.length === 1, JSON.stringify(P));
}

// --- the widening fallback, which the real pool never reaches (2026-11-19) -------------
// 13 survivors had been accepted as equivalent and the sweep says each changes a deal:
// the try count, the widen count and its factor only act once a band runs dry, and no
// day of the real pool ever runs one dry, so the frozen hashes above cannot see them.
// A deal is still a function of its date whatever the pool, so these are pinned too.
{
  // Band 0 is [10, 18]: a gap of 0.5 fits only at the SIXTH widening, [10/32, 18*32];
  // a gap of 0.2 would need a seventh, so that pool deals nothing.
  eq('a pair that fits only at the last widening is found', L.pairsFor([['P', 'X', 10, 0, 1], ['Q', 'Y', 10.5, 100, 1]], 'd', 1), [[1, 0]]);
  eq('...and one that would need a seventh is not', L.pairsFor([['P', 'X', 10, 0, 1], ['Q', 'Y', 10.2, 100, 1]], 'd', 1), []);
  // Five dry levels spend exactly 5 x 4000 tries before the sixth deals, so which way
  // round the pair comes out depends on that count; 20 seeds, so one lucky parity cannot hide it.
  eq('the last-widening pair, 20 seeds, each the way round it always was',
    'abcdefghijklmnopqrst'.split('').map((s) => L.pairsFor([['P', 'X', 10, 0, 1], ['Q', 'Y', 10.5, 100, 1]], s, 1)[0].join('')).join(''),
    '0110101010100101101001101010100101101010');
  // Round 1 fits as dealt; rounds 2-3 exhaust 4000 tries and widen, so which pair they land
  // on depends on exactly how many draws each level spent.
  const wide = [['A', 'X', 0, 0, 1], ['B', 'Y', 30, 60, 1], ['C', 'Z', -25, -80, 1], ['D', 'W', 52, 140, 1], ['E', 'V', 4, -150, 1], ['F', 'U', 70, 100, 1]];
  eq('a pool that has to widen deals the same ten as ever', ['a', 'b'].map((s) => L.pairsFor(wide, s, 3)),
    [[[5, 3], [0, 4], [1, 2]], [[5, 3], [4, 0], [2, 1]]]);
  const r = L.rng(L.hash('2026-11-19'));
  eq('rng: the stream is pinned', [r(), r(), r()], [0.041265806183218956, 0.9250363318715245, 0.16971850977279246]);
  // More rounds than bands: the rest stay in the last (hardest) band.
  const P = L.pairsFor(L.poolFor(W.cities, 'practice-1'), 'practice-1', L.BANDS.length + 2), C = L.poolFor(W.cities, 'practice-1').map(L.city);
  ok('more rounds than bands: all dealt, the extra ones in the last band',
    P.length === L.BANDS.length + 2 && P.slice(L.BANDS.length - 1).every(([i, j]) => L.fits(C[i], C[j], L.BANDS[L.BANDS.length - 1])), JSON.stringify(P.slice(-3)));
  eq('city: pop is the fifth column', L.city(['N', 'C', 1, 2, 345, 3]).pop, 345);
  eq('lonGap: -180 and 180 are one meridian', L.lonGap({ lon: -180 }, { lon: 180 }), 0);
  // app.js orders "X is north of Y" by northIndex; on a tie it names the left city first.
  eq('northIndex: a tie points left', L.northIndex({ lat: 12 }, { lat: 12 }), 0);
}

// --- the reveal map's window (2026-11-22) ------------------------------------------------
// 518 of the 3650 rounds dealt 2026-11-22..2027-11-21 pair cities more than 180° of
// longitude apart; they used to get the whole world with the cities at its two edges.
{
  const kobe = { lat: 34.69, lon: 135.18 }, fw = { lat: 32.73, lon: -97.32 };
  const v = L.mapView(kobe, fw), u = L.mapView(fw, kobe);
  eq('map: a Pacific pair is framed the short way (128° + 40)', Math.round(v.w), 168);
  eq('map: either order gives the same window', [u.x, u.w, u.ax, u.bx], [v.x, v.w, v.bx, v.ax]);
  eq('map: the western city is moved east of the dateline', [v.ax, Math.round(v.bx * 100) / 100], [135.18, 262.68]);
  ok('map: Pacific window straddles 180', v.x < 180 && v.x + v.w > 180, JSON.stringify(v));
  // a pair that does not cross keeps its old window exactly (golden from the pre-change code)
  eq('map: Rome/New York window unchanged', L.mapView(A, B), { x: -94, y: -72.925, w: 126.5, h: 63.25, ax: 12.5, bx: -74 });
  eq('map: a close pair zooms no tighter than 70°', L.mapView({ lat: 50, lon: -170 }, { lat: 40, lon: -169 }).x, -180);
  // The other three edges of the same two clamps. Only the WEST one (-180) was pinned, so
  // `180 - w` -> `181 - w`, `180 - w` -> `180 + w`, `-85` -> `-86` and `85 - h` -> `86 - h`
  // all survived while the sweep could already tell each apart (2026-11-24). Note the y
  // axis is inverted (y is built from -(lat)), so a NORTHERN pair lands on the -85 floor
  // and a SOUTHERN pair on the 85 - h ceiling -- not the other way round.
  eq('map: a pair against the dateline stops at the east edge, not past it',
    L.mapView({ lat: 50, lon: 170 }, { lat: 40, lon: 179 }).x, 110);
  eq('map: a far-northern pair stops at the -85 floor',
    L.mapView({ lat: 84, lon: 0 }, { lat: 85, lon: 5 }).y, -85);
  eq('map: a far-southern pair stops at the 85 - h ceiling',
    L.mapView({ lat: -84, lon: 0 }, { lat: -85, lon: 5 }).y, 50);
  // every round of the coming year: both cities inside, and no window wider than 220°
  let bad = 0, widest = 0, d = '2026-11-22';
  for (let n = 0; n < 365; n++, d = L.nextDay(d)) {
    const p = L.poolFor(W.cities, d), C = p.map(L.city);
    for (const [i, j] of L.pairsFor(p, d)) {
      const m = L.mapView(C[i], C[j]); widest = Math.max(widest, m.w);
      const inside = (cx, lat) => cx > m.x && cx < m.x + m.w && -lat > m.y && -lat < m.y + m.h;
      if (!inside(m.ax, C[i].lat) || !inside(m.bx, C[j].lat) || Math.abs(m.ax - m.bx) > 180) bad++;
    }
  }
  eq('map: every city of the year sits inside its window, the short way round', bad, 0);
  ok('map: no window of the year is wider than 220°', widest <= 220, `widest ${widest}`);
}

// --- the magnifier for a close pair (2026-11-23) ------------------------------------------
// Honolulu 21.31 / Jeddah 21.49 was round 10 on 2026-11-23: 0.18° on a 70°-wide map is
// under a pixel at phone width, and the two lines drew as one.
{
  const hnl = { name: 'Honolulu', country: 'US', lat: 21.31, lon: -157.86 }, jed = { name: 'Jeddah', country: 'SA', lat: 21.49, lon: 39.19 };
  const v = L.mapView(hnl, jed), z = L.insetView(hnl, jed, v);
  ok('inset: a hair-breadth pair gets a magnifier', z !== null);
  // Rome/New York, 1.2° on a 126°-wide map, is 3 px apart at phone width: it gets one too
  ok('inset: Rome/New York (3 px apart on a phone) gets one', L.insetView(A, B) !== null);
  // The map is centred on the two lines, so the box's half must not depend on the hemisphere:
  // a close pair and its mirror across the equator both get the box in the lower half.
  // `(-a.lat - b.lat) * 2` for `/ 2` sent only the southern one up top (12-11).
  for (const [p, q] of [[{ lat: -33.87, lon: 151.21 }, { lat: -34.0, lon: 18.42 }], [{ lat: -20.1, lon: 57.5 }, { lat: -20.2, lon: -43.9 }]]) {
    const m = (c) => ({ ...c, lat: -c.lat });
    const vs = L.mapView(p, q), zs = L.insetView(p, q, vs), vn = L.mapView(m(p), m(q)), zn = L.insetView(m(p), m(q), vn);
    ok(`inset: same half both sides of the equator (${p.lat})`, zs && zn && (zs.y > vs.y + vs.h / 2) === (zn.y > vn.y + vn.h / 2),
      JSON.stringify([zs && zs.y, vs.y, zn && zn.y, vn.y]));
  }
  // When mapView's clamp pushes the lines off-centre, the box goes to the OTHER half. Buenos
  // Aires/Perth (shipped) frames them 1.8° below centre, so the box goes up top; `v.h * 2`
  // for `v.h / 2` in `top` sent it down onto their half -- 1,276 shipped pairs moved (12-14).
  for (const [p, q] of [[{ name: 'Buenos Aires', lat: -34.61, lon: -58.38 }, { name: 'Perth', lat: -31.95, lon: 115.86 }],
    [{ name: 'Montevideo', lat: -34.9, lon: -56.19 }, { name: 'Perth', lat: -31.95, lon: 115.86 }]]) {
    const vc = L.mapView(p, q), zc = L.insetView(p, q, vc), mid = -(p.lat + q.lat) / 2;
    ok(`inset: lines below centre (${p.name}/${q.name}) put the box up top`,
      mid > vc.y + vc.h / 2 + 1 && zc && zc.y + zc.h / 2 < vc.y + vc.h / 2, JSON.stringify([mid, vc.y, vc.h, zc && zc.y]));
  }
  ok('inset: none for a wide gap', L.insetView({ lat: 50, lon: 0 }, { lat: 35, lon: 60 }) === null);
  // When NO corner is clear the box still has to go somewhere, and `|| place(corners[0])`
  // says: back to the first preference. Nothing exercised that -- instrumenting the search
  // on 2026-12-02 showed corner 0 clear on all 4,536 synthetic pairs and on 3,060 of the
  // 3,093 real ones, corner 2 taking the other 33, and the fallback never running at all,
  // so `corners[0]` read as `corners[1]` survived. Two long names on a narrow 70° map block
  // every corner; the expected position is computed from the view rather than pinned as a
  // number, so it states the RULE (first preference: the half away from the lines, the side
  // away from the label sharing it) instead of today's arithmetic.
  {
    const LONG = 'Sault Ste. Marie Ontario';
    const fa = { name: LONG, country: 'US', lat: -67, lon: -175 };
    const fb = { name: LONG, country: 'US', lat: -66.3, lon: -174.7 };
    const fv = L.mapView(fa, fb), fz = L.insetView(fa, fb, fv);
    const pad = fv.w * 0.02, bw = fv.w * 0.32, bh = fv.h * 0.34;
    ok('inset: two long names on a narrow map still get a box', fz !== null, JSON.stringify(fv));
    ok('inset: with no corner clear it falls back to the first preference, not the second',
      Math.abs(fz.x - (fv.x + fv.w - pad - bw)) < 1e-9 && Math.abs(fz.y - (fv.y + fv.h - pad - bh)) < 1e-9,
      JSON.stringify([fv, fz]));
  }
  ok('inset: the north line is drawn above the south one', z.yn < z.ys, JSON.stringify(z));
  ok('inset: the lines are pulled apart to INSET_SPREAD of the box', Math.abs((z.ys - z.yn) - L.INSET_SPREAD * z.h) < 1e-9);
  eq('inset: k is the magnification', z.k, Math.round((z.ys - z.yn) / 0.18));
  ok('inset: the box is inside the map', z.x >= v.x && z.y >= v.y && z.x + z.w <= v.x + v.w && z.y + z.h <= v.y + v.h, JSON.stringify([v, z]));
  // the lines sit in the upper half here, so the box goes at the bottom, away from Honolulu
  // (the south city, whose label hangs below its line)
  ok('inset: the box is in the half away from the lines', z.y > v.y + v.h / 2);
  const hx = v.ax;
  ok('inset: and on the other side from the south label', (hx > v.x + v.w / 2) === (z.x < v.x + v.w / 2), JSON.stringify({ hx, z }));
  const same = (u, w) => JSON.stringify(u) === JSON.stringify(w);
  ok('inset: either order gives the same box', same(L.insetView(jed, hnl), z) || (() => { const y = L.insetView(jed, hnl); return y.x === z.x && y.y === z.y && y.yn === z.yn; })());
  // labels where app.js put them before labelAt existed: Rome (north, east edge) ends at its
  // dot above its line; New York (south, west edge) starts at its dot below it
  const rv = L.mapView(A, B), fs = rv.w / 26, rl = L.labelAt(A, rv.ax, true, rv), nl = L.labelAt(B, rv.bx, false, rv);
  eq('label: Rome above its line, anchored at the end', [rl.anchor, rl.y], ['end', -41.9 - fs * 0.7]);
  eq('label: New York below its line, anchored at the start', [nl.anchor, nl.y], ['start', -40.7 + fs * 1.3]);
  eq('label: the box spans the text from the anchor', [rl.box[2], nl.box[0], Math.round(rl.box[2] - rl.box[0])], [rv.ax, rv.bx, Math.round(0.6 * fs * 'A 41.9°N'.length)]);
  // --- labelAt's anchor and box, swept (2026-12-01) ------------------------------------
  // Only the one Rome/New York pair above checked these, so seven mutations of the anchor
  // thresholds and the box arithmetic scored clean: the anchor's `<`/`>` both ways, the
  // 0.75 term's sign, `cx - tw` for an end label, `tw / 2` for a middle one, and both of
  // the box's vertical offsets. The box is what the magnifier dodges, so a wrong one puts
  // the box over a name.
  {
    const seen = new Set();
    const bad = [];
    for (const c of [{ name: 'Rome', country: 'IT', lat: 41.9, lon: 12.5 },
      { name: 'Sydney', country: 'AU', lat: -33.9, lon: 151.2 },
      { name: 'Reykjavik-Hafnarfjordur', country: 'IS', lat: 64.1, lon: -21.9 }]) {
      const v = L.mapView(c, { name: 'Far', country: 'ZZ', lat: c.lat + 20, lon: c.lon + 60 });
      const fs = v.w / 26, tw = 0.6 * fs * `${c.name} ${L.fmtLat(c.lat)}`.length;
      for (let f = 0; f <= 1.0001; f += 1 / 64) {
        for (const isNorth of [true, false]) {
          const cx = v.x + v.w * f, g = L.labelAt(c, cx, isNorth, v);
          const want = f < 0.25 ? 'start' : f > 0.75 ? 'end' : 'middle';
          seen.add(g.anchor);
          // the anchor follows where the city sits across the window
          if (g.anchor !== want && Math.abs(f - 0.25) > 1e-12 && Math.abs(f - 0.75) > 1e-12) bad.push(['anchor', c.name, f, g.anchor, want]);
          // the box brackets the text: it starts at cx for a start anchor, ends at cx for an
          // end one, and is centred on cx in the middle — and is tw wide either way
          const x0 = g.anchor === 'start' ? cx : g.anchor === 'end' ? cx - tw : cx - tw / 2;
          if (g.box[0] !== x0 || g.box[2] !== x0 + tw) bad.push(['box x', c.name, f, g.anchor, g.box.slice(0, 3)]);
          // and it reaches 0.8 em above the baseline and 0.2 em below it
          if (g.box[1] !== g.y - fs * 0.8 || g.box[3] !== g.y + fs * 0.2) bad.push(['box y', c.name, f, g.box[1], g.box[3]]);
          if (g.fs !== fs || g.x !== cx) bad.push(['fs/x', c.name, f, g.fs, g.x]);
        }
      }
    }
    eq('label: the anchor and box follow the city across the window', [bad.length, bad.slice(0, 4)], [0, []]);
    eq('label: the sweep reaches all three anchors', [...seen].sort(), ['end', 'middle', 'start']);
    // the thresholds are strict both ways: dead on a quarter line the label is 'middle'
    const qv = L.mapView(A, B);
    eq('label: exactly on the quarter lines the anchor is middle',
      [0.25, 0.75].map((f) => L.labelAt(A, qv.x + qv.w * f, true, qv).anchor), ['middle', 'middle']);
  }

  // --- which side the magnifier takes (2026-12-01) --------------------------------------
  // `sideX` reads whether the city whose label shares the box's half sits right of the
  // window's centre; the box then goes to the other side. Only the Honolulu/Jeddah pair
  // checked it, so moving the centre line (`v.x + v.w / 2` -> `-`, and `/ 2` -> `/ 3`)
  // scored clean. Both halves and both sides, as four pairs:
  for (const [lat, lon, dlon, what] of [[41.9, -120, 9, 'north hemisphere, west'], [41.9, 111, 9, 'north hemisphere, east'],
    [-41.9, -120, 9, 'south hemisphere, west'], [-41.9, 111, 9, 'south hemisphere, east']]) {
    const a = { name: 'Aa', country: 'X', lat, lon }, b = { name: 'Bb', country: 'Y', lat: lat + 0.2, lon: lon + dlon };
    const v = L.mapView(a, b), q = L.insetView(a, b, v);
    const top = q.y < v.y + v.h / 2;
    // the label sharing the box's half: the north city's sits above its line, the south
    // city's hangs below, so the top half is shared by the north city
    const nx = a.lat >= b.lat ? v.ax : v.bx, sx = a.lat >= b.lat ? v.bx : v.ax;
    const shares = top ? nx : sx;
    ok(`inset: the box takes the side away from the label sharing its half (${what})`,
      (shares > v.x + v.w / 2) === (q.x < v.x + v.w / 2), JSON.stringify({ v, q, top, shares }));
  }

  // A pair framed across the dateline whose window runs just past 180: it must NOT be
  // pulled back inside, or the two cities stop facing each other over the Pacific. `hi`
  // here is 180.5, so `hi <= 180` and `hi <= 181` disagree.
  {
    const d1 = { name: 'D1', country: 'X', lat: 10, lon: 1 }, d2 = { name: 'D2', country: 'Y', lat: 20, lon: -179.5 };
    const dv = L.mapView(d1, d2);
    eq('map: the pair framed across the dateline puts hi just past 180', Math.max(dv.ax, dv.bx), 180.5);
    // unclamped: (1 + 180.5) / 2 - 219.5 / 2. Clamping it (as `hi <= 181` would) drags the
    // window to -39.5 and the two cities stop facing each other over the Pacific.
    eq('map: a window running past 180 is left unclamped', dv.x, -19);
  }

  // Two cities at the SAME latitude: the pair's midpoint lands exactly on the window's
  // vertical centre, which is the one input that tells `>` from `>=` in `top`. "Lines in
  // the lower half" is strict, so a dead-centre pair is not in the lower half and the box
  // goes to the bottom. (lat -41 twice, 9° apart: mid 41 === v.y + v.h/2 exactly.)
  const e1 = { name: 'Alpha', country: 'X', lat: -41, lon: -120 }, e2 = { name: 'Beta', country: 'X', lat: -41, lon: -111 };
  const ev = L.mapView(e1, e2), ez = L.insetView(e1, e2, ev);
  eq('inset: a dead-centre pair sits exactly on the window centre', (-e1.lat - e2.lat) / 2, ev.y + ev.h / 2);
  ok('inset: and its box goes to the bottom, not the top', ez && ez.y > ev.y + ev.h / 2, JSON.stringify([ev, ez]));
  // Equal latitudes also decide `nA`, and it breaks the tie the way northIndex does: the
  // FIRST city is the north one. So the label sharing the bottom half is Beta's, east of
  // the window's centre, and the box goes west. Reading it as `a.lat > b.lat` makes Alpha
  // the south city and sends the box to the other side.
  eq('inset: equal latitudes make the first city the north one, as northIndex does',
    [L.northIndex(e1, e2), ez.x], [0, ev.x + ev.w * 0.02]);
  // a pair in the southern hemisphere near the bottom clamp: lines low, box at the top
  const s1 = { name: 'S1', lat: -80.2, lon: -68.3 }, s2 = { name: 'S2', lat: -80, lon: 10 };
  const sv = L.mapView(s1, s2), sz = L.insetView(s1, s2, sv);
  ok('inset: lines in the lower half put the box at the top', sz && sz.y + sz.h < sv.y + sv.h / 2, JSON.stringify([sv, sz]));
  // every round of the coming year at phone width (350 px of map): no two lines closer than
  // 6 px without a box, and no box over either city or the label that shares its half
  // (labels as app.js places them: fs = w/26, ~0.6 fs per character, anchored by position)
  let bare = 0, hits = [], boxes = 0, d = '2026-11-23';
  // where each box sits, so the two assertions below cannot pass vacuously
  const sides = { left: 0, right: 0, top: 0, bottom: 0 }, outside = [], offpad = [];
  for (let n = 0; n < 365; n++, d = L.nextDay(d)) {
    const p = L.poolFor(W.cities, d), C = p.map(L.city);
    for (const [i, j] of L.pairsFor(p, d)) {
      const a = C[i], b = C[j], m = L.mapView(a, b), q = L.insetView(a, b, m);
      if (!q) { if (Math.abs(a.lat - b.lat) * 350 / m.w < 6) bare++; continue; }
      boxes++;
      // The box is pad in from the two edges of the corner it took. Until 2026-12-01 only
      // the one hand-written Honolulu/Jeddah pair was checked for this, and the year sweep
      // below asked only that a box cover no city or label — which a box shoved clean OUT
      // of the window satisfies too. Four mutations of `place`'s arithmetic (the right
      // edge's `v.x + v.w - pad - w` three ways, the top's `v.y + pad`) scored clean there.
      const pad = m.w * 0.02;
      const atX = q.x === m.x + pad ? 'left' : q.x === m.x + m.w - pad - q.w ? 'right' : null;
      const atY = q.y === m.y + pad ? 'top' : q.y === m.y + m.h - pad - q.h ? 'bottom' : null;
      if (atX && atY) { sides[atX]++; sides[atY]++; } else offpad.push([d, a.name, b.name, atX, atY]);
      if (q.x < m.x || q.y < m.y || q.x + q.w > m.x + m.w || q.y + q.h > m.y + m.h) outside.push([d, a.name, b.name, q.x, q.y]);
      const north = L.northIndex(a, b), over = ([x0, y0, x1, y1]) => x1 > q.x && x0 < q.x + q.w && y1 > q.y && y0 < q.y + q.h;
      [[a, m.ax, 0], [b, m.bx, 1]].forEach(([c, cx, k]) => {
        const cy = -c.lat, r = m.w / 110;
        if (over([cx - r, cy - r, cx + r, cy + r])) hits.push([d, c.name, 'dot']);
        if (over(L.labelAt(c, cx, k === north, m).box)) hits.push([d, c.name, 'label']);
      });
    }
  }
  eq('inset: no round of the year leaves two lines under 6 px apart without a box', bare, 0);
  ok('inset: the year has boxes to check', boxes > 1000, `boxes ${boxes}`);
  eq('inset: no box of the year covers a city or its label', [hits.length, hits.slice(0, 5)], [0, []]);
  eq('inset: every box of the year is pad in from the two edges of its corner', [offpad.length, offpad.slice(0, 5)], [0, []]);
  eq('inset: no box of the year falls outside the map window', [outside.length, outside.slice(0, 5)], [0, []]);
  // and the year really does use both sides and both halves, or the two checks above would
  // hold for an untaken branch: corners 2 and 4 of the preference list never win on real
  // data (measured 2026-12-01: 3056 boxes at corner 1, 33 at corner 3, 0 at 2 or 4, and the
  // `|| place(corners[0])` fallback never fires), so the top/bottom split is the one that
  // exercises `place`'s y and the left/right split its x.
  ok('inset: the year puts boxes against both side edges and both halves',
    sides.left > 0 && sides.right > 0 && sides.top > 0 && sides.bottom > 0, JSON.stringify(sides));
}

// --- the equator's name on its dotted line (2026-12-02) -----------------------------------
{
  const mgm = { name: 'Montgomery', country: 'US', lat: 32.37, lon: -86.3 }, nce = { name: 'Nice', country: 'FR', lat: 43.7, lon: 7.27 };
  eq('equator: no label when the map does not reach it (Montgomery/Nice)', L.equatorLabel(mgm, nce), null);
  // the equator half a degree below the window's bottom edge: the label's spot above the
  // line is still inside the map, so only the in-view check keeps a name off a missing line
  const e1 = { name: 'E1', country: 'X', lat: 20, lon: 0 }, e2 = { name: 'E2', country: 'Y', lat: 31, lon: 60 }, ev = L.mapView(e1, e2);
  ok('equator: fixture puts it just below the window', Math.abs(ev.y + ev.h + 0.5) < 1e-9, JSON.stringify(ev));
  eq('equator: no label when the line is just out of view', L.equatorLabel(e1, e2, ev), null);
  const tip = { name: 'Tripoli', country: 'LY', lat: 32.89, lon: 13.19 }, hnl = { name: 'Honolulu', country: 'US', lat: 21.31, lon: -157.86 };
  const tv = L.mapView(tip, hnl), te = L.equatorLabel(tip, hnl, tv);
  ok('equator: labelled when the map shows it (Tripoli/Honolulu)', te !== null, JSON.stringify(tv));
  ok('equator: the label sits on its line, just above it', te && te.y < 0 && te.y > -te.fs, JSON.stringify(te));
  ok('equator: first choice is the right end', te && te.anchor === 'end' && Math.abs(te.x - (tv.x + tv.w * 0.985)) < 1e-9, JSON.stringify(te));
  // Kampala sits 0.3° north of the equator; a pair putting it at the right end of the window
  // takes that spot, and the label must move to the left end, not draw over the city
  const kla = { name: 'Kampala', country: 'UG', lat: 0.32, lon: 32.58 }, lim = { name: 'Lima', country: 'PE', lat: -12.04, lon: -77.03 };
  const kv = L.mapView(kla, lim), ke = L.equatorLabel(kla, lim, kv);
  ok('equator: a city on the line pushes the label to the other end', ke && ke.anchor === 'start' && ke.x < kv.x + kv.w / 2, JSON.stringify({ kv, ke }));
  // a magnifier sitting on the label's first spot pushes it too
  const zt = { x: tv.x + tv.w * 0.6, y: -5, w: tv.w * 0.4, h: 10 }, tz = L.equatorLabel(tip, hnl, tv, zt);
  ok('equator: the magnifier pushes the label off its box', tz && tz.anchor === 'start', JSON.stringify(tz));
  // both ends of both sides blocked: no label rather than one drawn over something
  ok('equator: nowhere clear means no label', L.equatorLabel(tip, hnl, tv, { x: tv.x, y: -20, w: tv.w, h: 40 }) === null);

  // the coming year: every map that frames the equator, at phone width, gets the label
  // inside the window and clear of both dots, both labels and the magnifier
  let framed = 0, labelled = 0, below = 0, bad = [];
  const over = (p, q) => p[2] > q[0] && p[0] < q[2] && p[3] > q[1] && p[1] < q[3];
  for (let n = 0, d = '2026-12-02'; n < 365; n++, d = L.nextDay(d)) {
    const p = L.poolFor(W.cities, d), C = p.map(L.city);
    for (const [i, j] of L.pairsFor(p, d)) {
      const a = C[i], b = C[j], v = L.mapView(a, b), z = L.insetView(a, b, v), e = L.equatorLabel(a, b, v, z);
      if (v.y < 0 && v.y + v.h > 0) framed++;
      if (!e) continue;
      labelled++; if (e.y > 0) below++;
      const r = v.w / 110, nA = a.lat >= b.lat;
      const keep = [[a, v.ax, nA], [b, v.bx, !nA]].flatMap(([c, cx, nn]) => [[cx - r, -c.lat - r, cx + r, -c.lat + r], L.labelAt(c, cx, nn, v).box]);
      if (z) keep.push([z.x, z.y, z.x + z.w, z.y + z.h]);
      const inside = e.box[0] >= v.x && e.box[2] <= v.x + v.w && e.box[1] >= v.y && e.box[3] <= v.y + v.h;
      if (!inside || keep.some((k) => over(k, e.box))) bad.push(`${d} ${a.name}/${b.name}`);
    }
  }
  ok('equator: the year frames it often', framed > 1000, `framed ${framed}`);
  ok('equator: nearly every framed map gets the label', labelled >= framed * 0.95, `${labelled} of ${framed}`);
  eq('equator: no label of the year falls outside the map or over a city, label or magnifier', [bad.length, bad.slice(0, 5)], [0, []]);
  ok('equator: the year uses the spot below the line too', below > 0, `below ${below}`);
}

// --- the equator label's boundaries (2026-12-03) -------------------------------------------
// The block above tests equatorLabel over a year of real tens, and a year never lands on a
// boundary: bin/mutwatch found FOURTEEN survivors inside the function the day after it
// shipped, every one of them a comparison or a constant that only decides something when an
// edge falls exactly on another edge. They first read "same" only because the equivalence
// sweep did not reach the function at all; once it did, all fourteen came back DIFFERS --
// real gaps, not equivalents. Each test below is the one input that settles one of them.
// The expected geometry is worked out here from v.w with this file's own arithmetic rather
// than asked of the module, so a changed fs, tw, pad or r parts the two.
{
  const W_ = 120, H_ = 60, X_ = -60;
  const fs = W_ / 26 * 0.85, tw = 0.6 * fs * 7, pad = W_ * 0.015, r = W_ / 110;
  const ey = -fs * 0.4;
  const B0 = X_ + W_ - pad - tw, B1 = ey - fs * 0.8, B2 = X_ + W_ - pad, B3 = ey + fs * 0.2;
  const city = (lat, name = 'A') => ({ name, country: 'X', lat, lon: 0 });
  const far = city(-40, 'B');                       // parked well south, one-letter name
  const EV = (y, ax = -30, bx = 30) => ({ x: X_, y, w: W_, h: H_, ax, bx });
  const ROW1 = { x: B2, y: ey, anchor: 'end', fs, box: [B0, B1, B2, B3] };

  // The plain answer: the right end of the window, one line above the line. This alone
  // settles `fs` (v.w / 26) and the box's own bottom edge (y + fs * 0.2), both of which
  // are in the answer, so no map has to be drawn to see them change.
  eq('equator: the first row is the window\'s right end, a line above the line', L.equatorLabel(city(20), far, EV(-30)), ROW1);

  // In view, or not, decided on the edge itself. mapView cannot be asked for these three
  // exactly -- they are written by hand for that reason.
  eq('equator: the line exactly on the window\'s top edge is not in the map', L.equatorLabel(city(20), far, EV(0)), null);
  eq('equator: the line exactly on the window\'s bottom edge is not in the map', L.equatorLabel(city(20), far, EV(-H_)), null);
  eq('equator: a window that starts below the line gets no label', L.equatorLabel(city(20), far, EV(0.5)), null);

  // The row has to fit the window, and a row whose top sits exactly ON the top edge fits.
  eq('equator: a row touching the window\'s top edge still fits', L.equatorLabel(city(20), far, EV(B1)), ROW1);

  // Touching is not overlapping: each of the four comparisons in the overlap test, with a
  // city's dot placed so that one edge lands exactly on the Equator box's matching edge.
  // `k1 < box[3]` needs its dot a little LEFT of the box, because an 'end'-anchored name
  // ends at its city and would otherwise cover the row before the dot is ever consulted --
  // which is what hid that one.
  const ulp = (v, k) => { const f = new Float64Array(1); f[0] = v; const i = new BigInt64Array(f.buffer); i[0] += BigInt(k); return f[0]; };
  const latTie = [...Array(13)].map((_, i) => ulp(-(B3 + r), i - 6)).find((l) => -l - r === B3);
  ok('equator: the touching-dot fixture really touches, bit for bit', latTie !== undefined && -latTie - r === B3, String(latTie));
  const mid = -(B1 + B3) / 2;
  for (const [n, ax, lat] of [
    ['its right edge on the box\'s left', B0 - r, mid],
    ['its left edge on the box\'s right', B2 + r, mid],
    ['its bottom edge on the box\'s top', (B0 + B2) / 2, -(B1 - r)],
    ['its top edge on the box\'s bottom', B0 - r / 2, latTie],
  ]) eq(`equator: a dot ${n} does not push the label`, L.equatorLabel(city(lat), far, { x: X_, y: -30, w: W_, h: H_, ax, bx: X_ + 1 }), ROW1);

  // The dot's radius is v.w/110. A dot inside that radius of the row covers it; the same
  // dot at v.w/111 would not, and the label would wrongly stay on top of the city.
  const eps = (W_ / 110 - W_ / 111) / 2;
  eq('equator: a dot inside the dot\'s own radius pushes the label to the other end',
    L.equatorLabel(city(mid), far, { x: X_, y: -30, w: W_, h: H_, ax: B0 - r + eps, bx: X_ + 1 }),
    { x: X_ + pad, y: ey, anchor: 'start', fs, box: [X_ + pad, B1, X_ + pad + tw, B3] });
  eq('equator: the same dot a hair further out leaves it alone',
    L.equatorLabel(city(mid), far, { x: X_, y: -30, w: W_, h: H_, ax: B0 - r - eps, bx: X_ + 1 }), ROW1);

  // Two cities at the SAME latitude. `nA` is `a.lat >= b.lat`, so equal latitudes are the
  // only input where it parts from `>`, and it decides which name hangs below its line --
  // which is one of the boxes the label has to dodge.
  {
    const nm = 'Antananarivo', a = { name: nm, country: 'X', lat: -4, lon: -20 }, b = { name: nm, country: 'X', lat: -4, lon: 20 };
    const v = L.mapView(a, b), w2 = v.w, f2 = w2 / 26 * 0.85, t2 = 0.6 * f2 * 7, p2 = w2 * 0.015, e2 = -f2 * 0.4;
    eq('equator: two cities at the same latitude put the label at the right end',
      L.equatorLabel(a, b, v), { x: v.x + w2 - p2, y: e2, anchor: 'end', fs: f2,
        box: [v.x + w2 - p2 - t2, e2 - f2 * 0.8, v.x + w2 - p2, e2 + f2 * 0.2] });
  }

  // The second row, below the line, and the bottom edge that refuses it. Getting there at
  // all needs the first row blocked at both ends, so both cities sit on the equator at the
  // two edges of the window. Then the window's bottom is the only thing left to say no --
  // and if it cannot, the name is drawn off the bottom of the map.
  {
    const b3r2 = fs * 1.1 + fs * 0.2;               // the second row's bottom edge
    const EQ2 = (y, h) => ({ x: X_, y, w: W_, h, ax: X_ + W_ - 2, bx: X_ + 2 });
    const on = city(0.02, 'A'), un = { name: 'B', country: 'X', lat: -0.02, lon: 50 };
    // v.y = -b3r2 with v.h = 2 * b3r2 makes v.y + v.h exactly b3r2 (2x - x is exact)
    eq('equator: the second row touching the window\'s bottom edge still fits',
      L.equatorLabel(on, un, EQ2(-b3r2, 2 * b3r2)),
      { x: B2, y: fs * 1.1, anchor: 'end', fs, box: [B0, fs * 1.1 - fs * 0.8, B2, b3r2] });
    eq('equator: a second row that would fall off the bottom of the map is not drawn',
      L.equatorLabel(on, un, EQ2(-H_ + 0.05, H_)), null);
  }
}

console.log(`${fail ? 'FAIL' : 'ok'} north-logic: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
