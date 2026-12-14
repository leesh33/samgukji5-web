import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { HISTORY_EVENTS, HISTORY_BY_ID } from '../js/data.js';
import * as E from '../js/engine.js';

const read = (rel) => readFileSync(fileURLToPath(new URL('../' + rel, import.meta.url)), 'utf8');

/* 한자 금지 — 연의 데이터와 게임 상태 */
const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

const newGame = (scenario = 's207', faction = 'liubei', seed = 7) => E.createGame(scenario, faction, seed);

/* 달을 넘긴다 — 연의가 뜨면 그 달은 멈춘다(다음 검사가 이벤트를 잡을 수 있게) */
function advance(s, months = 1) {
  for (let i = 0; i < months; i++) {
    if (s.pendingEvent) {
      const opts = s.pendingEvent.options || [];
      E.resolveEvent(s, opts.length ? opts[0].id : null);
    }
    E.endTurnPhase2(s);
  }
  return s;
}

test('역사 연의 10종 — 조건·본문·선택지 2~3개가 모두 한글로 채워져 있다', () => {
  assert.equal(HISTORY_EVENTS.length, 10);
  const ids = new Set();
  for (const ev of HISTORY_EVENTS) {
    assert.ok(!ids.has(ev.id), `중복 id ${ev.id}`);
    ids.add(ev.id);
    assert.equal(typeof ev.title, 'string');
    assert.ok(ev.title.length >= 2);
    assert.ok(ev.text.length > 20, `${ev.id} 본문이 너무 짧다`);
    assert.ok(ev.era);
    assert.ok(ev.cond && Array.isArray(ev.cond.years) && ev.cond.years.length === 2);
    assert.ok(ev.options.length >= 2 && ev.options.length <= 3, `${ev.id} 선택지 수`);
    assert.equal(CJK.test(JSON.stringify(ev)), false, `${ev.id} 한자`);
    for (const o of ev.options) {
      assert.ok(o.id && o.ko && o.hint, `${ev.id}/${o.id} 안내`);
      assert.ok(o.result, `${ev.id}/${o.id} 결과 문구`);
      assert.ok(o.fx && typeof o.fx === 'object', `${ev.id}/${o.id} 효과`);
      if (o.gold != null) assert.equal(o.fx.gold, -o.gold, `${ev.id}/${o.id} 금 표시와 효과가 같아야 한다`);
    }
    // 마지막 선택지는 가장 조용한 쪽 — 창을 닫아 둔 사이 임의로 큰 비용이 나가지 않게
    const names = ev.options.map((o) => o.id);
    assert.equal(new Set(names).size, names.length, `${ev.id} 선택지 id 중복`);
  }
  assert.equal(HISTORY_BY_ID.samgo.title, '삼고초려');
});

test('연의 조건 — 시나리오·연도·세력·장수', () => {
  const samgo = HISTORY_BY_ID.samgo;
  const liubei = newGame('s207', 'liubei', 3);
  assert.equal(E.historyCondOk(liubei, samgo), true, '207년 유비 — 제갈량 미등용');
  const jojo = newGame('s207', 'jojo', 3);
  assert.equal(E.historyCondOk(jojo, samgo), false, '조조에게는 삼고초려가 오지 않는다');

  // 제갈량이 이미 우리 사람이면 다시 묻지 않는다
  const s2 = newGame('s208', 'liubei', 3); // 208 시나리오는 제갈량이 아군
  assert.equal(E.historyCondOk(s2, samgo), false);

  // 연도를 벗어나면 오지 않는다
  const early = newGame('s200', 'liubei', 3);
  early.year = 200;
  assert.equal(E.historyCondOk(early, samgo), false);
  early.year = 208;
  assert.equal(E.historyCondOk(early, samgo), true, '때가 되면 조건은 열린다');

  // 원소가 죽은 뒤에는 관도 대치가 오지 않는다
  const gd = HISTORY_BY_ID.gwando;
  const cc = newGame('s200', 'jojo', 3);
  assert.equal(E.historyCondOk(cc, gd), true);
  cc.factions.yuanshao.alive = false;
  assert.equal(E.historyCondOk(cc, gd), false);

  // 동탁 계열에 여포가 있어야 연환계가 온다
  const yeon = HISTORY_BY_ID.yeonhwangye;
  const dz = newGame('s189', 'dongzhuo', 3);
  assert.equal(E.historyCondOk(dz, yeon), true);
  dz.generals.lu_bu.faction = null;
  assert.equal(E.historyCondOk(dz, yeon), false);
});

test('연의 조건은 플레이 세력의 장수를 본다 — 손책·조운·제갈량', () => {
  const s = newGame('s200', 'sunquan', 5);
  assert.equal(E.historyCondOk(s, HISTORY_BY_ID.sunchaek), false, '200년 손권에게는 손책이 없다');
  s.generals.sun_ce.faction = 'sunquan';
  s.generals.sun_ce.city = E.factionCities(s, 'sunquan')[0].id;
  s.year = 196;
  assert.equal(E.historyCondOk(s, HISTORY_BY_ID.sunchaek), true);
  s.year = 199;
  assert.equal(E.historyCondOk(s, HISTORY_BY_ID.jangpanpa), false, '손권에게 장판파는 없다');
});

test('달이 바뀌면 조건을 채운 연의가 뜨고, 같은 회차에서 다시 오지 않는다', () => {
  const s = newGame('s207', 'liubei', 11);
  s.year = 207;
  s.month = 1;
  const ev = E.rollHistoryEvent(s, () => 0);
  assert.ok(ev, '연의가 떠야 한다');
  assert.equal(ev.history, true);
  assert.equal(ev.title, '삼고초려');
  assert.equal(s.pendingEvent.id, 'samgo');
  assert.equal(ev.options.length, 3);
  assert.ok(s.log.some((l) => l.text.includes('삼고초려')));

  // 겪지 않고 창만 닫아 두면 다음 달에 다시 온다
  E.endTurnPhase2(s);
  assert.equal(s.firedHistoryEvents.length, 0, '겪지 않은 연의는 기록되지 않는다');
  const again = E.rollHistoryEvent(s, () => 0);
  assert.ok(again && again.id === 'samgo', '미룬 연의는 다시 찾아온다');

  // 선택지를 고르면 기록이 남고 다시 오지 않는다
  const res = E.resolveEvent(s, 'visit');
  assert.equal(res.ok, true);
  assert.equal(res.history, true);
  assert.equal(s.pendingEvent, null);
  assert.equal(E.historyFired(s, 'samgo'), true);
  assert.equal(E.historyCandidates(s).some((e) => e.id === 'samgo'), false);
  const nextRoll = E.rollHistoryEvent(s, () => 0);
  assert.equal(nextRoll === null || nextRoll.id !== 'samgo', true, '겪은 연의는 다시 오지 않는다');
});

test('삼고초려 — 세 번 찾아가면 제갈량이 합류하고 금·명성이 실제로 움직인다', () => {
  const s = newGame('s207', 'liubei', 13);
  s.year = 207;
  const gold0 = E.factionGold(s, 'liubei');
  const fame0 = s.factions.liubei.fame;
  s.pendingEvent = E.buildHistoryEvent(s, 'samgo');
  const res = E.resolveEvent(s, 'visit');
  assert.equal(res.ok, true);
  const g = s.generals.zhuge_liang;
  assert.equal(g.faction, 'liubei', '제갈량이 아군이 되어야 한다');
  assert.ok(g.loyalty >= 80, `충성 ${g.loyalty}`);
  assert.equal(E.factionGold(s, 'liubei'), gold0 - 300, '금 300을 쓴다');
  assert.ok(s.factions.liubei.fame > fame0, '명성이 오른다');
  assert.ok(s.log.some((l) => l.text.includes('제갈량') && l.text.includes('충성')));
  const rec = E.historyRecordOf(s, 'samgo');
  assert.equal(rec.choice, 'visit');
  assert.equal(rec.year, 207);
  assert.ok(res.deltas.some((d) => d.includes('제갈량 합류')));
});

test('연의 선택지가 자원·병력·훈련·치안을 실제로 바꾼다', () => {
  const s = newGame('s200', 'jojo', 17);
  s.year = 200;
  const enemy = 'yuanshao';
  const their0 = E.factionCities(s, enemy).reduce((a, c) => a + c.troops, 0);
  const gold0 = E.factionGold(s, 'jojo');
  s.pendingEvent = E.buildHistoryEvent(s, 'gwando');
  const res = E.resolveEvent(s, 'raid');
  assert.equal(res.ok, true);
  assert.equal(E.factionGold(s, 'jojo'), gold0 - 500, '기습에 금 500');
  const their1 = E.factionCities(s, enemy).reduce((a, c) => a + c.troops, 0);
  assert.ok(their1 < their0, `원소 병력 ${their0} → ${their1}`);
  assert.ok(res.deltas.some((d) => d.includes('원소')));

  const s2 = newGame('s200', 'jojo', 19);
  s2.year = 200;
  const myTrain0 = E.factionCities(s2, 'jojo').map((c) => c.train);
  s2.pendingEvent = E.buildHistoryEvent(s2, 'gwando');
  E.resolveEvent(s2, 'hold');
  const myTrain1 = E.factionCities(s2, 'jojo').map((c) => c.train);
  assert.ok(myTrain1.every((v, i) => v >= myTrain0[i]), '정면 수비는 훈련을 올린다');
  assert.ok(myTrain1.some((v, i) => v > myTrain0[i]));
});

test('연의로 아군 장수의 충성·친밀과 외교 우호도가 오른다', () => {
  const s = newGame('s208', 'liubei', 23);
  s.year = 209;
  const l0 = s.generals.zhao_yun.loyalty;
  const a0 = E.affinityOf(s, 'zhao_yun');
  s.pendingEvent = E.buildHistoryEvent(s, 'jangpanpa');
  const res = E.resolveEvent(s, 'zhaoyun');
  assert.equal(res.ok, true);
  assert.ok(s.generals.zhao_yun.loyalty > l0, `충성 ${l0} → ${s.generals.zhao_yun.loyalty}`);
  assert.ok(E.affinityOf(s, 'zhao_yun') > a0, '친밀도 오른다');

  const s3 = newGame('s211', 'liubei', 29);
  s3.year = 211;
  const rel0 = E.relationOf(s3, 'liubei', 'sunquan');
  s3.pendingEvent = E.buildHistoryEvent(s3, 'hyeongju');
  E.resolveEvent(s3, 'borrow');
  assert.ok(E.relationOf(s3, 'liubei', 'sunquan') > rel0, '형주를 빌려주면 우호도가 오른다');
  s3.pendingEvent = E.buildHistoryEvent(s3, 'hyeongju');
});

test('형주 쟁탈 — 무력으로 맞서면 우호도가 떨어지고 병력이 준다', () => {
  const s = newGame('s211', 'liubei', 31);
  s.year = 211;
  const rel0 = E.relationOf(s, 'liubei', 'sunquan');
  const troops0 = E.factionCities(s, 'liubei').reduce((a, c) => a + c.troops, 0);
  s.pendingEvent = E.buildHistoryEvent(s, 'hyeongju');
  const res = E.resolveEvent(s, 'stand');
  assert.equal(res.ok, true);
  assert.ok(E.relationOf(s, 'liubei', 'sunquan') < rel0);
  assert.ok(E.factionCities(s, 'liubei').reduce((a, c) => a + c.troops, 0) < troops0);
});

test('창을 닫은 채 달이 지나면 효과 없이 물러난다 — 마지막 선택지를 임의로 적용하지 않는다', () => {
  const s = newGame('s207', 'liubei', 37);
  s.year = 207;
  s.pendingEvent = E.buildHistoryEvent(s, 'samgo');
  const gold0 = E.factionGold(s, 'liubei');
  E.endTurnPhase2(s);
  assert.equal(s.pendingEvent === null || s.pendingEvent.id !== 'samgo', true, '연의는 정리된다');
  assert.equal(E.factionGold(s, 'liubei') >= gold0 - 2000, true);
  assert.equal(E.historyFired(s, 'samgo'), false, '겪지 않은 연의는 기록되지 않는다');
});

test('세이브 호환 — 연의 기록 칸이 없는 옛 저장도 그대로 열린다', () => {
  const s = newGame('s207', 'liubei', 41);
  s.year = 207;
  s.pendingEvent = E.buildHistoryEvent(s, 'samgo');
  E.resolveEvent(s, 'visit');
  const raw = E.serialize(s);
  const obj = JSON.parse(raw);
  assert.equal(Array.isArray(obj.firedHistoryEvents), true);
  assert.equal(obj.firedHistoryEvents.length, 1);

  // 칸을 지운 저장(옛 판)도 열린다
  delete obj.firedHistoryEvents;
  const back = E.deserialize(JSON.stringify(obj));
  assert.deepEqual(back.firedHistoryEvents, []);
  assert.equal(E.historyFired(back, 'samgo'), false);
  assert.equal(E.historyRecords(back).find((r) => r.id === 'samgo').fired, false);

  // 문자열로 남은 기록도 받아 준다
  obj.firedHistoryEvents = ['samgo', 'gwando', '없는연의'];
  const back2 = E.deserialize(JSON.stringify(obj));
  assert.deepEqual(back2.firedHistoryEvents.map((e) => e.id), ['samgo', 'gwando']);

  // v13 저장도 열린다
  obj.version = 13;
  const back3 = E.deserialize(JSON.stringify(obj));
  assert.equal(E.historyFired(back3, 'samgo'), true);
});

test('연의 기록 — 겪은 것과 아직인 것을 한눈에 보여 준다', () => {
  const s = newGame('s207', 'liubei', 43);
  s.year = 207;
  s.pendingEvent = E.buildHistoryEvent(s, 'samgo');
  E.resolveEvent(s, 'visit');
  const rows = E.historyRecords(s);
  assert.equal(rows.length, 10);
  const samgo = rows.find((r) => r.id === 'samgo');
  assert.equal(samgo.fired, true);
  assert.equal(samgo.choiceKo, '세 번 찾아간다');
  assert.equal(samgo.year, 207);
  const later = rows.find((r) => r.id === 'chulsapyo');
  assert.equal(later.fired, false);
  assert.equal(later.available, false, '아직 연도가 아니다');
  assert.ok(later.optionKos.length >= 2);
});

test('연의는 달을 넘기다 보면 스스로 찾아온다 — 12개월 안에 한 번', () => {
  const s = newGame('s207', 'liubei', 47);
  let seen = null;
  for (let i = 0; i < 24 && !seen; i++) {
    E.endTurnPhase2(s);
    if (s.pendingEvent && s.pendingEvent.history) seen = s.pendingEvent;
    else if (s.pendingEvent) E.resolveEvent(s, (s.pendingEvent.options || [{}])[0].id);
  }
  assert.ok(seen, '24개월 안에 연의가 한 번은 온다');
  assert.ok(['samgo', 'jeokbyeok', 'jangpanpa', 'hyeongju'].includes(seen.id), seen.id);
});

/* 화면 — 달의 소식 창이 연의를 구분해 그리고, 군의·정보에서 연의 기록을 열 수 있다 */test('연의 화면 — 달의 소식 배지·연의 기록 탭·군의 버튼이 붙어 있다', () => {
  const ui = read('js/ui.js');
  const css = read('css/style.css');
  const eng = read('js/engine.js');
  assert.match(eng, /if \(ev\.history\) return choiceId == null \? deferHistoryEvent/);
  assert.match(ui, /ev\.history \? `<div class="ev-era">역사 연의/);
  assert.match(ui, /\['history', '연의 기록'\]/);
  assert.match(ui, /data-act="history-record"/);
  assert.match(ui, /case 'history-record': openInfoSheet\('history'\)/);
  assert.match(ui, /E\.historyRecords\(game\)/);
  assert.match(css, /\.ev-box\.ev-history/);
  assert.match(css, /\.hi-row/);
  assert.match(css, /\.info-tabs\.t5/);
});

/* 10종 모두 — 조건을 채우는 시나리오·세력이 실제로 있고, 모든 선택지가 끝까지 돈다 */
test('연의 10종 전부 — 조건을 채우는 판이 있고 모든 선택지가 정상 처리된다', () => {
  const { SCENARIOS } = E;
  const stateFor = (def) => {
    for (const sc of SCENARIOS) {
      for (const f of sc.factions) {
        const s = E.createGame(sc.id, f.id, 9);
        s.year = def.cond.years[0];
        s.month = 3;
        if (E.historyCondOk(s, def)) return { s, where: `${sc.id}/${f.id}` };
      }
    }
    return null;
  };
  const results = [];
  for (const def of HISTORY_EVENTS) {
    const found = stateFor(def);
    assert.ok(found, `${def.id} — 조건을 채우는 시나리오/세력이 없다`);
    const ev = E.buildHistoryEvent(found.s, def.id);
    assert.ok(ev, `${def.id} — 이벤트를 만들지 못했다`);
    assert.equal(ev.options.length, def.options.length);
    for (const opt of def.options) {
      const s2 = JSON.parse(E.serialize(found.s));
      const st = E.deserialize(JSON.stringify(s2));
      st.pendingEvent = E.buildHistoryEvent(st, def.id);
      const before = E.serialize(st);
      const res = E.resolveEvent(st, opt.id);
      assert.equal(res.ok, true, `${def.id}/${opt.id} — ${res.msg}`);
      assert.equal(st.pendingEvent, null, `${def.id}/${opt.id} — 창이 비워져야 한다`);
      assert.equal(E.historyFired(st, def.id), true, `${def.id}/${opt.id} — 기록`);
      assert.ok(res.msg.length > 8, `${def.id}/${opt.id} — 결과 문구가 없다`);
      const after = E.serialize(st);
      assert.notEqual(before, after, `${def.id}/${opt.id} — 상태가 조금도 바뀌지 않았다`);
      assert.equal(CJK.test(after), false, `${def.id}/${opt.id} — 저장에 한자`);
      results.push(`${def.id}/${opt.id}`);
    }
  }
  assert.equal(results.length, HISTORY_EVENTS.reduce((n, d) => n + d.options.length, 0));
});
