/* 수도 천도·방랑군 재기 검증용 세이브를 만든다.
   · save-capital.json — 194년 조조, 성 3곳·금·식량 넉넉 (수도 천도용)
   · save-wander-choice.json — 마지막 성을 실제 공성으로 잃은 직후(방랑군 재기 선택 창)
   · save-wander.json — 이미 방랑군, 이웃에 빈 성과 수비 병력이 적은 성이 있는 상태
   사용: node tests/make_capital_save.mjs <출력폴더> */
import fs from 'node:fs';
import path from 'node:path';
import * as E from '../js/engine.js';
import * as B from '../js/battle.js';

const out = process.argv[2] || 'downloads/samguk-wander-capital';
fs.mkdirSync(out, { recursive: true });

/* ---------- 1) 수도 천도용 ---------- */
const c1 = E.createGame('s194', 'jojo', 1941);
c1.year = 194;
c1.month = 5;
for (const c of E.factionCities(c1, 'jojo')) {
  c.gold = Math.max(c.gold, 2600);
  c.food = Math.max(c.food, 3200);
  c.order = Math.min(c.order, 70);
  c.train = Math.min(c.train, 50);
}
c1.actionPoints = c1.maxActionPoints = E.calcActionPoints(c1, 'jojo');
c1.pendingEvent = null;
fs.writeFileSync(path.join(out, 'save-capital.json'), E.serialize(c1));
console.log('수도', E.capitalIdOf(c1), '도시', E.factionCities(c1, 'jojo').map((c) => c.id).join(','),
  '금', E.factionGold(c1, 'jojo'), '식량', E.factionFood(c1, 'jojo'), '행동력', c1.actionPoints);

/* ---------- 마지막 성을 실제로 잃는 판 ---------- */
function loseLastCity(seed) {
  const s = E.createGame('s194', 'jojo', seed);
  const mine = E.factionCities(s, 'jojo');
  const home = mine[0];
  // 한 성만 남긴다 — 나머지는 이웃 세력에 넘긴다
  for (const c of mine.slice(1)) c.owner = 'yuanshao';
  for (const g of Object.values(s.generals)) {
    if (g.city && s.cities[g.city].owner !== g.faction) g.city = home.id;
  }
  home.troops = Math.min(home.troops, 4200);
  home.gold = 1500;
  home.food = 2400;
  s.factions.jojo.capital = home.id;
  const foe = E.adjacentEnemies(s, home.id).find((id) => s.cities[id].owner !== 'jojo');
  const setup = E.battleSetup(s, foe, home.id);
  setup.troopsByGeneral = null;
  setup.march = null;
  const res = B.autoBattle({
    ...setup, atkTroops: 48000, defTroops: Math.min(home.troops, 8000),
    seed: seed + 3, generals: E.generalMap(s), playerSide: 'def',
  });
  res.playerSide = 'def';
  E.applyBattleResult(s, res);
  return { s, home, foe, res };
}

/* 한 성을 '빈 성'으로 만든다 — 주둔 장수를 같은 세력의 다른 성으로 옮기고 병력을 얇게 */
function thinOutCity(s, cid) {
  const c = s.cities[cid];
  const fid = c.owner;
  if (!fid) return false;
  const others = E.factionCities(s, fid).filter((x) => x.id !== cid);
  if (!others.length) return false;
  for (const g of Object.values(s.generals)) {
    if (g.city === cid && g.faction === fid) g.city = others[0].id;
  }
  c.troops = 520;
  c.order = Math.min(c.order, 55);
  return true;
}

/* 이웃 중에서 빈 성으로 만들 수 있는 곳을 하나 고른다 */
function pickEmptyNeighbor(s, cityId) {
  for (const cid of E.neighbors(cityId)) {
    const o = s.cities[cid].owner;
    if (!o || o === s.playerId) continue;
    if (thinOutCity(s, cid)) return cid;
  }
  return null;
}

const { s: w1, home, foe, res } = loseLastCity(551);
console.log('마지막 성', home.id, '공격', foe, '결과', res.winner, '남은 성', E.factionCities(w1, 'jojo').length);
const emptyForChoice = pickEmptyNeighbor(w1, home.id);
console.log('재기 선택', JSON.stringify(w1.pendingWander), 'gameOver', w1.gameOver, '빈 성', emptyForChoice);
w1.pendingWander.shown = false;
fs.writeFileSync(path.join(out, 'save-wander-choice.json'), E.serialize(w1));

/* ---------- 3) 이미 방랑군인 상태 ---------- */
const { s: w2 } = loseLastCity(551);
E.startWandering(w2);
const w = w2.wandering;
// 머문 곳 이웃에 빈 성(수비 장수 없음)과 수비가 얇은 성을 만든다
const around = E.neighbors(w.at);
const emptyCity = around.find((cid) => cid !== home.id && w2.cities[cid].owner && w2.cities[cid].owner !== 'jojo');
for (const g of Object.values(w2.generals)) {
  if (g.city === emptyCity && g.faction) {
    const cs = E.factionCities(w2, g.faction);
    if (cs.length) g.city = cs[0].id;
  }
}
w2.cities[emptyCity].troops = 380;
w2.recruitedTurn = 0;
w2.troops = 2400;
w2.food = 3000;
w2.actionPoints = w2.maxActionPoints = E.calcActionPoints(w2, 'jojo');
fs.writeFileSync(path.join(out, 'save-wander.json'), E.serialize(w2));
console.log('방랑군', w.at, '빈 성', emptyCity, '이웃', around.join(','),
  '병력', w.troops, '행동력', w.actionPoints,
  '대상', E.wanderTargets(w2).map((t) => `${t.ko}:${t.empty ? '빈성' : Math.round(t.odds * 100) + '%'}`).join(' '));
