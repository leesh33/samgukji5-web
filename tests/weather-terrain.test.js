/* 전투 기상(맑음·안개·비·강풍)과 지형 변수 — 실효과·로그·UI·밸런스 비회귀
 * 자동 모의전(autoBattle, b.sim)은 예전 밸런스로 승률을 재므로, 여기서는
 * createBattle 로 세운 실제 전장(지휘 전투)에서 효과를 확인한다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GENERAL_BY_ID } from '../js/data.js';
import * as B from '../js/battle.js';

const root = new URL('..', import.meta.url);
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, root)), 'utf8');
const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

/* 시험용 장수 — 다른 조건을 같게 두고 병종·특기만 바꾼다 */
function spec(id, over = {}) {
  return { id, ko: '시험', lead: 70, war: 75, int: 55, pol: 60, cha: 60, arms: '보병', skill: 'tongsol', formations: ['eorin'], ...over };
}

function mk(mine, foe, over = {}) {
  const generals = { [mine.id]: mine, [foe.id]: foe };
  return B.createBattle({
    fromCityId: 'xuchang', toCityId: 'chenliu',
    attackerFaction: 'A', defenderFaction: 'B',
    atkGenerals: [mine.id], defGenerals: [foe.id],
    atkTroops: 5000, defTroops: 5000, defBonus: 55, seed: 9,
    generals, playerSide: 'atk', ...over,
  });
}

/* 두 부대를 평지에서 마주 세운다 */
function face(b, gap = 1) {
  const u = B.unitsOf(b, 'atk')[0], t = B.unitsOf(b, 'def')[0];
  b.grid.forEach((g) => { g.t = 'plain'; });
  u.x = 2; u.y = 3; t.x = 2 + gap; t.y = 3;
  u.dir = 'E'; t.dir = 'W';
  return { u, t };
}

/* ---------- 정의 ---------- */
test('기상 4종: 이름·아이콘·설명이 한글이고 계절 확률의 합이 1이다', () => {
  assert.deepEqual(B.WEATHER_IDS, ['clear', 'fog', 'rain', 'wind']);
  for (const id of B.WEATHER_IDS) {
    const w = B.WEATHERS[id];
    assert.ok(w, id);
    assert.match(w.ko, /^[가-힣]{1,3}$/, `${id} 이름 ${w.ko}`);
    assert.ok(w.icon && w.desc.length >= 10 && w.short.length >= 5, `${id} 표시`);
    assert.equal(CJK.test(w.ko + w.desc + w.short), false, `${id} 한자 없음`);
  }
  for (const [season, table] of Object.entries(B.SEASON_WEATHER)) {
    const sum = Object.values(table).reduce((s, v) => s + v, 0);
    assert.ok(Math.abs(sum - 1) < 1e-9, `${season} 합 ${sum}`);
    for (const id of B.WEATHER_IDS) assert.ok(table[id] >= 0, `${season}.${id}`);
  }
  assert.deepEqual(Object.keys(B.SEASON_WEATHER).sort(), ['autumn', 'spring', 'summer', 'winter']);
});

test('달 → 계절: 12·1·2 겨울, 3~5 봄, 6~8 여름, 9~11 가을', () => {
  assert.equal(B.seasonOfMonth(12), 'winter');
  assert.equal(B.seasonOfMonth(1), 'winter');
  assert.equal(B.seasonOfMonth(2), 'winter');
  assert.equal(B.seasonOfMonth(3), 'spring');
  assert.equal(B.seasonOfMonth(5), 'spring');
  assert.equal(B.seasonOfMonth(6), 'summer');
  assert.equal(B.seasonOfMonth(8), 'summer');
  assert.equal(B.seasonOfMonth(9), 'autumn');
  assert.equal(B.seasonOfMonth(11), 'autumn');
  assert.equal(B.seasonOfMonth(0), null);
  assert.equal(B.seasonOfMonth(13), null);
  assert.equal(B.seasonOfMonth(null), null);
});

test('계절 확률: 여름은 비가 잦고 겨울은 안개·강풍이 잦다 — 같은 난수열이면 결과도 같다', () => {
  const count = (season, n = 600) => {
    let seed = 12345;
    const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const out = { clear: 0, fog: 0, rain: 0, wind: 0 };
    for (let i = 0; i < n; i++) out[B.rollWeather(season, rng)]++;
    return out;
  };
  const summer = count('summer');
  const winter = count('winter');
  assert.ok(summer.rain > winter.rain, `여름 비 ${summer.rain} > 겨울 비 ${winter.rain}`);
  assert.ok(winter.fog >= summer.fog, `겨울 안개 ${winter.fog} ≥ 여름 안개 ${summer.fog}`);
  // 결정론 — 같은 난수열이면 같은 날씨
  const a = B.rollWeather('autumn', () => 0.42);
  const b = B.rollWeather('autumn', () => 0.42);
  assert.equal(a, b);
  // 모든 계절에서 네 날씨가 실제로 나온다
  for (const s of ['spring', 'summer', 'autumn', 'winter']) {
    const c = count(s);
    for (const id of B.WEATHER_IDS) assert.ok(c[id] > 0, `${s}.${id}`);
  }
});

/* ---------- 전장 생성·턴 알림 ---------- */
test('전투를 열면 계절로 날씨가 정해지고 [오늘의 날씨] 줄이 로그에 남는다', () => {
  const b = mk(spec('m1'), spec('e1'), { month: 7 });
  assert.equal(b.season, 'summer');
  assert.ok(B.WEATHER_IDS.includes(b.weather));
  assert.ok(b.log.some((l) => l.startsWith('[오늘의 날씨]')), b.log.join(' / '));
  const w = B.weatherOf(b);
  assert.ok(b.log.some((l) => l.includes(w.icon) && l.includes(w.ko)));
  // 달을 주지 않는 옛 호출도 그대로 돈다(세이브 호환) — 가을 기본
  const old = mk(spec('m1'), spec('e1'));
  assert.equal(old.season, 'autumn');
  assert.ok(B.WEATHER_IDS.includes(old.weather));
  // 달을 주면 계절이 따라간다
  assert.equal(mk(spec('m1'), spec('e1'), { month: 1 }).season, 'winter');
  assert.equal(mk(spec('m1'), spec('e1'), { month: 4 }).season, 'spring');
});

test('3라운드마다 기상이 바뀔 수 있고, 바뀌면 [오늘의 날씨] 알림이 남는다', () => {
  const b = mk(spec('m1'), spec('e1'));
  const seen = new Set([b.weather]);
  let changes = 0, notices = 0;
  for (let r = 1; r <= 12; r++) {
    b.round = r;
    const before = b.weather;
    const after = B.advanceWeather(b);
    if (r % B.WEATHER_SHIFT_ROUND !== 0) { assert.equal(after, null, `${r}라운드는 그대로`); continue; }
    notices++;
    if (after && after !== before) { changes++; seen.add(after); }
  }
  assert.equal(notices, 4, '3·6·9·12라운드');
  assert.ok(b.log.filter((l) => l.startsWith('[오늘의 날씨]')).length >= 5, '처음 + 라운드 알림');
  assert.ok(changes >= 1, `바뀐 횟수 ${changes}`);
  // 바뀔 때는 반드시 다른 날씨 — 같은 날씨를 다시 뽑지 않는다
  assert.equal(B.otherWeather('rain', () => 0.5) === 'rain', false);
});

/* ---------- 날씨 효과 ---------- */
test('비: 화계 성공률과 피해가 크게 줄고, 수전 특기는 이득을 본다', () => {
  const b = mk(spec('m1', { arms: '수군', skills: ['sp_sujeon'] }), spec('e1'));
  const { u, t } = face(b, 1);
  b.weather = 'clear';
  const dryRate = B.effectiveTacticRate(b, u, 'fire');
  b.weather = 'rain';
  const wetRate = B.effectiveTacticRate(b, u, 'fire');
  assert.ok(wetRate < dryRate * 0.75, `비 화계 성공률 ${dryRate.toFixed(2)} → ${wetRate.toFixed(2)}`);

  // 같은 난수·같은 병력에서 피해 합계를 비교한다
  const damage = (weather) => {
    let sum = 0;
    for (let seed = 1; seed <= 70; seed++) {
      const g = mk(spec('m1', { arms: '보병' }), spec('e1'));
      const f = face(g, 1);
      g.weather = weather;
      const r = B.tactic(g, f.u, f.t, 'fire', seed);
      if (r.success) sum += r.damage || 0;
    }
    return sum;
  };
  const clear = damage('clear'), rain = damage('rain');
  assert.ok(rain < clear * 0.6, `비 화계 피해 ${clear} → ${rain}`);

  // 수전 특기 — 비 속에서 공격 배율이 오른다(물을 다루는 장수)
  const wet = mk(spec('m1', { arms: '수군', skills: ['sp_sujeon'] }), spec('e1'));
  const wf = face(wet, 1);
  wet.weather = 'clear';
  const dry = B.weatherCombat(wet, wf.u, wf.t).mult;
  wet.weather = 'rain';
  const rainy = B.weatherCombat(wet, wf.u, wf.t).mult;
  assert.ok(rainy > dry, `수전 비 보정 ${dry} → ${rainy}`);
  // 비가 오면 화계 로그에도 날씨가 드러난다
  const g = mk(spec('m1'), spec('e1'));
  const gf = face(g, 1);
  g.weather = 'rain';
  const r = B.tactic(g, gf.u, gf.t, 'fire', 3);
  if (r.success) assert.match(r.lines[0], /비 — 화계 약화/);
});

test('강풍: 화계 피해가 커지고 불길이 옆 적 부대까지 번진다', () => {
  const damage = (weather) => {
    let sum = 0;
    for (let seed = 1; seed <= 70; seed++) {
      const g = mk(spec('m1'), spec('e1'));
      const f = face(g, 1);
      g.weather = weather;
      const r = B.tactic(g, f.u, f.t, 'fire', seed);
      if (r.success) sum += r.damage || 0;
    }
    return sum;
  };
  const clear = damage('clear'), wind = damage('wind');
  assert.ok(wind > clear * 1.2, `강풍 화계 피해 ${clear} → ${wind}`);

  // 옆 칸 적 부대가 함께 탄다
  const b = mk(spec('m1'), spec('e1'));
  const { u, t } = face(b, 1);
  b.weather = 'wind';
  const neighbor = { ...t, id: 'def-nb', gid: 'e2', x: t.x + 1, y: t.y, troops: 3000, morale: 80, alive: true };
  b.units.push(neighbor);
  let splashed = false;
  for (let seed = 1; seed <= 60 && !splashed; seed++) {
    const g = mk(spec('m1'), spec('e1'));
    const f = face(g, 1);
    g.weather = 'wind';
    const nb = { ...f.t, id: 'def-nb', gid: 'e2', x: f.t.x + 1, y: f.t.y, troops: 3000, morale: 80, alive: true };
    g.units.push(nb);
    const r = B.tactic(g, f.u, f.t, 'fire', seed);
    if (r.success && nb.troops < 3000) splashed = true;
  }
  assert.ok(splashed, '강풍 연쇄 피해');
});

test('안개: 원거리 사격이 약해지고, 옆·뒤에서 치는 매복이 세진다', () => {
  const b = mk(spec('m1', { arms: '궁병' }), spec('e1'));
  const { u, t } = face(b, 2);
  b.weather = 'clear';
  const clearAtk = B.hitFactors(b, u, t).atk;
  b.weather = 'fog';
  const fogAtk = B.hitFactors(b, u, t).atk;
  assert.ok(fogAtk < clearAtk * 0.85, `안개 사격 ${clearAtk.toFixed(0)} → ${fogAtk.toFixed(0)}`);

  // 매복 장수가 안개 속에서 옆구리를 치면 더 아프다
  const amb = (weather) => {
    const g = mk(spec('m1', { skills: ['sp_maebok'] }), spec('e1'));
    const f = face(g, 1);
    f.t.dir = 'S';                 // 등을 보이게 → 측면
    g.weather = weather;
    return B.hitFactors(g, f.u, f.t).atk;
  };
  const dry = amb('clear'), fog = amb('fog');
  assert.ok(fog > dry * 1.05, `안개 매복 ${dry.toFixed(0)} → ${fog.toFixed(0)}`);
});

test('비가 오면 밤 기습에서 화공 선택지가 사라진다', () => {
  const b = mk(spec('m1'), spec('e1'), { playerSide: 'atk' });
  const { u, t } = face(b, 2);
  B.tileAt(b, t.x, t.y).t = 'forest';
  b.round = 4;
  b.weather = 'rain';
  const rainEv = B.buildBattleEvent(b, 'raid');
  assert.ok(rainEv && !rainEv.options.some((o) => o.id === 'fire'), '비에는 화공 없음');
  b.weather = 'clear';
  const clearEv = B.buildBattleEvent(b, 'raid');
  assert.ok(clearEv.options.some((o) => o.id === 'fire'), '맑음에는 화공');
});

/* ---------- 지형 ---------- */
test('숲: 기병 돌격·궁병 사격이 약해지고, 숲에 선 보병은 덜 맞는다', () => {
  const plain = mk(spec('m1', { arms: '기병' }), spec('e1'));
  const forest = mk(spec('m1', { arms: '기병' }), spec('e1'));
  const p = face(plain, 1), fr = face(forest, 1);
  B.tileAt(forest, fr.t.x, fr.t.y).t = 'forest';
  const pc = B.terrainCombat(plain, p.u, p.t);
  const fc = B.terrainCombat(forest, fr.u, fr.t);
  assert.equal(pc.mult, 1);
  assert.ok(fc.mult < 0.95, `숲 기병 ${fc.mult}`);
  assert.ok(fc.tags.some((x) => x.includes('기병 돌격')), fc.tags.join(' '));
  // 숲에 선 보병은 받는 피해가 줄어든다
  assert.ok(fc.guard < 1, `숲 보병 엄폐 ${fc.guard}`);
  // 숲에서는 불이 크게 번진다 — 기존 화계 보정도 그대로
  const bow = mk(spec('m1', { arms: '궁병' }), spec('e1'));
  const bf = face(bow, 2);
  B.tileAt(bow, bf.t.x, bf.t.y).t = 'forest';
  assert.ok(B.terrainCombat(bow, bf.u, bf.t).mult < 0.95, '숲 궁병 사격 약화');
});

test('산: 고지 방어가 오르고 기병 공격이 약해지며, 기병은 산에서 발이 느리다', () => {
  const b = mk(spec('m1', { arms: '기병' }), spec('e1'));
  const f = face(b, 1);
  B.tileAt(b, f.t.x, f.t.y).t = 'hill';
  const c = B.terrainCombat(b, f.u, f.t);
  assert.ok(c.mult < 0.92, `고지 기병 ${c.mult}`);
  assert.ok(c.guard < 1, `고지 방어 ${c.guard}`);
  // 기병은 산을 오르는 데 한 칸 더 든다 — 같은 길이라도 비용이 크다
  const hp = { x: f.u.x, y: f.u.y - 1 };
  B.tileAt(b, hp.x, hp.y).t = 'hill';
  const cavCost = B.reachable(b, f.u).get(hp.y * b.w + hp.x);
  const inf = mk(spec('m2', { arms: '보병' }), spec('e1'));
  const fi = face(inf, 1);
  B.tileAt(inf, hp.x, hp.y).t = 'hill';
  const infCost = B.reachable(inf, fi.u).get(hp.y * inf.w + hp.x);
  assert.ok(cavCost > infCost, `기병 산 비용 ${cavCost} > 보병 ${infCost}`);
});

test('강: 수전이 아닌 부대는 물에서 공격이 약해지고 방어가 흔들린다', () => {
  const b = mk(spec('m1', { arms: '보병' }), spec('e1', { arms: '보병' }));
  const f = face(b, 1);
  B.tileAt(b, f.u.x, f.u.y).t = 'water';
  const c = B.terrainCombat(b, f.u, f.t);   // 공격자가 물 위
  assert.ok(c.mult < 1, `물 위 공격 ${c.mult}`);
  assert.ok(c.tags.some((x) => x.includes('발이 묶')), c.tags.join(' '));
  const d = mk(spec('m1'), spec('e1', { arms: '보병' }));
  const df = face(d, 1);
  B.tileAt(d, df.t.x, df.t.y).t = 'water';
  assert.ok(B.terrainCombat(d, df.u, df.t).guard > 1, '물에 선 비수군은 더 맞는다');
  // 수군은 물에서 페널티가 없다
  const s = mk(spec('m1', { arms: '수군' }), spec('e1', { arms: '수군' }));
  const sf = face(s, 1);
  B.tileAt(s, sf.u.x, sf.u.y).t = 'water';
  B.tileAt(s, sf.t.x, sf.t.y).t = 'water';
  const sc = B.terrainCombat(s, sf.u, sf.t);
  assert.equal(sc.mult, 1, '수군 물 위 공격');
  assert.equal(sc.guard, 1, '수군 물 위 방어');
});

test('성벽: 수비측만 엄폐 보너스를 받고 공격측에는 걸리지 않는다', () => {
  const b = mk(spec('m1'), spec('e1'));
  const f = face(b, 1);
  B.tileAt(b, f.t.x, f.t.y).t = 'castle';
  const c = B.terrainCombat(b, f.u, f.t);
  assert.ok(c.guard < 1, `성벽 엄폐 ${c.guard}`);
  // 공격측이 성벽 위에 서 있어도(반격 상황) 성벽 보너스는 수비측 몫
  const b2 = mk(spec('m1'), spec('e1'));
  const f2 = face(b2, 1);
  B.tileAt(b2, f2.u.x, f2.u.y).t = 'castle';
  assert.equal(B.terrainCombat(b2, f2.t, f2.u).guard, 1);
});

test('칸 지형 안내: 모든 지형에 한글 이름과 유불리 한 줄이 있다', () => {
  const b = mk(spec('m1'), spec('e1'), { fromCityId: 'jianye', toCityId: 'wu' });
  const seen = new Set();
  for (const t of b.grid) {
    const info = B.terrainInfo(t.x, t.y, b);
    seen.add(info.kind);
    assert.ok(info.ko && info.brief, `${info.kind} 안내`);
    assert.equal(CJK.test(info.ko + info.brief), false, `${info.kind} 한자 없음`);
  }
  for (const k of ['plain', 'forest', 'hill', 'water', 'castle']) assert.ok(seen.has(k), k);
});

test('지휘 전투에서는 지형·기상이 피해에 실제로 걸리고, 자동 모의전은 예전 밸런스 그대로다', () => {
  const judge = (b) => {
    const f = face(b, 1);
    B.tileAt(b, f.t.x, f.t.y).t = 'forest';
    b.weather = 'fog';
    const hit = B.hitFactors(b, f.u, f.t);
    return { mult: hit.terrain.mult * hit.weather.mult, tags: [...hit.terrain.tags, ...hit.weather.tags] };
  };
  const live = judge(mk(spec('m1', { arms: '기병' }), spec('e1')));
  assert.ok(live.mult < 1, `지휘 전투 지형·기상 ${live.mult}`);
  assert.ok(live.tags.length >= 1);
  // 자동 모의전 — 밸런스 측정용이라 보정 없이 예전 식 그대로
  const sim = B.createBattle({
    fromCityId: 'xuchang', toCityId: 'chenliu', attackerFaction: 'A', defenderFaction: 'B',
    atkGenerals: ['m1'], defGenerals: ['e1'], atkTroops: 5000, defTroops: 5000, defBonus: 55, seed: 9,
    generals: { m1: spec('m1', { arms: '기병' }), e1: spec('e1') }, playerSide: null, sim: true,
  });
  const s = judge(sim);
  assert.equal(s.mult, 1);
  assert.equal(s.tags.length, 0);
});

/* ---------- UI ---------- */
test('전장 UI: 상단 기상 배지와 칸 지형 안내가 붙어 있다', () => {
  const html = read('index.html');
  assert.match(html, /id="bt-wx"/);
  assert.match(html, /data-act="bt-weather"/);
  const ui = read('js/ui.js');
  assert.match(ui, /function weatherBadgeHTML/);
  assert.match(ui, /function terrainInfoHTML/);
  assert.match(ui, /function openWeatherSheet/);
  assert.match(ui, /case 'bt-weather'/);
  assert.match(ui, /battleTileSel/);
  assert.match(ui, /drawWeatherOverlay/);
  const css = read('css/style.css');
  assert.match(css, /\.bt-wx/);
  assert.match(css, /\.bt-ter/);
  assert.match(css, /\.wx-row/);
});

test('밸런스 비회귀: 자동 모의전 승률은 예전 그대로 — 같은 병력은 수비가 유리, 1.5배면 공격이 이긴다', () => {
  const rate = (atkTroops, n = 16) => {
    let win = 0;
    for (let i = 0; i < n; i++) {
      const res = B.autoBattle({
        fromCityId: 'luoyang', toCityId: 'xuchang', attackerFaction: 'A', defenderFaction: 'B',
        atkGenerals: ['a1', 'a2', 'a3'], defGenerals: ['d1', 'd2', 'd3'],
        atkTroops, defTroops: 9000, defBonus: 70,
        generals: {
          a1: spec('a1', { lead: 88, war: 82 }), a2: spec('a2', { lead: 84, war: 80 }), a3: spec('a3', { lead: 86, war: 78 }),
          d1: spec('d1', { lead: 88, war: 82 }), d2: spec('d2', { lead: 84, war: 80 }), d3: spec('d3', { lead: 86, war: 78 }),
        },
        seed: i * 13 + 5,
      });
      if (res.winner === 'attacker') win++;
    }
    return win / n;
  };
  assert.ok(rate(9000) < 0.3, `같은 병력 ${rate(9000)}`);
  assert.ok(rate(13500) > 0.8, `1.5배 ${rate(13500)}`);
  assert.equal(B.GENERAL_BY_ID || GENERAL_BY_ID, GENERAL_BY_ID);
});
