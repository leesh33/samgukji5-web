/* 군사 브리핑 — 참모가 매달 지도를 펼쳐 위험과 기회를 두세 줄로 짚고,
 * 그 자리에서 할 수 있는 일을 원탭(바로 실행)으로 잇는다.
 *
 * · 말하는 이는 참모다(지력이 가장 높은 부하 장수, 또는 임명한 참모). 참모가 없으면 군주가 직접 본다.
 * · 줄은 최대 3개(BRIEF_MAX). 급한 것부터 세운다 — 위험(식량·치안·국경)이 기회(등용·출진)보다 앞선다.
 * · 어떤 일이든 실제 명령으로 이어진다: 내정·징병·훈련·등용·포상은 그 성의 가장 나은 장수를 붙여
 *   바로 실행하고, 교역·출진처럼 고를 것이 남은 일은 그 화면을 연다.
 * · 준비되지 않은 일(행동력·금·장수 부족)은 왜 안 되는지 함께 적어 보낸다. */
import * as E from './engine.js';

export const BRIEF_MAX = 3;
export const BRIEF_URGENT_ORDER = { bad: 0, warn: 1, good: 2 };

const fmt = (n) => Number(n || 0).toLocaleString('ko-KR');
const own = (state) => E.factionCities(state, state.playerId);

/* ---------- 일 하나를 만드는 틀 ---------- */
function cmdItem(state, cityId, cmd, meta) {
  const officer = E.bestOfficer(state, cityId, E.COMMANDS[cmd].stat);
  const chk = officer ? E.canCommand(state, cmd, cityId, officer.id) : { ok: false, why: '이번 달에 움직일 수 있는 장수가 없습니다.' };
  return {
    id: `cmd:${cmd}:${cityId}`, kind: 'cmd', tone: meta.tone, icon: meta.icon,
    text: meta.text, priority: meta.priority,
    cost: `행동력 ${E.commandCost(cmd)}`,
    ready: !!chk.ok, why: chk.ok ? '' : chk.why,
    action: { kind: 'cmd', cmd, city: cityId, officer: officer ? officer.id : null },
    officerKo: officer ? officer.ko : '',
  };
}

function specialItem(state, cityId, kind, meta) {
  const chk = E.specialCheck(state, kind, cityId);
  const sp = E.SPECIALS[kind];
  const cost = [sp.gold ? `금 ${fmt(sp.gold)}` : '', sp.food ? `식량 ${fmt(sp.food)}` : ''].filter(Boolean).join(' · ');
  return {
    id: `special:${kind}:${cityId}`, kind: 'special', tone: meta.tone, icon: meta.icon,
    text: meta.text, priority: meta.priority,
    cost: `행동력 ${sp.ap}${cost ? ' · ' + cost : ''}`,
    ready: !!chk.ok, why: chk.ok ? '' : chk.why,
    action: { kind: 'special', special: kind, city: cityId },
  };
}

function tradeItem(state, cityId, amount, meta) {
  const buy = Math.max(E.TRADE_UNIT, Math.round(Number(amount) / E.TRADE_UNIT) * E.TRADE_UNIT);
  const chk = E.tradeCheck(state, cityId, 'buy', buy);
  const q = E.tradeQuote(state, 'buy', buy);
  return {
    id: `trade:${cityId}:${buy}`, kind: 'trade', tone: meta.tone, icon: meta.icon,
    text: meta.text, priority: meta.priority,
    lead: `${E.cityName(cityId)}에서`,
    cost: `행동력 ${E.TRADE_AP} · 금 ${fmt(q.gold)}`,
    ready: !!chk.ok, why: chk.ok ? '' : chk.why,
    detail: `식량 ${fmt(q.food)}`,
    action: { kind: 'trade', city: cityId, buy },
  };
}

function marchItem(state, fromCityId, toCityId, meta) {
  const gens = E.generalsInCity(state, fromCityId).filter((g) => !g.acted && !g.captive);
  const ready = gens.length > 0 && state.actionPoints >= 1;
  return {
    id: `march:${fromCityId}:${toCityId}`, kind: 'march', tone: meta.tone, icon: meta.icon,
    text: meta.text, priority: meta.priority,
    lead: `${E.cityName(fromCityId)}에서`,
    cost: `행동력 1 · 장수 ${gens.length}명`,
    ready, why: ready ? '' : (gens.length ? '행동력이 부족합니다.' : '이 성에 움직일 장수가 없습니다.'),
    action: { kind: 'march', city: fromCityId, target: toCityId },
  };
}

/* ---------- 위험과 기회를 모은다 ---------- */
function collect(state) {
  const me = state.playerId;
  const list = [];
  const cities = own(state);
  if (!cities.length) return list;

  /* 1. 군량 — 석 달치가 안 되는 성 */
  for (const c of cities) {
    if (!E.foodShortage(state, c.id, 3)) continue;
    const upkeep = Math.max(1, E.foodUpkeepOf(c.troops));
    const months = Math.floor(c.food / upkeep);
    const text = `${E.cityName(c.id)}의 군량이 ${months}달치뿐입니다 — 병사 ${fmt(c.troops)}명이 굶으면 성이 흔들립니다.`;
    if (c.gold >= 400) list.push(tradeItem(state, c.id, 300, { tone: 'bad', icon: '🌾', priority: 100, text }));
    else list.push(cmdItem(state, c.id, 'agri', { tone: 'bad', icon: '🌾', priority: 98, text }));
    break;
  }

  /* 2. 치안 — 민란과 방어가 걸린 성 */
  const shaky = cities.filter((c) => c.order < 55).sort((a, b) => a.order - b.order)[0];
  if (shaky) {
    const text = `${E.cityName(shaky.id)}의 치안이 ${shaky.order}입니다 — 방어가 ${E.cityDefOf(state, shaky.id)}까지 떨어졌습니다.`;
    const item = cmdItem(state, shaky.id, 'order', { tone: 'warn', icon: '🛡', priority: 92, text });
    list.push(item.ready || item.action.officer ? item : specialItem(state, shaky.id, 'patrol', { tone: 'warn', icon: '🛡', priority: 91, text }));
  }

  /* 3. 국경 — 적이 맞닿은 성의 수비가 얇다 */
  let danger = null;
  for (const c of cities) {
    const def = E.cityPower(state, c.id, true);
    for (const en of E.adjacentEnemies(state, c.id)) {
      const foe = E.cityPower(state, en, false);
      const ratio = def / Math.max(1, foe);
      if (ratio < 0.95 && (!danger || ratio < danger.ratio)) danger = { c, en, def, foe, ratio };
    }
  }
  if (danger && danger.c.id !== shaky?.id) {
    const { c, en, def, foe } = danger;
    const text = `${E.cityName(en)}의 전력이 ${fmt(foe)}인데 ${E.withJosa(E.cityName(c.id), '은')} 수비 ${fmt(def)}뿐입니다.`;
    const draft = cmdItem(state, c.id, 'draft', { tone: 'bad', icon: '⚔', priority: 88, text });
    if (draft.ready) list.push(draft);
    else list.push(cmdItem(state, c.id, 'train', { tone: 'bad', icon: '⚔', priority: 87, text }));
  }

  /* 4. 기회 — 재야 명장이 우리 성에 있다 */
  let free = null;
  for (const c of cities) {
    for (const g of E.freeGeneralsInCity(state, c.id)) {
      const t = E.generalOf(state, g.id);
      const total = (t.lead || 0) + (t.war || 0) + (t.int || 0);
      if (!free || total > free.total) free = { cityId: c.id, t, total };
    }
  }
  if (free && free.total >= 210) {
    const t = free.t;
    list.push(cmdItem(state, free.cityId, 'hire', {
      tone: 'good', icon: '👤', priority: 74,
      text: `${E.cityName(free.cityId)}에 ${E.withJosa(t.ko, '이')} 재야로 있습니다 (통 ${t.lead} · 무 ${t.war} · 지 ${t.int}) — 등용해 볼 만합니다.`,
    }));
  }

  /* 5. 충성 — 떠날 만한 장수 */
  const nearLeave = E.factionGenerals(state, me)
    .filter((g) => g.id !== state.factions[me].lord && (g.loyalty || 0) < 55)
    .sort((a, b) => (a.loyalty || 0) - (b.loyalty || 0))[0];
  if (nearLeave && nearLeave.city) {
    const t = E.generalOf(state, nearLeave.id);
    list.push(cmdItem(state, nearLeave.city, 'reward', {
      tone: 'warn', icon: '🎖', priority: 70,
      text: `${t.ko}의 충성이 ${nearLeave.loyalty}입니다 — 오래 두면 성을 떠납니다.`,
    }));
  }

  /* 6. 금 — 곳간이 얇다 */
  const gold = E.factionGold(state, me);
  if (gold < 500) {
    const lowest = cities.slice().sort((a, b) => a.comm - b.comm)[0];
    list.push(cmdItem(state, lowest.id, 'comm', {
      tone: 'warn', icon: '💰', priority: 62,
      text: `곳간의 금이 ${fmt(gold)}뿐입니다 — 급료를 감당하기 빠듯합니다.`,
    }));
  }

  /* 7. 기회 — 수비가 허술한 적 성 */
  let chance = null;
  for (const c of cities) {
    const atk = E.cityPower(state, c.id, false);
    for (const en of E.adjacentEnemies(state, c.id)) {
      const def = E.cityPower(state, en, true);
      const ratio = atk / Math.max(1, def);
      if (ratio > 1.4 && (!chance || ratio > chance.ratio)) chance = { c, en, def, atk, ratio };
    }
  }
  if (chance && !danger) {
    const { c, en, def } = chance;
    list.push(marchItem(state, c.id, en, {
      tone: 'good', icon: '🚩', priority: 52,
      text: `${E.cityName(en)}의 수비가 ${fmt(def)}뿐입니다 — ${E.cityName(c.id)}에서 치면 이길 만합니다.`,
    }));
  }

  /* 8. 남은 행동력 — 닦아 둘 때 */
  if (state.actionPoints >= 2) {
    const idle = cities.slice().sort((a, b) => (a.agri + a.comm + a.water) - (b.agri + b.comm + b.water))[0];
    list.push(cmdItem(state, idle.id, idle.agri <= idle.comm ? 'agri' : 'comm', {
      tone: 'good', icon: '⏳', priority: 32,
      text: `행동력이 ${state.actionPoints} 남았습니다 — ${E.cityName(idle.id)}의 내정을 닦아 두면 다음 달이 편합니다.`,
    }));
  }

  /* 9. 임자 없는 보물 */
  const lost = E.lostTreasures(state).length;
  if (lost > 0) {
    const base = cities.slice().sort((a, b) => b.order - a.order)[0];
    list.push(cmdItem(state, base.id, 'search', {
      tone: 'good', icon: '🗝', priority: 22,
      text: `세상에 임자 없는 보물이 ${lost}종 남았습니다 — 탐색으로 찾아볼 만합니다.`,
    }));
  }

  return list;
}

/* ---------- 참모의 브리핑 ---------- */
/* 이번 달에 참모가 짚는 두세 줄. items가 비면 '조용한 달'이다. */
export function militaryBriefing(state) {
  if (!state || !state.playerId || !state.factions || !state.factions[state.playerId]) {
    return { speaker: null, items: [], calm: true, urgent: 0, year: 0, month: 0, turn: 0, line: '' };
  }
  const adv = E.advisorOf(state);
  const lord = E.lordOf(state, state.playerId);
  const speaker = adv
    ? { id: adv.id, ko: adv.ko, int: adv.int, isAdvisor: true }
    : (lord ? { id: lord.id, ko: lord.ko, int: lord.int, isAdvisor: false } : null);

  const all = collect(state).filter((it) => it && it.text);
  // 급한 것(우선순위)부터 — 같은 순위는 먼저 찾은 것
  all.sort((a, b) => b.priority - a.priority || BRIEF_URGENT_ORDER[a.tone] - BRIEF_URGENT_ORDER[b.tone]);
  const items = all.slice(0, BRIEF_MAX);
  const urgent = items.filter((it) => it.tone === 'bad').length;
  const line = items.length
    ? (urgent ? `급한 곳이 ${urgent}군데입니다. 손닿는 데부터 정리하십시오.` : '지금은 크게 급하지 않습니다. 기회를 볼 만합니다.')
    : '지금은 크게 급한 곳이 없습니다. 내정을 닦아 두면 다음 달이 편합니다.';

  return {
    speaker,
    items,
    calm: items.length === 0,
    urgent,
    line,
    year: state.year,
    month: state.month,
    turn: state.turn,
    // 방금 지난달을 마감하며 돌린 자동 내정 결과도 함께 보여 준다(턴이 바뀌면 한 턴 전 것이다)
    autoDev: state.autoDev && state.autoDev.last && state.autoDev.last.turn >= state.turn - 1 ? state.autoDev.last : null,
  };
}

/* 줄 하나를 그 자리에서 실행한다 — 내정·징병·훈련·등용·포상·탐색·순찰·구휼·교역 */
export function runBriefingAction(state, item) {
  const a = item && item.action;
  if (!a) return { ok: false, msg: '지금 할 수 있는 일이 아닙니다.' };
  if (a.kind === 'cmd') {
    if (!a.officer) return { ok: false, msg: '이번 달에 움직일 수 있는 장수가 없습니다.' };
    return E.runCommand(state, a.cmd, { cityId: a.city, officerId: a.officer });
  }
  if (a.kind === 'special') return E.runSpecial(state, a.special, a.city);
  if (a.kind === 'trade') return E.trade(state, a.city, 'buy', a.buy);
  return { ok: false, msg: '이 일은 직접 고르셔야 합니다.' };
}

/* 같은 줄을 다시 찾는다 — 화면을 다시 그릴 때 쓴다 */
export function briefingItemById(state, id) {
  return collect(state).find((it) => it.id === id) || null;
}

/* 이번 달 브리핑을 아직 보여 주지 않았는가 */
export function briefingDue(state) {
  if (!state || !state.playerId) return false;
  if (Number(state.briefingTurn) === Number(state.turn)) return false;
  return !militaryBriefing(state).calm;
}
