import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import * as LG from '../js/legion-core.js';

/* 📅 주간 랭킹 · ⚔ 복수전
   · 주는 KST 월요일 00시에 바뀐다 — 경계는 한국 시간으로 자른다
   · 승점 = 승 3 · 패 1 · 복수전 승 +2, 순서는 승점 → 승수 → 전투력
   · 복수전 명단은 내가 진 판(도전패·방어패)만. 되갚으면 복수 완료가 된다 */

const KST = 9 * 3600 * 1000;
const at = (iso) => Date.parse(iso);
const newGame = (seed = 91) => E.createGame('s194', 'jojo', seed);
const FOE = () => LG.normalizeRow(LG.PRESET_LEGIONS[1]);

/* ---------- 주 경계 ---------- */
test('주는 KST 월요일 00시에 바뀐다', () => {
  const mon = at('2026-12-14T00:00:00+09:00');
  const sunNight = at('2026-12-13T23:59:00+09:00');
  const sunEnd = at('2026-12-20T23:59:59+09:00');
  const nextMon = at('2026-12-21T00:00:00+09:00');
  assert.equal(LG.weekStart(mon), mon);
  assert.equal(LG.weekStart(sunNight), at('2026-12-07T00:00:00+09:00'), '일요일 밤은 지난 주');
  assert.equal(LG.weekStart(sunEnd), mon, '일요일 끝까지 같은 주');
  assert.equal(LG.weekStart(nextMon), nextMon);
  assert.equal(LG.weekKey(mon), '2026-12-14');
  assert.equal(LG.weekKey(sunNight), '2026-12-07');
  assert.equal(LG.weekEnd(mon), nextMon);
  assert.equal(LG.weekLabel(mon), '12/14 ~ 12/20');
  assert.equal(LG.sameWeek(mon, sunEnd), true);
  assert.equal(LG.sameWeek(sunEnd, nextMon), false);
  // UTC 로는 일요일인 시각도 KST 로는 월요일 — UTC 15:00 이 경계
  assert.equal(LG.weekKey(at('2026-12-13T15:00:00Z')), '2026-12-14');
  assert.equal(LG.weekKey(at('2026-12-13T14:59:59Z')), '2026-12-07');
  // 시간대와 무관하게 같은 순간이면 같은 주
  assert.equal(LG.weekKey(mon + 3 * 3600 * 1000), LG.weekKey(mon));
});

/* ---------- 승점·순위 ---------- */
test('승점 — 승 3 · 패 1 · 복수전 승 +2', () => {
  assert.equal(LG.weeklyPoints({ wins: 0, losses: 0 }), 0);
  assert.equal(LG.weeklyPoints({ wins: 2, losses: 1 }), 7);
  assert.equal(LG.weeklyPoints({ wins: 1, losses: 0, revengeWins: 1 }), 5);
  assert.equal(LG.weeklyPoints({ wins: 0, losses: 3 }), 3, '져도 참가 점수는 남는다');
});

test('순위 — 승점 → 승수 → 전투력 순, 1위부터 번호', () => {
  const rows = [
    { id: 'a', nickname: '가', power: 2000, wins: 2, losses: 0 },
    { id: 'b', nickname: '나', power: 3000, wins: 2, losses: 1 },
    { id: 'c', nickname: '다', power: 5000, wins: 1, losses: 0, revengeWins: 1 },
    { id: 'd', nickname: '라', power: 9000, wins: 1, losses: 0 },
  ];
  const ranked = LG.rankWeekly(rows);
  assert.deepEqual(ranked.map((r) => r.id), ['b', 'a', 'c', 'd']);
  assert.deepEqual(ranked.map((r) => r.rank), [1, 2, 3, 4]);
  assert.deepEqual(ranked.map((r) => r.points), [7, 6, 5, 3]);
  // 같은 승점·같은 승수면 전투력이 센 쪽이 위
  const tie = LG.rankWeekly([
    { id: 'x', nickname: '엑스', power: 1200, wins: 1, losses: 0 },
    { id: 'y', nickname: '와이', power: 3400, wins: 1, losses: 0 },
  ]);
  assert.deepEqual(tie.map((r) => r.id), ['y', 'x']);
  // 개수 제한·빈 줄·id 없는 줄은 버린다
  assert.equal(LG.rankWeekly(rows, 2).length, 2);
  assert.equal(LG.rankWeekly([{ nickname: '이름만' }, null, { id: 'z', nickname: '제트', wins: 0, losses: 0 }]).length, 1);
  assert.deepEqual(LG.rankWeekly([]), []);
});

test('순위 줄 — 서버(snake/camel)와 앱이 같은 모양으로 읽힌다', () => {
  const fromServer = LG.normalizeWeeklyRow({ id: 'u1', nickname: ' 군단 ', faction_name: '위', city_name: '허창', power: 2100, wins: 2, losses: 1, revenge_wins: 1, is_preset: true, points: 9 });
  assert.equal(fromServer.nickname, '군단');
  assert.equal(fromServer.factionName, '위');
  assert.equal(fromServer.revengeWins, 1);
  assert.equal(fromServer.isPreset, true);
  assert.equal(fromServer.points, 9);
  // points 가 없으면 승·패로 다시 센다
  assert.equal(LG.normalizeWeeklyRow({ id: 'u2', wins: 3, losses: 1 }).points, 10);
  const list = LG.rankWeekly([{ id: 'u1', nickname: '하나', wins: 1, losses: 0 }, { id: 'u2', nickname: '둘', wins: 0, losses: 1 }]);
  assert.equal(LG.findRanked(list, 'u2').rank, 2);
  assert.equal(LG.findRanked(list, 'nope'), null);
});

/* ---------- 이번 주 기록 ---------- */
test('이번 주 기록 — 새 주가 되면 0부터 다시 센다', () => {
  const mon = at('2026-12-14T00:00:00+09:00');
  const w = LG.normalizeWeekly({ key: '2026-12-07', wins: 5, losses: 2, revengeWins: 1 }, mon);
  assert.deepEqual(w, { key: '2026-12-14', wins: 0, losses: 0, revengeWins: 0 });
  const keep = LG.normalizeWeekly({ key: '2026-12-14', wins: 5, losses: 2, revengeWins: 1 }, mon);
  assert.deepEqual(keep, { key: '2026-12-14', wins: 5, losses: 2, revengeWins: 1 });
  assert.deepEqual(LG.emptyWeekly(mon), { key: '2026-12-14', wins: 0, losses: 0, revengeWins: 0 });

  let cur = LG.emptyWeekly(mon);
  cur = LG.addWeeklyResult(cur, { win: true, nowMs: mon });
  cur = LG.addWeeklyResult(cur, { win: false, nowMs: mon });
  cur = LG.addWeeklyResult(cur, { win: true, revenge: true, nowMs: mon });
  assert.deepEqual({ wins: cur.wins, losses: cur.losses, revengeWins: cur.revengeWins }, { wins: 2, losses: 1, revengeWins: 1 });
  assert.equal(LG.weeklyPoints(cur), 9);
});

/* ---------- 복수전 명단 ---------- */
test('패배 한 판이 복수전 명단에 남는다 — 같은 상대는 최근 판 하나로', () => {
  const foe = FOE();
  const e1 = LG.vendettaEntry({ foe, kind: 'expedition', at: 12, atMs: 1000 });
  assert.equal(e1.foeId, foe.id);
  assert.equal(e1.kind, 'challenge', '원정패 = 도전패');
  assert.equal(e1.revenged, false);
  assert.equal(LG.vendettaEntry({ foe: { id: '', generals: [] }, at: 1 }), null, '상대 정보가 없으면 남기지 않는다');

  let list = LG.addVendetta([], e1);
  assert.equal(list.length, 1);
  const e2 = LG.vendettaEntry({ foe, kind: 'invasion', at: 20, atMs: 5000 });
  list = LG.addVendetta(list, e2);
  assert.equal(list.length, 1, '같은 상대는 한 줄');
  assert.equal(list[0].kind, 'defense', '나중 판(방어패)으로 갈아 끼운다');
  assert.equal(list[0].at, 20);

  // 최근 것부터, 최대 8건
  let many = [];
  for (let i = 0; i < 12; i++) {
    many = LG.addVendetta(many, LG.vendettaEntry({ foe: { id: `f${i}`, nickname: `상대${i}`, generals: [{ id: 'g', ko: '장', troops: 100 }] }, at: i, atMs: 1000 + i }));
  }
  assert.equal(many.length, LG.WEEKLY.MAX_VENDETTAS);
  assert.equal(many[0].foeId, 'f11', '가장 최근이 맨 앞');
});

test('되갚으면 복수 완료 — 14일이 지난 기록은 접힌다', () => {
  const foe = FOE();
  let list = LG.addVendetta([], LG.vendettaEntry({ foe, kind: 'expedition', at: 12, atMs: 1000 }));
  const m = LG.markRevenge(list, foe.id, 30);
  assert.equal(m.changed, true);
  assert.equal(m.list[0].revenged, true);
  assert.equal(m.list[0].revengedAt, 30);
  const again = LG.markRevenge(m.list, foe.id, 31);
  assert.equal(again.changed, false, '이미 되갚은 상대는 다시 바뀌지 않는다');
  assert.equal(LG.markRevenge(m.list, 'nope', 31).changed, false);

  const day = 86400000;
  const live = LG.liveVendettas(m.list, 1000 + 10 * day);
  assert.equal(live.length, 1);
  assert.equal(LG.liveVendettas(m.list, 1000 + 20 * day).length, 0, '14일이 지나면 빠진다');
});

test('서버 명단과 기기 명단을 합친다 — 같은 상대는 서버 줄', () => {
  const foe = FOE();
  const local = LG.addVendetta([], LG.vendettaEntry({ foe, kind: 'expedition', at: 12, atMs: 1000 }));
  const remote = LG.normalizeRemoteVendettas([
    { battleId: 'b1', at: '2026-12-14T10:00:00+00:00', kind: 'defense', revenged: true, foe: { id: foe.id, nickname: foe.nickname, power: foe.power, generals: foe.generals } },
    { battleId: 'b2', at: '2026-12-14T11:00:00+00:00', kind: 'challenge', revenged: false, foe: { id: 'other', nickname: '다른 군단', power: 1500, generals: [{ id: 'o1', ko: '장', lead: 60, war: 60, int: 60, troops: 900 }] } },
  ]);
  assert.equal(remote.length, 2);
  assert.equal(remote[0].kind, 'defense');
  assert.equal(remote[0].revenged, true);
  assert.ok(remote[0].atMs > 0, '서버 시각을 읽는다');
  // 상대 정보가 깨진 줄은 버린다
  assert.equal(LG.normalizeRemoteVendettas([{ at: '2026-12-14T10:00:00Z', foe: { id: 'x', generals: [] } }]).length, 0);

  const merged = LG.mergeVendettas(remote, local, 2000);
  assert.equal(merged.length, 2, '같은 상대( preset-2 )는 서버 줄 하나로');
  const mine = merged.find((v) => v.foeId === foe.id);
  assert.equal(mine.remote, true);
  assert.equal(mine.revenged, true);
  assert.equal(merged[0].foeId, 'other', '최근 것부터');
});

test('복수전 보상 — 보통 원정보다 두둑하고 범위가 게임 경제에 맞는다', () => {
  const r = LG.revengeReward(2500, () => 0.5);
  const e = LG.expeditionReward(2500, () => 0.5);
  assert.ok(r.gold > e.gold, `금 ${r.gold} > ${e.gold}`);
  assert.ok(r.food > e.food);
  assert.ok(r.fame > e.fame, '명성 보너스');
  assert.ok(r.merit > e.merit);
  assert.ok(r.gold >= 200 && r.gold <= 600, `금 ${r.gold}`);
  assert.ok(r.food >= 300 && r.food <= 900, `군량 ${r.food}`);
  assert.ok(r.fame >= 5 && r.fame <= 7);
  assert.ok(r.merit >= 60 && r.merit <= 90);
  // 약한 상대라도 바닥은 지킨다
  const weak = LG.revengeReward(0, () => 0.5);
  assert.ok(weak.gold >= 100);
});

test('시각 표기 — 방금·시간 전·일 전', () => {
  const now = at('2026-12-15T09:00:00+09:00');
  assert.equal(LG.agoLabel(now - 5 * 60 * 1000, now), '방금');
  assert.equal(LG.agoLabel(now - 3 * 3600 * 1000, now), '3시간 전');
  assert.equal(LG.agoLabel(now - 3 * 86400000, now), '3일 전');
  assert.equal(LG.agoLabel(0, now), '');
});

/* ---------- 엔진 ---------- */
test('한 판 결과 — 이번 주 기록과 복수전 명단에 함께 남는다', () => {
  const s = newGame(93);
  const now = Date.now(); // 이번 주 안에서 한 판씩 남긴다 — 주 경계를 넘어가면 기록이 0으로 돌아가므로 실제 시계의 이번 주를 쓴다
  const foe = FOE();
  const first = E.legionNoteResult(s, { kind: 'expedition', win: false, foe, nowMs: now });
  assert.deepEqual({ w: first.weekly.wins, l: first.weekly.losses }, { w: 0, l: 1 });
  assert.equal(first.vendettas.length, 1, '지면 명단에 남는다');
  assert.equal(first.vendettas[0].kind, 'challenge');
  assert.equal(first.avenged, false);

  const second = E.legionNoteResult(s, { kind: 'expedition', win: true, foe, nowMs: now });
  assert.deepEqual({ w: second.weekly.wins, l: second.weekly.losses }, { w: 1, l: 1 });
  assert.equal(second.avenged, true, '되갚으면 복수 완료');
  assert.equal(second.vendettas[0].revenged, true);

  // 복수전 승리는 주간 승점 +2
  const third = E.legionNoteResult(s, { kind: 'expedition', win: true, revenge: true, foe, nowMs: now });
  assert.equal(third.weekly.revengeWins, 1);
  assert.equal(LG.weeklyPoints(third.weekly), 3 + 1 + 3 + 2);
  // 습격패는 방어패로 남는다
  const hold = E.legionNoteResult(s, { kind: 'invasion', win: false, foe: LG.normalizeRow(LG.PRESET_LEGIONS[3]), nowMs: now });
  assert.ok(hold.vendettas.some((v) => v.kind === 'defense'));
});

test('주가 바뀌면 이번 주 기록이 0부터 — 전체 전적은 그대로', () => {
  const s = newGame(94);
  const mon = LG.weekStart(Date.now()) + 9 * 3600 * 1000; // 이번 주 월요일 09:00 (실제 시계와 같은 주)
  E.legionNoteResult(s, { kind: 'expedition', win: true, foe: FOE(), nowMs: mon });
  s.legion.records.wins = 7;
  assert.equal(E.legionWeek(s, mon).wins, 1);
  const nextWeek = E.legionWeek(s, mon + 8 * 86400000);
  assert.deepEqual(nextWeek, { key: LG.weekKey(mon + 8 * 86400000), wins: 0, losses: 0, revengeWins: 0 });
  assert.equal(s.legion.records.wins, 7, '전체 전적은 지워지지 않는다');
});

test('옛 저장 호환 — weekly·vendettas 가 없던 세이브도 열린다', () => {
  const s = newGame(95);
  delete s.legion;
  const back = E.deserialize(E.serialize(s));
  assert.ok(back.legion.weekly, '열 때 이번 주 기록이 채워진다');
  assert.equal(back.legion.weekly.wins, 0);
  assert.deepEqual(back.legion.vendettas, []);
  assert.equal(back.legion.weekly.key, LG.weekKey(Date.now()));

  E.legionNoteResult(back, { kind: 'expedition', win: false, foe: FOE(), nowMs: Date.now() });
  const again = E.deserialize(E.serialize(back));
  assert.equal(again.legion.vendettas.length, 1, '명단이 저장에 남는다');
  assert.equal(again.legion.vendettas[0].foe.generals.length > 0, true, '상대 군단 스냅샷도 함께');
  assert.equal(again.legion.weekly.losses, 1);
  // 옛 저장(legion 안에 weekly 조차 없는 모양)도 그대로 열린다
  const old = JSON.parse(E.serialize(back));
  old.legion = { registered: null, records: { wins: 1, losses: 0 } };
  const opened = E.deserialize(JSON.stringify(old));
  assert.equal(opened.legion.records.wins, 1);
  assert.deepEqual(opened.legion.vendettas, []);
});
