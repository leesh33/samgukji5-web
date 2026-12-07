/* 출진 — 내륙 성에서도 국경 성으로 안내
 *
 * QA(#222): 219년 조조 시나리오에서 허창·평원·북평 등에서 출진이 '적 성 없음'으로
 * 비활성이라 고장처럼 보였다. 성 하나의 인접 판정(adjacentEnemies)은 맞는 값이었고,
 * 26성 중 19성이 내륙이었던 것이 원인이었다. 이제는 내륙 성에서 출진을 누르면
 * **적과 맞닿은 국경 성**을 골라 준다. 그리고 퇴각·패배로 깎인 명성도 결과에 보인다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as E from '../js/engine.js';

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const ui = read('../js/ui.js');

test('219년 조조 — 내륙 성은 국경 성 목록으로 출진할 수 있다', () => {
  const s = E.createGame('s219', 'jojo', 12345);
  const fronts = E.marchFronts(s);
  const ids = fronts.map((f) => f.cityId);
  assert.ok(fronts.length > 0, '국경 성이 있어야 한다');
  assert.ok(ids.includes('xinye'), '신야는 적과 맞닿은 국경 성');
  assert.ok(ids.includes('changan'), '장안은 한중과 맞닿은 국경 성');
  assert.equal(ids.includes('xuchang'), false, '허창은 내륙 성');
  assert.equal(ids.includes('pingyuan'), false, '평원은 내륙 성');
  assert.equal(ids.includes('beiping'), false, '북평은 내륙 성');
  for (const f of fronts) {
    assert.equal(s.cities[f.cityId].owner, s.playerId, '내 성만');
    assert.ok(f.enemies.length > 0, '적 성이 하나 이상');
    assert.deepEqual(f.enemies, E.adjacentEnemies(s, f.cityId), '판정은 기존 함수와 같다');
  }
});

test('내륙 성에서는 인접 적 성이 0이지만, 세력 전체 국경은 남아 있다', () => {
  const s = E.createGame('s219', 'jojo', 12346);
  assert.deepEqual(E.adjacentEnemies(s, 'xuchang'), [], '허창 자체는 적 성과 안 맞닿음');
  assert.ok(E.marchFronts(s).length > 0, '다른 성에서 출진할 수 있다');
});

test('UI — 내륙 성 출진 버튼은 국경 성 목록을 열고, 국경이 없을 때만 비활성', () => {
  const block = ui.match(/if \(k === 'march'\) \{[\s\S]*?\n    \}/);
  assert.ok(block, 'march 메뉴 블록');
  assert.match(block[0], /data-act="march-fronts"/, '국경 성 목록 버튼');
  assert.match(block[0], /국경 \$\{ctx\.fronts\.length\}곳/, '국경 N곳 표기');
  assert.match(block[0], /ctx\.fronts && ctx\.fronts\.length/, '국경이 있을 때만 목록');
  assert.match(ui, /function openMarchFrontsSheet\(/, '국경 성 시트');
  assert.match(ui, /case 'march-fronts':/, 'action 배선');
  assert.match(ui, /data-act="march-from" data-city="\$\{f\.cityId\}"/, '국경 성에서 출진');
});

test('전투 결과 — 제목(패전)과 같은 뜻의 "패배"를 또 쓰지 않고 명성 변화를 보인다', () => {
  assert.doesNotMatch(ui, /\$\{win \? '승리' : '패배'\}/, '중복 문구 제거');
  assert.match(ui, /fameDelta/, '명성 변화 계산');
  assert.match(ui, /명성 \$\{Math\.round\(fameBefore\)\} → \$\{Math\.round\(fameAfter\)\}/, '명성 전후 표기');
});
