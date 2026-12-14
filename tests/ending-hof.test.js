/* 10번 — 천하통일 엔딩 연표 & 명예의 전당
 *
 * 확인하는 것
 *  · 한 회차가 걸어온 길(거병 → 성 함락·천도·연의·대첩·세력 멸망 → 종막)이 시간 순 연표로 엮인다
 *  · 최종 통계(걸린 턴·통일 연월·전투 승률·휘하 명장 TOP 3·명성/관직·평가 등급)가 함께 계산된다
 *  · 연표는 엔진이 실제로 남긴 기록(state.chronicle)에서, 옛 세이브는 log·capitalLog·firedHistoryEvents 에서
 *  · 명예의 전당은 localStorage 에 영구 저장되고, 같은 판은 두 번 남지 않으며, 정렬·상세 열람이 된다
 *  · 은퇴·멸망은 배지로 구분된다
 *  · 어디에도 한자가 없다
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as E from '../js/engine.js';
import * as Hof from '../js/hof.js';

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
const root = new URL('..', import.meta.url);
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, root)), 'utf8');

/* localStorage 대신 쓰는 가짜 저장소 — 시험마다 새로 만든다 */
function useStore() {
  const map = new Map();
  globalThis.localStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => map.clear(),
    raw: map,
  };
  return globalThis.localStorage;
}

const newGame = (seed = 11, sc = 's194', fid = 'jojo') => E.createGame(sc, fid, seed);

/* 실제 전투 결과 반영 경로로 성을 하나 가져온다 */
function capture(s, fromId, toId, opts = {}) {
  const from = s.cities[fromId];
  const to = s.cities[toId];
  from.owner = s.playerId;
  const atk = opts.atk != null ? opts.atk : 20000;
  const def = opts.def != null ? opts.def : 5000;
  from.troops = atk;
  const atkLoss = opts.atkLoss != null ? opts.atkLoss : 800;
  const res = {
    fromCityId: fromId, toCityId: toId,
    winner: opts.winner || 'attacker',
    playerSide: opts.playerSide || 'atk',
    atkLoss, defLoss: opts.defLoss != null ? opts.defLoss : 3000,
    atkSurvivors: Math.max(0, atk - atkLoss), defSurvivors: opts.defSurvivors || 0,
    defeatedGenerals: [], rounds: 4,
  };
  // 방어 병력을 원하는 값으로 맞춰 둔다(대첩 판정 확인용)
  to.troops = def;
  return E.applyBattleResult(s, res);
}

/* 플레이어 성 옆의 적 성 하나 */
function neighborEnemy(s, cityId) {
  for (const n of E.neighbors(cityId)) {
    const c = s.cities[n];
    if (c && c.owner && c.owner !== s.playerId) return n;
  }
  return null;
}

/* 세력 하나를 통째로 무너뜨린다 — 마지막 성을 가져가고 checkFactionDeath 를 부른다 */
function wipeFaction(s) {
  const target = Object.keys(s.factions).find((fid) => fid !== s.playerId && E.factionCities(s, fid).length === 1);
  if (!target) return null;
  const last = E.factionCities(s, target)[0];
  const from = E.factionCities(s, s.playerId)[0];
  capture(s, from.id, last.id, { atk: 30000, def: 4000 });
  E.checkFactionDeath(s, target, s.playerId);
  return s.factions[target].name;
}

/* 조건을 채우는 연의 하나를 실제 선택까지 진행한다 */
function fireHistory(s) {
  const cands = E.historyCandidates(s);
  if (!cands.length) return null;
  const def = cands[0];
  s.pendingEvent = E.buildHistoryEvent(s, def.id);
  const out = E.resolveHistoryEvent(s, (def.options && def.options[0] && def.options[0].id) || null);
  return out.ok ? def.title : null;
}

/* ---------- 1. 연표 ---------- */
test('연표: 실제 엔진 경로로 거병·함락·천도·연의·멸망·종막이 시간 순으로 담긴다', () => {
  useStore();
  const s = newGame();
  assert.equal(s.chronicle.length, 1, '거병 한 줄');
  assert.equal(s.chronicle[0].k, 'start');

  const myCapital = E.factionCities(s, s.playerId)[0];
  const enemyCity = neighborEnemy(s, myCapital.id);
  assert.ok(enemyCity, '이웃한 적 성');
  capture(s, myCapital.id, enemyCity);

  // 천도 — 성 2곳 이상일 때 본거지를 옮긴다
  const mine = E.factionCities(s, s.playerId);
  assert.ok(mine.length >= 2, '성을 가져와 본거지 후보가 둘 이상');
  const moved = E.moveCapital(s, mine.find((c) => c.id !== s.factions[s.playerId].capital).id);
  assert.equal(moved.ok, true, moved.msg);

  const hTitle = fireHistory(s);
  const deadName = wipeFaction(s);

  // 천하통일
  for (const c of Object.values(s.cities)) c.owner = s.playerId;
  const over = E.checkVictory(s);
  assert.equal(over.type, 'victory');

  const c = E.endingChronicle(s);
  const kinds = c.timeline.map((e) => e.k);
  assert.equal(kinds[0], 'start', '첫 칸은 거병');
  assert.equal(kinds[kinds.length - 1], 'end', '마지막 칸은 종막');
  assert.ok(kinds.includes('city'), '성 함락이 담긴다');
  assert.ok(kinds.includes('capital'), '천도가 담긴다');
  if (hTitle) assert.ok(kinds.includes('history'), '연의가 담긴다');
  if (deadName) assert.ok(kinds.includes('faction'), '멸망시킨 세력이 담긴다');
  // 시간 순(턴 오름차순)
  for (let i = 1; i < c.timeline.length; i++) {
    assert.ok(c.timeline[i].turn >= c.timeline[i - 1].turn, `턴 순서 ${i}`);
  }
  const city = c.timeline.find((e) => e.k === 'city');
  assert.equal(city.kindKo, '함락');
  assert.ok(city.ko && city.text.includes(city.ko), city.text);
  assert.equal(c.ending.type, 'victory');
  assert.equal(c.ending.ko, '천하통일');
  for (const e of c.timeline) {
    assert.equal(CJK.test(`${e.text}${e.kindKo}${e.ko}`), false, e.text);
    assert.ok(e.text.length >= 2, e.text);
  }
});

test('연표: 최종 통계 — 걸린 턴·통일 연월·전투 승률·명성/관직·명장 TOP 3·등급', () => {
  useStore();
  const s = newGame(21);
  const cap = E.factionCities(s, s.playerId)[0];
  const enemy = neighborEnemy(s, cap.id);
  capture(s, cap.id, enemy, { atk: 20000, def: 4000 });
  for (let i = 0; i < 5; i++) E.endTurnPhase2(s);
  for (const c of Object.values(s.cities)) c.owner = s.playerId;
  E.checkVictory(s);

  const c = E.endingChronicle(s);
  assert.equal(c.stats.turns, s.turn);
  assert.equal(c.stats.year, s.year);
  assert.equal(c.stats.month, s.month);
  assert.equal(c.stats.battles, s.stats.battles);
  assert.equal(c.stats.wins, s.stats.wins);
  assert.equal(c.stats.winRate, Math.round((s.stats.wins / s.stats.battles) * 100));
  assert.equal(c.stats.fame, Math.round(s.factions[s.playerId].fame));
  assert.equal(c.stats.office, E.officeOf(s, s.playerId).ko);
  assert.equal(c.stats.cities, 42);
  assert.ok(c.stats.generals > 0);
  assert.equal(c.topGenerals.length, 3, '명장 TOP 3');
  for (let i = 1; i < c.topGenerals.length; i++) {
    assert.ok(c.topGenerals[i - 1].merit >= c.topGenerals[i].merit, '공적 순');
  }
  assert.ok(c.grade.score >= 0 && c.grade.score <= 100, String(c.grade.score));
  assert.ok(c.grade.ko && c.grade.mark && c.grade.line);
  assert.ok(c.span.turns >= 1);
  assert.match(c.span.label, /년/);
  assert.equal(CJK.test(`${c.grade.ko}${c.grade.line}${c.headline}`), false);
  assert.ok(c.headline.length > 5);
});

test('연표: 대첩 — 수비보다 적은 병력으로 이긴 성은 대첩으로 남는다', () => {
  useStore();
  const s = newGame(31);
  const cap = E.factionCities(s, s.playerId)[0];
  const enemy = neighborEnemy(s, cap.id);
  capture(s, cap.id, enemy, { atk: 6000, def: 12000 });
  const city = s.chronicle.find((e) => e.k === 'city');
  assert.equal(city.great, true, '적은 병력으로 함락');
  assert.equal(city.attack, 6000);
  assert.equal(city.defend, 12000);
  const line = E.endingChronicle(s).timeline.find((e) => e.k === 'city');
  assert.equal(line.kindKo, '대첩');
  assert.match(line.text, /수비가 더 두터웠다/);
  assert.deepEqual(line.troops, { attack: 6000, defend: 12000 });

  // 반대로 병력이 넉넉했으면 대첩이 아니다
  const s2 = newGame(32);
  const cap2 = E.factionCities(s2, s2.playerId)[0];
  capture(s2, cap2.id, neighborEnemy(s2, cap2.id), { atk: 20000, def: 3000 });
  assert.equal(s2.chronicle.find((e) => e.k === 'city').great, undefined);
  assert.equal(E.endingChronicle(s2).timeline.find((e) => e.k === 'city').kindKo, '함락');
});

test('연표: 수성 — 적의 공격을 물리친 판도 남는다', () => {
  useStore();
  const s = newGame(41);
  const cap = E.factionCities(s, s.playerId)[0];
  const enemy = neighborEnemy(s, cap.id);
  const enemyFid = s.cities[enemy].owner;
  s.cities[enemy].troops = 30000;
  const res = {
    fromCityId: enemy, toCityId: cap.id, winner: 'defender', playerSide: 'def',
    atkLoss: 9000, defLoss: 500, atkSurvivors: 21000, defSurvivors: 7000,
    defeatedGenerals: [], rounds: 6,
  };
  s.cities[cap.id].troops = 8000;
  E.applyBattleResult(s, res);
  const line = E.endingChronicle(s).timeline.find((e) => e.k === 'defense');
  assert.ok(line, '수성 기록');
  assert.equal(line.kindKo, '대첩');
  assert.match(line.text, /물리쳤다/);
  assert.equal(line.great, true, '배로 몰려든 적을 막았다');
  assert.ok(s.cities[cap.id].owner === s.playerId, '성을 지켰다');
  assert.ok(enemyFid, '적 세력이 있었다');
});

test('연표: 옛 세이브 — 연표 칸이 없어도 log·capitalLog·firedHistoryEvents 에서 되살린다', () => {
  useStore();
  const s = newGame(51);
  const cap = E.factionCities(s, s.playerId)[0];
  const enemy = neighborEnemy(s, cap.id);
  capture(s, cap.id, enemy, { atk: 20000, def: 5000 });
  const mine = E.factionCities(s, s.playerId);
  E.moveCapital(s, mine.find((c) => c.id !== s.factions[s.playerId].capital).id);
  const dead = wipeFaction(s);
  fireHistory(s);
  // 옛 저장처럼 연표 칸을 지운다 — 남는 것은 log·capitalLog·firedHistoryEvents
  delete s.chronicle;
  const restored = E.deserialize(E.serialize(s));
  const c = E.endingChronicle(restored);
  const kinds = c.timeline.map((e) => e.k);
  assert.ok(kinds.includes('start'), '거병');
  assert.ok(kinds.includes('city'), '성 함락을 log 에서 읽는다');
  assert.ok(kinds.includes('capital'), '천도를 capitalLog/log 에서 읽는다');
  if (dead) assert.ok(kinds.includes('faction'), '멸망을 log 에서 읽는다');
  assert.ok(c.timeline.length >= 3, `연표 ${c.timeline.length}칸`);
  for (const e of c.timeline) assert.equal(CJK.test(`${e.text}${e.ko}`), false, e.text);
});

/* ---------- 2. 명예의 전당 ---------- */
function victoryState(seed = 61) {
  const s = newGame(seed);
  const cap = E.factionCities(s, s.playerId)[0];
  capture(s, cap.id, neighborEnemy(s, cap.id), { atk: 20000, def: 6000 });
  for (const c of Object.values(s.cities)) c.owner = s.playerId;
  E.checkVictory(s);
  return s;
}

test('전당: 천하통일 기록이 이 기기에 영구 저장된다', () => {
  useStore();
  assert.equal(Hof.read().records.length, 0, '처음에는 비어 있다');
  const s = victoryState(61);
  const out = Hof.record(s);
  assert.equal(out.ok, true);
  assert.equal(out.count, 1);
  const e = out.entry;
  assert.equal(e.type, 'victory');
  assert.equal(e.badge, '천하통일');
  assert.equal(e.scenarioId, 's194');
  assert.equal(e.lordKo, '조조');
  assert.equal(e.year, s.year);
  assert.equal(e.month, s.month);
  assert.equal(e.turns, s.turn);
  assert.ok(e.top.length >= 1, '주요 장수');
  assert.ok(e.chronicle.timeline.length >= 2, '연표를 함께 보관');
  assert.ok(e.score >= 0 && e.gradeKo);
  assert.equal(CJK.test(JSON.stringify(e)), false, '한자 없음');

  const raw = JSON.parse(globalThis.localStorage.getItem(Hof.HOF_KEY));
  assert.equal(raw.records.length, 1, 'localStorage 에 남는다');
  assert.equal(raw.records[0].id, e.id);
  assert.ok(Hof.detail(e.id), '상세를 다시 읽는다');
});

test('전당: 같은 판은 두 번 남지 않는다', () => {
  useStore();
  const s = victoryState(62);
  assert.equal(Hof.record(s).ok, true);
  const again = Hof.record(s);
  assert.equal(again.ok, false);
  assert.equal(again.duplicate, true);
  assert.equal(Hof.read().records.length, 1, '중복 저장 없음');
  // 같은 시나리오라도 다른 판(seed)은 따로 남는다
  const other = victoryState(63);
  assert.equal(Hof.record(other).ok, true);
  assert.equal(Hof.read().records.length, 2);
});

test('전당: 은퇴·멸망은 배지로 구분해 남는다', () => {
  useStore();
  const retire = newGame(71);
  retire.turn = 30;
  E.declineWander(retire);
  const r = Hof.record(retire);
  assert.equal(r.ok, true);
  assert.equal(r.entry.type, 'retire');
  assert.equal(r.entry.badge, '은퇴');

  const defeat = newGame(72);
  defeat.turn = 12;
  defeat.gameOver = { type: 'defeat', text: '세력이 멸망하고 천하는 다른 이의 것이 되었다.' };
  const d = Hof.record(defeat);
  assert.equal(d.ok, true);
  assert.equal(d.entry.type, 'defeat');
  assert.equal(d.entry.badge, '멸망');

  const rows = Hof.list();
  assert.equal(rows.length, 2);
  assert.equal(rows[0].type, 'retire', '통일이 없으면 은퇴가 멸망보다 앞');
});

test('전당: 정렬 — 점수·빠른 통일·최근', () => {
  useStore();
  const slow = victoryState(81);
  slow.turn = 120;
  slow.year = 204;
  slow.month = 12;
  Hof.record(slow, { at: '2026-12-01T00:00:00.000Z' });

  const fast = victoryState(82);
  fast.turn = 44;
  fast.year = 197;
  fast.month = 8;
  Hof.record(fast, { at: '2026-12-02T00:00:00.000Z' });

  const defeat = newGame(83);
  defeat.turn = 9;
  defeat.gameOver = { type: 'defeat', text: '세력이 멸망했습니다.' };
  Hof.record(defeat, { at: '2026-12-03T00:00:00.000Z' });

  const byScore = Hof.list({ sort: 'score' });
  assert.equal(byScore.length, 3);
  assert.equal(byScore[0].type, 'victory', '통일이 먼저');
  assert.ok(byScore[0].score >= byScore[1].score, '점수 내림차순');
  assert.equal(byScore[2].type, 'defeat', '멸망이 마지막');

  const byFast = Hof.list({ sort: 'fast' });
  assert.equal(byFast[0].turns, 44, '빠른 통일이 먼저');
  assert.equal(byFast[byFast.length - 1].type, 'defeat');

  const byRecent = Hof.list({ sort: 'recent' });
  assert.equal(byRecent[0].type, 'defeat', '가장 최근 기록이 맨 앞');
  assert.equal(byRecent[byRecent.length - 1].turns, 120);
  // 알 수 없는 정렬 이름이면 기본(점수)으로 돌아간다
  assert.deepEqual(Hof.list({ sort: '???' }).map((r) => r.id), byScore.map((r) => r.id));
});

test('전당: 상세 — 그 판의 연표·통계·명장을 그대로 다시 연다', () => {
  useStore();
  const s = victoryState(91);
  const saved = Hof.record(s);
  const d = Hof.detail(saved.entry.id);
  assert.ok(d);
  assert.equal(d.chronicle.timeline[0].k, 'start');
  assert.equal(d.chronicle.timeline[d.chronicle.timeline.length - 1].k, 'end');
  assert.ok(d.chronicle.stats.turns >= 1);
  assert.equal(d.chronicle.stats.cities, 42);
  assert.ok(d.chronicle.topGenerals.length >= 1);
  assert.ok(d.chronicle.headline.length > 5);
  for (const e of d.chronicle.timeline) assert.equal(CJK.test(`${e.text}${e.kindKo}`), false);
  assert.equal(Hof.detail('없는 이름표'), null);
});

test('전당: 깨진 저장은 빈 전당으로, 기록은 30개까지만 남는다', () => {
  const store = useStore();
  store.setItem(Hof.HOF_KEY, '{ 깨진 json');
  assert.deepEqual(Hof.read().records, []);
  store.setItem(Hof.HOF_KEY, JSON.stringify({ records: [{ nope: 1 }, null, 'x'] }));
  assert.deepEqual(Hof.read().records, []);

  store.removeItem(Hof.HOF_KEY);
  for (let i = 0; i < Hof.HOF_MAX + 4; i++) {
    const s = victoryState(1000 + i);
    s.turn = 40 + i;
    Hof.record(s, { at: `2026-12-${String((i % 28) + 1).padStart(2, '0')}T00:00:00.000Z` });
  }
  const rows = Hof.list();
  assert.equal(rows.length, Hof.HOF_MAX, '30개 상한');
  assert.ok(Hof.stats().total === Hof.HOF_MAX);
  assert.ok(Hof.stats().victories === Hof.HOF_MAX);
  assert.ok(Hof.stats().best && Hof.stats().best.score >= rows[rows.length - 1].score);
});

/* ---------- 3. 화면 연결 · 한자 ---------- */
test('화면 연결: 타이틀·군의 메뉴에서 명예의 전당을 열고, 엔딩 화면에 연표가 붙는다', () => {
  const html = read('index.html');
  const ui = read('js/ui.js');
  const css = read('css/style.css');
  assert.match(html, /class="title-menu"[\s\S]*data-act="hof-open"/, '타이틀 화면 입구');
  assert.match(ui, /data-act="hof-open"[^>]*>🏛 명예의 전당/, '☰ 군의 메뉴 입구');
  assert.match(ui, /case 'hof-open'/, '동작 연결');
  assert.match(ui, /case 'hof-sort'/, '정렬 동작');
  assert.match(ui, /case 'hof-detail'/, '상세 동작');
  assert.match(ui, /Hof\.record\(game\)/, '엔딩에서 자동 기록');
  assert.match(ui, /30\. 엔딩 연표 · 명예의 전당/, '게임 방법 안내');
  assert.match(css, /\.ec-list/, '연표 스타일');
  assert.match(css, /\.hof-row/, '전당 목록 스타일');
  assert.match(css, /#scr-end \{[\s\S]*overflow-y: auto/, '엔딩 화면이 스크롤된다');
});

test('한자 0자: 연표·전당 문구 어디에도 한자가 없다', () => {
  useStore();
  const s = victoryState(111);
  const c = E.endingChronicle(s);
  const blob = JSON.stringify({ c, entry: Hof.record(s).entry, kinds: E.CHRONICLE_KIND_KO, grades: E.ENDING_GRADES, endings: E.ENDING_KINDS });
  assert.equal(CJK.test(blob), false, (blob.match(CJK) || [])[0] || '');
});
