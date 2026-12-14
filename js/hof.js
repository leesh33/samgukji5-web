/* 명예의 전당 — 한 회차를 마칠 때마다 이 기기에 남는 영구 기록
 *
 * 세이브(samguk5.auto / samguk5.slot1~3)·열전 도감(samguk5.codex)과는 별개의 기록이다.
 *   · 천하통일 · 은퇴 · 멸망을 배지로 구분해 남긴다(전당은 통일 기록을 먼저 보여 준다)
 *   · 기록마다 그 판의 엔딩 연표(거병 → 함락·천도·연의·대첩·멸망 → 종막)를 통째로 보관한다
 *   · 새 게임을 시작하거나 세이브를 지워도 남는다(localStorage `samguk5.hof`)
 *
 * 저장 모양
 *   { v: 1, records: [ { id, type, badge, scenarioId, lordKo, year, month, turns,
 *                        gradeKo, score, top: [이름…], at, chronicle: { … } } ] }
 *
 * DOM 을 쓰지 않는다 — node 테스트가 그대로 부를 수 있다.
 */
import { endingChronicle } from './engine.js';

export const HOF_KEY = 'samguk5.hof';
export const HOF_VERSION = 1;
export const HOF_MAX = 30;

/* 정렬 — 전당은 '점수'를 기본으로 본다 */
export const HOF_SORTS = [
  { id: 'score', ko: '점수' },
  { id: 'fast', ko: '빠른 통일' },
  { id: 'recent', ko: '최근' },
];
export const HOF_DEFAULT_SORT = 'score';

const TYPE_RANK = { victory: 0, retire: 1, defeat: 2 };
const typeRank = (t) => (TYPE_RANK[t] != null ? TYPE_RANK[t] : 3);

/* ---------- 저장소 ---------- */
/* localStorage 가 없는 곳(node 테스트·아주 오래된 웹뷰)에서도 죽지 않도록 메모리로 대신한다 */
let memoryStore = null;
function store() {
  try {
    const s = globalThis.localStorage;
    if (s && typeof s.getItem === 'function' && typeof s.setItem === 'function') return s;
  } catch (e) { /* 사파리 프라이빗 모드 등 */ }
  if (!memoryStore) {
    const map = new Map();
    memoryStore = {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => { map.set(k, String(v)); },
      removeItem: (k) => { map.delete(k); },
    };
  }
  return memoryStore;
}

export function blank() {
  return { v: HOF_VERSION, records: [] };
}

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : d);
const str = (v, d = '') => (typeof v === 'string' ? v : d);

/* 저장된 기록 한 건을 읽을 수 있는 모양으로 맞춘다 — 깨졌으면 null */
function normalizeRecord(r) {
  if (!r || typeof r !== 'object') return null;
  const id = str(r.id);
  if (!id) return null;
  const c = r.chronicle && typeof r.chronicle === 'object' ? r.chronicle : {};
  const timeline = Array.isArray(c.timeline) ? c.timeline : [];
  return {
    id,
    type: ['victory', 'retire', 'defeat'].includes(r.type) ? r.type : 'defeat',
    badge: str(r.badge),
    mark: str(r.mark, '·'),
    endingKo: str(r.endingKo, '종막'),
    scenarioId: str(r.scenarioId),
    scenarioName: str(r.scenarioName),
    factionId: str(r.factionId),
    factionName: str(r.factionName),
    factionMark: str(r.factionMark),
    lordKo: str(r.lordKo),
    year: num(r.year),
    month: num(r.month),
    turns: num(r.turns),
    gradeKo: str(r.gradeKo),
    gradeMark: str(r.gradeMark, '·'),
    gradeLine: str(r.gradeLine),
    score: Math.max(0, Math.min(100, num(r.score))),
    winRate: Math.max(0, Math.min(100, num(r.winRate))),
    fame: num(r.fame),
    office: str(r.office),
    cities: num(r.cities),
    generals: num(r.generals),
    troops: num(r.troops),
    top: Array.isArray(r.top) ? r.top.filter((x) => typeof x === 'string').slice(0, 3) : [],
    at: str(r.at),
    chronicle: {
      headline: str(c.headline),
      span: c.span && typeof c.span === 'object' ? c.span : null,
      stats: c.stats && typeof c.stats === 'object' ? c.stats : null,
      grade: c.grade && typeof c.grade === 'object' ? c.grade : null,
      topGenerals: Array.isArray(c.topGenerals) ? c.topGenerals.slice(0, 3) : [],
      timeline: timeline
        .filter((e) => e && typeof e === 'object' && str(e.text))
        .slice(0, 120)
        .map((e) => ({
          k: str(e.k, 'city'),
          kindKo: str(e.kindKo, '기록'),
          when: str(e.when),
          month: num(e.month),
          ko: str(e.ko),
          text: str(e.text),
          troops: e.troops && typeof e.troops === 'object'
            ? { attack: num(e.troops.attack), defend: num(e.troops.defend) }
            : null,
          great: !!e.great,
        })),
    },
  };
}

export function read() {
  const s = store();
  let raw = null;
  try { raw = s.getItem(HOF_KEY); } catch (e) { raw = null; }
  if (!raw) return blank();
  let obj = null;
  try { obj = JSON.parse(raw); } catch (e) { obj = null; }
  if (!obj || typeof obj !== 'object') return blank();
  const out = blank();
  const list = Array.isArray(obj.records) ? obj.records : [];
  out.records = list.map(normalizeRecord).filter(Boolean).slice(0, HOF_MAX);
  return out;
}

export function write(h) {
  const out = h && typeof h === 'object' ? h : blank();
  out.v = HOF_VERSION;
  out.records = Array.isArray(out.records) ? out.records.slice(0, HOF_MAX) : [];
  try { store().setItem(HOF_KEY, JSON.stringify(out)); } catch (e) { /* 저장 공간 부족 */ }
  return out;
}

/* 전당을 통째로 지운다 — 시험·초기화용 */
export function clear() {
  try { store().removeItem(HOF_KEY); } catch (e) { /* 무시 */ }
  return blank();
}

/* 같은 판을 두 번 남기지 않기 위한 이름표 — 판(seed)·시나리오·군주·끝난 달 */
export function signatureOf(state) {
  const c = endingChronicle(state);
  if (!c || c.ending.type === 'none') return '';
  return [c.ending.type, c.scenario.id, c.faction.id, num(state.seed), c.stats.turns, c.stats.year, c.stats.month].join('|');
}

function compactChronicle(c) {
  return {
    headline: c.headline,
    span: c.span,
    stats: c.stats,
    grade: c.grade,
    topGenerals: c.topGenerals.map((g) => ({ id: g.id, ko: g.ko, merit: g.merit, rankKo: g.rankKo, arms: g.arms })),
    timeline: c.timeline.slice(0, 120),
  };
}

/* 한 회차를 전당에 남긴다 — 이미 남은 판이면 쓰지 않고 그 기록을 돌려준다 */
export function record(state, opts = {}) {
  const c = endingChronicle(state);
  if (!c || c.ending.type === 'none') return { ok: false, why: 'no-ending', entry: null };
  const id = signatureOf(state);
  const h = read();
  const dup = h.records.find((r) => r.id === id);
  if (dup) return { ok: false, duplicate: true, entry: dup, count: h.records.length };
  const entry = {
    id,
    type: c.ending.type,
    badge: c.ending.badge,
    mark: c.ending.mark,
    endingKo: c.ending.ko,
    scenarioId: c.scenario.id,
    scenarioName: c.scenario.name,
    factionId: c.faction.id,
    factionName: c.faction.name,
    factionMark: c.faction.mark,
    lordKo: c.lord.ko,
    year: c.stats.year,
    month: c.stats.month,
    turns: c.stats.turns,
    gradeKo: c.grade.ko,
    gradeMark: c.grade.mark,
    gradeLine: c.grade.line,
    score: c.grade.score,
    winRate: c.stats.winRate,
    fame: c.stats.fame,
    office: c.stats.office,
    cities: c.stats.cities,
    generals: c.stats.generals,
    troops: c.stats.troops,
    top: c.topGenerals.map((g) => g.ko),
    at: str(opts.at) || new Date().toISOString(),
    chronicle: compactChronicle(c),
  };
  h.records.unshift(entry);
  if (h.records.length > HOF_MAX) h.records = h.records.slice(0, HOF_MAX);
  write(h);
  return { ok: true, entry, count: h.records.length };
}

/* 목록 — sort: score(기본) · fast · recent. 통일 기록이 앞에 선다 */
export function list(opts = {}) {
  const sort = HOF_SORTS.some((s) => s.id === opts.sort) ? opts.sort : HOF_DEFAULT_SORT;
  const rows = read().records.slice();
  const byAt = (a, b) => String(b.at || '').localeCompare(String(a.at || ''));
  if (sort === 'fast') {
    rows.sort((a, b) => (typeRank(a.type) - typeRank(b.type)) || (a.turns - b.turns) || (b.score - a.score) || byAt(a, b));
  } else if (sort === 'recent') {
    rows.sort(byAt);
  } else {
    rows.sort((a, b) => (typeRank(a.type) - typeRank(b.type)) || (b.score - a.score) || (a.turns - b.turns) || byAt(a, b));
  }
  return rows;
}

export function detail(id) {
  return read().records.find((r) => r.id === String(id)) || null;
}

/* 전당 머리말 — 기록 수 · 통일 수 · 최고 점수 */
export function stats() {
  const rows = read().records;
  const victories = rows.filter((r) => r.type === 'victory').length;
  const best = rows.reduce((m, r) => (!m || r.score > m.score ? r : m), null);
  return {
    total: rows.length,
    victories,
    retires: rows.filter((r) => r.type === 'retire').length,
    defeats: rows.filter((r) => r.type === 'defeat').length,
    best: best ? { score: best.score, gradeKo: best.gradeKo, gradeMark: best.gradeMark, lordKo: best.lordKo } : null,
    lastAt: rows.length ? rows[0].at : '',
  };
}
