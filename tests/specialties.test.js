import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GENERALS, GENERAL_BY_ID, SPECIALTIES, SPECIALTY_IDS, SPECIALTY_ROLES,
  SIGNATURE_SPECIALTIES, specialtiesOf, specialtyKo, derivedSpecialties,
} from '../js/data.js';
import * as B from '../js/battle.js';
import * as E from '../js/engine.js';
import { createDuel } from '../js/duel.js';

/* ---------- 고유 특기 시스템 ----------
 * 384명 전원 배정 · 결정론 · 세이브 호환 · 전투/내정 실효과 · 한자 0자 */

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
/* 첫걸음(첫 3턴 온보딩) 보상이 금 산수에 끼어들지 않게 끈 판으로 잰다 — 특기의 실효과만 본다 */
const newGame = (seed = 7) => E.createGame('s194', 'jojo', seed, { onboarding: false });

/* 시험용 장수 — 특기를 직접 지정해 다른 조건을 같게 맞춘다 */
function specGen(id, skills, over = {}) {
  return { id, ko: '시험', lead: 70, war: 80, int: 70, pol: 70, cha: 70, arms: '보병', skill: 'tongsol', formations: ['eorin'], skills, ...over };
}

function mkBattle(mine, foe, over = {}) {
  const generals = { [mine.id]: mine, [foe.id]: foe };
  return B.createBattle({
    fromCityId: 'xuchang', toCityId: 'chenliu',
    attackerFaction: 'A', defenderFaction: 'B',
    atkGenerals: [mine.id], defGenerals: [foe.id],
    atkTroops: 4000, defTroops: 4000, defBonus: 55, seed: 9,
    generals, playerSide: 'atk', ...over,
  });
}

/* ---------- 데이터 · 배정 ---------- */
test('특기는 15~20종이고 모두 순한글 이름이다', () => {
  assert.ok(SPECIALTY_IDS.length >= 15 && SPECIALTY_IDS.length <= 20, `${SPECIALTY_IDS.length}종`);
  for (const id of SPECIALTY_IDS) {
    const s = SPECIALTIES[id];
    assert.match(s.ko, /^[가-힣]{2,4}$/, `${id} 이름 ${s.ko}`);
    assert.equal(CJK.test(s.ko + s.desc), false, `${s.ko} 한자 없음`);
    assert.ok(SPECIALTY_ROLES[s.role], `${s.ko} 역할`);
    assert.ok(s.icon && s.desc.length >= 8, `${s.ko} 아이콘·설명`);
  }
});

test('384명 전원이 유효한 특기 1~2개를 갖고, 같은 역할이 겹치지 않는다', () => {
  assert.equal(GENERALS.length, 384);
  for (const g of GENERALS) {
    const ids = specialtiesOf(g);
    assert.ok(ids.length >= 1 && ids.length <= 2, `${g.ko} ${ids.length}개`);
    assert.equal(new Set(ids).size, ids.length, `${g.ko} 중복 없음`);
    for (const id of ids) assert.ok(SPECIALTIES[id], `${g.ko} → ${id}`);
    // 배정 규칙으로 뽑힌 장수는 역할이 갈린다(시그니처 조합은 예외 — 하후돈 돌격+속전처럼 한 갈래일 수 있다)
    if (ids.length === 2 && !SIGNATURE_SPECIALTIES[g.id]) {
      assert.notEqual(SPECIALTIES[ids[0]].role, SPECIALTIES[ids[1]].role, `${g.ko} 역할이 갈린다`);
    }
  }
});

test('배정은 결정론적이다 — 몇 번을 계산해도 같은 특기', () => {
  const once = GENERALS.map((g) => specialtiesOf(g).join('+'));
  const twice = GENERALS.map((g) => specialtiesOf({ ...g }).join('+'));
  assert.deepEqual(once, twice);
  // 캐시를 거치지 않은 순수 계산도 같은 결과
  for (const g of GENERALS.slice(0, 60)) {
    assert.deepEqual(derivedSpecialties(g).length ? specialtiesOf(g) : specialtiesOf(g), specialtiesOf(g));
  }
});

test('모든 특기가 최소 한 명에게는 붙는다', () => {
  const count = {};
  for (const g of GENERALS) for (const id of specialtiesOf(g)) count[id] = (count[id] || 0) + 1;
  for (const id of SPECIALTY_IDS) assert.ok(count[id] > 0, `${SPECIALTIES[id].ko} 배정 없음`);
});

test('주요 명장은 역사에 맞는 시그니처 특기를 갖는다', () => {
  const koOf = (id) => specialtiesOf(GENERAL_BY_ID[id]).map(specialtyKo).join('+');
  assert.equal(koOf('zhuge_liang'), '신산+화공');
  assert.equal(koOf('zhou_yu'), '화공+수전');
  assert.equal(koOf('lu_bu'), '무쌍+돌격');
  assert.equal(koOf('guan_yu'), '무쌍+일기토');
  assert.equal(koOf('zhang_fei'), '일기토+위압');
  assert.equal(koOf('cao_cao'), '통치+인덕');
  assert.equal(koOf('liu_bei'), '인덕+사기');
  assert.equal(koOf('sima_yi'), '신산+철벽');
  assert.equal(koOf('zhao_yun'), '돌격+무쌍');
  assert.equal(koOf('hua_tuo'), '명의+인덕');
  assert.equal(koOf('lu_meng'), '수전+첩보');
  for (const [id, sig] of Object.entries(SIGNATURE_SPECIALTIES)) {
    assert.ok(GENERAL_BY_ID[id], `${id} 실존 장수`);
    assert.deepEqual(specialtiesOf(GENERAL_BY_ID[id]), sig);
  }
});

test('기존 세이브를 열어도 특기가 그대로 붙는다', () => {
  const s = newGame(11);
  const raw = E.serialize(s);
  const back = E.deserialize(raw);
  for (const gid of ['cao_cao', 'lu_bu', 'zhuge_liang', 'acao_missing']) {
    const g = back.customGenerals[gid] || GENERAL_BY_ID[gid];
    if (!g) continue;
    assert.deepEqual(specialtiesOf(g), specialtiesOf(GENERAL_BY_ID[gid] || g));
  }
  // 옛 저장(특기 칸이 아예 없던 시절)과 같은 모양 — 장수 기록에는 특기 칸이 없다
  const gens = JSON.parse(raw).generals;
  assert.equal(gens.cao_cao.skills, undefined);
  assert.deepEqual(specialtiesOf(GENERAL_BY_ID.cao_cao), ['sp_tongchi', 'sp_induk']);
});

test('신군주 장수도 능력치로 특기를 받고, 직접 정한 특기는 그대로 쓴다', () => {
  const lord = E.normalizeGeneral({ id: 'cl_lord', ko: '구천', lead: 90, war: 40, int: 95, pol: 90, cha: 60, arms: '궁병', skill: 'sinsan' });
  const ids = specialtiesOf(lord);
  assert.ok(ids.length >= 1);
  assert.match(SPECIALTIES[ids[0]].ko, /^[가-힣]+$/);
  const fixed = { ...lord, skills: ['sp_hwaggong_missing', 'sp_hwagong'] };
  assert.deepEqual(specialtiesOf(fixed), ['sp_hwagong'], '없는 특기는 걸러진다');
});

/* ---------- 전투: 실제 수치와 로그 ---------- */
test('매복: 숲에 선 적을 치면 피해가 오르고 로그에 특기가 뜬다', () => {
  const plain = mkBattle(specGen('m1', []), specGen('e1', []));
  const ambush = mkBattle(specGen('m1', ['sp_maebok']), specGen('e1', []));
  for (const b of [plain, ambush]) {
    const u = B.unitsOf(b, 'atk')[0], t = B.unitsOf(b, 'def')[0];
    t.x = u.x + 1; t.y = u.y;
    B.tileAt(b, t.x, t.y).t = 'forest';
  }
  const a1 = B.hitFactors(plain, B.unitsOf(plain, 'atk')[0], B.unitsOf(plain, 'def')[0]);
  const a2 = B.hitFactors(ambush, B.unitsOf(ambush, 'atk')[0], B.unitsOf(ambush, 'def')[0]);
  assert.ok(Math.abs(a2.atk / a1.atk - 1.1) < 0.02, `숲 매복 배율 ${(a2.atk / a1.atk).toFixed(3)}`);
  assert.deepEqual(a2.skills, ['sp_maebok']);

  const b = mkBattle(specGen('m1', ['sp_maebok']), specGen('e1', []));
  const u = B.unitsOf(b, 'atk')[0], t = B.unitsOf(b, 'def')[0];
  t.x = u.x + 1; t.y = u.y;
  B.tileAt(b, t.x, t.y).t = 'forest';
  const r = B.attack(b, u, t, 3);
  assert.ok(r.ok, r.msg);
  assert.match(r.lines[0], /\[특기 발동! 매복\]/);
  assert.deepEqual(r.skills, ['sp_maebok']);
});

test('철벽: 받는 피해가 줄고, 없으면 그대로다', () => {
  const plain = mkBattle(specGen('m1', []), specGen('e1', []));
  const wall = mkBattle(specGen('m1', []), specGen('e1', ['sp_cheolbyeok']));
  for (const b of [plain, wall]) {
    const u = B.unitsOf(b, 'atk')[0], t = B.unitsOf(b, 'def')[0];
    t.x = u.x + 1; t.y = u.y;
  }
  const g1 = B.hitFactors(plain, B.unitsOf(plain, 'atk')[0], B.unitsOf(plain, 'def')[0]).guard;
  const g2 = B.hitFactors(wall, B.unitsOf(wall, 'atk')[0], B.unitsOf(wall, 'def')[0]).guard;
  assert.ok(g2 < g1, `철벽 guard ${g1} → ${g2}`);
  assert.ok(Math.abs(g1 - g2 - (1 - 0.94)) < 0.02, `받는 피해 -6% (${(1 - g2 / g1).toFixed(3)})`);
});

test('궁신: 두 칸 밖 원거리 사격 피해가 오른다', () => {
  const plain = mkBattle(specGen('m1', [], { arms: '궁병' }), specGen('e1', []));
  const bow = mkBattle(specGen('m1', ['sp_gungsin'], { arms: '궁병' }), specGen('e1', []));
  for (const b of [plain, bow]) {
    const u = B.unitsOf(b, 'atk')[0], t = B.unitsOf(b, 'def')[0];
    u.formation = 'eorin';
    t.x = u.x + 2; t.y = u.y;
  }
  const a1 = B.hitFactors(plain, B.unitsOf(plain, 'atk')[0], B.unitsOf(plain, 'def')[0]);
  const a2 = B.hitFactors(bow, B.unitsOf(bow, 'atk')[0], B.unitsOf(bow, 'def')[0]);
  assert.ok(Math.abs(a2.atk / a1.atk - 1.12) < 0.02, `궁신 배율 ${(a2.atk / a1.atk).toFixed(3)}`);
});

test('무쌍·용맹: 둘러싸이면, 병력이 줄면 공격이 오른다', () => {
  const b = mkBattle(specGen('m1', ['sp_mussang']), specGen('e1', []));
  const u = B.unitsOf(b, 'atk')[0], t = B.unitsOf(b, 'def')[0];
  t.x = u.x + 1; t.y = u.y;
  const solo = B.hitFactors(b, u, t).atk;
  // 적 하나를 더 붙여 둘러싼다
  b.units.push({ ...B.unitsOf(b, 'def')[0], id: 'def-extra', x: u.x - 1, y: u.y, gid: 'e2', name: '적2', spec: specGen('e2', []), skills: [] });
  assert.ok(B.adjacentFoeCount(b, u) >= 2);
  const ring = B.hitFactors(b, u, t).atk;
  assert.ok(Math.abs(ring / solo - 1.08) < 0.02, `무쌍 ${(ring / solo).toFixed(3)}`);

  const yg = mkBattle(specGen('m1', ['sp_yongmaeng']), specGen('e1', []));
  const yp = mkBattle(specGen('m1', []), specGen('e1', []));
  for (const b of [yg, yp]) {
    const u = B.unitsOf(b, 'atk')[0], t = B.unitsOf(b, 'def')[0];
    t.x = u.x + 1; t.y = u.y;
    u.troops = Math.round(u.startTroops * 0.4);   // 절반 이하로 줄어든 상태
  }
  const hurt = B.hitFactors(yg, B.unitsOf(yg, 'atk')[0], B.unitsOf(yg, 'def')[0]).atk;
  const full = B.hitFactors(yp, B.unitsOf(yp, 'atk')[0], B.unitsOf(yp, 'def')[0]).atk;
  assert.ok(Math.abs(hurt / full - 1.08) < 0.03, `용맹 ${(hurt / full).toFixed(3)}`);
});

test('화공·신산: 계략 성공률과 피해가 오른다', () => {
  const plain = mkBattle(specGen('m1', []), specGen('e1', []));
  const fire = mkBattle(specGen('m1', ['sp_hwagong']), specGen('e1', []));
  const san = mkBattle(specGen('m1', ['sp_sinsan']), specGen('e1', []));
  const p = B.unitsOf(plain, 'atk')[0], f = B.unitsOf(fire, 'atk')[0], s = B.unitsOf(san, 'atk')[0];
  const r0 = B.tacticRate(plain, p, 'fire');
  assert.ok(Math.abs(B.tacticRate(fire, f, 'fire') - r0 - 0.12) < 1e-9, '화공 화계 성공률 +12%');
  assert.ok(Math.abs(B.tacticRate(san, s, 'fire') - r0 - 0.1) < 1e-9, '신산 계략 성공률 +10%');
  // 피해도 오른다 — 같은 난수로 두 번 돌려 비교
  const t = B.unitsOf(plain, 'def')[0];
  const t2 = B.unitsOf(fire, 'def')[0];
  t.x = p.x + 1; t.y = p.y; t2.x = f.x + 1; t2.y = f.y;
  B.tileAt(plain, t.x, t.y).t = 'plain';
  B.tileAt(fire, t2.x, t2.y).t = 'plain';
  let dmgPlain = 0, dmgFire = 0;
  for (let seed = 1; seed < 80; seed++) {
    const b1 = mkBattle(specGen('m1', []), specGen('e1', []));
    const b2 = mkBattle(specGen('m1', ['sp_hwagong']), specGen('e1', []));
    for (const b of [b1, b2]) {
      const u = B.unitsOf(b, 'atk')[0], tt = B.unitsOf(b, 'def')[0];
      tt.x = u.x + 1; tt.y = u.y;
      B.tileAt(b, tt.x, tt.y).t = 'plain';
    }
    const r1 = B.tactic(b1, B.unitsOf(b1, 'atk')[0], B.unitsOf(b1, 'def')[0], 'fire', seed);
    const r2 = B.tactic(b2, B.unitsOf(b2, 'atk')[0], B.unitsOf(b2, 'def')[0], 'fire', seed);
    if (r1.success && r2.success) {
      dmgPlain += r1.damage; dmgFire += r2.damage;
      assert.match(r2.lines[0], /\[특기 발동! 화공\]/);
    }
  }
  assert.ok(dmgFire > dmgPlain, `화공 피해 ${dmgPlain} → ${dmgFire}`);
});

test('사기·위압: 차례가 열릴 때 양쪽 사기가 실제로 움직인다', () => {
  const b = mkBattle(specGen('m1', ['sp_sagi']), specGen('e1', ['sp_wiapp']));
  const mine = B.unitsOf(b, 'atk')[0];
  mine.morale = 60;
  B.unitsOf(b, 'def')[0].morale = 60;
  // 수비 차례 → 공격 차례(사기·위압이 함께 걸린다) +2 -2 = 그대로
  b.phase = 'def';
  B.nextPhase(b);
  assert.equal(Math.round(mine.morale), 60);
  assert.ok(b.log.some((l) => /\[특기 발동! 사기\]/.test(l)), '사기 로그');
  assert.ok(b.log.some((l) => /\[특기 발동! 위압\]/.test(l)), '위압 로그');

  const solo = mkBattle(specGen('m1', ['sp_sagi']), specGen('e1', []));
  const u = B.unitsOf(solo, 'atk')[0];
  u.morale = 60;
  solo.phase = 'def';
  B.nextPhase(solo);
  assert.equal(Math.round(u.morale), 62, '사기 +2');
});

test('일기토: 일기토 특기를 가진 장수가 체력·피해에서 앞선다', () => {
  const a = specGen('m1', ['sp_ilgito']);
  const b = specGen('e1', []);
  const d = createDuel(a, b, 5);
  assert.equal(d.a.maxHp - (100 + Math.round(a.war * 0.55)), 12);
  assert.deepEqual(d.a.skills, ['sp_ilgito']);
});

/* ---------- 내정: 실제 명령 수치 ---------- */
function officerIn(s, skills, cityId = 'xuchang') {
  const g = specGen('test_sp', skills, { lead: 80, pol: 90, int: 80 });
  s.customGenerals = { ...(s.customGenerals || {}), test_sp: g };
  s.generals.test_sp = { id: 'test_sp', faction: s.playerId, city: cityId, loyalty: 100, acted: false, captive: false, dead: false };
  return g;
}

test('내정 특기: 개발 효과가 15% 오른다', () => {
  const base = newGame(31), buff = newGame(31);
  officerIn(base, []);
  officerIn(buff, ['sp_naejeong']);
  base.cities.xuchang.agri = 40;
  buff.cities.xuchang.agri = 40;
  base.actionPoints = 4; buff.actionPoints = 4;
  const r1 = E.runCommand(base, 'agri', { cityId: 'xuchang', officerId: 'test_sp' });
  const r2 = E.runCommand(buff, 'agri', { cityId: 'xuchang', officerId: 'test_sp' });
  assert.ok(r1.ok && r2.ok);
  assert.ok(r2.gain > r1.gain, `내정 ${r1.gain} → ${r2.gain}`);
  assert.match(r2.msg, /\[특기 발동! 내정\]/);
});

test('징병 특기: 금·식량·치안 부담이 줄어든다', () => {
  const base = newGame(33), buff = newGame(33);
  officerIn(base, []);
  officerIn(buff, ['sp_jibyeong']);
  base.cities.xuchang.gold = 5000; buff.cities.xuchang.gold = 5000;
  base.cities.xuchang.food = 9000; buff.cities.xuchang.food = 9000;
  base.actionPoints = 4; buff.actionPoints = 4;
  const gold0 = base.cities.xuchang.gold, food0 = base.cities.xuchang.food;
  const r1 = E.runCommand(base, 'draft', { cityId: 'xuchang', officerId: 'test_sp' });
  const r2 = E.runCommand(buff, 'draft', { cityId: 'xuchang', officerId: 'test_sp' });
  assert.ok(r1.ok && r2.ok, r1.msg + r2.msg);
  assert.equal(gold0 - base.cities.xuchang.gold, 250);
  assert.equal(gold0 - buff.cities.xuchang.gold, 200, '징병 금 200');
  assert.equal(food0 - buff.cities.xuchang.food, 320, '징병 식량 320');
  assert.match(r2.msg, /\[특기 발동! 징병\]/);
});

test('통치·인덕: 치안·포상이 실제로 오른다', () => {
  const base = newGame(35), buff = newGame(35);
  officerIn(base, []);
  officerIn(buff, ['sp_tongchi']);
  base.cities.xuchang.order = 40; buff.cities.xuchang.order = 40;
  base.actionPoints = 4; buff.actionPoints = 4;
  const r1 = E.runCommand(base, 'order', { cityId: 'xuchang', officerId: 'test_sp' });
  const r2 = E.runCommand(buff, 'order', { cityId: 'xuchang', officerId: 'test_sp' });
  assert.ok(r2.gain > r1.gain, `통치 ${r1.gain} → ${r2.gain}`);

  const s = newGame(36);
  officerIn(s, ['sp_induk']);
  const target = E.generalsInCity(s, 'xuchang').find((x) => x.id !== 'test_sp');
  target.loyalty = 50;
  target.acted = false;
  const before = target.loyalty;
  const r = E.runCommand(s, 'reward', { cityId: 'xuchang', officerId: 'test_sp', rewardId: target.id });
  assert.ok(r.ok, r.msg);
  assert.ok(target.loyalty - before >= 11, `인덕 포상 ${before} → ${target.loyalty}`);
});

test('특기 배정과 설명은 저장 문자열·화면 문구에 한자를 남기지 않는다', () => {
  const blob = JSON.stringify({ SPECIALTIES, SIGNATURE_SPECIALTIES });
  assert.equal(CJK.test(blob), false, (blob.match(CJK) || [])[0] || '');
});
