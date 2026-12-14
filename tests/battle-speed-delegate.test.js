/* 전투 템포(1×·2×) · 위임 지휘(맹공·수비·계략) · ⏩ 자동 결판
 *
 * 3번 고도화의 약속을 지키는 테스트:
 *  · 배속은 1×·2× 두 값만 받고 localStorage 에 남아 다음 전투에도 이어진다(2배속은 대기 시간 절반)
 *  · 위임 성향 3종이 서로 다른 행동을 한다 — 맹공은 붙고, 수비는 엄폐를 지키고, 계략은 계략을 쓴다
 *  · 자동 결판은 남은 전투를 끝까지 돌려 승패·손실을 결과로 낸다
 *  · 새 문구·로그에 한자가 없다
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as B from '../js/battle.js';

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

function fakeStore(init = {}) {
  const map = new Map(Object.entries(init));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    _map: map,
  };
}

/* 빈 전장 — 부대와 지형을 손으로 놓아 성향 차이를 같은 조건에서 잰다 */
function arena() {
  const b = B.createBattle({
    fromCityId: 'luoyang', toCityId: 'changan',
    attackerFaction: 'jojo', defenderFaction: 'dongzhuo',
    atkGenerals: [], defGenerals: [], atkTroops: 0, defTroops: 0,
    seed: 11, playerSide: 'atk', month: 9,
  });
  b.units = [];
  b.log = [];
  b.initial = { atk: 0, def: 0 };
  b.round = 1; b.phase = 'atk'; b.over = null;
  for (const t of b.grid) t.t = 'plain';
  return b;
}

let uid = 0;
function place(b, { side = 'atk', x, y, troops = 3000, morale = 80, int = 70, war = 70, lead = 70, arms = '보병', formation = 'eorin', dir = 'E' } = {}) {
  const id = `${side}-${++uid}`;
  const u = {
    id, side, gid: id, name: id,
    spec: { id, ko: id, lead, war, int, pol: 50, cha: 60, arms, skill: null, formations: [formation] },
    skills: [], troops, startTroops: troops, morale, formation, x, y, dir,
    acted: false, moved: false, alive: true, confused: 0, defDown: 0,
  };
  b.units.push(u);
  return u;
}

test('배속: 1×·2× 두 값만 받고 localStorage 에 남는다', () => {
  const store = fakeStore();
  assert.equal(B.loadBattleSpeed(store), 1, '처음에는 1배속');
  assert.equal(B.saveBattleSpeed(store, 2), 2);
  assert.equal(store.getItem('samguk_battle_speed'), '2');
  assert.equal(B.loadBattleSpeed(store), 2, '다음 전투에도 2배속');
  assert.equal(B.saveBattleSpeed(store, 7), 1, '없는 배속은 1배속으로');
  assert.equal(B.loadBattleSpeed(store), 1);
  assert.equal(B.normalizeSpeed('2'), 2, '저장 문자열도 읽는다');
  assert.equal(B.normalizeSpeed(0), 1);
  assert.deepEqual(B.BATTLE_SPEED_OPTIONS, [1, 2]);
});

test('배속: 2배속이면 적 행동 간격·애니메이션·토스트 타이머가 절반', () => {
  assert.equal(B.scaledMs(200, 1), 200);
  assert.equal(B.scaledMs(170, 1), 170);
  assert.equal(B.scaledMs(190, 1), 190);
  assert.equal(B.scaledMs(600, 1), 600);
  assert.equal(B.scaledMs(200, 2), 100);
  assert.equal(B.scaledMs(170, 2), 85);
  assert.equal(B.scaledMs(190, 2), 95);
  assert.equal(B.scaledMs(600, 2), 300);
  assert.equal(B.scaledMs(1600, 2), 800, '토스트도 절반');
  assert.equal(B.scaledMs(-5, 2), 0);
});

test('배속·위임 설정은 저장이 막힌 브라우저에서도 전투를 막지 않는다', () => {
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(B.loadBattleSpeed(blocked), 1);
  assert.equal(B.saveBattleSpeed(blocked, 2), 2);
  assert.deepEqual(B.loadDelegate(blocked), { on: false, trait: 'charge' });
});

test('위임 성향 3종 — 맹공·수비·계략', () => {
  assert.deepEqual(B.DELEGATE_TRAIT_IDS, ['charge', 'guard', 'scheme']);
  assert.deepEqual(B.DELEGATE_TRAIT_IDS.map((id) => B.DELEGATE_TRAITS[id].ko), ['맹공', '수비', '계략']);
  for (const id of B.DELEGATE_TRAIT_IDS) {
    const t = B.DELEGATE_TRAITS[id];
    assert.equal(t.id, id);
    assert.ok(t.icon && t.desc.length > 10, `${t.ko} 아이콘·설명`);
  }
  assert.equal(B.normalizeTrait('nope'), 'charge', '모르는 성향은 맹공으로');
  assert.equal(B.normalizeTrait(undefined), 'charge');
  assert.equal(B.traitOf('guard').ko, '수비');
});

test('위임 켜기/끄기·성향 선택이 localStorage 에 남는다', () => {
  const store = fakeStore();
  assert.deepEqual(B.loadDelegate(store), { on: false, trait: 'charge' });
  B.saveDelegate(store, true, 'scheme');
  assert.deepEqual(B.loadDelegate(store), { on: true, trait: 'scheme' });
  B.saveDelegate(store, false, 'guard');
  assert.deepEqual(B.loadDelegate(store), { on: false, trait: 'guard' });
  store.setItem(B.DELEGATE_KEY, '{broken');
  assert.deepEqual(B.loadDelegate(store), { on: false, trait: 'charge' }, '깨진 저장은 기본값');
});

test('같은 전장에서 세 성향이 서로 다른 행동을 한다', () => {
  const build = () => {
    const b = arena();
    b.grid[3 * b.w + 2].t = 'forest';   // 세 성향 모두 숲 위에서 같은 조건으로 시작
    const u = place(b, { x: 2, y: 3, int: 90 });
    const e = place(b, { side: 'def', x: 4, y: 3, troops: 3000 });
    b.initial = { atk: 3000, def: 3000 };
    return { b, u, e };
  };

  // 맹공 — 사거리 밖이면 적에게 붙는다
  const charge = build();
  const rCharge = B.delegateAct(charge.b, charge.u, 'charge', () => 0.5);
  assert.equal(rCharge.ok, true);
  assert.notEqual(rCharge.action, 'tactic', '맹공은 계략을 쓰지 않는다');
  assert.ok(B.dist(charge.u, charge.e) < 2, `맹공은 붙는다 (거리 ${B.dist(charge.u, charge.e)})`);

  // 수비 — 엄폐(숲) 위에서 적이 다가오면 자리를 지켜 받아친다
  const guard = build();
  const rGuard = B.delegateAct(guard.b, guard.u, 'guard', () => 0.5);
  assert.equal(rGuard.action, 'hold', `수비는 엄폐를 지킨다 (${rGuard.action})`);
  assert.deepEqual({ x: guard.u.x, y: guard.u.y }, { x: 2, y: 3 });
  assert.ok(B.dist(guard.u, guard.e) === 2, '수비는 적에게 달려들지 않는다');

  // 계략 — 사거리(3) 안의 적에게 화계·혼란을 먼저 쓴다
  const scheme = build();
  const rScheme = B.delegateAct(scheme.b, scheme.u, 'scheme', () => 0);
  assert.equal(rScheme.action, 'tactic');
  assert.ok(['fire', 'confuse', 'flood', 'rock'].includes(rScheme.tactic));
  assert.ok(scheme.b.log.some((l) => /화계|혼란|수계|낙석/.test(l)), '계략 로그가 남는다');
});

test('맹공은 사거리에 든 적을 곧바로 치고, 수비는 성벽 위에서 자리를 지킨다', () => {
  const charge = arena();
  const cu = place(charge, { x: 4, y: 3 });
  const ce = place(charge, { side: 'def', x: 5, y: 3, troops: 4000 });
  charge.initial = { atk: 3000, def: 4000 };
  const rc = B.delegateAct(charge, cu, 'charge', () => 0.5);
  assert.equal(rc.action, 'attack');
  assert.equal(rc.targetId, ce.id);
  assert.ok(ce.troops < 4000, '적 병력이 줄었다');

  const guard = arena();
  guard.grid[3 * guard.w + 9].t = 'castle';
  const gu = place(guard, { x: 9, y: 3, int: 50 });
  const ge = place(guard, { side: 'def', x: 6, y: 3, troops: 4000 });
  guard.initial = { atk: 3000, def: 4000 };
  const rg = B.delegateAct(guard, gu, 'guard', () => 0.5);
  assert.equal(rg.action, 'hold');
  assert.deepEqual({ x: gu.x, y: gu.y }, { x: 9, y: 3 }, '성벽을 버리지 않는다');
  assert.equal(gu.acted, true, '차례는 마쳤다');
  assert.ok(B.dist(gu, ge) === 3);
});

test('계략 성향: 지력이 낮은 장수는 사거리에 적이 있으면 계략보다 힘으로 친다', () => {
  const b = arena();
  const u = place(b, { x: 4, y: 3, int: 40, war: 96 });
  const e = place(b, { side: 'def', x: 5, y: 3, troops: 5000 });
  b.initial = { atk: 3000, def: 5000 };
  const r = B.delegateAct(b, u, 'scheme', () => 0);
  assert.equal(r.action, 'attack', '무력 장수는 계략에 차례를 쓰지 않는다');
  assert.ok(e.troops < 5000);
});

test('계략 성향: 지력이 낮아도 지금 칠 수 없으면 계략을 쓴다', () => {
  const b = arena();
  const u = place(b, { x: 2, y: 3, int: 40 });
  place(b, { side: 'def', x: 4, y: 3, troops: 5000 });
  b.initial = { atk: 3000, def: 5000 };
  const r = B.delegateAct(b, u, 'scheme', () => 0);
  assert.equal(r.action, 'tactic');
});

test('계략 성향은 숲에 선 적에게 화계를 고른다', () => {
  const b = arena();
  b.grid[3 * b.w + 4].t = 'forest';
  const u = place(b, { x: 2, y: 3, int: 92 });
  place(b, { side: 'def', x: 4, y: 3, troops: 5000 });
  b.initial = { atk: 3000, def: 5000 };
  const pick = B.schemePick(b, u, () => 0);
  assert.ok(pick);
  assert.equal(pick.kind, 'fire', '숲에서는 화계');
});

test('위임 페이즈: 내 차례의 남은 부대를 모두 움직인다', () => {
  const b = arena();
  const a1 = place(b, { x: 2, y: 2 });
  const a2 = place(b, { x: 2, y: 5 });
  const a3 = place(b, { x: 2, y: 6 });
  place(b, { side: 'def', x: 8, y: 3, troops: 9000 });
  b.initial = { atk: 9000, def: 9000 };
  a3.acted = true;   // 이미 행동한 부대는 건너뛴다
  const out = B.runDelegatedPhase(b, 'charge', 5);
  assert.equal(out.length, 2);
  assert.equal(a1.acted, true);
  assert.equal(a2.acted, true);
  assert.equal(a3.acted, true);
});

test('자동 결판: 남은 전투를 끝까지 돌려 승패·손실을 낸다', () => {
  const b = arena();
  place(b, { x: 1, y: 2, troops: 5000 });
  place(b, { x: 1, y: 5, troops: 5000 });
  place(b, { side: 'def', x: 9, y: 2, troops: 4000 });
  place(b, { side: 'def', x: 9, y: 5, troops: 4000 });
  b.initial = { atk: 10000, def: 8000 };
  const res = B.autoFinish(b, 'charge', 3);
  assert.ok(b.over === 'atk' || b.over === 'def', '전투가 끝났다');
  assert.equal(b.autoFinished, true);
  assert.ok(res, '결과가 있다');
  assert.ok(res.winner === 'attacker' || res.winner === 'defender');
  assert.ok(res.rounds >= 1 && res.rounds <= 16, `라운드 ${res.rounds}`);
  assert.ok(res.atkLoss >= 0 && res.defLoss >= 0);
  assert.ok(b.log.some((l) => l.includes('[위임 결판]')), '결판 로그');
  assert.equal(CJK.test(b.log.join('\n')), false, '전장 로그에 한자 없음');
});

test('자동 결판: 이미 끝난 전투는 결과만 돌려준다', () => {
  const b = arena();
  place(b, { x: 2, y: 3 });
  b.over = 'def';
  b.initial = { atk: 3000, def: 0 };
  const res = B.autoFinish(b, 'guard', 1);
  assert.equal(res.winner, 'defender');
  assert.equal(b.autoFinished, undefined, '끝난 전투는 다시 돌리지 않는다');
});

test('수비 성향은 사기가 낮은 아군을 고무한다', () => {
  const b = arena();
  const u = place(b, { x: 9, y: 3, int: 80, morale: 80 });
  b.grid[3 * b.w + 9].t = 'castle';
  const hurt = place(b, { x: 9, y: 5, morale: 30 });
  place(b, { side: 'def', x: 6, y: 3, troops: 4000 });
  b.initial = { atk: 6000, def: 4000 };
  const r = B.delegateAct(b, u, 'guard', () => 0);
  assert.equal(r.action, 'tactic');
  assert.equal(r.tactic, 'rally');
  assert.equal(r.targetId, hurt.id);
  assert.ok(hurt.morale > 30, '사기가 올랐다');
});

test('전장 화면에 배속·위임·자동 결판 UI 가 붙어 있다', () => {
  const html = read('../index.html');
  const ui = read('../js/ui.js');
  const css = read('../css/style.css');
  assert.match(html, /<div class="bt-tactics" id="bt-tactics"><\/div>/, '전술 바 자리');
  for (const act of ['bt-speed', 'bt-delegate', 'bt-trait', 'bt-auto', 'bt-auto-go']) {
    assert.ok(ui.includes(`data-act="${act}"`), act + ' 버튼');
    assert.ok(ui.includes(`case '${act}'`), act + ' 처리');
  }
  assert.match(ui, /B\.scaledMs\(ms, battleSpeed\)/, '배속 시간 계산');
  assert.match(ui, /B\.loadBattleSpeed\(battleStore\(\)\)/, '배속 불러오기');
  assert.match(ui, /B\.loadDelegate\(battleStore\(\)\)/, '위임 설정 불러오기');
  assert.match(ui, /B\.delegateAct\(/, '위임 행동');
  assert.match(ui, /B\.autoFinish\(/, '자동 결판');
  assert.match(css, /\.bt-tactics \{[^}]*flex:\s*0 0 auto/, '전술 바 높이 고정');
  assert.match(css, /\.bt-sp\.on \{[^}]*background/, '배속 선택 표시');
  assert.match(css, /\.bt-trait\.on \{/, '성향 선택 표시');
});

test('배속·성향·위임 문구에도 한자가 없다', () => {
  const blob = JSON.stringify({ traits: B.DELEGATE_TRAITS, speed: B.BATTLE_SPEED_KO, key: B.DELEGATE_KEY });
  assert.equal(CJK.test(blob), false, (blob.match(CJK) || [])[0] || '');
  for (const id of B.DELEGATE_TRAIT_IDS) assert.equal(CJK.test(B.DELEGATE_TRAITS[id].desc), false);
});
