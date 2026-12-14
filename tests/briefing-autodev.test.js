/* 8번 — 군사 브리핑(참모 조언) & 자동 내정(방침 위임)
 *
 * 확인하는 것
 *  · 참모가 매달 위험·기회를 2~3줄로 짚고, 줄마다 바로 실행할 수 있는 일이 붙는다
 *  · 준비되지 않은 줄은 왜 안 되는지 함께 적는다(행동력·금·장수)
 *  · 자동 내정은 방침(균형·금·식량·치안·징병)대로 성마다 한 가지씩, 남은 행동력 안에서만
 *  · 비상금(금 300 · 식량 500)을 지키고, 성별 방침이 세력 전체 방침을 이긴다
 *  · 턴이 바뀔 때 저절로 돌고(끌 수 있다), 결과 요약이 남는다
 *  · 옛 세이브(autoDev 칸 없음)도 그대로 열리고, 설정이 저장·복원된다
 *  · 어디에도 한자가 없다 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import * as Brief from '../js/briefing.js';

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
const newGame = (seed = 7, sc = 's194', fid = 'jojo') => E.createGame(sc, fid, seed);
const mine = (s) => E.factionCities(s, s.playerId);

/* ---------- 군사 브리핑 ---------- */
test('브리핑: 참모가 말하고, 줄은 3개 이하이며 모두 문장과 실행할 일을 지닌다', () => {
  for (const [sc, fid] of [['s194', 'jojo'], ['s189', 'liubei'], ['s191', 'yuanshao'], ['s194', 'sunce'], ['s184', 'dongzhuo']]) {
    const s = newGame(11, sc, fid);
    const b = Brief.militaryBriefing(s);
    assert.ok(b.speaker, `${sc}/${fid}: 말하는 이`);
    assert.ok(b.speaker.ko, `${sc}/${fid}: 이름`);
    assert.ok(b.items.length <= Brief.BRIEF_MAX, `${sc}/${fid}: 줄 수 ${b.items.length}`);
    assert.equal(typeof b.line, 'string');
    for (const it of b.items) {
      assert.ok(it.text && it.text.length >= 8, `${sc}/${fid}: 문장`);
      assert.ok(it.action, `${sc}/${fid}: 실행할 일`);
      assert.ok(['cmd', 'special', 'trade', 'march'].includes(it.action.kind), it.action.kind);
      assert.ok(typeof it.ready === 'boolean');
      if (!it.ready) assert.ok(it.why, `${sc}/${fid}: 안 되는 이유`);
      assert.equal(CJK.test(it.text), false, it.text);
    }
  }
});

test('브리핑: 참모가 없으면 군주가 지도를 펼치고, 그래도 줄은 만들어진다', () => {
  const s = newGame(5, 's194', 'gongsundu');   // 장수 1명(군주)뿐인 세력
  s.advisorId = null;
  const b = Brief.militaryBriefing(s);
  assert.ok(b.speaker);
  assert.equal(b.speaker.isAdvisor, false);
  assert.equal(b.speaker.id, s.factions[s.playerId].lord);
});

test('브리핑: 군량이 급한 성은 첫 줄로 올라오고 교역으로 바로 이어진다', () => {
  const s = newGame(7);
  const c = mine(s)[0];
  c.food = Math.max(1, E.foodUpkeepOf(c.troops));   // 한 달치만
  c.gold = 1200;
  const b = Brief.militaryBriefing(s);
  assert.equal(b.items[0].kind, 'trade', b.items[0].text);
  assert.equal(b.items[0].tone, 'bad');
  assert.equal(b.items[0].action.city, c.id);
  assert.match(b.items[0].text, /군량/);
  const goldBefore = c.gold, foodBefore = c.food, apBefore = s.actionPoints;
  const r = Brief.runBriefingAction(s, b.items[0]);
  assert.equal(r.ok, true, r.msg);
  assert.ok(c.gold < goldBefore, '금을 썼다');
  assert.ok(c.food > foodBefore, '식량이 늘었다');
  assert.equal(s.actionPoints, apBefore - E.TRADE_AP, '행동력을 썼다');
  assert.ok(s.log.some((l) => /식량/.test(l.text)));
});

test('브리핑: 치안이 낮은 성은 순찰·치안 명령으로 이어진다', () => {
  const s = newGame(9);
  const c = mine(s)[0];
  c.order = 20;
  const b = Brief.militaryBriefing(s);
  const row = b.items.find((it) => /치안/.test(it.text));
  assert.ok(row, '치안 줄');
  assert.ok(row.action.kind === 'cmd' || row.action.kind === 'special');
  if (row.action.kind === 'cmd') assert.equal(row.action.cmd, 'order');
  const before = c.order;
  const r = Brief.runBriefingAction(s, row);
  assert.equal(r.ok, true, r.msg);
  assert.ok(c.order > before, `치안 ${before} → ${c.order}`);
});

test('브리핑: 행동력이 없으면 줄은 남되 실행 버튼이 꺼지고 이유가 적힌다', () => {
  const s = newGame(7);
  mine(s)[0].order = 20;
  s.actionPoints = 0;
  const b = Brief.militaryBriefing(s);
  const row = b.items.find((it) => it.action.kind === 'cmd' || it.action.kind === 'special');
  assert.ok(row);
  assert.equal(row.ready, false);
  assert.match(row.why, /행동력/);
});

test('브리핑: 출진 줄은 전장을 여는 일이라 저절로 실행하지 않는다', () => {
  const s = newGame(7);
  const b = Brief.militaryBriefing(s);
  let march = b.items.find((it) => it.kind === 'march');
  if (!march) {
    // 기회 줄이 3위 안에 들도록 다른 줄을 걷어 낸다
    for (const c of mine(s)) { c.order = 90; c.food = 99999; }
    s.actionPoints = 1;
    march = Brief.militaryBriefing(s).items.find((it) => it.kind === 'march');
  }
  assert.ok(march, '출진 줄');
  assert.ok(march.action.city && march.action.target, '어디서 어디로');
  const r = Brief.runBriefingAction(s, march);
  assert.equal(r.ok, false);
  assert.match(r.msg, /직접/);
});

test('브리핑: 이미 지난 줄은 다시 찾히지 않는다(화면 다시 그리기 안전)', () => {
  const s = newGame(7);
  assert.equal(Brief.briefingItemById(s, 'cmd:agri:없는성'), null);
});

test('브리핑: 한 턴에 한 번만 저절로 뜨고, 줄이 없으면 뜨지 않는다', () => {
  const s = newGame(7);
  assert.equal(Brief.briefingDue(s), !Brief.militaryBriefing(s).calm);
  s.briefingTurn = s.turn;
  assert.equal(Brief.briefingDue(s), false);
});

/* ---------- 자동 내정 — 설정 ---------- */
test('자동 내정: 처음에는 꺼져 있고 아무 일도 하지 않는다', () => {
  const s = newGame(7);
  assert.equal(s.autoDev.all, 'off');
  const before = mine(s).map((c) => ({ id: c.id, agri: c.agri, comm: c.comm, troops: c.troops }));
  const r = E.runAutoDev(s, { manual: true });
  assert.equal(r.items.length, 0);
  for (const b of before) {
    const c = s.cities[b.id];
    assert.equal(c.agri, b.agri);
    assert.equal(c.comm, b.comm);
    assert.equal(c.troops, b.troops);
  }
});

test('자동 내정: 세력 전체 방침을 정하면 성마다 한 가지씩 알아서 올린다', () => {
  const s = newGame(7);
  const res = E.setAutoDevAll(s, 'gold');
  assert.equal(res.ok, true);
  assert.equal(s.autoDev.all, 'gold');
  const cities = mine(s).map((c) => ({ id: c.id, comm: c.comm }));
  const apBefore = s.actionPoints;
  const run = E.runAutoDev(s, { manual: true });
  assert.equal(run.items.length, cities.length, run.text);
  for (const it of cities) {
    const c = s.cities[it.id];
    assert.ok(c.comm > it.comm, `${it.id} 상업 ${it.comm} → ${c.comm}`);
    assert.ok(run.items.some((x) => x.cityId === it.id && x.cmd === 'comm'), it.id);
  }
  assert.ok(s.actionPoints < apBefore, '행동력을 썼다');
  assert.match(run.text, /자동 내정 —/);
  assert.equal(s.autoDev.last.turn, s.turn);
  assert.ok(s.autoDev.log.length >= 1);
});

test('자동 내정: 남은 행동력만큼만 한다', () => {
  const s = newGame(7);
  E.setAutoDevAll(s, 'balance');
  assert.ok(mine(s).length >= 2);
  s.actionPoints = 1;
  const run = E.runAutoDev(s, { manual: true });
  assert.equal(run.items.length, 1, run.text);
  assert.equal(s.actionPoints, 0);
  assert.ok(run.blocked.some((b) => /행동력/.test(b.why)), '남은 성은 이유를 남긴다');
});

test('자동 내정: 방침마다 먼저 올리는 수치가 다르다', () => {
  const expectFirst = { gold: 'comm', food: 'agri', order: 'order' };
  for (const [policy, cmd] of Object.entries(expectFirst)) {
    const s = newGame(7);
    E.setAutoDevAll(s, policy);
    const c = mine(s)[0];
    const choice = E.autoDevChoice(s, c.id);
    assert.equal(choice.cmd, cmd, `${policy} → ${choice.cmd}`);
  }
  // 균형 — 상한까지 가장 넓게 남은 수치
  const s = newGame(7);
  E.setAutoDevAll(s, 'balance');
  const c = mine(s)[0];
  const cap = E.cityStatCap(s, c.id);
  const rooms = { agri: cap - c.agri, comm: cap - c.comm, water: cap - c.water, order: E.cityStatCap(s, c.id, 'order') - c.order };
  const best = Object.entries(rooms).sort((a, b) => b[1] - a[1])[0][0];
  assert.equal(E.autoDevChoice(s, c.id).cmd, best, `균형 → ${best}`);
});

test('자동 내정: 징병 우선은 금·식량이 넉넉할 때 병력을 채운다', () => {
  const s = newGame(7);
  const c = mine(s)[0];
  c.troops = 3000;
  c.gold = 3000;
  c.food = 9000;
  E.setAutoDevAll(s, 'draft');
  const choice = E.autoDevChoice(s, c.id);
  assert.equal(choice.cmd, 'draft');
  const r = E.runAutoDev(s, { manual: true });
  assert.ok(r.items.some((x) => x.cityId === c.id && x.cmd === 'draft'), r.text);
  assert.ok(c.troops > 3000, '병력이 늘었다');
  assert.ok(c.gold < 3000 && c.food < 9000, '금·식량을 썼다');
});

test('자동 내정: 비상금(금 300 · 식량 500)은 건드리지 않는다 — 징병을 건너뛴다', () => {
  const s = newGame(7);
  const c = mine(s)[0];
  c.troops = 3000;
  c.gold = 400;    // 250(징병 값) + 300(비상금)에 못 미친다
  c.food = 9000;
  E.setAutoDevAll(s, 'draft');
  assert.notEqual(E.autoDevChoice(s, c.id).cmd, 'draft');
  E.runAutoDev(s, { manual: true });
  assert.equal(c.gold, 400, '금을 쓰지 않았다');
  assert.equal(c.troops, 3000, '징병하지 않았다');
});

test('자동 내정: 성별 방침이 세력 전체 방침을 이기고, 끔을 고를 수 있다', () => {
  const s = newGame(7);
  const [a, b] = mine(s);
  E.setAutoDevAll(s, 'gold');
  E.setAutoDevCity(s, a.id, 'food');
  E.setAutoDevCity(s, b.id, 'off');
  assert.equal(E.autoDevPolicyOf(s, a.id), 'food');
  assert.equal(E.autoDevPolicyOf(s, b.id), 'off');
  const run = E.runAutoDev(s, { manual: true });
  assert.equal(run.items.length, 1, run.text);
  assert.equal(run.items[0].cityId, a.id);
  assert.equal(run.items[0].cmd, 'agri');
  assert.deepEqual(E.autoDevCities(s).map((c) => c.id), [a.id]);
});

test('자동 내정: 다른 세력의 성은 맡길 수 없다', () => {
  const s = newGame(7);
  const foe = Object.values(s.cities).find((c) => c.owner && c.owner !== s.playerId);
  const r = E.setAutoDevCity(s, foe.id, 'gold');
  assert.equal(r.ok, false);
  assert.equal(E.autoDevPolicyOf(s, foe.id), 'off');
  assert.equal(E.setAutoDevAll(s, '이상한방침').ok, false);
});

/* ---------- 자동 내정 — 턴 종료 연동 ---------- */
test('턴 종료: 방침을 정해 두면 새 달로 넘어갈 때 저절로 돌고 결과가 남는다', () => {
  const s = newGame(7);
  const [c] = mine(s);
  E.setAutoDevAll(s, 'gold');
  const commBefore = c.comm;
  const apBefore = s.actionPoints;
  const turnBefore = s.turn;
  E.endTurnPhase1(s);
  s.pendingBattles = [];            // 이번 달 AI 출병은 흉내만 (브리핑 대상이 아니다)
  E.endTurnPhase2(s);
  assert.equal(s.turn, turnBefore + 1);
  assert.ok(c.comm > commBefore, `상업 ${commBefore} → ${c.comm}`);
  assert.equal(s.autoDev.last.turn, turnBefore, '지난 달 실행 결과');
  assert.ok(s.autoDev.last.items.length >= 1);
  assert.ok(apBefore >= 0);
});

test('턴 종료: 자동 실행을 꺼 두면 저절로 돌지 않는다', () => {
  const s = newGame(7);
  const [c] = mine(s);
  E.setAutoDevAll(s, 'gold');
  E.setAutoDevTurnEnd(s, false);
  const commBefore = c.comm;
  E.endTurnPhase2(s);
  assert.equal(c.comm, commBefore);
  assert.ok(E.runAutoDev(s, { manual: true }).items.length > 0, '직접 실행하면 돈다');
});

/* ---------- 세이브 호환 · 한자 ---------- */
test('세이브: 옛 저장에 autoDev 칸이 없어도 열리고, 없으면 꺼진 상태다', () => {
  const s = newGame(7);
  const raw = JSON.parse(E.serialize(s));
  delete raw.autoDev;
  delete raw.briefingTurn;
  const back = E.deserialize(JSON.stringify(raw));
  assert.equal(back.autoDev.all, 'off');
  assert.deepEqual(back.autoDev.cities, {});
  assert.equal(back.autoDev.turnEnd, true);
  assert.equal(back.briefingTurn, 0);
  assert.equal(E.runAutoDev(back, { manual: true }).items.length, 0);
});

test('세이브: 방침과 실행 결과가 저장·복원된다', () => {
  const s = newGame(7);
  const [a, b] = mine(s);
  E.setAutoDevAll(s, 'food');
  E.setAutoDevCity(s, a.id, 'order');
  E.setAutoDevCity(s, b.id, 'off');
  E.setAutoDevTurnEnd(s, false);
  E.runAutoDev(s, { manual: true });
  const back = E.deserialize(E.serialize(s));
  assert.equal(back.autoDev.all, 'food');
  assert.equal(back.autoDev.cities[a.id], 'order');
  assert.equal(back.autoDev.cities[b.id], 'off');
  assert.equal(back.autoDev.turnEnd, false);
  assert.ok(back.autoDev.last.items.length >= 1);
  assert.equal(E.autoDevPolicyOf(back, a.id), 'order');
});

test('세이브: 사라진 성·이상한 방침은 열 때 걸러진다', () => {
  const s = newGame(7);
  s.autoDev = { all: '이상함', cities: { 없는성: 'gold', [mine(s)[0].id]: '없는방침' }, turnEnd: 'x', log: 'x' };
  E.ensureAutoDev(s);
  assert.equal(s.autoDev.all, 'off');
  assert.deepEqual(s.autoDev.cities, {});
  assert.equal(s.autoDev.turnEnd, true);
  assert.deepEqual(s.autoDev.log, []);
});

test('한자: 브리핑 문구·자동 내정 요약·저장 문자열 어디에도 한자가 없다', () => {
  for (const [sc, fid] of [['s194', 'jojo'], ['s191', 'yuanshao'], ['s189', 'liubei']]) {
    const s = newGame(13, sc, fid);
    E.setAutoDevAll(s, 'draft');
    const b = Brief.militaryBriefing(s);
    assert.equal(CJK.test(b.line), false, b.line);
    for (const it of b.items) {
      assert.equal(CJK.test(it.text + it.cost + it.why), false, it.text);
    }
    const run = E.runAutoDev(s, { manual: true });
    assert.equal(CJK.test(run.text), false, run.text);
    assert.equal(CJK.test(E.serialize(s)), false, '저장 문자열');
  }
  const policies = Object.values(E.AUTO_DEV_POLICIES).map((p) => p.ko + p.short + (p.desc || '')).join('');
  assert.equal(CJK.test(policies), false);
});
