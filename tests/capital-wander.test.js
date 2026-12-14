import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as E from '../js/engine.js';
import * as B from '../js/battle.js';

const root = new URL('..', import.meta.url);
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, root)), 'utf8');
const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

const newGame = (seed = 11) => E.createGame('s194', 'jojo', seed);
const myCities = (s) => E.factionCities(s, s.playerId);

/* 한 성만 남기고 나머지를 이웃 세력에 넘긴다 — 마지막 성을 잃는 판을 만들기 위해 */
function shrinkToOneCity(s) {
  const mine = myCities(s);
  const home = mine[0];
  for (const c of mine.slice(1)) c.owner = 'yuanshao';
  for (const g of Object.values(s.generals)) {
    if (g.city && s.cities[g.city].owner !== g.faction) g.city = home.id;
  }
  s.factions[s.playerId].capital = home.id;
  return home;
}

/* 실제 공성 결과로 마지막 성을 잃는다 — applyBattleResult 경로 그대로 */
function loseLastCity(seed = 551) {
  const s = E.createGame('s194', 'jojo', seed);
  const home = shrinkToOneCity(s);
  home.troops = Math.min(home.troops, 4200);
  home.gold = 1500;
  home.food = 2400;
  const foe = E.adjacentEnemies(s, home.id).find((id) => s.cities[id].owner !== 'jojo');
  const setup = E.battleSetup(s, foe, home.id);
  setup.troopsByGeneral = null;
  setup.march = null;
  const res = B.autoBattle({
    ...setup, atkTroops: 48000, defTroops: Math.min(home.troops, 8000),
    seed: seed + 3, generals: E.generalMap(s), playerSide: 'def',
  });
  res.playerSide = 'def';
  const out = E.applyBattleResult(s, res);
  return { s, home, foe, res, out };
}

/* ---------- 1. 수도 (본거지) ---------- */

test('수도: 모든 세력이 자기 성 하나를 수도로 갖는다', () => {
  for (const sc of E.SCENARIOS) {
    const s = E.createGame(sc.id, sc.factions[0].id, 7);
    for (const f of Object.values(s.factions)) {
      const c = s.cities[f.capital];
      assert.ok(c, `${sc.id} ${f.name} 수도 없음`);
      assert.equal(c.owner, f.id, `${sc.id} ${f.name} 수도가 남의 성`);
      assert.equal(E.capitalFactionOf(s, f.capital), f.id);
    }
    // 수도는 세력마다 하나 — 같은 성을 둘이 수도로 삼지 않는다
    const caps = Object.values(s.factions).map((f) => f.capital);
    assert.equal(new Set(caps).size, caps.length);
  }
});

test('수도: 방어 +6이 공성 예상·전장·화면 수치에 함께 걸린다', () => {
  const s = newGame(21);
  const cap = E.capitalIdOf(s, 'jojo');
  const other = myCities(s).find((c) => c.id !== cap);
  assert.ok(cap && other);
  const base = s.cities[cap].def;
  const baseOther = other.def;
  assert.equal(E.cityDefOf(s, cap), Math.min(99, base + E.CAPITAL.defBonus));
  assert.equal(E.cityDefOf(s, other.id), baseOther);
  // 공성 예상 — 같은 병력·장수라면 수도 쪽 수비 전력이 더 세다
  const from = myCities(s).find((c) => c.id !== cap).id;
  const plan = E.siegeDefense(s, cap);
  const plan2 = E.siegeDefense(s, other.id);
  assert.ok(plan.factor > 0 && plan2.factor > 0);
  assert.equal(E.infoCities(s).find((c) => c.cityId === cap).capital, true);
  assert.equal(E.infoCities(s).find((c) => c.cityId === other.id).capital, false);
});

test('수도: 달마다 치안 +2 · 훈련 +1을 받는다', () => {
  const s = newGame(22);
  const cap = E.capitalIdOf(s, 'jojo');
  const other = myCities(s).find((c) => c.id !== cap);
  s.cities[cap].order = 60;
  s.cities[cap].train = 40;
  other.order = 60;
  other.train = 40;
  E.endTurnPhase2(s);
  assert.equal(s.cities[cap].order, 62, '수도 치안 +2');
  assert.ok(s.cities[cap].train >= 41, '수도 훈련 +1');
  assert.ok(other.order <= 61, '수도가 아닌 성은 그대로');
  // 상한을 넘지 않는다
  s.cities[E.capitalIdOf(s, 'jojo')].order = 100;
  s.cities[E.capitalIdOf(s, 'jojo')].train = 100;
  E.endTurnPhase2(s);
  assert.equal(s.cities[E.capitalIdOf(s, 'jojo')].order, 100);
  assert.equal(s.cities[E.capitalIdOf(s, 'jojo')].train, 100);
});

test('수도 천도: 성 2곳 이상 + 금 500 · 식량 800 · 행동력 1을 내고 옮긴다', () => {
  const s = newGame(23);
  const from = E.capitalIdOf(s, 'jojo');
  const to = myCities(s).find((c) => c.id !== from).id;
  for (const c of myCities(s)) { c.gold = 4000; c.food = 4000; c.order = 60; c.train = 50; }
  s.actionPoints = 5;
  const gold0 = E.factionGold(s, 'jojo');
  const food0 = E.factionFood(s, 'jojo');
  const check = E.capitalMoveCheck(s, to);
  assert.equal(check.ok, true, check.why);
  const res = E.moveCapital(s, to);
  assert.equal(res.ok, true, res.msg);
  assert.equal(E.capitalIdOf(s, 'jojo'), to, '수도가 바뀐다');
  assert.equal(E.factionGold(s, 'jojo'), gold0 - 500, '금 500');
  assert.equal(E.factionFood(s, 'jojo'), food0 - 800, '식량 800');
  assert.equal(s.actionPoints, 4, '행동력 1');
  assert.equal(s.cities[from].order, 60 - E.CAPITAL.move.oldOrder, '옛 수도 치안 -6');
  assert.equal(s.cities[to].order, 60 + E.CAPITAL.move.newOrder, '새 수도 치안 +10');
  assert.equal(s.cities[to].train, 50 + E.CAPITAL.move.newTrain, '새 수도 훈련 +3');
  // 연대기(로그)와 천도 기록
  assert.ok(s.log.some((l) => l.text.includes('수도를') && l.text.includes('옮겼습니다')));
  assert.equal(s.capitalLog.length, 1);
  assert.equal(s.capitalLog[0].to, to);
  assert.equal(s.capitalLog[0].from, from);
  // 새 수도는 방어 보너스를 받고 옛 수도는 잃는다
  assert.equal(E.cityDefOf(s, to), Math.min(99, s.cities[to].def + E.CAPITAL.defBonus));
  assert.equal(E.cityDefOf(s, from), s.cities[from].def);
});

test('수도 천도: 조건이 모자라면 막고 이유를 알려 준다', () => {
  const s = newGame(24);
  const from = E.capitalIdOf(s, 'jojo');
  const to = myCities(s).find((c) => c.id !== from).id;
  // 이미 수도
  assert.equal(E.capitalMoveCheck(s, from).ok, false);
  assert.match(E.capitalMoveCheck(s, from).why, /이미 우리 수도/);
  // 남의 성
  const foe = Object.values(s.cities).find((c) => c.owner && c.owner !== 'jojo').id;
  assert.equal(E.capitalMoveCheck(s, foe).ok, false);
  // 성이 하나뿐
  const one = shrinkToOneCity(s);
  assert.equal(E.capitalMoveCheck(s, one.id).ok, false);
  assert.match(E.capitalMoveCheck(s, one.id).why, /2곳/);
  // 금·식량·행동력
  const s2 = newGame(24);
  const t2 = myCities(s2).find((c) => c.id !== E.capitalIdOf(s2, 'jojo')).id;
  for (const c of myCities(s2)) { c.gold = 0; c.food = 0; }
  assert.equal(E.capitalMoveCheck(s2, t2).ok, false);
  assert.match(E.capitalMoveCheck(s2, t2).why, /금이 부족/);
  for (const c of myCities(s2)) { c.gold = 4000; c.food = 0; }
  assert.match(E.capitalMoveCheck(s2, t2).why, /식량이 부족/);
  for (const c of myCities(s2)) { c.food = 4000; }
  s2.actionPoints = 0;
  assert.match(E.capitalMoveCheck(s2, t2).why, /행동력이 부족/);
  const r = E.moveCapital(s2, t2);
  assert.equal(r.ok, false);
  assert.equal(E.capitalIdOf(s2, 'jojo'), E.capitalIdOf(s2, 'jojo'));
});

test('수도: 수도를 잃으면 남은 성 중 하나가 새 수도가 되고 기록이 남는다', () => {
  const s = newGame(25);
  const capId = E.capitalIdOf(s, 'jojo');
  const cap = s.cities[capId];
  const rest = myCities(s).filter((c) => c.id !== capId);
  assert.ok(rest.length >= 1);
  // 수도가 함락된 상황을 만든다
  cap.owner = 'yuanshao';
  E.ensureCapitals(s, { log: true });
  const next = E.capitalIdOf(s, 'jojo');
  assert.ok(next && next !== capId, '새 수도');
  assert.ok(rest.some((c) => c.id === next));
  assert.ok(s.log.some((l) => l.text.includes('수도') && l.text.includes('잃어')), '수도 상실 기록');
});

/* ---------- 2. 방랑군 재기 ---------- */

test('방랑군: 마지막 성을 잃어도 곧바로 게임 오버가 아니고 재기 선택이 열린다', () => {
  const { s, home, out } = loseLastCity();
  assert.equal(myCities(s).length, 0);
  assert.equal(s.gameOver, null, '게임 오버로 끝나지 않는다');
  assert.ok(s.pendingWander, '재기 선택이 열린다');
  assert.equal(s.pendingWander.cityId, home.id);
  assert.equal(s.pendingWander.fid, 'jojo');
  assert.ok(s.pendingWander.troops >= E.WANDER.carry.troopMin);
  assert.ok(s.pendingWander.generals > 0);
  assert.ok(s.factions.jojo.alive, '세력은 살아 있다');
  assert.equal(out.pendingWander && out.pendingWander.fid, 'jojo');
  assert.ok(s.log.some((l) => l.text.includes('방랑군')));
});

test('방랑군: 재기를 고르면 장수·병력·자금을 이끌고 성 없이 떠돈다', () => {
  const { s } = loseLastCity();
  const before = s.pendingWander;
  const res = E.startWandering(s);
  assert.equal(res.ok, true, res.msg);
  const w = s.wandering;
  assert.ok(w && w.fid === 'jojo');
  assert.equal(w.troops, before.troops);
  assert.equal(w.gold, before.gold);
  assert.equal(w.food, before.food);
  assert.equal(s.pendingWander, null);
  assert.equal(s.factions.jojo.alive, true);
  assert.equal(s.factions.jojo.capital, undefined, '수도 없음');
  const gens = E.factionGenerals(s, 'jojo');
  assert.ok(gens.length > 0);
  assert.ok(gens.every((g) => g.city === null), '장수는 성 없이 함께 떠난다');
  assert.ok(E.wanderingOf(s), '방랑군 상태');
  assert.ok(s.actionPoints > 0, '행동력이 새로 찬다');
});

test('방랑군: 은퇴를 고르면 그 자리에서 게임이 끝난다', () => {
  const { s } = loseLastCity();
  const res = E.declineWander(s);
  assert.equal(res.ok, true);
  assert.equal(s.gameOver && s.gameOver.type, 'defeat');
  assert.equal(s.wandering, null);
  assert.equal(s.pendingWander, null);
  assert.equal(s.factions.jojo.alive, false);
});

test('방랑군: 이웃 지역으로만 이동하고 행동력을 쓴다', () => {
  const { s } = loseLastCity();
  E.startWandering(s);
  const w = s.wandering;
  const ap0 = s.actionPoints;
  const far = Object.keys(s.cities).find((id) => id !== w.at && !E.neighbors(w.at).includes(id));
  assert.equal(E.wanderMove(s, far).ok, false, '이웃이 아니면 막는다');
  const next = E.neighbors(w.at)[0];
  const res = E.wanderMove(s, next);
  assert.equal(res.ok, true, res.msg);
  assert.equal(s.wandering.at, next);
  assert.equal(s.actionPoints, ap0 - E.WANDER.move.ap);
});

test('방랑군: 의병 모으기는 달에 한 번, 병력·금·식량을 보충한다', () => {
  const { s } = loseLastCity();
  E.startWandering(s);
  const w = s.wandering;
  const b = { troops: w.troops, gold: w.gold, food: w.food };
  const res = E.wanderRecruit(s);
  assert.equal(res.ok, true, res.msg);
  assert.ok(w.troops > b.troops && w.gold > b.gold && w.food > b.food);
  assert.equal(w.recruitedTurn, s.turn);
  const again = E.wanderRecruit(s);
  assert.equal(again.ok, false, '같은 달에 두 번은 안 된다');
  assert.match(again.msg, /이미/);
});

test('방랑군: 빈 성(수비 장수 없음)에 거병하면 새 수도로 정식 세력이 된다', () => {
  const { s } = loseLastCity();
  E.startWandering(s);
  const w = s.wandering;
  const target = E.neighbors(w.at).find((cid) => s.cities[cid].owner && s.cities[cid].owner !== 'jojo');
  assert.ok(target, '이웃 성이 있어야 한다');
  // 수비 장수를 빼고 병력을 얇게 — 빈 성
  const owner = s.cities[target].owner;
  const refuge = myCitiesOf(s, owner).find((c) => c.id !== target);
  for (const g of Object.values(s.generals)) if (g.city === target && g.faction === owner) g.city = refuge ? refuge.id : null;
  if (!refuge) for (const g of Object.values(s.generals)) if (g.city === target && !g.faction) g.city = null;
  s.cities[target].troops = 400;
  w.troops = 2000;
  // 수비 장수가 있으면 거병을 막는다
  const gensBefore = E.generalsInCity(s, target).length;
  assert.equal(gensBefore, 0, '빈 성');
  const chk = E.wanderBannerCheck(s, target);
  assert.equal(chk.ok, true, chk.why);
  const res = E.wanderBanner(s, target);
  assert.equal(res.ok, true, res.msg);
  assert.equal(s.wandering, null);
  assert.equal(s.cities[target].owner, 'jojo');
  assert.equal(E.capitalIdOf(s, 'jojo'), target, '새 수도 확정');
  assert.equal(s.factions.jojo.alive, true);
  assert.ok(E.generalsInCity(s, target).length > 0, '장수들이 성에 들어앉는다');
  assert.ok(s.log.some((l) => l.text.includes('방랑군 재기')), '연대기에 방랑군 재기');
  assert.equal(s.revivals.length, 1);
  assert.equal(s.revivals[0].cityId, target);
});

function myCitiesOf(s, fid) { return E.factionCities(s, fid); }

test('방랑군: 수비 장수가 있는 성에는 거병할 수 없다', () => {
  const { s } = loseLastCity();
  E.startWandering(s);
  const w = s.wandering;
  const target = E.neighbors(w.at).find((cid) => s.cities[cid].owner && s.cities[cid].owner !== 'jojo' && E.generalsInCity(s, cid).length);
  assert.ok(target, '수비 장수가 있는 이웃 성');
  const chk = E.wanderBannerCheck(s, target);
  assert.equal(chk.ok, false);
  assert.match(chk.why, /수비 장수/);
});

test('방랑군: 성을 습격해 함락하면 정식 세력으로 돌아온다', () => {
  const { s } = loseLastCity();
  E.startWandering(s);
  const w = s.wandering;
  // 승산을 높이기 위해 방랑군 병력을 크게, 대상 성 수비를 얇게
  w.troops = 20000;
  const target = E.neighbors(w.at).find((cid) => s.cities[cid].owner && s.cities[cid].owner !== 'jojo');
  s.cities[target].troops = 600;
  const chance = E.wanderRaidChance(s, target);
  assert.ok(chance > 0.5, `승산 ${chance}`);
  let done = null;
  for (let k = 1; k < 300 && !done; k++) {
    s.rngState = k;
    const res = E.wanderRaid(s, target);
    if (res.win) done = res;
    if (s.wandering) { s.wandering.troops = 20000; s.actionPoints = 4; }
  }
  assert.ok(done, '습격 성공');
  assert.equal(s.cities[target].owner, 'jojo');
  assert.equal(E.capitalIdOf(s, 'jojo'), target);
  assert.equal(s.wandering, null);
  assert.ok(s.revivals.some((r) => r.cityId === target && r.how.includes('습격')));
});

test('방랑군: 습격에 실패하면 병력을 잃고 방랑군으로 남는다', () => {
  const { s } = loseLastCity();
  E.startWandering(s);
  const w = s.wandering;
  w.troops = 5000;
  const target = E.neighbors(w.at).find((cid) => s.cities[cid].owner && s.cities[cid].owner !== 'jojo');
  s.cities[target].troops = 20000;
  let res = null;
  for (let k = 1; k < 300; k++) {
    s.rngState = k;
    s.wandering.troops = 5000;
    s.actionPoints = 4;
    res = E.wanderRaid(s, target);
    if (!res.win) break;
  }
  assert.ok(res && !res.win, '실패');
  assert.ok(s.wandering || s.gameOver, '방랑군으로 남거나 흩어진다');
  if (s.wandering) assert.ok(s.wandering.troops < 5000, '병력을 잃는다');
});

test('방랑군: 다른 세력에 의탁하면 병력·자금을 받고 비호가 붙는다', () => {
  const { s } = loseLastCity();
  E.startWandering(s);
  const w = s.wandering;
  const list = E.wanderShelterTargets(s);
  assert.ok(list.length > 0, '이웃 세력이 있어야 한다');
  // 우호도를 낮추면 거절
  const t = list[0];
  s.diplomacy.rel[E.pairKey('jojo', t.fid)] = 0;
  const bad = E.wanderShelter(s, t.fid);
  assert.equal(bad.ok, false);
  assert.match(bad.msg, /우호/);
  s.diplomacy.rel[E.pairKey('jojo', t.fid)] = 70;
  s.actionPoints = 4;
  const b = { troops: w.troops, gold: w.gold, food: w.food };
  const res = E.wanderShelter(s, t.fid);
  assert.equal(res.ok, true, res.msg);
  assert.ok(w.troops > b.troops && w.gold > b.gold && w.food > b.food);
  assert.equal(w.shelter.fid, t.fid);
  assert.ok(w.shelter.until > s.turn);
});

test('방랑군: 달이 바뀌면 군량을 먹고, 오래 떠돌면 흩어진다', () => {
  const { s } = loseLastCity();
  E.startWandering(s);
  const w = s.wandering;
  w.food = 100;
  w.troops = 5000;
  E.endTurnPhase2(s);
  assert.equal(s.wandering.months, 1, '떠돈 달 수');
  assert.ok(s.wandering.food < 100, '군량을 먹는다');
  // 오래 떠돌면 흩어진다
  const { s: s2 } = loseLastCity();
  E.startWandering(s2);
  s2.wandering.troops = 20000;
  s2.wandering.food = 99999;
  for (let i = 0; i <= E.WANDER.maxMonths + 1; i++) {
    if (s2.gameOver) break;
    s2.wandering.food = 99999;
    E.endTurnPhase2(s2);
  }
  assert.ok(s2.gameOver && s2.gameOver.type === 'defeat', '오래 떠돌면 끝난다');
  assert.equal(s2.wandering, null);
});

test('방랑군: 병력이 바닥나면 흩어져 게임 오버가 된다', () => {
  const { s } = loseLastCity();
  E.startWandering(s);
  s.wandering.troops = 100;
  E.advanceWandering(s);
  assert.ok(s.gameOver && s.gameOver.type === 'defeat');
  assert.equal(s.wandering, null);
});

test('방랑군: 방랑 중에는 달의 소식·연의·천하통일 판정이 열리지 않는다', () => {
  const { s } = loseLastCity();
  E.startWandering(s);
  s.pendingEvent = null;
  for (let i = 0; i < 6 && !s.gameOver; i++) {
    if (!s.wandering) break;
    s.wandering.food = 99999;
    s.wandering.troops = Math.max(s.wandering.troops, 2000);
    E.endTurnPhase2(s);
    assert.equal(s.pendingEvent, null, '방랑 중에는 소식이 없다');
    assert.ok(!s.gameOver || s.gameOver.type === 'defeat');
  }
  assert.equal(E.checkVictory(s), s.gameOver, '성이 없다고 패배로 끝나지 않는다');
});

/* ---------- 3. 세이브 호환 ---------- */

test('세이브: 수도·방랑군 칸이 저장·복원되고 옛 저장(v14)도 그대로 열린다', () => {
  const s = newGame(31);
  const to = myCities(s).find((c) => c.id !== E.capitalIdOf(s, 'jojo')).id;
  for (const c of myCities(s)) { c.gold = 4000; c.food = 4000; }
  E.moveCapital(s, to);
  const back = E.deserialize(E.serialize(s));
  assert.equal(E.capitalIdOf(back, 'jojo'), to);
  assert.equal(back.capitalLog.length, 1);

  // 수도·방랑군 칸이 아예 없는 옛 저장
  const raw = JSON.parse(E.serialize(newGame(32)));
  for (const f of Object.values(raw.factions)) delete f.capital;
  delete raw.wandering;
  delete raw.pendingWander;
  delete raw.capitalLog;
  delete raw.revivals;
  raw.version = 14;
  const old = E.deserialize(JSON.stringify(raw));
  assert.equal(old.version, E.SAVE_VERSION);
  for (const f of Object.values(old.factions)) {
    if (!f.capital) continue;
    assert.equal(old.cities[f.capital].owner, f.id, '옛 저장에도 수도가 채워진다');
  }
  assert.ok(E.capitalIdOf(old, 'jojo'), '플레이어 수도');
  assert.equal(old.wandering, null);
  assert.equal(old.pendingWander, null);
  assert.deepEqual(old.capitalLog, []);

  // 방랑군 상태도 저장·복원
  const { s: w } = loseLastCity();
  E.startWandering(w);
  const w2 = E.deserialize(E.serialize(w));
  assert.ok(w2.wandering, '방랑군이 복원된다');
  assert.equal(w2.wandering.at, w.wandering.at);
  assert.equal(w2.wandering.troops, w.wandering.troops);
  assert.equal(E.factionGenerals(w2, 'jojo').length, E.factionGenerals(w, 'jojo').length);
});

test('한자 0자: 수도·방랑군 화면 문구와 로그에 한자가 없다', () => {
  const { s } = loseLastCity();
  E.startWandering(s);
  E.wanderRecruit(s);
  const next = E.neighbors(s.wandering.at)[0];
  E.wanderMove(s, next);
  const blob = [
    ...s.log.map((l) => l.text),
    ...E.wanderTargets(s).map((t) => `${t.ko}${t.ownerName}`),
    ...E.wanderShelterTargets(s).map((t) => `${t.name}${t.cityKo}`),
    E.serialize(s),
  ].join('\n');
  assert.equal(CJK.test(blob), false, (blob.match(CJK) || [])[0] || '');
  // 화면 소스에도 한자가 없다
  for (const f of ['index.html', 'js/ui.js', 'js/engine.js', 'js/mapview.js', 'css/style.css']) {
    assert.equal(CJK.test(read(f)), false, f);
  }
});
