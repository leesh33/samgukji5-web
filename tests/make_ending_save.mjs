/* 엔딩 연표 · 명예의 전당 검증용 세이브 만들기 — 194년 조조로 41개 성까지 실제로 싸워 나간 판
 *
 * 왜 만드나 — 천하통일 연표는 42개 성을 다 차지해야 나오므로, 손으로 플레이해 검증하려면 오래 걸린다.
 * 이 스크립트는 **실제 엔진 경로**로 판을 진행시킨다.
 *   · 출진·함락  applyBattleResult (전장 결과를 반영하는 그 함수)
 *   · 천도       moveCapital
 *   · 역사 연의  historyCandidates → buildHistoryEvent → resolveHistoryEvent
 *   · 새 달      endTurnPhase1(다른 세력의 달) → endTurnPhase2(내 달)
 * 그래서 남는 기록(log·capitalLog·firedHistoryEvents·chronicle)은 정상 플레이와 같은 모양이다.
 *
 * 마지막 한 성은 남겨 두고, 그 옆 성을 출진 기지로 닦아 둔다 —
 * 라이브 검증(tests/verify_ending_hof.py)이 그 성에서 실제로 출진해 마지막 성을 함락시키고,
 * 그 순간 엔딩 연표와 명예의 전당 기록이 만들어지는지 본다.
 *
 * 사용: node tests/make_ending_save.mjs [출력 경로]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../js/engine.js';

const root = new URL('..', import.meta.url);
const outPath = process.argv[2]
  ? path.resolve(process.argv[2])
  : fileURLToPath(new URL('downloads/samguk-ending-hof/save-41.json', root));

const s = E.createGame('s194', 'jojo', 424242);
const mineCities = () => E.factionCities(s, s.playerId);
const enemyCities = () => Object.values(s.cities).filter((c) => c.owner && c.owner !== s.playerId);

function boost() {
  for (const c of mineCities()) {
    c.troops = Math.min(60000, Math.max(c.troops, 30000));
    c.gold = Math.max(c.gold, 3000);
    c.food = Math.max(c.food, 3000);
    c.order = Math.max(c.order, 80);
  }
}

/* 이웃한 적 성 하나를 실제 전투 결과로 가져온다 — 세 번에 한 번은 수비보다 적은 병력(대첩) */
function attackOnce() {
  for (const c of mineCities()) {
    for (const n of E.neighbors(c.id)) {
      const to = s.cities[n];
      if (!to || !to.owner || to.owner === s.playerId) continue;
      const def = Math.max(500, Math.round(to.troops));
      const great = s.turn % 3 === 0 && def > 8000;
      const atk = great ? Math.max(2000, Math.round(def * 0.7)) : 30000;
      c.troops = atk;
      to.troops = def;
      const atkLoss = Math.round(atk * 0.08);
      E.applyBattleResult(s, {
        fromCityId: c.id, toCityId: n, winner: 'attacker', playerSide: 'atk',
        atkLoss, defLoss: def,
        atkSurvivors: Math.max(500, atk - atkLoss), defSurvivors: 0,
        defeatedGenerals: [], rounds: 3 + (n.length % 3),
      });
      s.pendingPrisoners = [];
      return true;
    }
  }
  return false;
}

let months = 0;
let aiBattles = 0;

while (enemyCities().length > 1 && months < 400) {
  boost();
  if (!attackOnce()) break;
  // 수도 옮기기 — 성이 열 곳, 스물다섯 곳을 넘길 때 한 번씩
  const n = mineCities().length;
  if ((n >= 10 && !s.__cap10 && n < 14) || (n >= 25 && !s.__cap25 && n < 30)) {
    const best = mineCities().slice().sort((a, b) => (b.agri + b.comm) - (a.agri + a.comm))[0];
    if (best && best.id !== s.factions[s.playerId].capital && E.moveCapital(s, best.id).ok) {
      if (n >= 25) s.__cap25 = true; else s.__cap10 = true;
    }
  }
  // 역사 연의 — 조건을 채운 연의가 있으면 실제 선택 경로로 겪는다
  if (!s.pendingEvent && months % 3 === 0) {
    const cands = E.historyCandidates(s);
    if (cands.length) s.pendingEvent = E.buildHistoryEvent(s, cands[0].id);
  }
  if (s.pendingEvent) {
    E.resolveHistoryEvent(s, (s.pendingEvent.options && s.pendingEvent.options[0] && s.pendingEvent.options[0].id) || null);
  }
  aiBattles += E.endTurnPhase1(s).length;
  E.endTurnPhase2(s);
  if (s.pendingEvent) {
    E.resolveHistoryEvent(s, (s.pendingEvent.options && s.pendingEvent.options[0] && s.pendingEvent.options[0].id) || null);
  }
  s.pendingBattles = [];
  s.pendingPrisoners = [];
  s.pendingTournament = null;
  months++;
}

const left = enemyCities();
if (left.length !== 1) {
  console.error('마지막 한 성만 남기지 못했습니다:', left.map((c) => c.id));
  process.exit(1);
}
const last = left[0];
last.troops = 300;
last.order = 20;

// 붙어 있는 내 성 하나를 출진 기지로 닦는다 — 인구를 키워 주둔 상한 안에서 큰 병력을 두고, 명장을 모은다
const from = E.neighbors(last.id).map((id) => s.cities[id]).find((c) => c.owner === s.playerId);
if (!from) {
  console.error('마지막 성에 붙은 내 성이 없습니다.');
  process.exit(1);
}
from.pop = Math.max(from.pop, 300000);
from.size = 3;
from.def = 99;
from.train = 100;
from.order = 100;
from.troops = 30000;
for (const g of E.endingTopGenerals(s, 5)) {
  const row = s.generals[g.id];
  if (!row) continue;
  row.city = from.id;
  row.faction = s.playerId;
  row.assignedTroops = 0;
}

// 화면을 열었을 때 바로 놀 수 있는 상태로
s.pendingEvent = null;
s.pendingTournament = null;
s.pendingPrisoners = [];
s.pendingBattles = [];
s.pendingWander = null;
s.wandering = null;
s.actionPoints = s.maxActionPoints = E.calcActionPoints(s, s.playerId);
delete s.__cap10;
delete s.__cap25;

const c = E.endingChronicle(s);
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify({
  json: E.serialize(s),
  leftCityId: last.id,
  leftCityKo: E.cityName(last.id),
  fromCityId: from.id,
  fromCityKo: E.cityName(from.id),
}), 'utf8');

console.log(JSON.stringify({
  out: outPath,
  months: months + 1,
  cities: mineCities().length,
  leftCity: `${E.cityName(last.id)}(${last.id})`,
  staging: `${E.cityName(from.id)}(${from.id})`,
  aiBattles,
  timeline: c.timeline.length,
  stats: c.stats,
}, null, 1));
