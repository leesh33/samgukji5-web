/* 열전 도감 — 회차가 바뀌어도 이 기기에 남는 수집 기록
 *
 * 세이브(samguk5.auto / samguk5.slot1~3)와는 별개의 메타 기록이다.
 *   - 장수: 아군으로 등용했거나(처음부터 우리 세력이었던 장수 포함), 전투·일기토에서
 *     맞붙어 보거나, 포로로 잡은 적이 있으면 해금된다.
 *   - 보물: 한 번이라도 손에 넣은 적이 있으면 해금된다.
 * 새 게임을 시작해도, 세이브를 지워도 남는다(localStorage `samguk5.codex`).
 *
 * 저장 모양
 *   { v: 1, runs: 3, lastRun: { scenarioId, factionId, year, month },
 *     generals: { [장수 id]: { how, at } },     how = ally | prisoner | duel | battle
 *     treasures: { [보물 id]: { how, at } } }   how = 탐색 | 순찰 | 상점 | 전리품 …
 *
 * DOM 을 쓰지 않는다 — node 테스트가 그대로 부를 수 있다.
 */
import { GENERALS, GENERAL_BY_ID, TREASURES, TREASURE_BY_ID, SCENARIOS, appearYearOf, specialtiesOf, SPECIALTIES } from './data.js';

export const CODEX_KEY = 'samguk5.codex';
export const CODEX_VERSION = 1;

/* 만난 경로 — 뒤로 갈수록 도감에서 더 값진 기록이다(먼저 만난 기록을 덮는다) */
export const HOW_RANK = { battle: 1, duel: 2, prisoner: 3, ally: 4 };
export const HOW_KO = {
  ally: '아군으로 등용', prisoner: '포로로 잡음', duel: '일기토', battle: '전투에서 조우',
};
export const HOW_MARK = { ally: '아군', prisoner: '포로', duel: '일기토', battle: '조우' };

/* 보물을 얻은 길 */
export const TREASURE_HOW_KO = {
  탐색: '탐색', 순찰: '순찰', 상점: '보물 상인', 전리품: '전리품', 연의: '연의 기록',
  대회: '대회 하사', 영웅전: '영웅전', 포로: '포로가 지닌 것', held: '손에 넣음',
};
/* 보물 종류 표시 */
export const KIND_MARK = { 말: '🐎', 무기: '⚔', 갑옷: '🛡', 서적: '📕', 보물: '👑' };
const KIND_ORDER = ['말', '무기', '갑옷', '서적', '보물'];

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
  return { v: CODEX_VERSION, runs: 0, lastRun: null, generals: {}, treasures: {} };
}

/* 저장된 기록을 읽어 쓸 수 있는 모양으로 맞춘다 — 깨졌으면 빈 도감 */
export function read() {
  const s = store();
  let raw = null;
  try { raw = s.getItem(CODEX_KEY); } catch (e) { raw = null; }
  if (!raw) return blank();
  let obj = null;
  try { obj = JSON.parse(raw); } catch (e) { obj = null; }
  if (!obj || typeof obj !== 'object') return blank();
  const out = blank();
  out.v = CODEX_VERSION;
  out.runs = Math.max(0, Math.trunc(Number(obj.runs) || 0));
  if (obj.lastRun && typeof obj.lastRun === 'object') {
    out.lastRun = {
      scenarioId: String(obj.lastRun.scenarioId || ''),
      factionId: String(obj.lastRun.factionId || ''),
      year: Number(obj.lastRun.year) || 0,
      month: Number(obj.lastRun.month) || 0,
    };
  }
  const gens = obj.generals && typeof obj.generals === 'object' ? obj.generals : {};
  for (const [gid, rec] of Object.entries(gens)) {
    if (!GENERAL_BY_ID[gid] || !rec || typeof rec !== 'object') continue;
    const how = HOW_RANK[rec.how] ? rec.how : 'battle';
    out.generals[gid] = { how, at: String(rec.at || '') };
  }
  const trs = obj.treasures && typeof obj.treasures === 'object' ? obj.treasures : {};
  for (const [tid, rec] of Object.entries(trs)) {
    if (!TREASURE_BY_ID[tid] || !rec || typeof rec !== 'object') continue;
    out.treasures[tid] = { how: String(rec.how || 'held'), at: String(rec.at || '') };
  }
  return out;
}

export function write(codex) {
  const c = codex && typeof codex === 'object' ? codex : blank();
  try { store().setItem(CODEX_KEY, JSON.stringify(c)); } catch (e) { /* 저장 공간 부족 */ }
  return c;
}

/* 도감을 통째로 지운다 — 시험·초기화용 */
export function clear() {
  try { store().removeItem(CODEX_KEY); } catch (e) { /* 무시 */ }
  return blank();
}

/* ---------- 기록 ---------- */
const stampOf = (meta = {}) => {
  const y = Math.trunc(Number(meta.year) || 0);
  const m = Math.trunc(Number(meta.month) || 0);
  return y && m ? `${y}년 ${m}월` : '';
};

/* 한 장수의 기록을 남기거나 올린다. 새로 들어왔거나 더 값진 경로로 바뀌면 true */
function noteGeneral(c, gid, how, at) {
  if (!GENERAL_BY_ID[gid]) return false;
  const cur = c.generals[gid];
  if (!cur) { c.generals[gid] = { how, at }; return true; }
  if ((HOW_RANK[how] || 0) > (HOW_RANK[cur.how] || 0)) { cur.how = how; cur.at = at || cur.at; return true; }
  return false;
}

function noteTreasure(c, tid, how, at) {
  if (!TREASURE_BY_ID[tid]) return false;
  const cur = c.treasures[tid];
  if (cur) return false;
  c.treasures[tid] = { how: String(how || 'held'), at };   // 처음 손에 넣은 순간을 남긴다
  return true;
}

/* 장수를 만났다 — 여러 명을 한 번에 */
export function meetMany(gids, how, meta = {}) {
  const list = Array.isArray(gids) ? gids : [];
  if (!list.length) return 0;
  const c = read();
  const at = stampOf(meta);
  let n = 0;
  for (const gid of list) if (noteGeneral(c, gid, how, at)) n++;
  // 새 기록이 없으면 쓰지 않는다(전투마다 localStorage 를 두드리지 않게)
  if (n) write(c);
  return n;
}

export function meet(gid, how, meta = {}) {
  return meetMany([gid], how, meta) ? true : false;
}

/* 보물을 손에 넣었다 */
export function hold(tid, how, meta = {}) {
  const c = read();
  const ok = noteTreasure(c, tid, how, stampOf(meta));
  if (ok) write(c);
  return ok;
}

/* 회차를 하나 셈한다 — 새 게임을 시작할 때 한 번 */
export function noteRun(meta = {}) {
  const c = read();
  c.runs = (c.runs || 0) + 1;
  c.lastRun = {
    scenarioId: String(meta.scenarioId || ''),
    factionId: String(meta.factionId || ''),
    year: Math.trunc(Number(meta.year) || 0),
    month: Math.trunc(Number(meta.month) || 0),
  };
  write(c);
  return c.runs;
}

/* ---------- 지금 세이브에서 도감 채우기 ----------
 * 아군 장수(등용·시작 세력)와 손에 넣은 보물은 세이브에서 바로 읽어 낸다.
 * 전투·일기토 조우와 포로는 ui 가 그 순간 meetMany 로 남긴다. */
export function harvest(state, meta = {}) {
  if (!state || !state.generals) return { generals: 0, treasures: 0 };
  const c = read();
  const at = stampOf(meta.year != null ? meta : state);
  let gn = 0;
  let tn = 0;
  for (const g of Object.values(state.generals)) {
    if (!g || g.dead || g.captive) continue;
    if (g.faction !== state.playerId) continue;
    if (noteGeneral(c, g.id, 'ally', at)) gn++;
  }
  // 보물 — 얻은 순간의 기록(treasureLog)이 있으면 그 길과 때를 쓰고, 없으면 지닌 것만 센다
  const log = Array.isArray(state.treasureLog) ? state.treasureLog : [];
  for (const e of log) {
    if (!e || !TREASURE_BY_ID[e.id]) continue;
    if (noteTreasure(c, e.id, TREASURE_HOW_KO[e.how] ? e.how : 'held', String(e.at || at))) tn++;
  }
  const owned = state.treasures && Array.isArray(state.treasures.owned) ? state.treasures.owned : [];
  for (const tid of owned) if (noteTreasure(c, tid, 'held', at)) tn++;
  if (gn || tn) write(c);
  return { generals: gn, treasures: tn };
}

/* ---------- 수집률 ---------- */
export function stats() {
  const c = read();
  const gotG = Object.keys(c.generals).length;
  const gotT = Object.keys(c.treasures).length;
  const totG = GENERALS.length;
  const totT = TREASURES.length;
  return {
    generals: { got: gotG, total: totG, pct: totG ? Math.round((gotG / totG) * 100) : 0 },
    treasures: { got: gotT, total: totT, pct: totT ? Math.round((gotT / totT) * 100) : 0 },
    runs: c.runs || 0,
    lastRun: c.lastRun,
  };
}

/* ---------- 장수 한 명 ---------- */
/* 역사 세력 — 가장 이른 시나리오에서 그 장수를 거느린 세력 (없으면 재야) */
const HIST = (() => {
  const map = {};
  for (const s of [...SCENARIOS].sort((a, b) => a.year - b.year)) {
    for (const f of s.factions) {
      for (const gid of (f.generals || [])) {
        if (!map[gid]) map[gid] = { id: f.id, name: f.name, color: f.color || '#8a7a5a', year: s.year };
      }
    }
  }
  return map;
})();

export function historyFactionOf(gid) {
  return HIST[gid] || null;
}

/* 지금 세이브에서의 처지 — 아군 · 적군 · 재야 · 미등장 · 전사 */
export function standingOf(state, gid) {
  if (!state || !state.generals) return 'none';
  const g = state.generals[gid];
  if (g && g.dead) return 'gone';
  if (!g) return 'unseen';
  if (g.faction === state.playerId) return g.captive ? 'enemy' : 'mine';
  if (g.faction) return 'enemy';
  const y = Number(state.year) || 0;
  return y && appearYearOf(gid) > y ? 'unseen' : 'free';
}

export const STANDING_KO = { mine: '아군', enemy: '적군', free: '재야', unseen: '미등장', gone: '전사', none: '기록 없음' };
export const STANDING_MARK = { mine: '아군', enemy: '적', free: '재야', unseen: '미등장', gone: '전사', none: '' };

const STAT_KEYS = [['lead', '통솔'], ['war', '무력'], ['int', '지력'], ['pol', '정치'], ['cha', '매력']];
const TOP_FLAVOR = {
  lead: '군을 다스리는 힘', war: '앞장서는 무용', int: '상대를 읽는 꾀',
  pol: '살림을 꾸리는 솜씨', cha: '사람을 끄는 인망',
};

/* 손으로 쓴 열전 — 이름난 장수 */
const BIO = {
  cao_cao: '한실의 신하로 시작해 천자를 모시고 북방을 통일한 위의 군주. 적의 등도 아끼지 않고 썼다.',
  xiahou_dun: '조조의 일족으로 어려운 싸움마다 선봉에 섰다. 한쪽 눈을 잃고도 물러서지 않았다.',
  xiahou_yuan: '사슴을 쫓는다는 말로 군을 몰아 서량을 평정한 조조의 오른팔.',
  cao_ren: '성을 지키는 데 둘째가 없다는 조조의 일족. 성벽을 등지고 끝까지 버텼다.',
  zhang_liao: '여포의 밑에서 조조로 옮겨 합비에서 오군을 무너뜨린 위의 명장.',
  xu_huang: '조조가 “옛 명장에 견줄 만하다”고 한 장수. 늘 군율을 먼저 세웠다.',
  dian_wei: '조조를 지키는 호위의 장수. 완성에서 주인을 피신시키고 혼자 적진을 막았다.',
  xu_chu: '소와 싸워 끌어당겼다는 힘센 호위. 조조 곁을 한 번도 떠나지 않았다.',
  xun_yu: '조조의 참모로 천자를 모시는 계책을 세운 왕좌의 책사. 청렴하기로 이름났다.',
  xun_you: '관도에서 허유의 투항을 받아들일 때를 짚어 준 책사. 계책이 날카로웠다.',
  guo_jia: '짧은 삶 동안 조조의 판단을 여러 번 바꿔 놓은 책사. 조조가 가장 아꼈다.',
  cheng_yu: '조조의 참모로 열 명의 장수를 이끄는 것과 같다는 평가를 받았다.',
  sima_yi: '제갈량의 북벌을 끝까지 버티며 막아 낸 위의 대도독. 참을 줄 아는 승부사.',
  jia_xu: '여포·장수·조조를 차례로 거치며 살아남은 책사. 늘 이기는 쪽을 골랐다.',
  zhang_he: '원소의 장수에서 조조의 장수로 옮겨 촉의 북벌을 막아 세운 명장.',
  liu_bei: '짚신을 엮어 팔던 신분에서 촉의 황제까지 오른 군주. 사람을 붙잡는 힘이 있었다.',
  guan_yu: '유비를 끝까지 따르며 만인이 두려워한 장수. 청룡언월도를 들고 오관을 지났다.',
  zhang_fei: '장판교에서 홀로 버티어 조조군을 멈춰 세운 장수. 성미가 불같았다.',
  zhao_yun: '장판파에서 아기를 품고 적진을 뚫고 나온 촉의 호위 장수.',
  zhuge_liang: '삼고초려로 유비를 만나 천하삼분을 그린 촉의 승상. 죽어서도 계책을 남겼다.',
  xu_shu: '유비의 첫 참모로 제갈량을 천거한 뒤 위로 옮겨 간 효자.',
  pang_tong: '봉추라 불린 촉의 책사. 낙봉파에서 짧은 생을 마쳤다.',
  huang_zhong: '정군산에서 하후연을 베어 촉의 승리를 이끈 노장.',
  wei_yan: '유비가 아낀 촉의 장수. 자오곡 길로 장안을 노리자 했으나 뜻을 이루지 못했다.',
  fa_zheng: '유비가 가장 신임한 촉의 책사. 한중을 얻은 계책이 그의 손에서 나왔다.',
  yan_yan: '유장의 장수로 성을 굳게 지키다 항복한 뒤 촉의 노장으로 이름을 남겼다.',
  ma_dai: '마초의 일족으로 촉에 들어가 남만과 북벌에서 활약한 장수.',
  sun_jian: '동탁을 쫓아 낙양에 먼저 들어간 오의 아버지. 호랑이라 불렸다.',
  sun_ce: '짧은 시간에 강동을 평정한 오의 작은 호랑이. 원술의 밑을 벗어나 스스로 섰다.',
  sun_quan: '아버지와 형이 세운 강동을 지켜 오의 황제가 된 군주. 사람을 알아보는 눈이 있었다.',
  zhou_yu: '적벽에서 조조의 대군을 불로 무너뜨린 오의 도독. 음악에도 밝았다.',
  lu_su: '유비와 손을 잡아 조조를 막자는 큰 판을 그린 오의 참모.',
  lu_meng: '형주를 되찾아 관우를 사로잡은 오의 도독. 손에서 책을 놓지 않았다.',
  lu_xun: '이릉에서 유비의 대군을 불태운 오의 젊은 도독.',
  huang_gai: '적벽에서 거짓 투항으로 불을 지른 오의 노장.',
  taishi_ci: '활을 쏘아 적장의 손을 꿰뚫었다는 오의 명사수.',
  gan_ning: '해적 출신에서 오의 수군을 이끄는 장수로 자리 잡았다. 백 기병으로 진을 흔들었다.',
  zhou_tai: '몸을 창받이로 삼아 손권을 지킨 오의 장수. 상처투성이로도 버텼다.',
  lu_bu: '천하에 견줄 자 없다는 무력의 장수. 적토마와 방천화극을 지니고도 뜻을 세우지 못했다.',
  chen_gong: '여포를 따르며 조조를 여러 번 몰아붙인 책사. 끝까지 항복하지 않았다.',
  gao_shun: '여포의 부대를 이끌며 무너지지 않았다는 장수. 함진영이라 불렸다.',
  yuan_shao: '사세충공의 집안에서 나와 북방 최대의 세력을 세웠으나 관도에서 무너졌다.',
  yan_liang: '원소의 선봉으로 조조군을 두려움에 떨게 한 장수. 백마에서 목숨을 잃었다.',
  wen_chu: '안량과 함께 원소의 양 날개라 불린 장수. 연진에서 관우에게 죽었다.',
  ju_shou: '원소에게 오래 버티는 계책을 권한 참모. 듣지 않아 관도에서 졌다.',
  tian_feng: '원소에게 싸우지 말라고 간한 참모. 그 말이 맞았으나 먼저 목이 달아났다.',
  shen_pei: '원소의 장수로 성을 굳게 지킨 인물. 심배가 무너져야 성이 열렸다.',
  xu_you: '원소의 군량 창고를 조조에게 알려 준 책사. 관도의 판을 뒤집었다.',
  liu_biao: '형주를 맡아 20여 년을 지킨 군주. 싸우지 않고 지키는 데 능했다.',
  ma_teng: '서량의 군벌로 조조와 겨룬 마초의 아버지. 마지막은 허창에서 끝났다.',
  ma_chao: '서량의 기병을 몰아 조조를 놀라게 한 장수. 뒤에 촉으로 들어가 오호대장군이 되었다.',
  pang_de: '관우와 겨뤄 물러서지 않은 위의 장수. 관을 메고 싸웠다.',
  gongsun_zan: '백마의 장수들로 북방을 누빈 군벌. 유주에서 원소에게 밀렸다.',
  yuan_shu: '옥새를 들고 황제를 칭했다가 모두에게 버림받은 군벌.',
  zhang_lu: '오두미도의 교주로 한중을 다스린 군벌. 조조에게 항복해 땅을 지켰다.',
  tao_qian: '서주를 다스리며 유비에게 땅을 물려준 군주. 백성에게 인망이 두터웠다.',
  kong_rong: '공자의 후손이라 자처한 명사. 지키지 못할 성을 지키려다 목숨을 잃었다.',
  li_jue: '동탁이 무너진 뒤 장안에서 조정을 쥐락펴락한 장수. 난세를 더 어지럽혔다.',
  guo_si: '이각과 함께 장안을 차지한 장수. 끝없는 다툼 끝에 부하에게 죽었다.',
  zhang_jue: '태평도를 열어 황건의 난을 일으킨 우두머리. 병을 고친다는 이름으로 사람을 모았다.',
  huangfu_song: '황건적을 연달아 무너뜨린 한실의 명장. 명성과 인망이 두터웠다.',
  lu_zhi: '한실의 대신으로 황건을 막고 난세를 걱정한 선비. 동탁에게 미움을 샀다.',
  zhu_jun: '한실의 장수로 황건적을 쳐부순 공을 세웠다. 손견·유비와 함께 싸웠다.',
  he_jin: '외척으로 한실의 권력을 쥐었다가 환관에게 죽은 대장군.',
  dong_zhuo: '서량의 군벌로 낙양에 들어가 폐위와 천도를 저지른 인물. 난세의 시작을 열었다.',
  wang_yun: '연환계를 꾸며 동탁을 없앤 사도. 그 뒤의 일은 감당하지 못했다.',
  hua_xiong: '동탁의 장수로 사수관에서 여러 장수를 베었다는 인물.',
  li_ru: '동탁의 참모로 낙양의 재물을 거두고 백성을 옮긴 책사.',
  cao_pi: '조조의 뒤를 이어 한실을 대신해 위를 세운 황제.',
  cao_zhen: '위의 종실로 서량과 촉을 막은 대장군.',
  deng_ai: '길 없는 산을 넘어 성도를 함락시킨 위의 장수. 남의 공을 빼앗겠다는 참언에 죽었다.',
  zhong_hui: '종요의 아들로 촉을 치고 반란을 꾀하다 무너진 위의 재주꾼.',
  yang_hu: '오를 아우처럼 대하라는 유명한 말을 남긴 위의 대장군.',
  du_yu: '오를 무너뜨린 계획을 세우고 결국 오를 항복시킨 위의 장수.',
  sima_shi: '사마의의 뒤를 이어 위의 권력을 이어받은 인물.',
  sima_zhao: '촉을 멸하고 위의 마지막 자리를 차지한 사마씨의 대권.',
  jiang_wei: '제갈량의 뜻을 이어 북벌을 열 번 거듭한 촉의 장수.',
  meng_huo: '남만의 왕으로 일곱 번 잡히고 일곱 번 풀려 마음을 돌린 인물.',
  zhurong: '맹획의 아내이자 남만의 여장군. 축융 서녀라 불렸다.',
  wutugu: '등갑을 두른 남만의 부대를 이끈 왕. 불에 약했다.',
  zhuge_ke: '제갈근의 아들로 오의 대권을 쥐고 북벌을 꾀했으나 실패했다.',
  lu_kang: '이릉에서 유비의 군을 막은 뒤 오의 마지막 국면을 버틴 명장.',
  sun_hao: '오의 마지막 황제. 향락에 빠져 나라를 잃었다.',
  hua_tuo: '온갖 병을 다룬 명의. 수술과 마취로 이름을 남겼다.',
  sima_hui: '앉아서 천하를 논하고 사람을 알아본다는 물경 선생.',
  mi_heng: '온갖 권세가를 욕하며 돌아다닌 명사. 재주만 앞세우다 짧게 살았다.',
  zuo_ci: '술과 기예로 이름을 얻은 방사. 조조를 골탕 먹였다는 이야기가 남았다.',
  yu_ji: '태평도의 도사로 백성을 모았다는 인물. 병을 고친다는 이름을 얻었다.',
  cai_mao: '형주 수군을 이끈 유표의 장수. 뒤에 조조를 따랐다.',
  qiu_liju: '요동을 다스리던 군벌. 조조와 딱 맞서지 않고 지켰다.',
  ta_dun: '흉노의 왕으로 채문희 이야기로 이름이 남은 인물.',
  mulok_daiwang: '남만의 왕으로 제갈량의 남정을 버텼다.',
  mi_zhu: '유비의 처남으로 막대한 재산을 군자금으로 내놓은 인물.',
  mi_fang: '유비의 처남이었으나 형주에서 오에 붙어 촉을 버린 인물.',
  huang_quan: '이릉에서 길이 막혀 위로 넘어가고도 오래 문을 닫았던 촉의 신하.',
  liu_shan: '촉의 마지막 황제. 즐겁다고 답해 나라를 잃었다는 이야기가 남았다.',
  zhang_song: '익주 지도를 팔아 촉에 유비를 불러들였던 인물.',
};

export function bioOf(gid) {
  const g = GENERAL_BY_ID[gid];
  if (!g) return '';
  if (typeof BIO[gid] === 'string' && BIO[gid]) return BIO[gid];
  const fac = historyFactionOf(gid);
  const top = STAT_KEYS.reduce((a, b) => ((g[b[0]] || 0) > (g[a[0]] || 0) ? b : a), STAT_KEYS[0]);
  const sp = specialtiesOf(g).map((id) => (SPECIALTIES[id] ? SPECIALTIES[id].ko : '')).filter(Boolean);
  const head = fac ? `${fac.name}군 소속` : '어느 세력에도 들지 않은';
  const tail = sp.length ? `, 특기 '${sp[0]}'이 버팀목입니다.` : '이 앞섭니다.';
  return `${head} ${g.arms} 장수. ${top[1]} ${g[top[0]]}의 ${TOP_FLAVOR[top[0]]}${tail}`;
}

export function statLine(gid) {
  const g = GENERAL_BY_ID[gid];
  if (!g) return [];
  return STAT_KEYS.map(([key, ko]) => ({ key, ko, val: g[key] || 0 }));
}
export const STAT_LABELS = STAT_KEYS;
export const KIND_LABELS = KIND_ORDER;
export const TREASURE_OF = (tid) => TREASURE_BY_ID[tid] || null;

/* ---------- 목록 ---------- */
/* opts: { state, fac: all|mine|enemy|free|unseen, arms: all|보병|기병|궁병|수군,
          got: all|yes|no, q, limit } */
export function generalRows(state, opts = {}) {
  const c = read();
  const fac = opts.fac || 'all';
  const arms = opts.arms || 'all';
  const got = opts.got || 'all';
  const q = String(opts.q || '').trim();
  const rows = [];
  for (const g of GENERALS) {
    const rec = c.generals[g.id];
    if (got === 'yes' && !rec) continue;
    if (got === 'no' && rec) continue;
    if (arms !== 'all' && g.arms !== arms) continue;
    const standing = standingOf(state, g.id);
    if (fac !== 'all' && standing !== fac) continue;
    if (q && !g.ko.includes(q)) continue;
    rows.push(rowOf(g, rec, standing));
  }
  // 수집한 장수를 먼저, 같은 처지면 능력치 합계 순
  rows.sort((a, b) => (b.got - a.got) || (b.total - a.total));
  return rows;
}

function rowOf(g, rec, standing) {
  const total = (g.lead || 0) + (g.war || 0) + (g.int || 0) + (g.pol || 0) + (g.cha || 0);
  return {
    gid: g.id, ko: g.ko, arms: g.arms, standing,
    standingKo: STANDING_KO[standing] || '',
    got: !!rec, how: rec ? rec.how : '', at: rec ? rec.at : '',
    howKo: rec ? (HOW_KO[rec.how] || '') : '', mark: rec ? (HOW_MARK[rec.how] || '') : '',
    total, facName: (historyFactionOf(g.id) || {}).name || '재야',
  };
}

/* 한 명 — 열전 상세가 쓴다 */
export function generalRow(state, gid) {
  const g = GENERAL_BY_ID[gid];
  if (!g) return null;
  return rowOf(g, read().generals[gid] || null, standingOf(state, gid));
}

/* 필터 칩에 붙일 숫자 — 지금 세이브 기준 */
export function standingCounts(state) {
  const out = { all: 0, mine: 0, enemy: 0, free: 0, unseen: 0, gone: 0, none: 0 };
  for (const g of GENERALS) {
    out.all++;
    const s = standingOf(state, g.id);
    out[s] = (out[s] || 0) + 1;
  }
  return out;
}

export function armsCounts(state, opts = {}) {
  const rows = generalRows(state, { ...opts, limit: 0 });
  const out = { all: rows.length, 보병: 0, 기병: 0, 궁병: 0, 수군: 0 };
  for (const r of rows) out[r.arms] = (out[r.arms] || 0) + 1;
  return out;
}

export function treasureRows(opts = {}) {
  const c = read();
  const got = opts.got || 'all';
  const out = TREASURES.map((tr) => {
    const rec = c.treasures[tr.id];
    if (got === 'yes' && !rec) return null;
    if (got === 'no' && rec) return null;
    return {
      tid: tr.id, ko: tr.ko, kind: tr.kind, mark: KIND_MARK[tr.kind] || '◆',
      bonusText: Object.entries(tr.bonus || {}).map(([k, v]) => {
        const ko = (STAT_KEYS.find((x) => x[0] === k) || [, k])[1];
        return `${ko} +${v}`;
      }).concat(tr.loyal ? [`충성 +${tr.loyal}`] : []).join(' · '),
      desc: tr.desc,
      got: !!rec, how: rec ? rec.how : '', at: rec ? rec.at : '',
      howKo: rec ? (TREASURE_HOW_KO[rec.how] || rec.how) : '',
    };
  }).filter(Boolean);
  // 수집한 보물을 앞에 — 한눈에 모은 것부터 보이게
  out.sort((a, b) => (b.got - a.got));
  return out;
}

/* 보물을 얻는 길 — 도감의 출처 설명 */
export const TREASURE_SOURCES = '탐색 · 순찰 · 포로 처분 · 세력 멸망 · 보물 상인 · 대회 하사 · 영웅전';
