import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as E from '../js/engine.js';

/* rngState를 바꿔 가며 원하는 판정이 나오는 난수를 찾는다(테스트 결정성) */
function forceRoll(s, pred) {
  for (let k = 1; k < 5000; k++) {
    s.rngState = k;
    if (pred(E.rngOf(s)())) return s;
  }
  throw new Error('조건에 맞는 난수를 찾지 못했습니다.');
}

const newGame = (seed = 11) => E.createGame('s194', 'jojo', seed);
const myTroops = (s) => E.factionCities(s, s.playerId).reduce((a, c) => a + c.troops, 0);

/* 병력만 줄여 항복 권고가 문을 두드릴 수 있는 약소국 하나 */
function weakSetup(seed = 11, factor = 4) {
  const s = newGame(seed);
  const weak = E.diplomacyView(s).find((d) => d.cities === 1);
  E.factionCities(s, weak.id)[0].troops = Math.round(myTroops(s) / factor);
  return { s, weak };
}

/* 연합 후보가 있는 파트너 — 원술은 유표·손책과 맞닿아 있다 */
function coalitionSetup(seed = 11) {
  const s = newGame(seed);
  s.diplomacy.rel[E.pairKey('jojo', 'yuan_shu')] = 95;
  return s;
}

function adjacentPair(s, ownerA, ownerB) {
  for (const c of E.factionCities(s, ownerA)) {
    for (const n of E.neighbors(c.id)) {
      if (s.cities[n].owner === ownerB) return [c.id, n];
    }
  }
  return null;
}

/* ---------------- 항복 권고 ---------------- */

test('항복 권고 조건: 병력 2.5배가 아니고 성도 2.5배가 아니면 열리지 않는다', () => {
  const s = newGame(11);
  const foe = E.factionCities(s, 'liubiao').length ? 'liubiao' : E.diplomacyView(s)[0].id;
  // 병력만 2배로 맞춘다 — 성 수 우위도 고립도 아니다
  const their = E.factionCities(s, foe);
  const share = Math.round(myTroops(s) / 2 / their.length);
  for (const c of their) c.troops = share;
  const e = E.surrenderEligibility(s, foe);
  assert.equal(e.eligible, false, `병력 우위 ${e.troopEdge}`);
  assert.match(e.why, /2.5배/);
  assert.equal(E.surrenderChance(s, foe), 0);
});

test('항복 권고 조건: 병력 2.5배 우위이면 열리고 예상 성공률이 표시된다', () => {
  const { s, weak } = weakSetup(11, 4);
  const e = E.surrenderEligibility(s, weak.id);
  assert.equal(e.eligible, true);
  assert.equal(e.byTroops, true);
  const chance = E.surrenderChance(s, weak.id);
  assert.ok(chance > 0 && chance <= 0.7, 'chance ' + chance);
  assert.equal(Math.round(chance * 100), E.diplomacyView(s).find((d) => d.id === weak.id).surrender);
});

test('항복 권고 조건: 사방이 막힌 소국은 병력 우위 1.2배만으로도 권고가 열린다', () => {
  const s = newGame(11);
  const weak = E.diplomacyView(s).find((d) => d.cities === 1 && d.id === 'hansui');
  assert.ok(weak, '한수 1성');
  // 한수의 이웃(마등·장로) 성을 모두 우리 것으로 만든다 → 사방이 막힌다
  for (const n of E.neighbors(E.factionCities(s, 'hansui')[0].id)) {
    if (s.cities[n].owner && s.cities[n].owner !== 'hansui') s.cities[n].owner = s.playerId;
  }
  E.factionCities(s, 'hansui')[0].troops = Math.round(myTroops(s) / 1.6);
  const e = E.surrenderEligibility(s, 'hansui');
  assert.equal(e.cornered, true);
  assert.equal(e.byCorner, true);
  assert.equal(e.eligible, true);
  assert.ok(E.surrenderChance(s, 'hansui') > 0);
});

test('항복 권고 확률: 우호도·상대 장수 충성·군주 매력·인덕이 반영된다', () => {
  const { s, weak } = weakSetup(11, 2.8);
  const k = E.pairKey(s.playerId, weak.id);
  s.diplomacy.rel[k] = 20;
  const lowRel = E.surrenderChance(s, weak.id);
  s.diplomacy.rel[k] = 90;
  const highRel = E.surrenderChance(s, weak.id);
  assert.ok(highRel > lowRel + 0.05, `${lowRel} → ${highRel}`);

  for (const g of E.factionGenerals(s, weak.id)) g.loyalty = 100;
  const loyal = E.surrenderChance(s, weak.id);
  for (const g of E.factionGenerals(s, weak.id)) g.loyalty = 20;
  const shaky = E.surrenderChance(s, weak.id);
  assert.ok(shaky > loyal + 0.05, `충성 100 ${loyal} → 충성 20 ${shaky}`);

  const lordId = s.factions[s.playerId].lord;
  const base = E.generalOf(s, lordId);
  s.customGenerals[lordId] = { ...base, cha: 30, skills: [] };
  for (const g of E.factionGenerals(s, weak.id)) g.loyalty = 60;
  const lowCha = E.surrenderChance(s, weak.id);
  s.customGenerals[lordId] = { ...base, cha: 99, skills: ['sp_induk'] };
  const highCha = E.surrenderChance(s, weak.id);
  assert.ok(highCha > lowCha + 0.05, `매력 30 ${lowCha} → 매력 99·인덕 ${highCha}`);
});

test('항복 권고 성공: 거둔 장수의 충성이 군주 매력·인덕·우호도에 따라 달라진다', () => {
  const run = (cha, skills) => {
    const { s, weak } = weakSetup(11, 4);
    s.diplomacy.rel[E.pairKey(s.playerId, weak.id)] = 80;
    const lordId = s.factions[s.playerId].lord;
    s.customGenerals[lordId] = { ...E.generalOf(s, lordId), cha, skills };
    const chance = E.surrenderChance(s, weak.id);
    forceRoll(s, (v) => v < chance);
    const r = E.demandSurrender(s, weak.id);
    assert.ok(r.accepted, r.msg);
    assert.ok(r.avgLoyalty > 0);
    return r.avgLoyalty;
  };
  const low = run(30, []);
  const high = run(99, ['sp_induk']);
  assert.ok(high > low + 8, `매력 30 ${low} → 매력 99·인덕 ${high}`);
});

/* ---------------- 연합군 결성 ---------------- */

test('연합군 결성: 금 600과 행동력 1을 쓰고 12개월 연합을 맺는다', () => {
  const s = coalitionSetup(11);
  const targets = E.coalitionTargets(s, 'yuan_shu');
  const target = targets.find((t) => t.id === 'liubiao') || targets[0];
  assert.ok(target, '공동의 적 후보');
  const chance = E.coalitionChance(s, 'yuan_shu', target.id);
  forceRoll(s, (v) => v < chance);
  const gold0 = E.factionGold(s, s.playerId);
  const ap0 = s.actionPoints;
  const r = E.formCoalition(s, 'yuan_shu', target.id);
  assert.ok(r.ok, r.msg);
  assert.equal(r.accepted, true, r.msg);
  assert.equal(E.factionGold(s, s.playerId), gold0 - E.DIPLO.coalition.gold);
  assert.equal(s.actionPoints, ap0 - 1);
  const e = E.coalitionEntry(s, target.id);
  assert.ok(e);
  assert.deepEqual(e.members.sort(), ['jojo', 'yuan_shu'].sort());
  assert.equal(e.months, E.COALITION_MONTHS);
  assert.equal(E.isCoalitionTogether(s, 'jojo', 'yuan_shu'), true);
  assert.equal(E.isPacified(s, 'jojo', 'yuan_shu'), true);
  assert.equal(E.relationLabel(s, 'jojo', 'yuan_shu'), '연합');
  assert.match(r.msg, /연합/);
});

test('연합군 결성 거절: 금은 들고 연합은 맺어지지 않으며 우호도가 6 떨어진다', () => {
  const s = coalitionSetup(11);
  const targets = E.coalitionTargets(s, 'yuan_shu');
  const target = targets[0];
  assert.ok(target);
  s.diplomacy.rel[E.pairKey('jojo', 'yuan_shu')] = 10;
  const chance = E.coalitionChance(s, 'yuan_shu', target.id);
  forceRoll(s, (v) => v >= chance);
  const gold0 = E.factionGold(s, s.playerId);
  const rel0 = E.relationOf(s, 'jojo', 'yuan_shu');
  const r = E.formCoalition(s, 'yuan_shu', target.id);
  assert.equal(r.accepted, false);
  assert.equal(E.factionGold(s, s.playerId), gold0 - E.DIPLO.coalition.gold);
  assert.equal(E.coalitionEntry(s, target.id), null);
  assert.equal(E.relationOf(s, 'jojo', 'yuan_shu'), Math.max(0, rel0 - 6));
});

test('연합 기간에는 서로 칠 수 없고, 출진 자격도 연합으로 막힌다', () => {
  const s = coalitionSetup(11);
  s.diplomacy.coalition = { liubiao: { members: ['jojo', 'yuan_shu'], months: 12 } };
  const pair = adjacentPair(s, s.playerId, 'yuan_shu');
  assert.ok(pair, '원술과 맞닿은 아군 성');
  const chk = E.canAttack(s, pair[0], pair[1]);
  assert.equal(chk.ok, false);
  assert.match(chk.why, /연합/);
});

test('연합 협공: 공동의 적을 칠 때 전투 보정과 함락 명성이 붙는다', () => {
  const s = coalitionSetup(11);
  s.diplomacy.coalition = { liubiao: { members: ['jojo', 'yuan_shu'], months: 12 } };
  const pair = adjacentPair(s, s.playerId, 'liubiao');
  assert.ok(pair, '유표와 맞닿은 아군 성');
  assert.equal(E.coalitionAttackBonus(s, s.playerId, 'liubiao'), E.COALITION_ATTACK_BONUS);
  assert.equal(E.coalitionAttackBonus(s, s.playerId, 'sunce'), 0);
  const from = s.cities[pair[0]];
  from.troops = Math.max(4000, from.troops);
  const setup = E.battleSetup(s, pair[0], pair[1]);
  for (const gid of setup.atkGenerals) {
    assert.ok(Math.abs(setup.rankBonus[gid] - (E.battleBonusOf(s, gid) + E.COALITION_ATTACK_BONUS)) < 1e-9, `${gid} ${setup.rankBonus[gid]}`);
  }
});

test('연합 기한이 다하면 풀리고, AI의 공동의 적 우선 견제도 멈춘다', () => {
  const s = coalitionSetup(11);
  s.diplomacy.coalition = { liubiao: { members: ['jojo', 'yuan_shu'], months: 2 } };
  assert.equal(E.coalitionFocusOf(s, 'yuan_shu'), 'liubiao');
  assert.ok(Math.abs(E.coalitionAttackNeed(s, 'yuan_shu', 'liubiao') - E.AI_ATTACK_RATIO * 0.78) < 1e-9);
  assert.equal(E.coalitionAttackNeed(s, 'yuan_shu', 'sunce'), E.AI_ATTACK_RATIO);
  E.tickDiplomacy(s);
  assert.ok(E.coalitionEntry(s, 'liubiao'));
  E.tickDiplomacy(s);
  assert.equal(E.coalitionEntry(s, 'liubiao'), null);
  assert.equal(E.isPacified(s, 'jojo', 'yuan_shu'), false);
  assert.equal(E.coalitionFocusOf(s, 'yuan_shu'), null);
  assert.ok(s.log.some((l) => /연합이 기한이 다해/.test(l.text)));
});

test('AI 파트너는 연합의 공동의 적을 실제로 친다', () => {
  const s = newGame(11);
  s.diplomacy.coalition = { liubiao: { members: ['jojo', 'yuan_shu'], months: 12 } };
  const pair = adjacentPair(s, 'yuan_shu', 'liubiao');
  assert.ok(pair, '원술과 유표가 맞닿은 성');
  // 다른 세력이 끼어들지 않게 병력·자금을 비우고, 원술만 압도적으로 채운다
  for (const c of Object.values(s.cities)) { c.troops = 0; c.gold = 0; c.food = 0; }
  s.cities[pair[0]].troops = 60000;
  s.cities[pair[1]].troops = 800;
  for (const f of Object.values(s.factions)) f.fame = 0;
  s.factions.yuan_shu.fame = 100;   // 공격 성향을 최대로
  const before = E.factionCities(s, 'liubiao').length;
  E.endTurnPhase1(s);
  s.pendingBattles = [];
  assert.ok(E.factionCities(s, 'liubiao').length < before, '공동의 적의 성을 함락');
  assert.ok(s.log.some((l) => l.text.includes('[연합 협공]')), '연합 협공 기록');
});

/* ---------------- 공물 요구 ---------------- */

test('공물 요구 성공: 상대 금·식량의 4분의 1을 받고 우호도가 6 떨어진다', () => {
  const s = newGame(11);
  const tc = E.factionCities(s, 'liubei')[0];
  tc.gold = 4000; tc.food = 9000;
  const offer = E.tributeOffer(s, 'liubei');
  assert.equal(offer.gold, 1000);
  assert.equal(offer.food, 2250);
  const chance = E.tributeChance(s, 'liubei');
  forceRoll(s, (v) => v < chance);
  const gold0 = E.factionGold(s, s.playerId);
  const food0 = E.factionFood(s, s.playerId);
  const rel0 = E.relationOf(s, s.playerId, 'liubei');
  const ap0 = s.actionPoints;
  const r = E.demandTribute(s, 'liubei');
  assert.ok(r.ok, r.msg);
  assert.equal(r.accepted, true, r.msg);
  assert.equal(r.gold, 1000);
  assert.equal(r.food, 2250);
  assert.equal(s.actionPoints, ap0 - 1);
  assert.ok(E.factionGold(s, s.playerId) > gold0);
  assert.ok(E.factionFood(s, s.playerId) > food0);
  assert.equal(E.relationOf(s, s.playerId, 'liubei'), Math.max(0, rel0 - 6));
});

test('공물 요구 실패: 행동력만 쓰고 우호도가 12 떨어진다', () => {
  const s = newGame(11);
  const tc = E.factionCities(s, 'liubei')[0];
  tc.gold = 4000; tc.food = 9000;
  const chance = E.tributeChance(s, 'liubei');
  forceRoll(s, (v) => v >= chance);
  const gold0 = E.factionGold(s, s.playerId);
  const rel0 = E.relationOf(s, s.playerId, 'liubei');
  const r = E.demandTribute(s, 'liubei');
  assert.equal(r.accepted, false);
  assert.equal(E.factionGold(s, s.playerId), gold0);
  assert.equal(E.relationOf(s, s.playerId, 'liubei'), Math.max(0, rel0 - 12));
  assert.match(r.msg, /물리쳤습니다/);
});

test('공물 요구 조건: 대등하거나 강한 세력, 동맹에는 요구할 수 없다', () => {
  const s = newGame(11);
  const foe = E.diplomacyView(s).find((d) => d.cities >= 3);
  assert.ok(foe);
  assert.equal(E.tributeEligibility(s, foe.id).eligible, false);
  assert.equal(E.tributeChance(s, foe.id), 0);
  s.diplomacy.ally[E.pairKey(s.playerId, 'liubei')] = 12;
  assert.equal(E.tributeEligibility(s, 'liubei').eligible, false);
  assert.match(E.tributeEligibility(s, 'liubei').why, /동맹/);
});

/* ---------------- 외교 시트 · 사신 한 줄 · 저장 호환 ---------------- */

test('외교 한눈 요약: 관계·힘 비교·세 가지 성공률·사신 대사가 한 번에 나온다', () => {
  const { s, weak } = weakSetup(11, 4);
  s.diplomacy.rel[E.pairKey(s.playerId, weak.id)] = 70;
  const b = E.diplomacyBrief(s, weak.id);
  assert.ok(b);
  assert.equal(b.rel, 70);
  assert.equal(b.label, E.relationLabel(s, s.playerId, weak.id));
  assert.ok(b.envoy && b.envoy.ko, '사신 이름');
  assert.ok(b.power.myCities > 0 && b.power.theirCities > 0);
  assert.equal(b.surrender.ready, true);
  assert.ok(b.surrender.chance > 0);
  assert.equal(typeof b.tribute.ready, 'boolean');
  assert.equal(typeof b.coalition.ready, 'boolean');
  assert.ok(b.line.length > 10);
  assert.match(b.line, /권고|연합|공물|동맹|병력/);
});

test('사신 대사는 조건 미달 이유를 납득되게 전한다', () => {
  const s = newGame(11);
  const b = E.diplomacyBrief(s, 'liubiao');
  assert.equal(b.surrender.ready, false);
  assert.match(b.line, /2.5배|위협|중립|동맹/);
});

test('저장 호환: 연합 칸이 없는 옛 저장도 열리고, 연합은 저장·복원된다', () => {
  const s = newGame(11);
  const raw = JSON.parse(E.serialize(s));
  raw.version = 13;                 // 연합 이전 저장
  delete raw.diplomacy.coalition;
  const back = E.deserialize(JSON.stringify(raw));
  assert.ok(back.diplomacy.coalition && typeof back.diplomacy.coalition === 'object');
  assert.deepEqual(back.diplomacy.coalition, {});

  s.diplomacy.coalition = { liubiao: { members: ['jojo', 'yuan_shu'], months: 5 } };
  const again = E.deserialize(E.serialize(s));
  assert.deepEqual(again.diplomacy.coalition.liubiao.members, ['jojo', 'yuan_shu']);
  assert.equal(again.diplomacy.coalition.liubiao.months, 5);
  assert.equal(E.isCoalitionTogether(again, 'jojo', 'yuan_shu'), true);
});

test('외교 시트에 연합군·공물·사신 대사·동맹 파기 경고가 있다', () => {
  const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
  const ui = read('../js/ui.js');
  const css = read('../css/style.css');
  assert.match(ui, /data-act="coalition-open"/);
  assert.match(ui, /data-act="coalition-do"/);
  assert.match(ui, /data-kind="tribute"/);
  assert.match(ui, /연합군 600/);
  assert.match(ui, /공물 요구/);
  assert.match(ui, /사신 \$\{b\.envoy\.ko\}/);
  assert.match(ui, /명성 -15, 그 세력 우호도 -30, 다른 세력 우호도 -6/);
  assert.match(ui, /dp-cond/);
  assert.match(ui, /dp-envoy/);
  assert.match(css, /\.dp-envoy \{/);
  assert.match(css, /\.dp-row\.coal \{/);
});
