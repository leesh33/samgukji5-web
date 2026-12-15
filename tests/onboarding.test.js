/* 🎯 12번 — 신규 유저 첫 3턴 온보딩 미션('첫걸음')
 *
 * 새 판을 연 사람이 첫 세 달 안에 익힐 세 가지(살림 돌보기 · 사람 얻기 · 첫 출진)를
 * 실제 명령과 붙여 채우고, 채운 자리에서 작은 보상을 바로 준다.
 * 이 테스트는 그 배선이 흩어지지 않게 지킨다.
 *   · 새 게임에서만 켜진다 — 옛 저장(미션 칸이 없던 판)에는 뜨지 않고 방해하지 않는다
 *   · 개발·상업 · 탐색·등용 · 출진이 그 자리에서 미션을 채우고 보상을 곳간에 넣는다
 *   · 세 가지를 다 채우거나 3턴이 지나거나 닫으면 배너가 사라진다
 *   · 보상은 곳간 상한을 넘지 않고, 같은 미션을 두 번 주지 않는다
 *   · 한자 0자 — 미션 문구에도 한자가 없다
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as E from '../js/engine.js';

const newGame = (seed = 11) => E.createGame('s194', 'jojo', seed);
const offGame = (seed = 11) => E.createGame('s194', 'jojo', seed, { onboarding: false });
const firstCity = (s) => E.factionCities(s, s.playerId)[0];
const anOfficer = (s, cityId) => E.generalsInCity(s, cityId).find((g) => !g.acted);
const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

/* rngState를 바꿔 가며 원하는 판정이 나오는 난수를 찾는다(테스트 결정성) */
function forceRoll(s, pred) {
  for (let k = 1; k < 8000; k++) {
    s.rngState = k;
    if (pred(E.rngOf(s)())) return s;
  }
  throw new Error('조건에 맞는 난수를 찾지 못했습니다.');
}

/* ---------- 미션 정의 ---------- */

test('첫걸음 미션은 세 단계 — 살림 → 사람 → 출진 순서다', () => {
  assert.equal(E.ONBOARDING_TURNS, 3);
  assert.equal(E.ONBOARDING_MISSIONS.length, 3);
  assert.deepEqual(E.ONBOARDING_MISSIONS.map((m) => m.id), ['dev', 'people', 'march']);
  assert.deepEqual(E.ONBOARDING_MISSIONS.map((m) => m.turn), [1, 2, 3]);
  assert.deepEqual(E.ONBOARDING_MISSIONS.map((m) => m.ko), ['살림과 군비', '사람 얻기', '첫 출진']);
  for (const m of E.ONBOARDING_MISSIONS) {
    assert.ok(m.hint && m.desc, `${m.id} 안내 문구`);
    assert.ok(Array.isArray(m.kinds) && m.kinds.length, `${m.id} 연동할 명령`);
    const sum = (m.reward.gold || 0) + (m.reward.food || 0) + (m.reward.fame || 0);
    assert.ok(sum > 0, `${m.id} 보상이 있다`);
    // 작은 성장 보상 — 시작 금(3,200~4,800)보다 크지 않다
    assert.ok((m.reward.gold || 0) <= 800, `${m.id} 금 보상은 작게`);
    assert.ok((m.reward.fame || 0) <= 5, `${m.id} 명성 보상은 작게`);
  }
  assert.deepEqual(E.ONBOARDING_MISSIONS[0].kinds, ['agri', 'comm', 'draft']);
  assert.ok(E.ONBOARDING_MISSIONS[1].kinds.includes('search'));
  assert.ok(E.ONBOARDING_MISSIONS[1].kinds.includes('hire'));
  assert.deepEqual(E.ONBOARDING_MISSIONS[2].kinds, ['march']);
});

test('미션 문구에 한자가 한 자도 없다', () => {
  for (const m of E.ONBOARDING_MISSIONS) {
    for (const text of [m.ko, m.hint, m.desc, E.onboardingRewardText(m.reward)]) {
      assert.equal(CJK.test(text), false, text);
    }
  }
});

/* ---------- 새 게임 · 옛 저장 ---------- */

test('새 게임이면 첫걸음 안내가 열려 있다 — 0/3, 다음은 살림과 군비', () => {
  const s = newGame();
  const v = E.onboardingView(s);
  assert.equal(v.show, true);
  assert.equal(v.done, 0);
  assert.equal(v.total, 3);
  assert.equal(v.folded, false);
  assert.equal(v.skipped, false);
  assert.equal(v.expired, false);
  assert.equal(v.next.id, 'dev');
  assert.equal(v.turnsLeft, 3, '첫 달에는 세 달이 남아 있다');
  assert.deepEqual(v.reward, { gold: 0, food: 0, fame: 0 });
  assert.deepEqual(v.missions.map((m) => m.done), [false, false, false]);
  assert.equal(v.missions[0].rewardText, '금 400 · 식량 400');
});

test('옛 저장(첫걸음 칸이 없던 판)에는 안내가 뜨지 않고, 명령도 방해받지 않는다', () => {
  const s = newGame();
  delete s.onboarding;
  const v = E.onboardingView(s);
  assert.equal(v.show, false);
  assert.equal(v.active, false);
  assert.equal(v.finished, true);
  const city = firstCity(s);
  const gold0 = city.gold;
  const food0 = city.food;
  const r = E.runCommand(s, 'agri', { cityId: city.id, officerId: anOfficer(s, city.id).id });
  assert.ok(r.ok, r.msg);
  assert.deepEqual(r.onboard, [], '옛 판에는 미션 보상이 끼어들지 않는다');
  assert.equal(city.gold, gold0);
  assert.equal(city.food, food0);
});

test('옛 저장을 불러와도(deserialize) 첫걸음은 뜨지 않는다', () => {
  const s = newGame();
  s.turn = 6;
  delete s.onboarding;
  const back = E.deserialize(E.serialize(s));
  assert.equal(E.onboardingView(back).show, false);
  assert.equal(back.onboarding.active, false);
  assert.equal(back.onboarding.finished, true);
});

test('onboarding: false 로 연 판(명령 산수를 그대로 재는 도구용)은 안내가 없다', () => {
  const s = offGame();
  assert.equal(E.onboardingView(s).show, false);
  const city = firstCity(s);
  const r = E.runCommand(s, 'comm', { cityId: city.id, officerId: anOfficer(s, city.id).id });
  assert.deepEqual(r.onboard, []);
});

/* ---------- 1단계 · 살림 돌보기 ---------- */

test('개발 한 번이면 살림과 군비가 채워지고 금·식량이 그 자리에서 곳간에 들어간다', () => {
  const s = newGame();
  const city = firstCity(s);
  const cityId = E.onboardingCityId(s);
  const store = s.cities[cityId];
  const gold0 = store.gold;
  const food0 = store.food;
  const r = E.runCommand(s, 'agri', { cityId: city.id, officerId: anOfficer(s, city.id).id });
  assert.ok(r.ok, r.msg);
  assert.equal(r.onboard.length, 1);
  assert.equal(r.onboard[0].id, 'dev');
  assert.deepEqual(r.onboard[0].got, { gold: 400, food: 400, fame: 0, cityId });
  assert.equal(store.gold, gold0 + 400);
  assert.equal(store.food, food0 + 400);
  const v = E.onboardingView(s);
  assert.equal(v.done, 1);
  assert.equal(v.next.id, 'people');
  assert.deepEqual(v.reward, { gold: 400, food: 400, fame: 0 });
  assert.equal(s.onboarding.log.length, 1);
  assert.equal(s.onboarding.log[0].turn, 1);
  // 군보에도 한 줄 남는다
  assert.match(s.log[s.log.length - 1].text, /첫걸음/);
});

test('상업도 같은 단계이고, 같은 미션을 두 번 주지 않는다', () => {
  const s = newGame();
  const city = firstCity(s);
  const cityId = E.onboardingCityId(s);
  const r1 = E.runCommand(s, 'comm', { cityId: city.id, officerId: anOfficer(s, city.id).id });
  assert.equal(r1.onboard[0].id, 'dev');
  const gold1 = s.cities[cityId].gold;
  const r2 = E.runCommand(s, 'comm', { cityId: city.id, officerId: anOfficer(s, city.id).id });
  assert.ok(r2.ok, r2.msg);
  assert.deepEqual(r2.onboard, [], '이미 채운 단계는 다시 지급하지 않는다');
  assert.equal(s.cities[cityId].gold, gold1, '보상이 두 번 들어가지 않는다');
  assert.deepEqual(E.onboardingView(s).reward, { gold: 400, food: 400, fame: 0 });
});

test('징병도 살림과 군비로 인정한다 — 새 게임 안내가 권하는 첫 행동', () => {
  const s = newGame();
  const city = firstCity(s);
  const troops0 = city.troops;
  const r = E.runCommand(s, 'draft', { cityId: city.id, officerId: anOfficer(s, city.id).id });
  assert.ok(r.ok, r.msg);
  assert.ok(city.troops > troops0, '병력이 늘었다');
  assert.equal(r.onboard.length, 1);
  assert.equal(r.onboard[0].id, 'dev');
  assert.equal(E.onboardingView(s).done, 1);
});

test('보상은 곳간 상한을 넘지 않는다 — 가득 찬 성에는 금이 더 쌓이지 않는다', () => {
  const s = newGame();
  const cityId = E.onboardingCityId(s);
  const city = s.cities[cityId];
  const cap = E.cityStoreCap(s, cityId);
  city.gold = cap.gold;
  city.food = cap.food;
  const r = E.runCommand(s, 'agri', { cityId: E.factionCities(s, s.playerId)[0].id, officerId: anOfficer(s, E.factionCities(s, s.playerId)[0].id).id });
  assert.ok(r.ok, r.msg);
  assert.equal(r.onboard[0].got.gold, 0, '곳간이 가득 차면 금은 들어가지 않는다');
  assert.equal(r.onboard[0].got.food, 0);
  assert.equal(city.gold, cap.gold);
  assert.equal(city.food, cap.food);
  assert.equal(E.onboardingRewardText(r.onboard[0].got), '보상 없음');
});

/* ---------- 2단계 · 사람 얻기 ---------- */

test('탐색 한 번이면 사람 얻기가 채워지고 금과 명성이 들어온다', () => {
  const s = newGame();
  const city = firstCity(s);
  const cityId = E.onboardingCityId(s);
  const fame0 = s.factions[s.playerId].fame;
  const r = E.runCommand(s, 'search', { cityId: city.id, officerId: anOfficer(s, city.id).id });
  assert.ok(r.ok, r.msg);
  assert.equal(r.onboard.length, 1);
  assert.equal(r.onboard[0].id, 'people');
  assert.equal(r.onboard[0].got.fame, 2);
  assert.ok(s.cities[cityId].gold >= 300, '금 보상도 함께');
  assert.equal(s.factions[s.playerId].fame, fame0 + 2);
});

test('집중 탐색도 사람 얻기로 이어진다', () => {
  const s = newGame(7);
  const city = firstCity(s);
  const officer = E.bestOfficer(s, city.id, 'int');
  const target = E.focusSearchCandidates(s, city.id)[0];
  const chance = E.focusSearchChance(s, city.id, target.id, officer.id);
  forceRoll(s, (v) => v < chance);
  const r = E.focusSearch(s, city.id, officer.id, target.id);
  assert.ok(r.ok, r.msg);
  assert.equal(r.onboard.length, 1);
  assert.equal(r.onboard[0].id, 'people');
});

/* ---------- 3단계 · 첫 출진 ---------- */

test('내가 출진한 전투(이기든 지든)면 첫 출진이 채워진다 — 금 600 · 명성 +3', () => {
  const s = newGame();
  const my = firstCity(s);
  const enemy = Object.values(s.cities).find((c) => c.owner && c.owner !== s.playerId);
  const cityId = E.onboardingCityId(s);
  const gold0 = s.cities[cityId].gold;
  const fame0 = s.factions[s.playerId].fame;
  const out = E.applyBattleResult(s, {
    fromCityId: my.id, toCityId: enemy.id, winner: 'defender',
    atkLoss: 100, defLoss: 40, defeatedGenerals: [], playerSide: 'atk',
  });
  assert.equal(out.onboard.length, 1);
  assert.equal(out.onboard[0].id, 'march');
  assert.equal(out.onboard[0].got.gold, 600);
  assert.ok(s.cities[cityId].gold >= gold0, '금 보상이 들어왔다');
  // 패전은 명성 -2, 첫걸음 보상은 +3 — 합쳐 +1
  assert.equal(out.onboard[0].got.fame, 3);
  assert.equal(s.factions[s.playerId].fame, fame0 + 1);
});

test('수비 전투는 첫 출진으로 치지 않는다', () => {
  const s = newGame();
  const my = firstCity(s);
  const enemy = Object.values(s.cities).find((c) => c.owner && c.owner !== s.playerId);
  const out = E.applyBattleResult(s, {
    fromCityId: enemy.id, toCityId: my.id, winner: 'defender',
    atkLoss: 200, defLoss: 60, defeatedGenerals: [], playerSide: 'def',
  });
  assert.deepEqual(out.onboard, []);
  assert.equal(E.onboardingView(s).done, 0);
});

/* ---------- 세 단계를 마치면 ---------- */

test('세 단계를 다 채우면 안내가 닫히고, 보상 합계가 남는다', () => {
  const s = newGame();
  const city = firstCity(s);
  E.runCommand(s, 'agri', { cityId: city.id, officerId: anOfficer(s, city.id).id });
  E.runCommand(s, 'search', { cityId: city.id, officerId: anOfficer(s, city.id).id });
  const my = city.id;
  const enemy = Object.values(s.cities).find((c) => c.owner && c.owner !== s.playerId);
  const out = E.applyBattleResult(s, {
    fromCityId: my, toCityId: enemy.id, winner: 'defender',
    atkLoss: 50, defLoss: 20, defeatedGenerals: [], playerSide: 'atk',
  });
  assert.equal(out.onboard[0].id, 'march');
  const v = E.onboardingView(s);
  assert.equal(v.done, 3);
  assert.equal(v.finished, true);
  assert.equal(v.expired, false);
  assert.equal(v.show, false, '다 채우면 배너가 사라진다');
  assert.equal(v.next, null);
  assert.deepEqual(v.reward, { gold: 1300, food: 400, fame: 5 });
  assert.match(s.log.map((l) => l.text).join('\n'), /세 가지를 모두 마쳤습니다/);
});

test('3턴이 지나면 남은 단계가 있어도 안내를 닫는다 — 보상은 더 들어가지 않는다', () => {
  const s = newGame();
  const city = firstCity(s);
  E.runCommand(s, 'agri', { cityId: city.id, officerId: anOfficer(s, city.id).id });
  E.endTurnPhase2(s);
  E.endTurnPhase2(s);
  assert.equal(E.onboardingView(s).show, true, '3턴까지는 그대로 뜬다');
  assert.equal(E.onboardingView(s).turnsLeft, 1);
  E.endTurnPhase2(s);
  const v = E.onboardingView(s);
  assert.equal(s.turn, 4);
  assert.equal(v.show, false);
  assert.equal(v.finished, true);
  assert.equal(v.expired, true);
  assert.equal(v.done, 1);
  assert.equal(v.turnsLeft, 0);
  assert.match(s.log.map((l) => l.text).join('\n'), /첫 3턴이 지나/);
  // 기한이 지난 뒤의 명령은 미션을 채우지 않는다
  const before = { ...E.onboardingView(s).reward };
  const r = E.runCommand(s, 'search', { cityId: city.id, officerId: anOfficer(s, city.id).id });
  assert.deepEqual(r.onboard, []);
  assert.deepEqual(E.onboardingView(s).reward, before);
});

test('목표를 다 채우고 3턴이 지나도 기한 지남으로 덮어쓰지 않는다', () => {
  const s = newGame();
  s.onboarding.done = ['dev', 'people', 'march'];
  s.onboarding.finished = true;
  E.endTurnPhase2(s);
  E.endTurnPhase2(s);
  E.endTurnPhase2(s);
  const v = E.onboardingView(s);
  assert.equal(v.expired, false);
  assert.equal(v.done, 3);
});

/* ---------- 접기 · 닫기 · 다시 열기 ---------- */

test('접으면 머리줄만 남고, 접은 상태는 저장에도 따라간다', () => {
  const s = newGame();
  assert.equal(E.onboardingFold(s, true), true);
  assert.equal(E.onboardingView(s).folded, true);
  assert.equal(E.onboardingView(s).show, true, '접어도 안내는 살아 있다');
  const back = E.deserialize(E.serialize(s));
  assert.equal(E.onboardingView(back).folded, true, '이어하기에도 접힌 채로');
  assert.equal(E.onboardingFold(back, false), false);
  assert.equal(E.onboardingView(back).folded, false);
});

test('닫으면 배너만 숨고, 군의 메뉴에서 다시 열면 하던 자리에서 이어진다', () => {
  const s = newGame();
  const city = firstCity(s);
  E.runCommand(s, 'agri', { cityId: city.id, officerId: anOfficer(s, city.id).id });
  assert.equal(E.onboardingSkip(s), true);
  assert.equal(E.onboardingView(s).show, false);
  assert.equal(E.onboardingView(s).skipped, true);
  assert.equal(E.onboardingView(s).finished, false);
  assert.equal(E.onboardingView(s).done, 1, '진행은 그대로 남는다');
  assert.equal(E.onboardingReopen(s), true);
  const v = E.onboardingView(s);
  assert.equal(v.show, true);
  assert.equal(v.skipped, false);
  assert.equal(v.done, 1);
  // 닫힌 사이에 채운 단계도 그대로 인정된다
  E.runCommand(s, 'search', { cityId: city.id, officerId: anOfficer(s, city.id).id });
  assert.equal(E.onboardingView(s).done, 2);
});

test('다 끝난 안내는 다시 열 수 없다', () => {
  const s = newGame();
  s.onboarding.done = ['dev', 'people', 'march'];
  E.ensureOnboarding(s);
  assert.equal(E.onboardingReopen(s), false);
  assert.equal(E.onboardingSkip(s), false);
  assert.equal(E.onboardingView(s).show, false);
});

/* ---------- 저장 · 복원 ---------- */

test('저장·복원을 거쳐도 진행·보상·기록이 그대로다', () => {
  const s = newGame();
  const city = firstCity(s);
  E.runCommand(s, 'agri', { cityId: city.id, officerId: anOfficer(s, city.id).id });
  E.onboardingFold(s, true);
  const back = E.deserialize(E.serialize(s));
  const v = E.onboardingView(back);
  assert.equal(v.show, true);
  assert.equal(v.done, 1);
  assert.equal(v.folded, true);
  assert.deepEqual(v.reward, { gold: 400, food: 400, fame: 0 });
  assert.equal(back.onboarding.log.length, 1);
  assert.equal(CJK.test(E.serialize(back)), false, '저장 문자열에 한자 없음');
});

test('망가진 첫걸음 칸도 안전하게 다듬는다 — 모르는 미션 id·이상한 보상값', () => {
  const s = newGame();
  s.onboarding = { active: true, done: ['dev', 'bogus', 'dev'], skipped: 0, folded: 1, reward: null, log: 'x' };
  const v = E.onboardingView(s);
  assert.deepEqual(s.onboarding.done, ['dev']);
  assert.deepEqual(s.onboarding.reward, { gold: 0, food: 0, fame: 0 });
  assert.deepEqual(s.onboarding.log, []);
  assert.equal(v.done, 1);
  assert.equal(v.show, true);
});

/* ---------- 화면 배선 ---------- */

test('index.html — 첫걸음 배너는 상단 자원 바와 지도 사이에 있다', () => {
  const read = (rel) => readFileSync(fileURLToPath(new URL('../' + rel, import.meta.url)), 'utf8');
  const html = read('index.html');
  const bar = html.indexOf('class="resbar"');
  const ob = html.indexOf('id="onboard"');
  const map = html.indexOf('class="mapwrap"');
  assert.ok(bar > 0 && ob > bar && map > ob, '자원 바 → 첫걸음 → 지도 순서');
  assert.match(html.slice(ob - 200, ob + 60), /class="onboard hidden"/, '처음에는 숨어 있다');
});

test('ui.js — 화면을 그릴 때마다 첫걸음 배너를 맞추고, 접기·닫기·다시 열기가 붙어 있다', () => {
  const read = (rel) => readFileSync(fileURLToPath(new URL('../' + rel, import.meta.url)), 'utf8');
  const ui = read('js/ui.js');
  const fn = ui.match(/function renderGame\(\) \{[\s\S]*?\n\}/);
  assert.ok(fn, 'renderGame');
  assert.match(fn[0], /renderOnboard\(\)/, 'renderGame 이 배너를 맞춘다');
  assert.match(ui, /case 'ob-fold'/, '접기');
  assert.match(ui, /case 'ob-skip'/, '닫기');
  assert.match(ui, /case 'ob-open'/, '다시 열기');
  assert.match(ui, /data-act="ob-open"/, '군의 메뉴에서 다시 연다');
  // 명령 결과에 실려 온 미션 달성을 그 자리에서 알린다
  assert.match(ui, /res\.onboard/, '명령 결과의 미션 달성을 읽는다');
  assert.match(ui, /applied\.onboard/, '전투 결과의 미션 달성을 읽는다');
});

test('style.css — 배너는 흐름에 끼어들어 지도를 덮지 않고, 접으면 목록만 숨는다', () => {
  const read = (rel) => readFileSync(fileURLToPath(new URL('../' + rel, import.meta.url)), 'utf8');
  const css = read('css/style.css');
  assert.match(css, /\.onboard \{[^}]*flex: 0 0 auto/, '흐름에 끼어드는 띠(절대 배치 아님)');
  assert.doesNotMatch(css.match(/\.onboard \{[^}]*\}/)[0], /position: absolute/, '지도 위에 겹쳐 띄우지 않는다');
  assert.match(css, /\.onboard\.folded \.ob-list \{ display: none; \}/, '접으면 목록만 숨는다');
  assert.match(css, /\.ob-row \{ display: flex;[^}]*min-width: 0/, '한 줄에 담는다');
  assert.match(css, /\.ob-hint \{[^}]*text-overflow: ellipsis/, '긴 안내는 말줄임');
});
