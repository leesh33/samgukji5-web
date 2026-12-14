/* 역사 연의 검증용 세이브 2개를 만든다.
   · 삼고초려 — 207년 유비, 제갈량 미등용 (달이 바뀌며 자연 발동)
   · 관도 대치 — 200년 조조, 원소 생존 (금·병력·로그 확인용)
   사용: node tests/make_history_save.mjs <출력폴더> */
import fs from 'node:fs';
import path from 'node:path';
import * as E from '../js/engine.js';

const out = process.argv[2] || 'downloads/samguk-history';
fs.mkdirSync(out, { recursive: true });

/* 달을 넘기다 연의가 뜨면 그 달에서 멈춘다 — 실제 월 진행 경로 그대로 */
function advanceUntilHistory(s, max = 8) {
  let ev = null;
  for (let i = 0; i < max && !ev; i++) {
    E.endTurnPhase2(s);
    if (s.pendingEvent && s.pendingEvent.history) ev = s.pendingEvent;
    else if (s.pendingEvent) E.resolveEvent(s, ((s.pendingEvent.options || [{}])[0] || {}).id);
  }
  return ev || E.rollHistoryEvent(s, () => 0);
}

const s1 = E.createGame('s207', 'liubei', 2024);
s1.year = 206;
s1.month = 12;
const e1 = advanceUntilHistory(s1);
fs.writeFileSync(path.join(out, 'save-samgo.json'), E.serialize(s1));
console.log('삼고초려', e1 && e1.id, `${s1.year}년 ${s1.month}월`, '금', E.factionGold(s1, 'liubei'));

const s2 = E.createGame('s200', 'jojo', 200);
s2.year = 200;
s2.month = 2;
const e2 = advanceUntilHistory(s2);
fs.writeFileSync(path.join(out, 'save-gwando.json'), E.serialize(s2));
console.log('관도', e2 && e2.id, `${s2.year}년 ${s2.month}월`, '금', E.factionGold(s2, 'jojo'),
  '원소병력', E.factionCities(s2, 'yuanshao').reduce((a, c) => a + c.troops, 0));
