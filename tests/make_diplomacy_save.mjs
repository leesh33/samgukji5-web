/* 외교 강화 라이브 검증용 세이브 — 항복 권고·공물·연합·동맹 파기를 한 화면에서 확인한다.
   실행: node tests/make_diplomacy_save.mjs [출력경로]
   · 여포(1성)는 병력 1,200으로 낮춰 항복 권고가 열리게 한다
   · 유비(1성)는 금 4,000 · 식량 9,000을 쥐여 공물 요구 몫을 만든다
   · 원술과 우호 95 — 유표를 공동의 적으로 연합군을 청할 수 있다
   · 도겸과 12개월 동맹 — 파기 경고를 확인한다
   · 세 행동(항복·공물·연합)이 모두 성공하는 rngState를 찾아 저장한다 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import * as E from '../js/engine.js';

const out = resolve(process.argv[2] || '/workspace/downloads/samguk-diplomacy/save.json');

function build() {
  const s = E.createGame('s194', 'jojo', 11);
  for (const c of E.factionCities(s, s.playerId)) { c.gold = Math.max(c.gold, 6000); c.food = Math.max(c.food, 8000); }
  s.actionPoints = 8;
  s.maxActionPoints = 8;
  s.turn = 8;
  // 항복 권고 — 여포 1성, 병력 1,200
  E.factionCities(s, 'lubu')[0].troops = 1200;
  s.diplomacy.rel[E.pairKey('jojo', 'lubu')] = 70;
  // 공물 요구 — 유비 1성, 금 4,000 · 식량 9,000
  const liubei = E.factionCities(s, 'liubei')[0];
  liubei.gold = 4000;
  liubei.food = 9000;
  // 연합군 — 원술과 우호 95, 공동의 적은 유표
  s.diplomacy.rel[E.pairKey('jojo', 'yuan_shu')] = 95;
  // 동맹 파기 경고 — 도겸과 12개월 동맹
  s.diplomacy.ally[E.pairKey('jojo', 'taoqian')] = 12;
  s.diplomacy.rel[E.pairKey('jojo', 'taoqian')] = 80;
  return s;
}

/* 세 행동이 차례대로 성공하는 난수 씨앗을 찾는다 */
let found = 0;
for (let seed = 1; seed < 40000; seed++) {
  const s = build();
  s.rngState = seed;
  const a = E.demandSurrender(s, 'lubu');
  if (!a.ok || !a.accepted) continue;
  const b = E.demandTribute(s, 'liubei');
  if (!b.ok || !b.accepted) continue;
  const c = E.formCoalition(s, 'yuan_shu', 'liubiao');
  if (!c.ok || !c.accepted) continue;
  found = seed;
  break;
}
if (!found) throw new Error('세 행동이 모두 성공하는 난수를 찾지 못했습니다.');

const save = build();
save.rngState = found;
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, E.serialize(save), 'utf8');
console.log(JSON.stringify({
  out, rngState: found,
  surrenderChance: Math.round(E.surrenderChance(save, 'lubu') * 100),
  tributeChance: Math.round(E.tributeChance(save, 'liubei') * 100),
  coalitionChance: Math.round(E.coalitionChance(save, 'yuan_shu', 'liubiao') * 100),
  actionPoints: save.actionPoints,
  gold: E.factionGold(save, save.playerId),
}, null, 1));
