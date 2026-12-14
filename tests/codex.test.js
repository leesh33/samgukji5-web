import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GENERALS, GENERAL_BY_ID, TREASURES } from '../js/data.js';
import * as E from '../js/engine.js';
import * as C from '../js/codex.js';

/* localStorage 대신 쓰는 가짜 저장소 — 시험마다 새로 만든다 */
function fakeStore() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => map.clear(),
    size: () => map.size,
    raw: map,
  };
}
function useStore() {
  const s = fakeStore();
  globalThis.localStorage = s;
  return s;
}

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
const root = new URL('..', import.meta.url);
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, root)), 'utf8');

const allyCount = (state) => Object.values(state.generals).filter((g) => !g.dead && !g.captive && g.faction === state.playerId).length;

test('빈 도감 — 장수 0/384 · 보물 0/14, 모든 카드가 미수집', () => {
  useStore();
  const st = C.stats();
  assert.equal(st.generals.total, GENERALS.length);
  assert.equal(st.generals.got, 0);
  assert.equal(st.generals.pct, 0);
  assert.equal(st.treasures.total, TREASURES.length);
  assert.equal(st.treasures.got, 0);
  const rows = C.generalRows(null, {});
  assert.equal(rows.length, GENERALS.length);
  assert.equal(rows.filter((r) => r.got).length, 0);
  assert.equal(C.treasureRows({}).filter((t) => t.got).length, 0);
});

test('아군 장수는 세이브에서 바로 해금된다 — 시작 세력 포함', () => {
  useStore();
  const s = E.createGame('s194', 'jojo', 7);
  const before = C.stats().generals.got;
  assert.equal(before, 0);
  const got = C.harvest(s, { year: s.year, month: s.month });
  assert.ok(got.generals > 0, '아군 장수가 해금된다');
  assert.equal(C.stats().generals.got, allyCount(s));
  const row = C.generalRow(s, s.factions.jojo.lord);
  assert.equal(row.got, true);
  assert.equal(row.how, 'ally');
  assert.equal(row.howKo, '아군으로 등용');
  assert.equal(row.at, `${s.year}년 ${s.month}월`);
});

test('수집률 — 해금한 수 / 384 를 퍼센트로 반올림한다', () => {
  useStore();
  const s = E.createGame('s194', 'jojo', 11);
  C.harvest(s);
  let n = C.stats().generals.got;
  assert.equal(C.stats().generals.pct, Math.round((n / GENERALS.length) * 100));
  // 아직 만나지 못한 장수를 48명 더 채우면 12%p 안팎으로 올라간다
  const rest = GENERALS.map((g) => g.id).filter((gid) => !C.generalRow(s, gid).got).slice(0, 48);
  C.meetMany(rest, 'battle', { year: s.year, month: s.month });
  n = C.stats().generals.got;
  assert.equal(C.stats().generals.pct, Math.round((n / GENERALS.length) * 100));
  assert.ok(n >= 48);
});

test('보물 — 손에 넣은 길과 때가 도감에 남는다', () => {
  useStore();
  const s = E.createGame('s194', 'jojo', 13);
  const seeded = C.harvest(s, { year: s.year, month: s.month }).treasures;   // 시작부터 아군이 지닌 보물
  const res = E.gainTreasure(s, 'jeoktoma', { holder: null, how: '탐색' });
  assert.equal(res.ok, true);
  assert.deepEqual(s.treasureLog[0], { id: 'jeoktoma', how: '탐색', year: s.year, month: s.month });
  const out = C.harvest(s, { year: s.year, month: s.month });
  assert.equal(out.treasures, 1);
  assert.equal(C.stats().treasures.got, seeded + 1);
  const row = C.treasureRows({}).find((t) => t.tid === 'jeoktoma');
  assert.equal(row.got, true);
  assert.equal(row.how, '탐색');
  assert.equal(row.howKo, '탐색');
  assert.equal(row.at, `${s.year}년 ${s.month}월`);
  assert.match(row.bonusText, /통솔 \+4/);
  assert.ok(row.desc.length > 8);
});

test('전투에서 맞붙은 적 장수도 열린다 — 아군이 되면 기록이 올라간다', () => {
  useStore();
  const s = E.createGame('s194', 'jojo', 17);
  const foe = Object.values(s.generals).find((g) => g.faction && g.faction !== s.playerId && !g.dead && !g.captive);
  assert.ok(foe, '적 장수가 있다');
  C.meetMany([foe.id], 'battle', { year: s.year, month: s.month });
  let row = C.generalRow(s, foe.id);
  assert.equal(row.got, true);
  assert.equal(row.how, 'battle');
  assert.equal(row.mark, '조우');
  // 포로로 잡으면 더 값진 기록으로 바뀐다
  C.meetMany([foe.id], 'prisoner', { year: s.year, month: s.month });
  row = C.generalRow(s, foe.id);
  assert.equal(row.how, 'prisoner');
  assert.equal(row.howKo, '포로로 잡음');
  // 아군 등용이 가장 높다 — 그 뒤로는 낮은 기록이 덮지 않는다
  C.meet(foe.id, 'ally', { year: s.year, month: s.month });
  C.meet(foe.id, 'battle', { year: s.year, month: s.month });
  assert.equal(C.generalRow(s, foe.id).how, 'ally');
});

test('일기토로 만난 장수도 기록된다', () => {
  useStore();
  const s = E.createGame('s194', 'jojo', 19);
  const foe = Object.values(s.generals).find((g) => g.faction && g.faction !== s.playerId && !g.dead);
  C.meet(foe.id, 'duel', { year: s.year, month: s.month });
  const row = C.generalRow(s, foe.id);
  assert.equal(row.got, true);
  assert.equal(row.how, 'duel');
  assert.equal(row.mark, '일기토');
});

test('영구 저장 — 새 게임을 시작해도 지난 회차의 도감이 남는다', () => {
  useStore();
  const a = E.createGame('s194', 'jojo', 23);
  C.harvest(a, { year: a.year, month: a.month });
  C.meet('zhuge_liang', 'battle', { year: a.year, month: a.month });
  const gotA = C.stats().generals.got;
  assert.ok(gotA > 0);
  // 회차를 하나 세고, 완전히 다른 판을 연다
  C.noteRun({ scenarioId: 's194', factionId: 'jojo', year: a.year, month: a.month });
  const b = E.createGame('s184', 'hwanggeon', 29);
  C.noteRun({ scenarioId: 's184', factionId: 'hwanggeon', year: b.year, month: b.month });
  C.harvest(b, { year: b.year, month: b.month });
  const st = C.stats();
  assert.ok(st.generals.got >= gotA, '이전 회차 장수가 유지된다');
  assert.equal(C.generalRow(b, 'zhuge_liang').got, true, '지난 회차에 만난 장수가 남는다');
  assert.equal(st.runs, 2);
  assert.equal(st.lastRun.scenarioId, 's184');
  // 저장소를 새로 만들면(다른 기기) 도감도 새로 시작한다
  useStore();
  assert.equal(C.stats().generals.got, 0);
});

test('도감은 세이브와 따로 산다 — 세이브를 지워도 남는다', () => {
  const store = useStore();
  const s = E.createGame('s194', 'jojo', 31);
  C.harvest(s, { year: s.year, month: s.month });
  const got = C.stats().generals.got;
  store.raw.delete('samguk5.auto');
  store.raw.delete('samguk5.slot1');
  assert.equal(C.stats().generals.got, got);
  assert.ok(store.raw.has('samguk5.codex'));
});

test('필터 — 세력·병과·수집 여부와 이름 검색', () => {
  useStore();
  const s = E.createGame('s194', 'jojo', 37);
  C.harvest(s, { year: 194, month: 1 });
  // 세력
  const mine = C.generalRows(s, { fac: 'mine' });
  assert.ok(mine.length > 0);
  assert.ok(mine.every((r) => r.standing === 'mine' && r.got));
  const enemy = C.generalRows(s, { fac: 'enemy' });
  assert.ok(enemy.length > 0);
  assert.ok(enemy.every((r) => r.standing === 'enemy'));
  const free = C.generalRows(s, { fac: 'free' });
  assert.ok(free.every((r) => r.standing === 'free'));
  const unseen = C.generalRows(s, { fac: 'unseen' });
  assert.ok(unseen.every((r) => r.standing === 'unseen'));
  const counts = C.standingCounts(s);
  assert.equal(counts.mine, mine.length);
  assert.equal(counts.enemy, enemy.length);
  assert.equal(counts.all, GENERALS.length);
  // 병과
  for (const arms of ['보병', '기병', '궁병', '수군']) {
    const rows = C.generalRows(s, { arms });
    assert.ok(rows.length > 0, arms);
    assert.ok(rows.every((r) => r.arms === arms));
  }
  // 수집 여부
  assert.ok(C.generalRows(s, { got: 'no' }).every((r) => !r.got));
  assert.ok(C.generalRows(s, { got: 'yes' }).every((r) => r.got));
  // 검색 — 이름에 글자가 들어간 장수만
  const found = C.generalRows(s, { q: '조' });
  assert.ok(found.length > 0);
  assert.ok(found.every((r) => r.ko.includes('조')));
  // 겹쳐 걸기 — 아군 + 기병
  assert.ok(C.generalRows(s, { fac: 'mine', arms: '기병' }).every((r) => r.standing === 'mine' && r.arms === '기병'));
  // 수집한 장수가 목록 앞에 온다
  const all = C.generalRows(s, {});
  assert.equal(all[0].got, true);
});

test('보물 도감 필터 — 수집·미수집', () => {
  useStore();
  const s = E.createGame('s194', 'jojo', 41);
  const seeded = C.harvest(s, { year: s.year, month: s.month }).treasures;
  E.gainTreasure(s, 'sonja', { holder: null, how: '상점' });
  C.harvest(s, { year: s.year, month: s.month });
  const yes = C.treasureRows({ got: 'yes' });
  assert.equal(yes.length, seeded + 1);
  const sonja = yes.find((t) => t.tid === 'sonja');
  assert.equal(sonja.howKo, '보물 상인');
  const no = C.treasureRows({ got: 'no' });
  assert.equal(no.length, TREASURES.length - yes.length);
  assert.ok(no.every((t) => !t.got && t.ko));
});

test('열전 한 줄 — 384명 모두 문장이 있고 한자가 없다', () => {
  useStore();
  for (const g of GENERALS) {
    const bio = C.bioOf(g.id);
    assert.ok(bio.length >= 12, `${g.ko} 열전이 짧다: ${bio}`);
    assert.equal(CJK.test(bio), false, `${g.ko} → ${bio}`);
    assert.ok(bio.includes('장수') || bio.includes('군주') || bio.length > 12);
  }
  // 이름난 장수는 손으로 쓴 열전
  assert.match(C.bioOf('guan_yu'), /청룡언월도|유비/);
  assert.match(C.bioOf('zhuge_liang'), /삼고초려/);
});

test('역사 세력 — 시나리오에서 그 장수를 거느린 세력을 찾는다', () => {
  useStore();
  assert.equal(C.historyFactionOf('cao_cao').id, 'jojo');
  assert.equal(C.historyFactionOf('liu_bei').id, 'liubei');
  assert.equal(C.historyFactionOf('zhang_jue').id, 'hwanggeon');
  assert.equal(C.historyFactionOf('no_such_general'), null);
});

test('세이브가 없어도 열린다 — 처지는 기록 없음, 수집 기록은 그대로', () => {
  useStore();
  C.meet('cao_cao', 'battle', { year: 190, month: 3 });
  assert.equal(C.standingOf(null, 'cao_cao'), 'none');
  assert.equal(C.generalRow(null, 'cao_cao').got, true);
  assert.equal(C.standingCounts(null).none, GENERALS.length);
});

test('깨진 저장·낯선 값은 버리고 빈 도감으로 연다', () => {
  const store = useStore();
  store.setItem(C.CODEX_KEY, '{ 이건 JSON 이 아니다');
  assert.equal(C.stats().generals.got, 0);
  store.setItem(C.CODEX_KEY, JSON.stringify({
    v: 99, runs: 'x', generals: { no_such_general: { how: 'ally' }, cao_cao: { how: '이상한값' }, liu_bei: '문자' },
    treasures: { no_such_treasure: { how: '탐색' }, jeoktoma: { how: '탐색', at: '190년 3월' } },
  }));
  const c = C.read();
  assert.deepEqual(Object.keys(c.generals), ['cao_cao']);
  assert.equal(c.generals.cao_cao.how, 'battle', '모르는 경로는 기본값으로');
  assert.deepEqual(Object.keys(c.treasures), ['jeoktoma']);
  assert.equal(c.v, C.CODEX_VERSION);
  assert.equal(C.stats().runs, 0);
});

test('보물 발자취 — 옛 세이브에는 없던 칸을 열 때 채우고, 저장에 함께 남긴다', () => {
  useStore();
  const s = E.createGame('s194', 'jojo', 43);
  const raw = JSON.parse(E.serialize(s));
  delete raw.treasureLog;
  const old = E.deserialize(JSON.stringify(raw));
  assert.deepEqual(old.treasureLog, []);
  E.gainTreasure(old, 'okse', { holder: null, how: '대회' });
  assert.equal(old.treasureLog.length, 1);
  const again = E.deserialize(E.serialize(old));
  assert.equal(again.treasureLog[0].id, 'okse');
  assert.equal(again.treasureLog[0].how, '대회');
});

test('바뀐 기록이 없으면 저장소를 다시 쓰지 않는다', () => {
  const store = useStore();
  const s = E.createGame('s194', 'jojo', 47);
  C.harvest(s, { year: s.year, month: s.month });
  const raw = store.getItem(C.CODEX_KEY);
  C.harvest(s, { year: s.year, month: s.month });
  assert.equal(store.getItem(C.CODEX_KEY), raw);
});

test('보물을 얻는 길 — 엔진이 경로를 남긴다(탐색·순찰·상점·전리품)', () => {
  useStore();
  const s = E.createGame('s194', 'jojo', 53);
  const city = E.factionCities(s, 'jojo')[0];
  const seeded = C.harvest(s).treasures;
  const before = s.treasureLog.length;
  E.findTreasure(s, city.id, 1, () => 0, '순찰');
  assert.equal(s.treasureLog[before].how, '순찰');
  E.gainTreasure(s, 'yongrin', { holder: null, how: '전리품' });
  assert.equal(s.treasureLog[before + 1].how, '전리품');
  C.harvest(s);
  assert.equal(C.treasureRows({ got: 'yes' }).length, seeded + 2);
});

test('열전 도감 화면이 정보·군의 메뉴에 연결되어 있다', () => {
  const ui = read('js/ui.js');
  assert.match(ui, /열전 도감/);
  assert.match(ui, /data-act="codex"/);
  assert.match(ui, /data-act="codex-tab"/);
  assert.match(ui, /data-act="cx-search"/);
  assert.match(ui, /Codex\.harvest\(game/);
  assert.match(ui, /Codex\.meetMany\(battle\.units/);
  assert.match(ui, /import \* as Codex from '\.\/codex\.js'/);
  const css = read('css/style.css');
  assert.match(css, /\.cx-grid/);
  assert.match(css, /\.cx-card\.locked img/);
});

test('도감에 쓰는 글자에 한자가 없다 — 화면 문구·보물 설명·출처', () => {
  useStore();
  const blob = JSON.stringify({
    stats: C.stats(),
    how: C.HOW_KO, mark: C.HOW_MARK, how2: C.TREASURE_HOW_KO, stand: C.STANDING_KO,
    kinds: C.KIND_MARK, kindLabels: C.KIND_LABELS, sources: C.TREASURE_SOURCES,
    bios: GENERALS.map((g) => C.bioOf(g.id)),
    treasures: C.treasureRows({}).map((t) => `${t.ko} ${t.kind} ${t.bonusText || t.bonus} ${t.desc} ${t.howKo}`),
    rows: C.generalRows(null, {}).map((r) => `${r.ko} ${r.arms} ${r.standingKo} ${r.howKo} ${r.mark} ${r.facName}`),
  });
  assert.equal(CJK.test(blob), false, (blob.match(CJK) || [])[0] || '');
  const src = read('js/codex.js');
  assert.equal(CJK.test(src), false, (src.match(CJK) || [])[0] || '');
});
