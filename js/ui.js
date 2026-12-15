/* UI — 화면 전환 · 지도 · 내정 · 전술전투 · 일기토 */
import { CITIES, CITY_BY_ID, CITY_SIZES, GENERAL_BY_ID, SCENARIOS, FORMATIONS, REGIONS, FACTION_COLORS, CUSTOM_COLORS, CUSTOM_MARKS, PORTRAIT_HATS, PORTRAIT_BEARDS, PORTRAIT_SKINS, SKILLS, SPECIALTIES, SPECIALTY_ROLES, specialtiesOf, specialtyKo, FORMATION_GROUPS, CORE_FORMATIONS, formationGroup, formationRelation, formationCounterText } from './data.js';
import { formationSVG, drawFormation, DIR_KO } from './formation-art.js';
import * as E from './engine.js';
import * as B from './battle.js';
import { createDuel, duelRound, DUEL_ACTIONS } from './duel.js';
import { portraitURL } from './portrait.js';
import { playActionFx } from './actionfx.js';
import { openLegal } from './legal.js';
import { createMapView } from './mapview.js';
import { sfx, bgm, sound, THEMES } from './audio.js';
import * as Cloud from './sync.js';
import * as SamgukAds from './ads.js';
import * as Legion from './legion.js';
import * as LGC from './legion-core.js';
import * as Brief from './briefing.js';
import * as Codex from './codex.js';
import * as Hof from './hof.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const fmt = (n) => Math.round(n).toLocaleString('ko-KR');
const FALLBACK_SPEC = { ko: '무명', lead: 50, war: 50, int: 50, pol: 50, cha: 50, arms: '보병', skill: 'tongsol', formations: ['eorin'] };
/* 유저 군단 전장에 세운 상대 장수(내 세이브 밖의 장수) — id 가 겹치지 않게 접두사를 붙여 둔다 */
let legionGeneralMap = null;
/* 신군주가 만든 장수까지 포함해 장수 데이터를 찾는다 */
const gd = (id) => (legionGeneralMap && legionGeneralMap[id]) || E.generalOf(game, id) || GENERAL_BY_ID[id] || FALLBACK_SPEC;

const KEYS = { auto: 'samguk5.auto', slot: (i) => `samguk5.slot${i}`, muted: 'samguk5.muted' };

let game = null;
let mapView = null;
let selectedCity = null;
let cityPanelOpen = true; // 성을 고르면 기본으로 펼친 상태
let pendingSetup = null; // 출진 준비
let battle = null;
let battleSel = null;
let battleTileSel = null;        // 탭한 빈 칸 — 지형 유불리를 보여 준다
let battleMode = null;
let battleBusy = false;
let lastBattleResult = null;
let duelCtx = null;
let pendingProvoke = null;   // 적 장수의 일기토 도발 — 답을 기다리는 중
let pendingBattleEvent = null;   // 전투 중 돌발 이벤트 — 선택을 기다리는 중
let tickTimer = null;
let turnPending = false;
let endTurnConfirm = false;      // 행동력이 남은 채 턴 종료를 한 번 눌렀다
let endTurnConfirmAp = 0;
let endTurnConfirmT = null;
let battleGuideOpen = false;     // 전장 진형 상성표는 기본으로 접어 둔다
let currentScenario = null;
let battleSeedCounter = 1;
/* 전투 템포·위임 지휘 — 배속과 성향은 localStorage 에 남겨 다음 전투에도 이어진다 */
let battleSpeed = 1;
let delegateOn = false;
let delegateTrait = 'charge';
let delegateRun = 0;             // 위임 실행 세대 — 중지·재시작 때 예약된 걸음을 무효로 만든다

const battleStore = () => { try { return window.localStorage; } catch (e) { return null; } };
/* 배속이 걸린 시간 — 2배속이면 대기·애니메이션·토스트가 절반 */
const btMs = (ms) => B.scaledMs(ms, battleSpeed);

/* ---------- 화면 ---------- */
function show(id) {
  $$('.screen').forEach((s) => s.classList.toggle('hidden', s.id !== id));
  if (id === 'scr-game') {
    setTimeout(() => mapView && mapView.resize(), 30);
    if (!tickTimer) tickTimer = setInterval(() => { if (game && !$('#scr-game').classList.contains('hidden') && !battle) mapView && mapView.render(); }, 800);
  } else {
    cityCmdGroup = null;
    syncCmdPopover();
  }
}
function toast(msg, ms = 2200) {
  const t = $('#toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('hidden'), ms);
}
function colorOf(fid) { return (game && game.factions[fid] && game.factions[fid].color) || '#777'; }
function fname(fid) { return (game && game.factions[fid] && game.factions[fid].name) || '재야'; }

/* ---------- 타이틀 ---------- */
function titleRand(i, salt = 1) {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function ridge(ctx, w, baseY, amp, color, step, seed, litColor) {
  const pts = [];
  for (let x = -20; x <= w + 20; x += step) {
    const t = x / w;
    const y = baseY
      - Math.abs(Math.sin(t * 5.2 + seed) ) * amp
      - Math.sin(t * 13.7 + seed * 2.1) * amp * 0.35
      - Math.abs(Math.sin(t * 27.3 + seed * 3.7)) * amp * 0.16;
    pts.push([x, y]);
  }
  ctx.beginPath();
  ctx.moveTo(-20, baseY + amp * 2);
  for (const [x, y] of pts) ctx.lineTo(x, y);
  ctx.lineTo(w + 20, baseY + amp * 2);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  if (litColor) {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.strokeStyle = litColor;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function drawTitleArt() {
  const c = $('#title-canvas');
  if (!c) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = c.clientWidth || window.innerWidth;
  const h = c.clientHeight || window.innerHeight;
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  /* --- 하늘: 해 질 녘 --- */
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.72);
  sky.addColorStop(0, '#1a1209');
  sky.addColorStop(0.28, '#422812');
  sky.addColorStop(0.56, '#7d4a1f');
  sky.addColorStop(0.78, '#b87333');
  sky.addColorStop(1, '#d99a52');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h * 0.74);

  // 해 — 왼쪽 위의 큰 빛덩이
  const sunX = w * 0.28, sunY = h * 0.2;
  const sun = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, w * 0.9);
  sun.addColorStop(0, 'rgba(255, 232, 178, 0.95)');
  sun.addColorStop(0.06, 'rgba(255, 210, 140, 0.75)');
  sun.addColorStop(0.22, 'rgba(255, 168, 90, 0.32)');
  sun.addColorStop(0.5, 'rgba(220, 120, 50, 0.12)');
  sun.addColorStop(1, 'rgba(160, 70, 20, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, h * 0.8);

  // 구름 띠
  for (let i = 0; i < 7; i++) {
    const cy = h * (0.1 + i * 0.052) + titleRand(i, 3) * h * 0.02;
    const cw = w * (0.5 + titleRand(i, 5) * 0.8);
    const cx = (titleRand(i, 7) * 1.2 - 0.1) * w;
    const g = ctx.createLinearGradient(cx - cw / 2, cy, cx + cw / 2, cy);
    g.addColorStop(0, 'rgba(255, 214, 160, 0)');
    g.addColorStop(0.4, `rgba(255, 222, 176, ${0.12 + titleRand(i, 9) * 0.1})`);
    g.addColorStop(0.7, `rgba(255, 198, 140, ${0.08 + titleRand(i, 11) * 0.08})`);
    g.addColorStop(1, 'rgba(255, 190, 130, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw / 2, h * (0.008 + titleRand(i, 13) * 0.012), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  /* --- 먼 산맥 4겹 --- */
  const layers = [
    { y: 0.3, amp: 0.07, col: '#7d5230', lit: 'rgba(255, 210, 156, 0.34)', step: 38, seed: 1.2 },
    { y: 0.36, amp: 0.1, col: '#57381f', lit: 'rgba(255, 200, 140, 0.26)', step: 30, seed: 2.7 },
    { y: 0.45, amp: 0.13, col: '#352214', lit: 'rgba(255, 190, 126, 0.2)', step: 22, seed: 4.1 },
    { y: 0.56, amp: 0.17, col: '#1c120b', lit: 'rgba(255, 178, 112, 0.12)', step: 16, seed: 5.6 },
  ];
  for (const L of layers) ridge(ctx, w, h * L.y, h * L.amp, L.col, L.step, L.seed, L.lit);

  // 안개 띠 — 층 사이로 흐르는 빛
  for (const mist of [{ y: 0.34, a: 0.12 }, { y: 0.46, a: 0.16 }, { y: 0.58, a: 0.2 }]) {
    const g = ctx.createLinearGradient(0, h * (mist.y - 0.05), 0, h * (mist.y + 0.08));
    g.addColorStop(0, 'rgba(255, 206, 150, 0)');
    g.addColorStop(0.45, `rgba(255, 196, 140, ${mist.a})`);
    g.addColorStop(1, 'rgba(255, 180, 120, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, h * (mist.y - 0.05), w, h * 0.13);
  }

  /* --- 먼 언덕 위의 요새 --- */
  const fx = w * 0.52, fy = h * 0.215;
  const S = w * 0.17;
  // 절벽
  ctx.beginPath();
  ctx.moveTo(fx - S * 1.35, fy - S * 0.02);
  ctx.lineTo(fx - S * 1.2, fy + S * 0.42);
  ctx.lineTo(fx - S * 0.6, fy + S * 0.7);
  ctx.lineTo(fx + S * 0.7, fy + S * 0.72);
  ctx.lineTo(fx + S * 1.24, fy + S * 0.4);
  ctx.lineTo(fx + S * 1.34, fy - S * 0.04);
  ctx.closePath();
  const cliff = ctx.createLinearGradient(fx - S, fy, fx + S, fy + S * 0.7);
  cliff.addColorStop(0, '#6a4c2c');
  cliff.addColorStop(0.5, '#3c2a19');
  cliff.addColorStop(1, 'rgba(26, 17, 10, 0)');
  ctx.fillStyle = cliff;
  ctx.fill();
  // 절벽 위 바위 이끼
  ctx.beginPath();
  ctx.moveTo(fx - S * 1.34, fy - S * 0.01);
  ctx.lineTo(fx - S * 0.1, fy - S * 0.07);
  ctx.lineTo(fx + S * 1.33, fy - S * 0.03);
  ctx.lineTo(fx + S * 1.3, fy + S * 0.04);
  ctx.lineTo(fx - S * 1.3, fy + S * 0.06);
  ctx.closePath();
  ctx.fillStyle = '#4a4a2c';
  ctx.fill();
  // 바위 결
  ctx.strokeStyle = 'rgba(255, 200, 140, 0.13)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(fx - S * (0.9 - i * 0.16), fy + S * (0.12 + i * 0.1));
    ctx.lineTo(fx + S * (0.8 - i * 0.12), fy + S * (0.14 + i * 0.1));
    ctx.stroke();
  }

  // 성벽
  const wallTop = fy - S * 0.05, wallBot = fy + S * 0.16;
  const wHalf = S * 0.8;
  const wallFace = ctx.createLinearGradient(fx - wHalf, wallTop, fx + wHalf, wallBot);
  wallFace.addColorStop(0, '#c9b189');
  wallFace.addColorStop(0.42, '#95805d');
  wallFace.addColorStop(1, '#463623');
  ctx.fillStyle = wallFace;
  ctx.fillRect(fx - wHalf, wallTop, wHalf * 2, wallBot - wallTop);
  // 성가퀴
  for (let i = 0; i < 9; i += 2) {
    const mw = (wHalf * 2) / 9;
    ctx.fillStyle = '#c0a87e';
    ctx.fillRect(fx - wHalf + i * mw + mw * 0.1, wallTop - S * 0.06, mw * 0.7, S * 0.06);
    ctx.fillStyle = 'rgba(20, 14, 8, 0.32)';
    ctx.fillRect(fx - wHalf + i * mw + mw * 0.1, wallTop - S * 0.015, mw * 0.7, S * 0.015);
  }
  // 성문
  const gw = S * 0.26, gh = S * 0.16;
  ctx.beginPath();
  ctx.moveTo(fx - gw / 2, wallBot);
  ctx.lineTo(fx - gw / 2, wallBot - gh * 0.45);
  ctx.quadraticCurveTo(fx, wallBot - gh * 1.3, fx + gw / 2, wallBot - gh * 0.45);
  ctx.lineTo(fx + gw / 2, wallBot);
  ctx.closePath();
  ctx.fillStyle = 'rgba(14, 9, 5, 0.96)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 208, 140, 0.65)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  const gateGlow = ctx.createRadialGradient(fx, wallBot - gh * 0.35, 0, fx, wallBot - gh * 0.35, S * 0.28);
  gateGlow.addColorStop(0, 'rgba(255, 170, 80, 0.34)');
  gateGlow.addColorStop(1, 'rgba(255, 150, 60, 0)');
  ctx.fillStyle = gateGlow;
  ctx.beginPath(); ctx.arc(fx, wallBot - gh * 0.35, S * 0.28, 0, Math.PI * 2); ctx.fill();

  // 누각
  const keepW = S * 0.48, keepTop = wallTop - S * 0.34;
  const keepG = ctx.createLinearGradient(fx - keepW / 2, keepTop, fx + keepW / 2, wallTop);
  keepG.addColorStop(0, '#d8c199');
  keepG.addColorStop(0.5, '#9d8761');
  keepG.addColorStop(1, '#4a3a26');
  ctx.fillStyle = keepG;
  ctx.fillRect(fx - keepW / 2, keepTop, keepW, wallTop - keepTop + S * 0.03);
  ctx.fillStyle = 'rgba(255, 198, 112, 0.95)';
  for (let i = -1; i <= 1; i++) ctx.fillRect(fx + i * keepW * 0.28 - keepW * 0.05, keepTop + (wallTop - keepTop) * 0.45, keepW * 0.1, keepW * 0.11);
  const roof = (ccx, yy, half, peak, hi, mid, lo) => {
    ctx.beginPath();
    ctx.moveTo(ccx - half, yy);
    ctx.quadraticCurveTo(ccx - half * 0.5, yy - peak * 0.55, ccx - half * 0.05, yy - peak);
    ctx.lineTo(ccx + half * 0.05, yy - peak);
    ctx.quadraticCurveTo(ccx + half * 0.5, yy - peak * 0.55, ccx + half, yy);
    ctx.quadraticCurveTo(ccx + half * 0.4, yy + peak * 0.3, ccx, yy + peak * 0.34);
    ctx.quadraticCurveTo(ccx - half * 0.4, yy + peak * 0.3, ccx - half, yy);
    ctx.closePath();
    const g = ctx.createLinearGradient(ccx - half, yy - peak, ccx + half, yy + peak * 0.3);
    g.addColorStop(0, hi); g.addColorStop(0.5, mid); g.addColorStop(1, lo);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(ccx - half, yy);
    ctx.quadraticCurveTo(ccx - half * 0.5, yy - peak * 0.55, ccx - half * 0.05, yy - peak);
    ctx.lineTo(ccx + half * 0.05, yy - peak);
    ctx.quadraticCurveTo(ccx + half * 0.5, yy - peak * 0.55, ccx + half, yy);
    ctx.strokeStyle = 'rgba(255, 214, 150, 0.8)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  };
  roof(fx, keepTop + S * 0.02, keepW * 0.86, S * 0.2, '#53707c', '#25373f', '#0d1519');
  roof(fx, keepTop - S * 0.13, keepW * 0.5, S * 0.13, '#53707c', '#25373f', '#0d1519');
  // 망루 둘
  for (const tx of [fx - wHalf + S * 0.13, fx + wHalf - S * 0.13]) {
    const tw = S * 0.22, tt = wallTop - S * 0.17;
    const tg = ctx.createLinearGradient(tx - tw / 2, tt, tx + tw / 2, wallBot);
    tg.addColorStop(0, '#cdb68e');
    tg.addColorStop(1, '#4a3a26');
    ctx.fillStyle = tg;
    ctx.fillRect(tx - tw / 2, tt, tw, wallBot - tt - S * 0.02);
    roof(tx, tt + S * 0.01, tw * 0.86, S * 0.12, '#53707c', '#25373f', '#0d1519');
  }
  // 깃발
  for (const [bx, by, col] of [[fx + wHalf * 0.45, wallTop - S * 0.52, '#c04c33'], [fx - wHalf * 0.6, wallTop - S * 0.44, '#3568a8']]) {
    ctx.strokeStyle = 'rgba(20, 12, 6, 0.9)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(bx, by + S * 0.3);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(bx + S * 0.2, by + S * 0.03, bx + S * 0.38, by + S * 0.07);
    ctx.lineTo(bx + S * 0.34, by + S * 0.17);
    ctx.quadraticCurveTo(bx + S * 0.18, by + S * 0.13, bx, by + S * 0.16);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
  }

  /* --- 절벽 아래 물안개 --- */
  const mist2 = ctx.createRadialGradient(fx, fy + S * 0.6, 0, fx, fy + S * 0.6, S * 1.6);
  mist2.addColorStop(0, 'rgba(255, 214, 160, 0.22)');
  mist2.addColorStop(0.6, 'rgba(255, 200, 150, 0.08)');
  mist2.addColorStop(1, 'rgba(255, 190, 140, 0)');
  ctx.fillStyle = mist2;
  ctx.beginPath();
  ctx.ellipse(fx, fy + S * 0.6, S * 1.6, S * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();

  /* --- 앞쪽 능선과 소나무 --- */
  // 아래쪽 빛무리 — 숲 실루엣 뒤로 따뜻한 기운
  const bottomGlow = ctx.createRadialGradient(w * 0.5, h * 1.02, 0, w * 0.5, h * 1.02, h * 0.45);
  bottomGlow.addColorStop(0, 'rgba(255, 150, 70, 0.22)');
  bottomGlow.addColorStop(0.6, 'rgba(200, 100, 40, 0.07)');
  bottomGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = bottomGlow;
  ctx.fillRect(0, h * 0.7, w, h * 0.3);
  ridge(ctx, w, h * 0.86, h * 0.055, '#150e08', 20, 7.3, 'rgba(255, 170, 100, 0.16)');
  // 앞 능선의 소나무
  for (let i = 0; i < 22; i++) {
    const tx = titleRand(i, 41) * w;
    const ty = h * (0.9 + titleRand(i, 43) * 0.1);
    const th = h * (0.03 + titleRand(i, 45) * 0.035);
    ctx.fillStyle = '#0a0705';
    ctx.fillRect(tx - 0.8, ty - th * 0.2, 1.6, th * 0.25);
    for (let k = 0; k < 3; k++) {
      const yy = ty - th * (0.18 + k * 0.26);
      const ww = th * (0.34 - k * 0.08);
      ctx.beginPath();
      ctx.moveTo(tx, yy - th * 0.42);
      ctx.lineTo(tx + ww, yy);
      ctx.lineTo(tx - ww, yy);
      ctx.closePath();
      ctx.fill();
    }
  }
  for (let i = 0; i < 14; i++) {
    const tx = titleRand(i, 21) * w;
    const ty = h * (0.79 + titleRand(i, 23) * 0.05);
    const th = h * (0.03 + titleRand(i, 25) * 0.03);
    ctx.fillStyle = '#0b0805';
    for (let k = 0; k < 3; k++) {
      const yy = ty - th * (0.1 + k * 0.28);
      const ww = th * (0.32 - k * 0.07);
      ctx.beginPath();
      ctx.moveTo(tx, yy - th * 0.45);
      ctx.lineTo(tx + ww, yy);
      ctx.lineTo(tx - ww, yy);
      ctx.closePath();
      ctx.fill();
    }
  }

  /* --- 불티 --- */
  for (let i = 0; i < 40; i++) {
    const ex = titleRand(i, 31) * w;
    const ey = h * (0.2 + titleRand(i, 33) * 0.6);
    const er = 0.6 + titleRand(i, 35) * 1.6;
    const a = 0.2 + titleRand(i, 37) * 0.5;
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 206, 140, ${a})`;
    ctx.fill();
  }

  /* --- 가독성: 아래로 짙어지는 그늘 --- */
  const shade = ctx.createLinearGradient(0, h * 0.34, 0, h);
  shade.addColorStop(0, 'rgba(8, 6, 4, 0)');
  shade.addColorStop(0.5, 'rgba(8, 6, 4, 0.16)');
  shade.addColorStop(1, 'rgba(8, 6, 4, 0.42)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);
}

/* ---------- 시나리오 / 군주 ---------- */
function renderScenarios() {
  const entry = `<button class="sc-card sc-custom" data-act="open-custom" data-sc="${SCENARIOS[0].id}">
      <div class="sc-year">신세력</div>
      <div class="sc-name">★ 신군주 생성</div>
      <div class="sc-meta"><span>이름·깃발·색·초상화·능력을 정해 새 세력으로 시작</span></div>
    </button>`;
  $('#scenario-list').innerHTML = entry + SCENARIOS.map((s) => {
    const facs = s.factions.length;
    const gens = new Set();
    s.factions.forEach((f) => f.generals.forEach((g) => gens.add(g)));
    return `<button class="sc-card" data-act="pick-scenario" data-id="${s.id}">
      <div class="sc-year">${s.year}년</div>
      <div class="sc-name">${s.name}</div>
      <div class="sc-meta"><span>세력 <b>${facs}</b></span><span>성 <b>${s.factions.reduce((n, f) => n + f.cities.length, 0)}</b></span><span>등장 장수 <b>${gens.size}</b></span>${s.ignoreAppearYear ? '<span>가상 · 전 시대</span>' : ''}</div>
    </button>`;
  }).join('');
}

function renderLords(scenarioId) {
  const sc = SCENARIOS.find((s) => s.id === scenarioId);
  currentScenario = sc;
  $('#lord-title').textContent = `${sc.year}년 ${sc.name} — 군주 선택`;
  $('#lord-list').innerHTML = sc.factions.map((f) => {
    const lord = gd(f.lord);
    const color = (game && game.factions[f.id]) ? game.factions[f.id].color : (FACTION_COLORS[f.id] || SCENARIO_COLORS[f.id] || '#888');
    return `<button class="lord-card" data-act="pick-lord" data-id="${f.id}" data-sc="${sc.id}">
      <img src="${portraitURL(lord.id, lord, 56, color)}" alt="${lord.ko}" />
      <div class="lc-name">${f.name}</div>
      ${f.mark && f.mark !== f.name[0] ? `<div class="lc-mark">깃발 ${f.mark}</div>` : ''}
      <div class="lc-meta"><span>성 <b>${f.cities.length}</b></span><span>장수 <b>${f.generals.length}</b></span></div>
      <div class="lc-meta lc-stats"><span>통 <b>${lord.lead}</b></span><span>무 <b>${lord.war}</b></span><span>지 <b>${lord.int}</b></span></div>
    </button>`;
  }).join('') + `<button class="btn big cst-lord-entry" data-act="open-custom" data-sc="${sc.id}" style="grid-column:1/-1;margin-top:4px">★ 이 시나리오에서 신군주로 시작</button>`;
}
const SCENARIO_COLORS = {
  jojo: '#3f6fb5', liubei: '#3f9b6b', sunquan: '#c2453f', lubu: '#8a5cc4', yuanshao: '#c08a3e',
  liubiao: '#4a9a9a', liuzhang: '#a8a04a', mateng: '#b06a3a', gongsunzan: '#6a7fb0', sunce: '#c2453f',
  liuyao: '#6a8ab0', yuan_shu: '#b04a8a', zhanglu: '#9a7a5a', taoqian: '#c0a05a', hansui: '#a06a30',
  gongsundu: '#5a8f9a', shixie: '#5a9a6a', free: '#6b6b6b',
};

/* ---------- 신군주(신세력) 생성 ---------- */
let customDraft = null;
const STAT_LABELS = [['lead', '통솔'], ['war', '무력'], ['int', '지력'], ['pol', '정치'], ['cha', '매력']];
const CUSTOM_SKILLS = ['tongsol', 'yongmaeng', 'cheolbyeok', 'dolgyeok', 'sinsan', 'indeok', 'wieom', 'gyeonsu'];
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function openCustomScreen(scenarioId) {
  const sc = SCENARIOS.find((s) => s.id === scenarioId) || SCENARIOS[0];
  const cities = E.customStartCities(sc.id);
  customDraft = {
    scenarioId: sc.id,
    name: '',
    mark: CUSTOM_MARKS[0],
    color: CUSTOM_COLORS[0].hex,
    style: { hat: 0, beard: 1, skin: 1 },
    ...customDiceFields(E.rollCustomDice()),
    skill: 'tongsol',
    arms: '보병',
    retinue: 0,
    cityId: cities.length ? cities[0].cityId : null,
  };
  renderCustomBody();
  show('scr-custom');
  sfx.click();
}

const customSum = () => STAT_LABELS.reduce((n, [k]) => n + (customDraft.stats[k] || 0), 0);
/* 주사위 결과를 초안에 붙인다 — 전설이면 예산이 뽑힌 총합(450~480)으로 올라간다 */
function customDiceFields(dice) {
  return {
    stats: dice.stats,
    diceTotal: dice.total,
    legend: !!dice.legend,
    budget: E.customStatBudget(dice.legend ? dice.total : 0),
    flash: !!dice.legend,
  };
}

function renderCustomBody() {
  const d = customDraft;
  const sc = SCENARIOS.find((s) => s.id === d.scenarioId);
  const cities = E.customStartCities(d.scenarioId);
  if (!cities.some((c) => c.cityId === d.cityId)) d.cityId = cities.length ? cities[0].cityId : null;
  const owner = cities.find((c) => c.cityId === d.cityId);
  const preview = { ...d.stats, style: d.style };
  const budget = d.budget || E.CUSTOM_STAT_BUDGET;
  const cap = E.customStatCap(budget);
  const flash = !!d.flash;
  d.flash = false;
  const left = budget - customSum();
  const leftHTML = left > 0 ? `<b style="color:#8ed18e">+${left}</b>` : left < 0 ? `<b style="color:#e08a7a">${left}</b>` : '<b>0</b>';
  const groups = {};
  for (const c of cities) (groups[c.region] = groups[c.region] || []).push(c);

  $('#custom-body').innerHTML = `
    <div class="cst-preview" style="--fac:${d.color}">
      <img class="cst-face" src="${portraitURL('cl_lord', preview, 104, d.color, d.style)}" alt="신군주 초상화" />
      <div class="cst-who">
        <div class="cst-flag" style="background:${d.color}">${esc(d.mark)}</div>
        <div class="cst-name" data-live="name">${esc(d.name || '새 군주')}</div>
        <div class="cst-sub">${sc.year}년 ${sc.name}${owner ? ` · ${owner.ko}에서 기상` : ''}</div>
      </div>
    </div>

    <div class="cst-sec">
      <label>시나리오</label>
      <div class="chip-row">${SCENARIOS.map((s) => `<button class="pick-chip ${s.id === d.scenarioId ? 'on' : ''}" data-act="cst-scenario" data-v="${s.id}">${s.year} ${s.name}</button>`).join('')}</div>
    </div>

    <div class="cst-sec">
      <label>군주 이름 <small>2~6자</small></label>
      <input id="cst-name" class="cst-input" maxlength="6" value="${esc(d.name)}" placeholder="예: 한호" autocomplete="off" />
    </div>

    <div class="cst-sec">
      <label>깃발 글자 <small>한글 1자</small></label>
      <div class="chip-row">${CUSTOM_MARKS.map((h) => `<button class="pick-chip ${h === d.mark ? 'on' : ''}" data-act="cst-mark" data-v="${h}" style="min-width:44px;font-size:15px">${h}</button>`).join('')}</div>
      <input id="cst-mark" class="cst-input" maxlength="1" value="${esc(d.mark)}" placeholder="한글 1자 직접 입력" autocomplete="off" />
    </div>

    <div class="cst-sec">
      <label>세력 색</label>
      <div class="cst-colors">${CUSTOM_COLORS.map((c) => `<button class="cst-color ${c.hex === d.color ? 'on' : ''}" data-act="cst-color" data-v="${c.hex}" style="background:${c.hex}" aria-label="${c.ko}" title="${c.ko}"></button>`).join('')}</div>
    </div>

    <div class="cst-sec">
      <label>초상화</label>
      <div class="cst-row"><span class="cst-key">머리</span><div class="chip-row">${PORTRAIT_HATS.map((h) => `<button class="pick-chip ${d.style.hat === h.id ? 'on' : ''}" data-act="cst-style" data-k="hat" data-v="${h.id}">${h.ko}</button>`).join('')}</div></div>
      <div class="cst-row"><span class="cst-key">수염</span><div class="chip-row">${PORTRAIT_BEARDS.map((b) => `<button class="pick-chip ${d.style.beard === b.id ? 'on' : ''}" data-act="cst-style" data-k="beard" data-v="${b.id}">${b.ko}</button>`).join('')}</div></div>
      <div class="cst-row"><span class="cst-key">피부</span><div class="chip-row">${PORTRAIT_SKINS.map((s) => `<button class="pick-chip ${d.style.skin === s.id ? 'on' : ''}" data-act="cst-style" data-k="skin" data-v="${s.id}">${s.ko}</button>`).join('')}</div></div>
    </div>

    <div class="cst-sec">
      <label>능력치 <small>최대 ${budget} · 합계 <span id="cst-sum">${customSum()}</span> · 남은 <span id="cst-left">${leftHTML}</span></small></label>
      ${d.legend ? `<div class="cst-legend${flash ? ' pop' : ''}" id="cst-legend"><span class="cst-legend-tag">✨ 전설 탄생!</span><span class="cst-legend-sub">100번 중 1번 · 총합 ${d.diceTotal}</span></div>` : ''}
      <div class="cst-stats${d.legend ? ' legend' : ''}">
        ${STAT_LABELS.map(([k, ko]) => `<div class="cst-stat"><span>${ko}</span>
          <button data-act="cst-stat" data-k="${k}" data-d="-1" aria-label="${ko} 줄이기">－</button>
          <b data-stat="${k}">${d.stats[k]}</b>
          <button data-act="cst-stat" data-k="${k}" data-d="1" aria-label="${ko} 늘리기">＋</button></div>`).join('')}
      </div>
      <button class="btn ghost cst-dice${d.legend ? ' legend' : ''}" data-act="cst-dice">🎲 주사위로 다시 굴리기</button>
      <p class="note">${d.legend
        ? `전설 주사위입니다. 뽑힌 총합 ${d.diceTotal}을 항목 최대 ${cap}까지 그대로 나눠 씁니다. 남은 점수는 ＋로 넣습니다.`
        : `주사위는 ${E.CUSTOM_STAT_DICE_MIN}~${E.CUSTOM_STAT_BUDGET} 사이 총합으로 나옵니다. 100번 중 1번, 총합 450~480 전설이 터집니다.`}</p>
    </div>

    <div class="cst-sec">
      <label>병법 성향</label>
      <div class="chip-row">${CUSTOM_SKILLS.map((k) => `<button class="pick-chip ${d.skill === k ? 'on' : ''}" data-act="cst-skill" data-v="${k}">${SKILLS[k].ko}</button>`).join('')}</div>
      <p class="note">전장에서 즐겨 쓰는 병법입니다. 고유 특기는 능력치와 병과로 정해집니다.</p>
    </div>

    <div class="cst-sec">
      <label>주력 병과</label>
      <div class="chip-row">${['보병', '궁병', '기병', '수군'].map((a) => `<button class="pick-chip ${d.arms === a ? 'on' : ''}" data-act="cst-arms" data-v="${a}">${a}</button>`).join('')}</div>
    </div>

    <div class="cst-sec">
      <label>시작 성 <small>소세력의 성 하나를 받습니다</small></label>
      <select id="cst-city" class="cst-input">
        ${Object.entries(groups).map(([r, list]) => `<optgroup label="${r}">${list.map((c) => `<option value="${c.cityId}" ${c.cityId === d.cityId ? 'selected' : ''}>${c.ko} · ${c.fromName}군 (성 ${c.fromCities}곳·병 ${fmt(c.troops)})</option>`).join('')}</optgroup>`).join('')}
      </select>
      ${owner ? `<p class="note">${owner.ko}은(는) ${owner.fromName}군에서 떨어져 나옵니다. ${owner.fromName}군은 나머지 ${owner.fromCities - 1}성을 지킵니다.</p>` : ''}
    </div>

    <div class="cst-sec">
      <label>휘하 장수 <small>함께 시작하는 신무장</small></label>
      <div class="chip-row">${[0, 1, 2].map((n) => `<button class="pick-chip ${d.retinue === n ? 'on' : ''}" data-act="cst-retinue" data-v="${n}">${n === 0 ? '혼자' : `${n}명 동반`}</button>`).join('')}</div>
    </div>

    <button class="btn big" data-act="cst-start" style="margin:6px 0 20px">「${esc(d.name || '새 군주')}」 세력으로 시작</button>
  `;
  if (mapView) requestAnimationFrame(() => mapView.resize());
}

function adjustCustomStat(k, delta) {
  const budget = customDraft.budget || E.CUSTOM_STAT_BUDGET;
  const r = E.adjustCustomStat(customDraft.stats, k, delta, budget, E.customStatCap(budget));
  if (!r.ok) {
    if (r.reason === 'limit') return;
    if (r.reason === 'budget') toast('배분할 수 있는 능력치를 모두 썼습니다. 다른 항목을 줄이세요.');
    sfx.fail();
    return;
  }
  customDraft.stats = r.stats;
  const cell = $(`[data-stat="${k}"]`);
  if (cell) cell.textContent = customDraft.stats[k];
  const left = budget - customSum();
  const lab = $('#cst-left');
  if (lab) lab.innerHTML = left > 0 ? `<b style="color:#8ed18e">+${left}</b>` : left < 0 ? `<b style="color:#e08a7a">${left}</b>` : '<b>0</b>';
  const sumEl = $('#cst-sum');
  if (sumEl) sumEl.textContent = customSum();
  sfx.click();
}

function startCustomGame() {
  const d = customDraft;
  const name = String($('#cst-name') ? $('#cst-name').value : d.name).trim();
  d.name = name;
  if (name.length < E.CUSTOM_NAME_MIN || name.length > E.CUSTOM_NAME_MAX) {
    toast('군주 이름은 2~6자로 지어 주세요.');
    sfx.fail();
    const inp = $('#cst-name');
    if (inp) inp.focus();
    return;
  }
  const mark = E.customMark(String($('#cst-mark') ? $('#cst-mark').value : d.mark).trim(), name);
  d.mark = mark;
  const cities = E.customStartCities(d.scenarioId);
  const cityId = d.cityId || (cities[0] && cities[0].cityId);
  if (!cityId) { toast('시작 성을 골라 주세요.'); sfx.fail(); return; }
  let custom;
  try {
    custom = E.buildCustomLord({
      name, mark: d.mark, color: d.color, cityId,
      stats: d.stats, skill: d.skill, arms: d.arms,
      retinue: d.retinue, style: d.style,
    });
  } catch (err) {
    toast(err.message);
    sfx.fail();
    return;
  }
  game = E.createGame(d.scenarioId, custom.faction.id, 1 + (Date.now() % 99991), { custom });
  currentScenario = SCENARIOS.find((s) => s.id === d.scenarioId);
  Codex.noteRun({ scenarioId: d.scenarioId, factionId: custom.faction.id, year: game.year, month: game.month });
  sfx.ok();
  afterGameInit();
  toast(`${custom.faction.name} 세력이 ${CITY_BY_ID[cityId].ko}에서 불기를 올렸습니다!`, 2600);
}

function onCustomInput(e) {
  const t = e.target;
  /* 열전 도감 검색 — 목록만 다시 그려 입력칸의 초점을 잃지 않는다 */
  if (t && t.dataset && t.dataset.act === 'cx-search') {
    codexFilter.q = String(t.value || '').slice(0, 12);
    codexFilter.limit = CODEX_PAGE;
    const list = $('#cx-list');
    if (list) list.innerHTML = codexListHTML();
    return;
  }
  // 영웅전 — 군단 이름은 화면을 다시 그리지 않고 그대로 받아 둔다
  if (t && t.id === 'lg-nick') {
    if (legionDraft) legionDraft.nickname = String(t.value || '').slice(0, 12);
    return;
  }
  // 부대 편성 슬라이더 — 손가락을 놓지 않고도 숫자가 따라온다
  if (t && t.dataset && t.dataset.act === 'reorg-slide' && reorgDraft) {
    const n = reorgSet(t.dataset.gid, t.value);
    if (e.type === 'change' && Number(t.value) !== n) t.value = n;
    updateReorgNumbers();
    return;
  }
  if (!customDraft) return;
  if (t.id === 'cst-name') {
    customDraft.name = t.value;
    const live = $('[data-live="name"]');
    if (live) live.textContent = t.value || '새 군주';
  } else if (t.id === 'cst-mark') {
    customDraft.mark = (t.value.match(/[가-힣]/) || [''])[0];
    if (t.value !== customDraft.mark) t.value = customDraft.mark;
    const flag = $('.cst-flag');
    if (flag) flag.textContent = customDraft.mark || (customDraft.name || '신')[0];
  } else if (t.id === 'cst-city' && e.type === 'change') {
    customDraft.cityId = t.value;
    renderCustomBody();
  }
}

/* ---------- 게임 시작 ---------- */
function startGame(scenarioId, factionId) {
  game = E.createGame(scenarioId, factionId, 1 + (Date.now() % 99991));
  Codex.noteRun({ scenarioId, factionId, year: game.year, month: game.month });
  afterGameInit();
}

function afterGameInit() {
  show('scr-game');
  if (!mapView) {
    mapView = createMapView($('#map'), {
      onSelectCity: (id) => selectCity(id),
      onTapEmpty: () => { selectedCity = null; cityPanelOpen = false; mapView.setSelected(null); renderCityPanel(); },
    });
  }
  mapView.setState(game);
  const playerCities = E.factionCities(game, game.playerId);
  selectedCity = playerCities.length ? playerCities[0].id : null;
  cityPanelOpen = true;
  mapView.setSelected(selectedCity);
  mapView.resetView();
  mapView.resize();
  renderGame();
  autoSave();
  if ((game.pendingPrisoners || []).length) setTimeout(openPrisonerSheet, 500);
  // 새 게임 안내 — 첫 달은 적이 움직이지 않는다
  if (game.turn <= 1 && (game.log || []).length <= 3) {
    setTimeout(() => toast('첫 달은 적이 움직이지 않습니다 — 징병으로 성을 지키고 내정을 펼치세요.', 3200), 900);
  }
}

function autoSave() {
  if (!game) return;
  try { localStorage.setItem(KEYS.auto, E.serialize(game)); } catch (e) { /* 저장 공간 부족 */ }
  Cloud.noteSaved('auto');
  refreshContinue();
}

/* 이어하기 버튼은 자동 저장 유무로 켜고 끈다 */
function refreshContinue() {
  const b = $('#btn-continue');
  if (b) b.disabled = !localStorage.getItem(KEYS.auto);
}

/* ---------- 1.0.1 iOS 앱 — 보상형 광고 보급 ----------
   앱(window.__SAMGUK_NATIVE__.rewardedAd)에서만 버튼을 내보낸다.
   웹 브라우저·1.0.0 앱에서는 광고 다리가 없어 버튼이 보이지 않고, 이 코드는 아무 일도 하지 않는다. */
const AD_SUPPLY_GOLD = 0.2;   // 곳간 상한의 20% (최소 300)
const AD_SUPPLY_FOOD = 0.2;   // 곳간 상한의 20% (최소 600)

function adSupplyAvailable() {
  return !!(game && !game.gameOver && SamgukAds.adsAvailable());
}

/** 올해 보급을 아직 받지 않았는가 — 한 해에 한 번 */
function adSupplyLeft() {
  return !!game && game.adSupplyYear !== game.year;
}

/** 보급 버튼은 앱 + 아직 올해 것을 받지 않았을 때만 */
function refreshAdSupply() {
  const b = $('#btn-ad-supply');
  if (!b) return;
  b.hidden = !(adSupplyAvailable() && adSupplyLeft());
}

/* 보급은 군주가 있는 성(없으면 첫 성)에 —— 곳간 상한까지만 쌓인다 */
function adSupplyCityId() {
  const f = game.factions[game.playerId];
  const lord = f && f.lord ? game.generals[f.lord] : null;
  if (lord && lord.city && game.cities[lord.city] && game.cities[lord.city].owner === game.playerId) return lord.city;
  return E.factionCities(game, game.playerId)[0] || null;
}

function adSupplyPlan() {
  const cityId = adSupplyCityId();
  if (!cityId) return null;
  const c = game.cities[cityId];
  const store = E.cityStoreCap(game, cityId);
  const gold = Math.max(300, Math.round(store.gold * AD_SUPPLY_GOLD));
  const food = Math.max(600, Math.round(store.food * AD_SUPPLY_FOOD));
  return { cityId, gold, food, room: { gold: Math.max(0, store.gold - c.gold), food: Math.max(0, store.food - c.food) } };
}

function openAdSupply() {
  const plan = adSupplyPlan();
  if (!plan) { toast('보급할 성이 없습니다.'); return; }
  const name = CITY_BY_ID[plan.cityId].ko;
  openSheet('광고 보고 보급', `
    <p class="note">광고를 끝까지 보면 <b style="color:#f5d97a">${name}</b>에 금·군량을 보급합니다.</p>
    <div class="officer-row" style="pointer-events:none">
      <div class="or-main"><div class="or-name">금</div><div class="or-stats">지금 ${fmt(game.cities[plan.cityId].gold)} / 곳간 상한 ${fmt(E.cityStoreCap(game, plan.cityId).gold)}</div></div>
      <b style="color:#f5d97a;font-size:15px">+${fmt(Math.min(plan.gold, plan.room.gold))}</b>
    </div>
    <div class="officer-row" style="pointer-events:none">
      <div class="or-main"><div class="or-name">식량</div><div class="or-stats">지금 ${fmt(game.cities[plan.cityId].food)} / 곳간 상한 ${fmt(E.cityStoreCap(game, plan.cityId).food)}</div></div>
      <b style="color:#f5d97a;font-size:15px">+${fmt(Math.min(plan.food, plan.room.food))}</b>
    </div>
    <p class="note">한 해에 한 번 받을 수 있습니다. 광고를 끝까지 보지 않으면 아무것도 바뀌지 않습니다.</p>
    <button class="btn big" data-act="ad-supply-go" style="margin-top:6px">광고 보고 보급받기</button>
  `);
}

function grantAdSupply() {
  const cityId = adSupplyCityId();
  if (!cityId) return null;
  const c = game.cities[cityId];
  const store = E.cityStoreCap(game, cityId);
  const before = { gold: c.gold, food: c.food };
  c.gold = Math.min(store.gold, c.gold + Math.max(300, Math.round(store.gold * AD_SUPPLY_GOLD)));
  c.food = Math.min(store.food, c.food + Math.max(600, Math.round(store.food * AD_SUPPLY_FOOD)));
  game.adSupplyYear = game.year;
  const got = { cityId, gold: c.gold - before.gold, food: c.food - before.food };
  E.log(game, `보상형 광고 — ${CITY_BY_ID[cityId].ko}에 금 ${fmt(got.gold)} · 식량 ${fmt(got.food)}을 보급받았습니다.`);
  return got;
}

async function watchAdSupply() {
  if (!game) return;
  if (!adSupplyLeft()) { closeSheet(); toast('올해 보급은 이미 받았습니다. 다음 해에 다시 오세요.'); return; }
  closeSheet();
  toast('광고를 준비하고 있어요…', 1400);
  let status = 'ERROR';
  try { status = await SamgukAds.showRewardedAd('supply'); } catch (e) { status = 'ERROR'; }
  if (status !== 'EARNED_REWARD') {
    toast(status === 'CLOSED'
      ? '광고를 끝까지 봐야 보급을 받을 수 있습니다.'
      : '광고를 불러오지 못했어요 · 잠시 뒤 다시 시도해 주세요.');
    refreshAdSupply();
    return;
  }
  const got = grantAdSupply();
  refreshAdSupply();
  renderGame();
  autoSave();
  if (got) toast(`🎬 광고 보상 — ${CITY_BY_ID[got.cityId].ko}에 금 ${fmt(got.gold)} · 식량 ${fmt(got.food)}을 보급했습니다.`, 2600);
}

/* 성을 처음 함락한날 — 앱(1.0.1+)에서만, 기기당 한 번 앱 평점을 청한다 */
let captureReviewPending = false;
function maybeAskReviewAfterCapture() {
  if (!captureReviewPending) return;
  captureReviewPending = false;
  setTimeout(() => { SamgukAds.maybeRequestReview(); }, 1400);
}

/* ---------- HUD ---------- */
// 자원 수치가 칸 폭을 넘으면 글자를 줄여 한 줄에 담는다(자릿수가 커지는 후반부 대비)
function fitResValues() {
  const sizes = ['', '12px', '11px', '10px'];
  document.querySelectorAll('.resbar .res b').forEach((b) => {
    const cell = b.parentElement;
    for (const size of sizes) {
      b.style.fontSize = size;
      if (cell.scrollWidth <= cell.clientWidth) break;
    }
  });
}

function renderGame() {
  if (!game) return;
  if (!game.gameOver) E.checkVictory(game);
  const f = game.factions[game.playerId];
  const sum = E.factionSummary(game, game.playerId);
  // 방랑군 — 성이 없으니 상단 자원 바에는 방랑군이 지닌 병력·금·식량을 보여 준다
  const wanderNow = E.wanderingOf(game);
  if (wanderNow) { sum.gold = wanderNow.gold; sum.food = wanderNow.food; sum.troops = wanderNow.troops; }
  const resTitle = $('.resbar-title');
  if (resTitle) resTitle.textContent = wanderNow ? '방랑군' : '세력';
  const lord = gd(f.lord);
  $('#hud-crest').textContent = f.mark || f.name[0];
  $('#hud-crest').style.background = '#161b21';
  $('#hud-crest').style.color = f.color;
  $('#hud-crest').style.borderColor = f.color;
  $('#hud-faction').textContent = `${f.name}군${lord && lord.ko !== f.name ? ' · ' + lord.ko : ''}`;
  $('#hud-date').textContent = `${game.year}년 ${game.month}월 · 제${game.turn}턴`;
  const office = E.officeOf(game, game.playerId);
  const officeEl = $('#hud-office');
  if (officeEl) {
    officeEl.textContent = office.ko;
    const nx = E.nextOffice(game, game.playerId);
    officeEl.title = nx ? `다음 관직 ${nx.ko} — 성 ${nx.cities}곳·명성 ${nx.fame}` : '황제의 자리';
  }
  $('#res-gold').textContent = fmt(sum.gold);
  $('#res-food').textContent = fmt(sum.food);
  $('#res-troops').textContent = fmt(sum.troops);
  $('#res-fame').textContent = Math.round(f.fame);
  $('#res-ap').textContent = `${game.actionPoints}/${game.maxActionPoints}`;
  fitResValues();
  renderCapitalHud();
  // 남은 행동력을 버리고 턴을 넘기려는 순간에는 한 번 더 물어본다
  if (endTurnConfirm && game.actionPoints !== endTurnConfirmAp) cancelEndTurnConfirm();
  $('#turn-hint').textContent = endTurnConfirm ? '정말 끝낼까요?' : `행동력 ${game.actionPoints}/${game.maxActionPoints}`;
  $('#btn-endturn').classList.toggle('confirm', endTurnConfirm);
  $('#btn-endturn').disabled = !!game.gameOver;

  refreshAdSupply();
  renderOnboard();
  renderCityPanel();
  renderWanderBar();
  if (mapView) {
    mapView.setState(game);
    mapView.setSelected(selectedCity);
  }
  if (game.gameOver) setTimeout(showEnding, 350);
  // 새 달·등용·보물 획득·세이브 불러오기 — 화면을 그릴 때마다 열전 도감을 맞춘다(바뀐 게 없으면 쓰지 않는다)
  Codex.harvest(game, { year: game.year, month: game.month });
  queueGameNotice();
}

/* 관직 승급·월간 이벤트는 시트가 비어 있을 때 한 번씩 띄운다 */
function queueGameNotice() {
  if (!game || game.gameOver) return;
  E.syncOffices(game);
  clearTimeout(queueGameNotice._t);
  queueGameNotice._t = setTimeout(() => {
    if (!game || !$('#sheet').classList.contains('hidden')) return;
    // 마지막 성을 잃었으면 방랑군 재기/은퇴를 묻는다 — 게임 오버로 바로 끝내지 않는다
    if (game.pendingWander && !game.pendingWander.shown) { game.pendingWander.shown = true; openWanderChoice(); return; }
    if ((game.lastPromotions || []).some((p) => p.factionId === game.playerId)) { openPromotionSheet(); return; }
    if (game.pendingTournament && !game.pendingTournament.shown) { game.pendingTournament.shown = true; openTournamentSheet(); return; }
    if (game.pendingEvent && !game.pendingEvent.shown) { game.pendingEvent.shown = true; openEventSheet(); return; }
    // 새 달 — 참모의 군사 브리핑을 한 번 띄워 준다(한 턴에 한 번만, 전투 중에는 띄우지 않는다)
    if (!battle && Brief.briefingDue(game)) { openBriefingSheet(); return; }
  }, 280);
}

/* ---------- 첫걸음 (첫 3턴 온보딩 미션) ----------
   지도 위에 끼어드는 한 줄 배너 — 첫 세 달 동안만 뜬다.
   · 미션은 엔진이 실제 명령·전투에 붙여서 채우고, 보상도 그 자리에서 들어간다(여기서는 보여 주기만)
   · 접기·닫기는 상태로 남아 저장·이어하기에도 그대로 따라간다 */
let obSig = '';

function renderOnboard() {
  const box = $('#onboard');
  if (!box) return;
  const v = game ? E.onboardingView(game) : { show: false };
  if (!v.show) {
    const was = obSig !== '';
    obSig = '';
    box.classList.add('hidden');
    if (was) { box.innerHTML = ''; if (mapView) requestAnimationFrame(() => mapView.resize()); }
    return;
  }
  const sig = `${v.done}/${v.total}:${v.folded ? 'f' : 'o'}:${v.next ? v.next.id : '-'}`;
  const changed = sig !== obSig;
  obSig = sig;
  box.classList.remove('hidden');
  box.classList.toggle('folded', v.folded);
  if (!changed) return;   // 같은 모양이면 다시 그리지 않는다(누르는 사이 깜빡임 방지)
  const chips = v.missions.map((m) => `<i class="ob-step${m.done ? ' done' : (v.next && v.next.id === m.id ? ' now' : '')}" title="${esc(m.ko)} — ${esc(m.desc)}">${m.done ? '✓' : m.turn}</i>`).join('');
  const rows = v.missions.map((m) => `<div class="ob-row${m.done ? ' done' : ''}${v.next && v.next.id === m.id ? ' now' : ''}">
      <b class="ob-mark">${m.done ? '✓' : m.turn}</b>
      <span class="ob-ko">${esc(m.ko)}</span>
      <span class="ob-hint">${esc(m.hint)}</span>
      <em class="ob-reward">${m.done ? '완료' : esc(m.rewardText)}</em>
    </div>`).join('');
  box.innerHTML = `<div class="ob-head">
      <b class="ob-title">첫걸음 <span>${v.done}/${v.total}</span></b>
      <div class="ob-steps">${chips}</div>
      <div class="ob-acts">
        <button class="ob-btn" data-act="ob-fold" aria-expanded="${v.folded ? 'false' : 'true'}">${v.folded ? '펼치기 ▾' : '접기 ▴'}</button>
        <button class="ob-btn close" data-act="ob-skip" aria-label="첫걸음 안내 닫기">✕</button>
      </div>
    </div>
    <div class="ob-list">${rows}</div>`;
  if (mapView) requestAnimationFrame(() => mapView.resize());
}

/* 미션을 채운 순간의 한 줄 — '어디로 들어갔는지'(성 이름)는 성이 둘 이상일 때만 붙인다 */
function onboardLine(hits) {
  if (!game || !hits || !hits.length) return '';
  const h = hits[hits.length - 1];
  const where = h.cityId && E.factionCities(game, game.playerId).length > 1 && CITY_BY_ID[h.cityId]
    ? ` (${CITY_BY_ID[h.cityId].ko})` : '';
  return `🎯 첫걸음 ${h.ko} 완료 — ${E.onboardingRewardText(h.got)}${where}`;
}

function onboardToast(hits) {
  const line = onboardLine(hits);
  if (!line) return;
  const v = E.onboardingView(game);
  sfx.coin();
  toast(v.finished && !v.expired ? `${line}\n세 가지를 모두 마쳤습니다 — 이제 천하로 나아가십시오.` : line, 2800);
}

function openRegionMenu() {
  const regions = [...new Set(CITIES.map((c) => c.region))];
  const chips = regions.map((r) => {
    const mine = CITIES.filter((c) => c.region === r && game.cities[c.id].owner === game.playerId).length;
    return `<button class="pick-chip ${mine ? 'on' : ''}" data-act="jump-region" data-region="${r}" style="min-width:76px">${r}${mine ? ` <b style="color:#e8c96a">${mine}</b>` : ''}</button>`;
  }).join('');
  openSheet('권역 이동', `<div class="chip-row">${chips}</div>`);
}

function openReports() {
  const rows = game.log.slice(-40).reverse()
    .map((l) => `<div class="report-row"><b>${l.year}.${String(l.month).padStart(2, '0')}</b>${l.text}</div>`).join('');
  openSheet('군보', rows || '<p class="note">아직 기록이 없습니다.</p>');
}

/* ---------- 도시 패널 ---------- */
function selectCity(id) {
  if (id !== selectedCity) { cityPanelOpen = true; cityCmdGroup = null; } // 새 성을 탭하면 다시 펼침
  selectedCity = id;
  sfx.select();
  if (mapView) { mapView.setSelected(id); }
  renderCityPanel();
}

/* 내 성을 지도 순서(북→남)대로 돌려보기 */
function ownCityIds() {
  if (!game) return [];
  const order = new Map(CITIES.map((c, i) => [c.id, i]));
  return E.factionCities(game, game.playerId).map((c) => c.id)
    .sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
}

function stepCity(dir) {
  if (!game || !selectedCity) return false;
  cityCmdGroup = null;
  const ids = ownCityIds();
  if (!ids.length) { toast('내 성이 없습니다.'); sfx.fail(); return false; }
  const cur = ids.indexOf(selectedCity);
  const next = cur < 0
    ? (dir > 0 ? ids[0] : ids[ids.length - 1])
    : ids[(cur + dir + ids.length) % ids.length];
  if (next === selectedCity) {
    if (mapView) mapView.focusCity(next);
    return false;
  }
  selectedCity = next;
  sfx.select();
  if (mapView) { mapView.setSelected(next); mapView.focusCity(next); }
  renderCityPanel(dir);
  return true;
}

/* 하단 도시 패널 좌우 스와이프 → 내 성 전환 (장수 줄·입력칸은 양보) */
let suppressClickUntil = 0;
let swipeState = null;

function bindCityPanelSwipe() {
  const panel = $('#citypanel');
  if (!panel || panel.dataset.swipeBound) return;
  panel.dataset.swipeBound = '1';

  const usable = (target) => !target.closest('.cp-gens') && !target.closest('input, select, textarea');

  const begin = (x, y) => {
    if (!selectedCity) return;
    swipeState = { x, y, t: Date.now(), dx: 0, dy: 0, axis: null };
  };
  const move = (x, y, ev) => {
    const s = swipeState;
    if (!s) return false;
    s.dx = x - s.x;
    s.dy = y - s.y;
    if (!s.axis && (Math.abs(s.dx) > 9 || Math.abs(s.dy) > 9)) {
      s.axis = Math.abs(s.dx) > Math.abs(s.dy) * 1.35 ? 'x' : 'y';
    }
    if (s.axis === 'x') {
      if (ev && ev.cancelable) ev.preventDefault();
      panel.style.transform = `translateX(${Math.max(-18, Math.min(18, s.dx * 0.22))}px)`;
    }
    return s.axis === 'x';
  };
  const finish = () => {
    const s = swipeState;
    swipeState = null;
    panel.style.transform = '';
    if (!s || s.axis !== 'x') return;
    const dt = Date.now() - s.t;
    const dist = Math.abs(s.dx);
    if (!(dist > 52 || (dist > 30 && dt < 500))) return;
    suppressClickUntil = Date.now() + 350;
    stepCity(s.dx < 0 ? 1 : -1);
  };

  // 터치: 브라우저 스크롤과 경합하지 않게 touch 이벤트로 처리
  panel.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1 || !usable(e.target)) return;
    begin(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: true });
  panel.addEventListener('touchmove', (e) => {
    if (e.touches.length !== 1) return;
    move(e.touches[0].clientX, e.touches[0].clientY, e);
  }, { passive: false });
  panel.addEventListener('touchend', finish);
  panel.addEventListener('touchcancel', () => { swipeState = null; panel.style.transform = ''; });

  // 마우스: 넓은 화면에서 드래그로도 넘김
  panel.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !usable(e.target)) return;
    begin(e.clientX, e.clientY);
  });
  panel.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    move(e.clientX, e.clientY, null);
  });
  panel.addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') finish(); });
  panel.addEventListener('pointercancel', (e) => { if (e.pointerType === 'mouse') { swipeState = null; panel.style.transform = ''; } });
}

/* ---------- 성 명령 카테고리 (내정 · 인사 · 군사) ---------- */
/* 세부 명령은 시트 안에 펼치지 않고 버튼 위에 뜨는 팝오버로 보여 준다(시트 높이 고정) */
const CITY_CMD_GROUPS = [
  { id: 'civil', ko: '내정', hint: '개발·교역', subs: [
    ['agri', '개발'], ['comm', '상업'], ['order', '치안'], ['water', '수리'], ['trade', '교역'], ['transport', '수송'],
  ] },
  { id: 'people', ko: '인사', hint: '등용·이동', subs: [
    ['search', '탐색'], ['focus', '집중 탐색'], ['hire', '등용'], ['move', '이동'], ['talk', '대화'], ['reward', '포상'], ['promote', '품관 임명'], ['advisor', '참모'],
  ] },
  { id: 'army', ko: '군사', hint: '징병·출진', subs: [
    ['draft', '징병', '2령'], ['train', '훈련'], ['learn', '진형전수'], ['reorg', '부대 편성'], ['march', '출진'],
  ] },
];
let cityCmdGroup = null;
let cmdCtx = null;       // 팝오버가 쓰는 현재 성의 조건(행동력·친밀도 등)
let cmdPopEl = null;

function cmdPopoverEl() {
  if (!cmdPopEl) {
    cmdPopEl = document.createElement('div');
    cmdPopEl.id = 'cmdp';
    cmdPopEl.className = 'cmdp hidden';
    cmdPopEl.setAttribute('role', 'menu');
    document.body.appendChild(cmdPopEl);
  }
  return cmdPopEl;
}

function hideCmdPopover() {
  const pop = cmdPopoverEl();
  pop.classList.add('hidden');
  pop.innerHTML = '';
  pop.dataset.group = '';
}

/* 팝오버 안의 세부 명령 버튼 — 예전 2차 줄과 같은 실행 경로(data-act)를 쓴다 */
function cmdSubHTML(group, ctx) {
  return group.subs.map(([k, ko, hint]) => {
    const city = `data-city="${ctx.cityId}"`;
    if (k === 'march') {
      if (ctx.enemies.length) {
        return `<button class="btn march" role="menuitem" data-act="march" ${city}>${ko}<small>${ctx.enemies.length}곳</small></button>`;
      }
      // 내륙 성 — 출진 자체를 막지 않고, 적과 맞닿은 국경 성으로 안내한다.
      //   (219년 조조처럼 허창·평원·북평이 모두 내륙이면 '적 성 없음'만 보여 출진이 고장 난 것처럼 읽혔다)
      return ctx.fronts && ctx.fronts.length
        ? `<button class="btn march" role="menuitem" data-act="march-fronts" ${city}>${ko}<small>국경 ${ctx.fronts.length}곳</small></button>`
        : `<button class="btn" role="menuitem" disabled>${ko}<small>적 성 없음</small></button>`;
    }
    if (k === 'advisor') {
      const adv = E.advisorOf(game);
      const label = adv ? adv.ko : (E.advisorCandidates(game).length ? '미임명' : '부하 없음');
      return `<button class="btn" role="menuitem" data-act="advisor">${ko}<small>${label}</small></button>`;
    }
    if (k === 'focus') {
      const n = ctx.focusCount || 0;
      const gold = game.cities[ctx.cityId] ? game.cities[ctx.cityId].gold : 0;
      const ready = n > 0 && game.actionPoints >= 1 && gold >= (E.FOCUS_SEARCH ? E.FOCUS_SEARCH.gold : 500);
      const note = !n ? '재야 없음' : game.actionPoints < 1 ? '행동력 부족' : gold < (E.FOCUS_SEARCH ? E.FOCUS_SEARCH.gold : 500) ? '금 부족' : `금 ${fmt(E.FOCUS_SEARCH ? E.FOCUS_SEARCH.gold : 500)}`;
      return `<button class="btn focus" role="menuitem" data-act="cmd" data-cmd="focus" ${city} ${ready ? '' : 'disabled'}>${ko}<small>${note}</small></button>`;
    }
    if (k === 'learn') {
      const n = ctx.learnCount || 0;
      const ready = n > 0 && game.actionPoints >= 1;
      return `<button class="btn" role="menuitem" data-act="cmd" data-cmd="learn" ${city} ${ready ? '' : 'disabled'}>${ko}<small>${n ? (ready ? `${n}종` : '행동력 부족') : '스승 없음'}</small></button>`;
    }
    if (k === 'reorg') {
      const n = ctx.assigned || 0;
      return `<button class="btn reorg" role="menuitem" data-act="army-reorg" ${city}>${ko}<small>${n ? `배분 ${fmt(n)}` : '편성 없음'}</small></button>`;
    }
    if (k === 'promote') {
      const n = E.promotableGenerals(game).length;
      const tag = n ? `${n}명` : '공적 부족';
      return `<button class="btn promote ${n ? 'ready' : ''}" role="menuitem" data-act="promote-open">${ko}<small>${tag}</small></button>`;
    }
    const off = k === 'move' ? !ctx.moveReady
      : k === 'talk' ? (!ctx.partners.length || !ctx.talkLeft || game.actionPoints < 1)
      : k === 'trade' ? game.actionPoints < 1
      : false;
    const note = k === 'move' ? ctx.moveSub : k === 'talk' ? ctx.talkSub : k === 'trade' ? `쌀 ${E.ricePriceOf(game)}` : hint;
    return `<button class="btn ${k === 'move' || k === 'talk' ? k : ''}" role="menuitem" data-act="cmd" data-cmd="${k}" ${city} ${off ? 'disabled' : ''}>${ko}${note ? `<small>${note}</small>` : ''}</button>`;
  }).join('');
}

/* 열린 묶음의 팝오버를 그린다. 시트 안이 아니라 body에 fixed로 붙어 높이를 밀지 않는다 */
function syncCmdPopover() {
  const pop = cmdPopoverEl();
  $$('#citypanel .cmd-tab').forEach((b) => {
    const on = !!cityCmdGroup && b.dataset.group === cityCmdGroup;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  const panel = $('#citypanel');
  const group = CITY_CMD_GROUPS.find((g) => g.id === cityCmdGroup);
  if (!group || !cmdCtx || !panel || panel.classList.contains('hidden') || !panel.classList.contains('open')) {
    hideCmdPopover();
    return;
  }
  pop.setAttribute('aria-label', `${group.ko} 명령`);
  pop.dataset.group = group.id;
  pop.innerHTML = cmdSubHTML(group, cmdCtx);
  pop.classList.remove('hidden');
  placeCmdPopover();
}

/* 누른 1차 버튼 바로 위에 붙이고, 꼬리가 버튼 가운데를 가리키게 한다 */
function placeCmdPopover() {
  if (!cmdPopEl || cmdPopEl.classList.contains('hidden') || !cityCmdGroup) return;
  const anchor = document.querySelector(`#citypanel [data-act="cmd-group"][data-group="${cityCmdGroup}"]`);
  if (!anchor) { hideCmdPopover(); return; }
  const r = anchor.getBoundingClientRect();
  if (!r.width) { hideCmdPopover(); return; }
  const n = Math.max(1, cmdPopEl.children.length);
  const vw = window.innerWidth;
  const w = Math.min(vw - 16, n * 62 + (n - 1) * 5 + 12);
  const left = Math.max(8, Math.min(vw - w - 8, r.left + r.width / 2 - w / 2));
  cmdPopEl.style.width = `${w}px`;
  cmdPopEl.style.left = `${left}px`;
  cmdPopEl.style.top = 'auto';
  cmdPopEl.style.bottom = `${Math.max(8, window.innerHeight - r.top + 9)}px`;
  const tail = Math.max(15, Math.min(w - 15, r.left + r.width / 2 - left));
  cmdPopEl.style.setProperty('--tail', `${tail}px`);
}

/* 팝오버 바깥(지도·다른 버튼)을 누르면 닫힌다 */
function onDocPointerDown(e) {
  if (!cityCmdGroup) return;
  if (cmdPopEl && cmdPopEl.contains(e.target)) return;
  if (e.target.closest && e.target.closest('[data-act="cmd-group"]')) return;
  cityCmdGroup = null;
  syncCmdPopover();
}

/* 성의 월 수지 — 금·식량 칸에 이번 달 수지를 작게 덧붙인다(별도 줄을 두면 지도가 좁아진다) */
function balanceOf(cityId) {
  return E.cityMonthlyBalance(game, cityId);
}
function balanceTag(n) {
  if (!Number.isFinite(n)) return '';
  const cls = n >= 0 ? 'up' : 'down';
  return `<em class="stat-net ${cls}">${n >= 0 ? '+' : '−'}${fmt(Math.abs(n))}</em>`;
}
function renderCityPanel(dir = 0) {
  const panel = $('#citypanel');
  // 방랑군일 때는 성 패널 대신 방랑군 패널이 붙는다
  if (E.wanderingOf(game)) { panel.classList.add('hidden'); cmdCtx = null; syncCmdPopover(); return; }
  if (!selectedCity) { panel.classList.add('hidden'); cmdCtx = null; syncCmdPopover(); return; }
  const c = game.cities[selectedCity];
  const base = CITY_BY_ID[selectedCity];
  const mine = c.owner === game.playerId;
  const ownerName = c.owner ? fname(c.owner) : '재야';
  const gens = mine ? E.generalsInCity(game, selectedCity) : Object.values(game.generals).filter((g) => g.city === selectedCity && g.faction === c.owner && !g.captive && !g.dead);
  const genHTML = gens.map((g) => {
    const t = gd(g.id);
    const rk = E.rankInfoOf(game, g.id);
    const arm = E.armOf(game, g.id);
    const own = Math.min(E.assignedOf(game, g.id), rk.cap);
    return `<button class="gen-chip ${g.acted ? 'done' : ''} ${rk.canPromote ? 'up' : ''}" data-act="gen-detail" data-gid="${g.id}" title="${t.ko} · ${rk.ko} · 공적 ${rk.merit} · 최대 지휘 ${fmt(rk.cap)}명 · 편성 ${fmt(own)}명 · ${arm}" aria-label="${t.ko} 능력치 보기 — ${rk.ko}, 공적 ${rk.merit}, 최대 지휘 ${fmt(rk.cap)}명, 편성 ${fmt(own)}명, ${arm}">
      <img src="${portraitURL(g.id, t, 32, colorOf(g.faction))}" alt="${t.ko}" />
      <span>${t.ko}</span>
      <i class="gc-tr ${own ? 'on' : ''}"><b class="arm-${E.ARMS.indexOf(arm)}">${arm}</b>${own ? fmt(own) : '0'}</i>
      <i class="gc-merit" aria-hidden="true"><b style="width:${Math.max(4, Math.round(rk.progress * 100))}%"></b></i></button>`;
  }).join('');

  let cmdHTML = '';
  if (mine) {
    const ownCount = E.factionCities(game, game.playerId).length;
    const partners = E.talkPartners(game, selectedCity);
    const talkLeft = partners.filter((g) => !E.talkedThisTurn(game, g.id) && g.loyalty < 100).length;
    const moveReady = ownCount > 1 && E.generalsInCity(game, selectedCity).some((g) => !g.acted);
    const moveSub = ownCount > 1 ? (moveReady ? '행동력 1' : '움직일 장수 없음') : '성 2곳부터';
    const talkSub = !partners.length ? '대상 없음' : (talkLeft ? '행동력 1' : '이번 달 완료');
    const plotFoes = E.neighborFoes(game, selectedCity).filter((n) => !E.isPacified(game, game.playerId, game.cities[n].owner));
    const plotReady = plotFoes.length > 0 && E.generalsInCity(game, selectedCity).some((g) => !g.acted) && game.actionPoints >= 1;
    const plotSub = !plotFoes.length ? '적 성 없음' : (game.actionPoints >= 1 ? '행동력 1' : '행동력 부족');
    const enemies = E.adjacentEnemies(game, selectedCity);
    const fronts = E.marchFronts(game);
    // 1차 메뉴: 내정 · 인사 · 군사 · 외교 · 계략 (외교·계략은 세부 명령 없이 바로 실행)
    const tabs = CITY_CMD_GROUPS.map((g) => {
      const on = cityCmdGroup === g.id;
      return `<button class="btn cmd-tab ${on ? 'on' : ''}" data-act="cmd-group" data-group="${g.id}" data-city="${selectedCity}" aria-pressed="${on}">${g.ko}<small>${g.hint}</small></button>`;
    }).join('');
    const diploSub = game.actionPoints >= 1 ? '증정·동맹' : '행동력 부족';
    const diploTab = `<button class="btn diplo" data-act="diplomacy" data-city="${selectedCity}">외교<small>${diploSub}</small></button>`;
    const specialTab = `<button class="btn special" data-act="special-menu" data-city="${selectedCity}">특수<small>순찰·연회</small></button>`;
    cmdHTML = `<div class="cp-cmds">${tabs}${diploTab}<button class="btn ${plotReady ? 'plot' : ''}" data-act="cmd" data-cmd="plot" data-city="${selectedCity}" ${plotReady ? '' : 'disabled'}>계략<small>${plotSub}</small></button>${specialTab}</div>`;
    cmdCtx = { cityId: selectedCity, moveReady, moveSub, talkSub, partners, talkLeft, enemies, fronts, focusCount: E.focusSearchCandidates(game, selectedCity).length, learnCount: E.cityLearnableFormations(game, selectedCity).length, assigned: E.armyBreakdown(game, selectedCity).assigned };
  } else {
    cmdCtx = null;
    const pacified = !!c.owner && E.isPacified(game, game.playerId, c.owner);
    const src = pacified ? [] : E.adjacentFriends(game, selectedCity).filter((id) => E.generalsInCity(game, id).length);
    const plotSrc = E.adjacentFriends(game, selectedCity).filter((id) => E.generalsInCity(game, id).length);
    if (c.owner) {
      cmdHTML = src.length
        ? `<button class="btn march" data-act="attack-enemy" data-city="${selectedCity}">공격</button>`
        : `<button class="btn" disabled>${pacified ? (E.isAllied(game, game.playerId, c.owner) ? '동맹 중' : E.isCoalitionTogether(game, game.playerId, c.owner) ? '연합 중' : '정전 중') : '공격 불가'}</button>`;
      cmdHTML += plotSrc.length && !pacified
        ? `<button class="btn plot" data-act="plot-city" data-city="${selectedCity}">계략</button>`
        : `<button class="btn" disabled>계략 불가</button>`;
    } else {
      cmdHTML = '<button class="btn" disabled style="grid-column:span 2">공격 불가</button>';
    }
    cmdHTML = `<div class="cp-cmds foe">${cmdHTML}</div>`;
  }

  const own = ownCityIds();
  const ownIdx = own.indexOf(selectedCity);
  let scoutHTML = '';
  if (!mine && c.owner) {
    if (E.isScouted(game, selectedCity)) {
      const si = E.scoutedInfo(game, selectedCity);
      scoutHTML = `<div class="sc-box">
        <div class="sc-head">정탐 정보 <span>${E.scoutTurnsLeft(game, selectedCity)}턴 남음</span></div>
        <div class="sc-meta">훈련 ${si.train} · 치안 ${si.order} · 방어 ${si.def} · 금 ${fmt(si.gold)} · 량 ${fmt(si.food)}</div>
        <div class="sc-gens">${si.generals.map((g) => `<div class="sc-gen"><b>${g.ko}</b><span>통${g.lead} 무${g.war} 지${g.int} 충${g.loyalty}</span></div>`).join('') || '<span class="none">주둔 장수 없음</span>'}</div>
      </div>`;
    } else {
      scoutHTML = '<div class="sc-hint">정탐을 보내면 적 성의 장수·충성·훈련을 3턴 동안 살필 수 있습니다.</div>';
    }
  }
  const showNav = own.length > 1 || (own.length === 1 && ownIdx === -1);
  const navHTML = showNav    ? `<div class="cs-nav" role="group" aria-label="내 성 이동">
        <button class="cs-navbtn" data-act="city-prev" aria-label="이전 내 성">‹</button>
        <span class="cs-navidx">${ownIdx >= 0 ? `${ownIdx + 1}/${own.length}` : `내 성 ${own.length}`}</span>
        <button class="cs-navbtn" data-act="city-next" aria-label="다음 내 성">›</button>
      </div>`
    : '';

  panel.classList.remove('hidden', 'swipe-next', 'swipe-prev');
  panel.classList.toggle('open', cityPanelOpen);
  panel.dataset.city = selectedCity;
  panel.style.transform = '';
  const deleg = mine ? E.delegationOf(game, selectedCity) : 'none';
  const autoPolicy = mine ? E.autoDevPolicyOf(game, selectedCity) : 'off';
  const size = Number.isInteger(c.size) ? c.size : 0;
  const sizeKo = E.citySizeKoOf(game, selectedCity);
  const pop = E.cityPopOf(game, selectedCity);
  const troopCap = E.cityTroopsCap(game, selectedCity);
  const cap = E.cityStatCap(game, selectedCity);
  const orderCap = E.cityStatCap(game, selectedCity, 'order');
  const store = E.cityStoreCap(game, selectedCity);
  const remain = mine ? E.citySizeUpRemain(game, selectedCity) : null;
  const capText = `농업·상업·수리 ${cap} · 치안 ${orderCap}`;
  const capFid = E.capitalFactionOf(game, selectedCity);
  const capBadgeHTML = capFid ? `<span class="cs-cap-badge" title="${fname(capFid)}군의 수도(본거지)">수도</span>` : '';
  const myCapital = E.capitalIdOf(game, game.playerId);
  const capRowHTML = (mine && (selectedCity === myCapital || own.length >= 2)) ? capitalRowHTML(selectedCity) : '';
  const sizeTip = !mine
    ? `규모 ${sizeKo}인 성`
    : (size >= 3 ? `규모 특대형 — 가장 큰 성입니다 (${capText})`
      : `규모 ${sizeKo} — ${capText}까지 채우면 ${E.withJosa(CITY_SIZES[size + 1].ko, '로')} 승격 (남은 내정 ${remain})`);
  const delegHTML = mine
    ? `<div class="cs-deleg" role="group" aria-label="담당">
        <span class="dlg-label">담당</span>
        ${Object.entries(E.DELEGATIONS).map(([k, d]) => `<button class="dlg-chip ${deleg === k ? 'on' : ''}" data-act="deleg" data-mode="${k}" aria-pressed="${deleg === k}">${d.ko}</button>`).join('')}
        <button class="dlg-chip auto ${autoPolicy !== 'off' ? 'on' : ''}" data-act="autodev" data-city="${selectedCity}" aria-pressed="${autoPolicy !== 'off'}" title="자동 내정 — 턴이 바뀔 때 남은 행동력으로 이 성을 개발합니다">자동 ${autoPolicy === 'off' ? '끔' : E.autoDevPolicyShort(autoPolicy)}</button>
        <small>위임은 턴이 바뀔 때 스스로, 자동 내정은 행동력을 써서 개발합니다</small>
      </div>`
    : '';
  panel.innerHTML = `
    <div class="cs-head">
      <div class="cs-row">
        <div class="cs-id"><span class="region-tag">${base.region}</span><b class="cs-name">${base.ko}</b><span class="cs-size s${size}" title="${sizeTip}">${sizeKo}</span>${capBadgeHTML}</div>
        <span class="cs-owner" style="color:${colorOf(c.owner)}">${ownerName}</span>
        <div class="cs-right">
          ${navHTML}
          <button class="cs-toggle" data-act="city-toggle">${cityPanelOpen ? '접기 ▾' : '명령 ▴'}</button>
        </div>
      </div>
      <div class="cs-brief">
        <div class="cs-brief-main">
          <span>병 <b>${fmt(c.troops)}</b><em class="cs-cap">/${fmt(troopCap)}</em></span><span>금 <b>${fmt(c.gold)}</b></span><span>량 <b>${fmt(c.food)}</b></span><span>방 <b>${E.cityDefOf(game, selectedCity)}</b></span>
        </div>
      </div>
    </div>
    <div class="cs-body">
      <div class="cs-stats">
        <div class="stat"><i>농업</i><b>${c.agri}</b><em class="stat-cap">/${cap}</em></div>
        <div class="stat"><i>상업</i><b>${c.comm}</b><em class="stat-cap">/${cap}</em></div>
        <div class="stat"><i>치안</i><b>${c.order}</b><em class="stat-cap">/${orderCap}</em></div>
        <div class="stat"><i>수리</i><b>${c.water}</b><em class="stat-cap">/${cap}</em></div>
        <div class="stat stat-wide" title="병력 ${fmt(c.troops)} / 최대 ${fmt(troopCap)} — 성 인구 ${fmt(pop)}의 30%와 ${sizeKo} 맥스(${fmt(CITY_SIZES[size].troopCap)}) 중 작은 쪽까지 모을 수 있습니다."><i>병력</i><b>${fmt(c.troops)}</b><em class="stat-cap">/${fmt(troopCap)}</em></div>
        <div class="stat" title="성 인구 — 인구의 30%가 주둔 병력 상한입니다. 농업·상업·수리·치안을 올리면 수용력(${fmt(E.cityPopCeil(game, selectedCity))})까지 늘어납니다."><i>인구</i><b>${fmt(pop)}</b></div>
        <div class="stat"><i>훈련</i><b>${c.train}</b></div>
        <div class="stat stat-wide" title="${mine ? `월 세입 금 ${fmt(balanceOf(selectedCity).goldIn)} − 병사 급료 ${fmt(balanceOf(selectedCity).salary)}` : ''} · 곳간 상한 ${fmt(store.gold)}금(규모 ${sizeKo})"><i>금${mine ? balanceTag(balanceOf(selectedCity).goldNet) : ''}</i><b>${fmt(c.gold)}</b>${mine ? `<em class="stat-cap">/${fmt(store.gold)}</em>` : ''}</div>
        <div class="stat stat-wide" title="${mine ? `월 생산 식량 ${fmt(balanceOf(selectedCity).foodIn)} − 군량 ${fmt(balanceOf(selectedCity).foodOut)}` : ''} · 곳간 상한 ${fmt(store.food)}량(규모 ${sizeKo}). 곳간이 차면 더 쌓이지 않습니다."><i>식량${mine ? balanceTag(balanceOf(selectedCity).foodNet) : ''}</i><b>${fmt(c.food)}</b>${mine ? `<em class="stat-cap">/${fmt(store.food)}</em>` : ''}</div>
      </div>
      ${gens.length ? `<div class="cp-gens">${genHTML}</div>` : '<div class="cp-gens"><span class="none">주둔 장수 없음</span></div>'}
      ${delegHTML}
      ${capRowHTML}
      ${scoutHTML}
      <div class="cp-cmds-wrap">${cmdHTML}</div>
    </div>
    ${cityPanelOpen ? '' : `<button class="cs-handle" data-act="city-toggle" aria-label="성 메뉴 펼치기"><span>▲</span>성 메뉴</button>`}
  `;
  const bodyEl = panel.querySelector('.cs-body');
  if (bodyEl) bodyEl.addEventListener('scroll', placeCmdPopover, { passive: true });
  syncCmdPopover();
  if (dir) {
    void panel.offsetWidth; // 애니메이션 재시작
    panel.classList.add(dir > 0 ? 'swipe-next' : 'swipe-prev');
  }
  if (mapView) requestAnimationFrame(() => mapView.resize());
}

/* ---------- 수도 (본거지) ---------- */
/* 상단 바의 수도 칩 — 수도가 바뀌면 즉시 새 이름으로 갱신된다 */
function renderCapitalHud() {
  const el = $('#hud-capital');
  if (!el) return;
  const cap = game ? E.capitalInfo(game) : null;
  if (!cap) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  el.textContent = `수도 ${cap.ko}`;
  el.title = `수도 ${cap.ko} — 성 방어 ${cap.def}(수도 +${E.CAPITAL.defBonus}) · 치안 ${cap.order} · 훈련 ${cap.train}`;
}

/* 성 시트의 수도 줄 — 수도 표시와 천도 버튼 */
function capitalRowHTML(cityId) {
  const mineCap = E.capitalIdOf(game, game.playerId);
  const cs = E.factionCities(game, game.playerId).length;
  const cost = E.CAPITAL.move;
  const isCap = mineCap === cityId;
  if (isCap) {
    return `<div class="cp-cap"><span class="cs-cap-badge">수도</span>우리 본거지 — 방어 <b>${E.cityDefOf(game, cityId)}</b> · 달마다 치안 +${E.CAPITAL.orderGain} · 훈련 +${E.CAPITAL.trainGain}${cs >= 2 ? `<button class="btn" data-act="capital-open" data-city="${cityId}">수도 천도</button>` : ''}</div>`;
  }
  return `<div class="cp-cap">수도를 이 성으로 옮길 수 있습니다 — 금 <b>${fmt(cost.gold)}</b> · 식량 <b>${fmt(cost.food)}</b> · 행동력 ${cost.ap}<button class="btn" data-act="capital-open" data-city="${cityId}">수도 천도</button></div>`;
}

function capitalRowOf(cityId) {
  const cost = E.CAPITAL.move;
  const myCapital = E.capitalIdOf(game, game.playerId);
  const chk = E.capitalMoveCheck(game, cityId);
  const isCap = myCapital === cityId;
  const canGo = chk.ok;
  return `<div class="wr-row">
    <div class="wr-main">
      <div class="wr-name">${CITY_BY_ID[cityId].ko}${isCap ? '<span class="wr-tag">수도</span>' : ''}${canGo ? '<span class="wr-tag empty">옮길 수 있음</span>' : ''}</div>
      <div class="wr-meta">방어 <b>${E.cityDefOf(game, cityId)}</b> · 치안 <b>${game.cities[cityId].order}</b> · 훈련 <b>${Math.round(game.cities[cityId].train)}</b> · 병력 <b>${fmt(game.cities[cityId].troops)}</b></div>
      ${isCap ? '<div class="wr-meta">지금 우리 수도입니다</div>' : canGo ? `<div class="wr-meta">이 성으로 옮기면 치안 +${cost.newOrder} · 훈련 +${cost.newTrain} · 방어 +${E.CAPITAL.defBonus}</div>` : `<div class="wr-meta">${chk.why}</div>`}
    </div>
    <div class="wr-go"><button class="btn small" data-act="capital-do" data-city="${cityId}" ${canGo ? '' : 'disabled'}>${isCap ? '수도' : '천도'}</button></div>
  </div>`;
}

function openCapitalSheet(preferCityId = null) {
  const cap = E.capitalInfo(game);
  const cities = E.factionCities(game, game.playerId).map((c) => c.id);
  const cost = E.CAPITAL.move;
  const order = preferCityId && cities.includes(preferCityId)
    ? [preferCityId, ...cities.filter((c) => c !== preferCityId)]
    : cities;
  const logs = (game.capitalLog || []).slice(-3).reverse();
  const info = cap
    ? `<p class="note">지금 수도 <b style="color:#ffd79a">${cap.ko}</b> — 성 방어 <b>${cap.def}</b>(수도 +${E.CAPITAL.defBonus}) · 치안 ${cap.order} · 훈련 ${cap.train}. 수도는 달마다 치안 +${E.CAPITAL.orderGain} · 훈련 +${E.CAPITAL.trainGain} 을 받습니다.</p>`
    : '<p class="note">아직 수도가 없습니다.</p>';
  const history = logs.length
    ? `<p class="note">지난 천도 — ${logs.map((l) => `${l.year}.${String(l.month).padStart(2, '0')} ${l.fromKo || '처음'} → ${l.toKo}`).join(' · ')}</p>`
    : '';
  openSheet('수도 천도', `${info}
    <p class="note">성을 2곳 이상 지니면 본거지를 옮길 수 있습니다. 비용은 금 <b>${fmt(cost.gold)}</b> · 식량 <b>${fmt(cost.food)}</b> · 행동력 <b>${cost.ap}</b> — 옮긴 뒤 옛 수도는 치안 -${cost.oldOrder}, 새 수도는 치안 +${cost.newOrder} · 훈련 +${cost.newTrain} 이 되고 연대기(군보)에 남습니다.</p>
    ${order.map(capitalRowOf).join('')}
    ${history}`);
}

function doCapitalMove(cityId) {
  const res = E.moveCapital(game, cityId);
  if (!res.ok) { sfx.fail(); toast(res.msg, 2600); return; }
  sfx.ok();
  closeSheet();
  toast(res.msg, 3200);
  renderGame();
  autoSave();
}

/* ---------- 방랑군 ---------- */
let wanderFocusAt = null;

function renderWanderBar() {
  const bar = $('#wanderbar');
  if (!bar) return;
  const w = E.wanderingOf(game);
  if (!w || (game && game.gameOver)) { bar.classList.add('hidden'); wanderFocusAt = null; return; }
  bar.classList.remove('hidden');
  selectedCity = null;
  const at = E.campCityOf(game);
  const power = E.wanderPower(game);
  const targets = E.wanderTargets(game);
  const empties = targets.filter((t) => t.empty);
  const best = targets.slice().sort((a, b) => b.odds - a.odds)[0];
  const gens = E.factionGenerals(game, game.playerId);
  const shelter = w.shelter && game.factions[w.shelter.fid] ? `${game.factions[w.shelter.fid].name}군 비호 ${Math.max(0, w.shelter.until - game.turn)}개월` : '';
  bar.innerHTML = `
    <div class="wb-row">
      <span class="wb-mark">🏕️</span>
      <b class="wb-name">방랑군</b>
      <span class="wb-sub">${at ? CITY_BY_ID[at.id].ko : ''} 근처 · 떠돈 지 ${w.months}달 · 장수 ${gens.length}명${shelter ? ` · ${shelter}` : ''}</span>
      <span class="wb-nums"><span>병 <b>${fmt(w.troops)}</b></span><span>금 <b>${fmt(w.gold)}</b></span><span>량 <b>${fmt(w.food)}</b></span></span>
    </div>
    <div class="wb-cmds">
      <button class="btn" data-act="wander-move-open">이동<small>이웃 지역으로</small></button>
      <button class="btn" data-act="wander-recruit">의병 모으기<small>${w.recruitedTurn === game.turn ? '이번 달 완료' : '병력·자금 보충'}</small></button>
      <button class="btn" data-act="wander-attack-open">거병·습격<small>${empties.length ? `빈 성 ${empties.length}곳` : best ? `최고 ${Math.round(best.odds * 100)}%` : '이웃 없음'}</small></button>
      <button class="btn" data-act="wander-shelter-open">의탁<small>이웃 세력</small></button>
    </div>
    <div class="wb-note">행동력 <b>${game.actionPoints}/${game.maxActionPoints}</b> · 방랑군 전투력 <b>${fmt(power ? power.power : 0)}</b> — 빈 성에 거병하거나 성을 함락하면 정식 세력으로 돌아섭니다 <button class="mini-btn" data-act="wander-retire-open" style="width:auto;height:20px;padding:0 6px;font-size:9px;color:#e7b7ad;border-color:#6b3a34">은퇴</button></div>`;
  if (wanderFocusAt !== w.at && mapView && at) { wanderFocusAt = w.at; mapView.focusCity(w.at); }
}

function openWanderMoveSheet() {
  const w = E.wanderingOf(game);
  if (!w) return;
  const rows = E.neighbors(w.at).map((cid) => {
    const c = game.cities[cid];
    const owner = c.owner;
    const gens = E.generalsInCity(game, cid).length;
    const empty = gens === 0;
    const here = cid === w.at;
    return `<div class="wr-row">
      <div class="wr-main">
        <div class="wr-name">${CITY_BY_ID[cid].ko}<span class="wr-tag">${owner ? fname(owner) : '재야'}</span>${empty ? '<span class="wr-tag empty">빈 성</span>' : ''}</div>
        <div class="wr-meta">병력 <b>${fmt(c.troops)}</b> · 방어 <b>${E.cityDefOf(game, cid)}</b> · 장수 <b>${gens}</b>명</div>
      </div>
      <div class="wr-go"><button class="btn small" data-act="wander-move" data-city="${cid}" ${here ? 'disabled' : ''}>${here ? '머무는 곳' : '이동'}</button></div>
    </div>`;
  }).join('');
  openSheet('방랑군 이동', `<p class="note">이웃한 지역으로 머문 곳을 옮깁니다(행동력 ${E.WANDER.move.ap}). 옮긴 곳에서 빈 성 거병·습격·의탁을 할 수 있습니다.</p>${rows}`);
}

function doWanderMove(cityId) {
  const res = E.wanderMove(game, cityId);
  if (!res.ok) { sfx.fail(); toast(res.msg, 2400); return; }
  sfx.ok();
  closeSheet();
  toast(res.msg, 2200);
  renderGame();
  autoSave();
}

function doWanderRecruit() {
  const res = E.wanderRecruit(game);
  if (!res.ok) { sfx.fail(); toast(res.msg, 2400); return; }
  sfx.ok();
  toast(res.msg, 2800);
  renderGame();
  autoSave();
}

function openWanderAttackSheet() {
  const w = E.wanderingOf(game);
  if (!w) return;
  const rows = E.wanderTargets(game).map((t) => {
    const bannerOk = E.wanderBannerCheck(game, t.cityId);
    const raidOk = E.wanderRaidCheck(game, t.cityId);
    const canBanner = t.empty && bannerOk.ok;
    const tip = t.empty && !bannerOk.ok ? bannerOk.why : '';
    const chance = Math.round(t.odds * 100);
    return `<div class="wr-row">
      <div class="wr-main">
        <div class="wr-name">${t.ko}<span class="wr-tag">${t.ownerName}</span>${t.empty ? '<span class="wr-tag empty">빈 성</span>' : ''}${t.capital ? '<span class="wr-tag">수도</span>' : ''}</div>
        <div class="wr-meta">병력 <b>${fmt(t.troops)}</b> · 방어 <b>${t.def}</b> · 수비 장수 <b>${t.generals}</b>명 · 승산 <b>${chance}%</b></div>
        ${tip ? `<div class="wr-meta">${tip}</div>` : ''}
      </div>
      <div class="wr-go">${t.empty
        ? `<button class="btn small" data-act="wander-banner" data-city="${t.cityId}" ${canBanner ? '' : 'disabled'}>거병</button>`
        : `<button class="btn small" data-act="wander-raid" data-city="${t.cityId}" ${raidOk.ok ? '' : 'disabled'}>습격</button>`}</div>
    </div>`;
  }).join('');
  openSheet('거병 · 습격', `<p class="note">수비 장수가 없는 <b>빈 성</b>에는 거병해 들어갈 수 있고(병력 ${fmt(E.WANDER.banner.minTroops)} 이상), 다른 성은 습격으로 빼앗습니다. 성을 차지하면 그곳이 새 수도가 되어 정식 세력으로 돌아섭니다.</p>${rows || '<p class="note">이웃에 갈 곳이 없습니다.</p>'}`);
}

function wanderResultSheet(title, html) {
  openSheet(title, html);
  renderGame();
  autoSave();
}

/* 방랑군에서 돌아와 성을 얻었으면 — 그 성을 펼쳐 보여 준다 */
function selectNewCapital(cityId) {
  selectedCity = cityId;
  cityPanelOpen = true;
  cityCmdGroup = null;
  wanderFocusAt = null;
  if (mapView) { mapView.setSelected(cityId); mapView.focusCity(cityId); }
}

function doWanderBanner(cityId) {
  const res = E.wanderBanner(game, cityId);
  if (!res.ok) { sfx.fail(); toast(res.msg, 2600); return; }
  sfx.win();
  selectNewCapital(cityId);
  wanderResultSheet('방랑군 재기', `
    <div style="text-align:center;padding:10px 0 2px">
      <div style="font-size:23px;letter-spacing:1px;color:#f5d97a">${CITY_BY_ID[cityId].ko}에 깃발을 세우다</div>
    </div>
    <p class="note">수비 장수가 없던 빈 성에 들어가 거병했습니다${res.loss ? ` (병력 ${fmt(res.loss)}명 손실)` : ''}. 이 성을 새 수도로 정하고 함께한 장수들이 들어앉았습니다.</p>
    <p class="note">이제 다시 성을 다스리는 세력입니다 — 내정을 닦고 이웃을 살피며 잃은 땅을 되찾으세요.</p>
    <button class="btn big" data-act="sheet-close" style="margin-top:10px">계속</button>`);
}

function doWanderRaid(cityId) {
  const res = E.wanderRaid(game, cityId);
  if (!res.ok) { sfx.fail(); toast(res.msg, 2600); return; }
  if (res.win) {
    sfx.win();
    selectNewCapital(cityId);
    wanderResultSheet('방랑군 재기', `
      <div style="text-align:center;padding:10px 0 2px">
        <div style="font-size:23px;letter-spacing:1px;color:#f5d97a">${CITY_BY_ID[cityId].ko} 함락</div>
      </div>
      <p class="note">방랑군이 ${E.withJosa(CITY_BY_ID[cityId].ko, '을')} 빼앗았습니다. 새 수도로 정하고 정식 세력으로 돌아왔습니다. (승산 ${res.chance ? Math.round(res.chance * 100) : 0}% · 병력 ${fmt(res.loss || 0)}명 손실)</p>
      <button class="btn big" data-act="sheet-close" style="margin-top:10px">계속</button>`);
    return;
  }
  sfx.lose();
  wanderResultSheet('습격 실패', `
    <p class="note">${CITY_BY_ID[cityId].ko} 습격이 실패했습니다. 병력 ${fmt(res.loss || 0)}명을 잃었습니다${res.troops != null ? ` — 남은 방랑군 병력 <b>${fmt(res.troops)}</b>명` : ''}.</p>
    ${game.gameOver ? '<p class="note">병력이 다해 방랑군이 흩어졌습니다.</p>' : '<p class="note">의병을 다시 모아 승산을 높인 뒤 거듭 도전하세요.</p>'}
    <button class="btn big" data-act="sheet-close" style="margin-top:10px">계속</button>`);
}

function openWanderShelterSheet() {
  const w = E.wanderingOf(game);
  if (!w) return;
  const rows = E.wanderShelterTargets(game).map((t) => `<div class="wr-row">
    <div class="wr-main">
      <div class="wr-name">${t.name}군<span class="wr-tag">${t.cityKo} 이웃</span>${t.ok ? '<span class="wr-tag empty">받아 줄 만함</span>' : ''}</div>
      <div class="wr-meta">우호도 <b>${t.rel}</b> (${E.WANDER.shelter.minRel} 이상 필요) · 병력 +${fmt(E.WANDER.shelter.troops)} · 금 +${fmt(E.WANDER.shelter.gold)} · 식량 +${fmt(E.WANDER.shelter.food)} · ${E.WANDER.shelter.months}개월 비호</div>
    </div>
    <div class="wr-go"><button class="btn small" data-act="wander-shelter" data-fid="${t.fid}" ${t.ok ? '' : 'disabled'}>의탁</button></div>
  </div>`).join('');
  openSheet('다른 세력 의탁', `<p class="note">이웃 세력에 몸을 의탁해 병력·자금을 받고 ${E.WANDER.shelter.months}개월 비호를 얻습니다(행동력 ${E.WANDER.shelter.ap}). 우호도가 ${E.WANDER.shelter.minRel} 이상이어야 받아 줍니다.</p>${rows || '<p class="note">이웃에 의탁할 세력이 없습니다.</p>'}`);
}

function doWanderShelter(fid) {
  const res = E.wanderShelter(game, fid);
  if (!res.ok) { sfx.fail(); toast(res.msg, 2600); return; }
  sfx.ok();
  closeSheet();
  toast(res.msg, 3000);
  renderGame();
  autoSave();
}

function openWanderRetireSheet() {
  const w = E.wanderingOf(game);
  if (!w) return;
  openSheet('방랑군 은퇴', `<p class="note">방랑군을 접고 이 판을 끝냅니다. 지금까지의 기록은 연대기에 남지만, 더는 재기할 수 없습니다.</p>
    <p class="note">떠돈 지 ${w.months}달 · 병력 <b>${fmt(w.troops)}</b> · 금 <b>${fmt(w.gold)}</b> · 식량 <b>${fmt(w.food)}</b></p>
    <button class="btn big" data-act="wander-retire" style="margin-top:8px">은퇴하고 끝내기</button>
    <button class="btn big ghost" data-act="sheet-close" style="margin-top:6px">계속 떠돈다</button>`);
}

function doWanderRetire() {
  E.declineWander(game);
  closeSheet();
  sfx.lose();
  renderGame();
  autoSave();
  setTimeout(showEnding, 300);
}

/* 마지막 성을 잃었을 때 — 재기 / 은퇴를 고른다 */
function openWanderChoice(fp) {
  const p = fp || game.pendingWander;
  if (!p) return;
  openSheet('마지막 성을 잃었습니다', `
    <div style="text-align:center;padding:8px 0 2px">
      <div style="font-size:22px;letter-spacing:1px;color:#e8a97a">${p.cityKo ? `${p.cityKo} 함락` : '세력 멸망'}</div>
    </div>
    <p class="note">${fname(game.playerId)}군이 마지막 성을 잃었습니다. 그래도 끝은 아닙니다 — 남은 장수 <b>${p.generals}</b>명과 병력 <b>${fmt(p.troops)}</b>명, 금 <b>${fmt(p.gold)}</b> · 식량 <b>${fmt(p.food)}</b>을 이끌고 <b style="color:#ffd79a">방랑군</b>으로 재기할 수 있습니다.</p>
    <p class="note">방랑군은 성 없이 ${p.atKo} 근처를 떠돌며 의병을 모으고, 수비 장수가 없는 빈 성에 거병하거나 이웃 성을 습격해 함락하면 정식 세력으로 돌아옵니다(새 수도 확정).</p>
    <button class="btn big" data-act="wander-revive" style="margin-top:8px">방랑군으로 재기</button>
    <button class="btn big ghost" data-act="wander-decline" style="margin-top:6px">은퇴하고 게임을 끝낸다</button>`);
}

function doWanderRevive() {
  const res = E.startWandering(game);
  closeSheet();
  if (!res.ok) { sfx.fail(); toast(res.msg, 2400); renderGame(); return; }
  sfx.ok();
  wanderFocusAt = null;
  selectedCity = null;
  toast(res.msg, 3400);
  renderGame();
  autoSave();
}

function doWanderDecline() {
  const res = E.declineWander(game);
  closeSheet();
  sfx.lose();
  toast(res.msg, 2600);
  renderGame();
  autoSave();
  setTimeout(showEnding, 300);
}

/* ---------- 시트 ---------- */
function openSheet(title, html) {
  $('#sheet-title').textContent = title;
  $('#sheet-body').innerHTML = html;
  $('#sheet').classList.remove('hidden');
  document.body.classList.add('sheet-open');
}
function closeSheet() {
  $('#sheet').classList.add('hidden');
  document.body.classList.remove('sheet-open');
}

function officerRowHTML(g, actionAct, extra = '', disabledHint = '') {
  const t = gd(g.id);
  const done = g.acted || g.captive;
  const rk = E.rankInfoOf(game, g.id);
  return `<button class="officer-row ${done ? 'done' : ''}" data-act="${actionAct}" data-officer="${g.id}" ${done ? 'disabled' : ''}>
    <img src="${portraitURL(g.id, t, 40, colorOf(g.faction))}" alt="${t.ko}" />
    <div class="or-main">
      <div class="or-name">${t.ko} ${orTagHTML(t)}</div>
      <div class="or-stats"><span>통<b>${t.lead}</b></span><span>무<b>${t.war}</b></span><span>지<b>${t.int}</b></span><span>정<b>${t.pol}</b></span><span>매<b>${t.cha}</b></span><span>충<b>${g.loyalty}</b></span><span>친<b>${E.affinityOf(game, g.id)}</b></span></div>
      <div class="or-rankline">
        <span class="or-rank ${rk.canPromote ? 'up' : ''}">${rk.ko}</span>
        <div class="merit-bar"><i style="width:${Math.round(rk.progress * 100)}%"></i></div>
        <em>공적 ${rk.merit}${rk.next && rk.merit < rk.next.merit ? ` · ${rk.next.merit - rk.merit} 남음` : ''}</em>
      </div>
    </div>
    <div class="or-go">${done ? '완료' : extra || '선택'}</div>
  </button>`;
}
function skillName(id) {
  const map = { hwagye: '화계', hollan: '혼란', gomu: '고무', chiryo: '치료', jeogyeok: '저격', dolgyeok: '돌격', cheolbyeok: '철벽', sujeon: '수전', sinsan: '신산', tongsol: '통솔', yongmaeng: '용맹', wieom: '위엄', indeok: '인덕', gyeonsu: '견수', hogwi: '호위', bigyeok: '비장', pokgyeok: '폭격' };
  return map[id] || id;
}

/* ---------- 고유 특기 칩 ----------
 * 장수 카드·상세·전장에서 특기를 아이콘 + 한글 이름 + 짧은 설명(툴팁)으로 보여 준다.
 * 390px 폭에서도 줄바꿈·넘침이 없게 칩은 한 줄 안에서 접히고, 이름은 두 글자로 짧다. */
function specChipHTML(id, extra = '') {
  const s = SPECIALTIES[id];
  if (!s) return '';
  return `<span class="sp-chip role-${s.role}${extra ? ' ' + extra : ''}" title="${s.ko} — ${s.desc}" aria-label="특기 ${s.ko} — ${s.desc}"><i aria-hidden="true">${s.icon}</i>${s.ko}</span>`;
}

function specChipsHTML(t, extra = '') {
  if (!t) return '';
  const ids = specialtiesOf(t);
  if (!ids.length) return '';
  return `<span class="sp-chips${extra ? ' ' + extra : ''}">${ids.map((id) => specChipHTML(id)).join('')}</span>`;
}

/* 장수 카드의 병과·특기 줄 — 병과 칩 뒤에 특기 칩을 붙인다 */
function orTagHTML(t) {
  return `<span class="or-tag">${t.arms}</span>${specChipsHTML(t, 'or-spec')}`;
}

/* 장수 상세의 특기 설명 한 줄 */
function specDescHTML(t) {
  const ids = specialtiesOf(t);
  if (!ids.length) return '';
  return `<div class="gd-specdesc">${ids.map((id) => {
    const s = SPECIALTIES[id];
    return `<div><b><i aria-hidden="true">${s.icon}</i> ${s.ko}</b><em>${SPECIALTY_ROLES[s.role] || ''}</em> ${s.desc}</div>`;
  }).join('')}</div>`;
}

let sheetCommandType = null;
let sheetCityId = null;

function openCommandSheet(type, cityId) {
  sheetCommandType = type;
  sheetCityId = cityId;
  const c = game.cities[cityId];
  const label = E.COMMANDS[type] ? E.COMMANDS[type].ko : type;
  const gens = E.generalsInCity(game, cityId);
  if (!gens.length) { toast('이 성에는 명령을 내릴 장수가 없습니다.'); sfx.fail(); return; }
  if (type === 'hire') {
    const free = E.freeGeneralsInCity(game, cityId);
    if (!free.length) { toast('이 성에 재야 장수가 없습니다.'); sfx.fail(); return; }
    const officer = E.bestOfficer(game, cityId, 'cha');
    const need = E.commandCost('hire');
    const ap = game.actionPoints;
    const block = !officer
      ? '이번 달에 명령할 수 있는 장수가 없습니다. 이 성 장수가 모두 명령을 마쳤으니 다음 달에 다시 시도하세요.'
      : ap < need ? `행동력이 부족합니다. (필요 ${need} · 남은 ${ap})` : null;
    if (block) toast(block, 2800);
    const rows = free.map((g) => {
      const t = gd(g.id);
      const aff = E.affinityOf(game, g.id);
      const chance = Math.round(E.hireChance(game, cityId, g.id, officer ? officer.id : null) * 100);
      const bef = E.befriendCheck(game, g.id).ok;
      return `<div class="officer-row hire">
        <img src="${portraitURL(g.id, t, 40, '#444')}" alt="${t.ko}" />
        <div class="or-main"><div class="or-name">${t.ko} ${orTagHTML(t)}</div>
        <div class="or-stats"><span>통<b>${t.lead}</b></span><span>무<b>${t.war}</b></span><span>지<b>${t.int}</b></span><span>매<b>${t.cha}</b></span></div>
        <div class="or-stats"><span>친밀 <b>${aff}</b> ${E.affinityLabel(aff)}</span><span>등용 성공률 <b>${chance}%</b></span></div></div>
        <div class="pw-btns">
          <button class="pw-btn rel" data-act="befriend" data-gid="${g.id}" data-city="${cityId}" ${bef ? '' : 'disabled'}>친교 200</button>
          <button class="pw-btn rec" data-act="do-hire" data-officer="${g.id}" data-city="${cityId}" ${block ? 'disabled' : ''}>등용</button>
        </div>
      </div>`;
    }).join('');
    const warn = block ? `<div class="warn-box">${block}</div>` : '';
    openSheet(`${cityId ? CITY_BY_ID[cityId].ko : ''} 등용`, `${warn}<p class="note">친밀도가 낮으면 고개를 숙이지 않습니다. 친교(금 200 · 행동력 1)로 친밀도를 쌓은 뒤 등용하세요. 등용은 군주 매력과 명성으로 겨룹니다.</p>${rows}`);
    return;
  }
  if (type === 'transport') {
    openTransportSheet(cityId);
    return;
  }
  if (type === 'reward') {
    const targets = gens.filter((g) => g.id !== game.factions[game.playerId].lord);
    const rows = targets.sort((a, b) => a.loyalty - b.loyalty).map((g) => {
      const t = gd(g.id);
      const maxed = g.loyalty >= 100;
      return `<button class="officer-row" data-act="do-reward" data-officer="${g.id}" data-city="${cityId}" ${maxed ? 'disabled' : ''}>
        <img src="${portraitURL(g.id, t, 40, colorOf(g.faction))}" alt="${t.ko}" />
        <div class="or-main"><div class="or-name">${t.ko}</div>
        <div class="or-stats"><span>충성 <b>${g.loyalty}</b></span><span>친밀 <b>${E.affinityOf(game, g.id)}</b></span><span>매력 <b>${t.cha}</b></span></div></div>
        <div class="or-go">${maxed ? '최대' : '포상'}</div></button>`;
    }).join('');
    openSheet('포상 — 금 120', `<p class="note">포상할 장수를 고르면 충성이 오르고 친밀도도 조금 오릅니다. 충성도는 100이 상한이므로 그만큼만 오르고, 오른 만큼을 알려 드립니다.</p>${rows || '<p class="note">포상할 장수가 없습니다.</p>'}`);
    return;
  }
  const sizeNote = (type === 'agri' || type === 'comm' || type === 'order' || type === 'water')
    ? (() => {
        const sz = E.citySizeOf(game, cityId);
        const cap = E.cityStatCap(game, cityId);
        const orderCap = E.cityStatCap(game, cityId, 'order');
        const remain = E.citySizeUpRemain(game, cityId);
        const capText = `농업·상업·수리 ${cap} · 치안 ${orderCap}`;
        return remain === null
          ? `<p class="note size-note">이 성은 <b>특대형</b> — 가장 큰 규모입니다. (내정 상한 ${capText})</p>`
          : `<p class="note size-note">이 성은 <b>${E.citySizeKoOf(game, cityId)}</b> — ${capText}까지 채우면 <b>${E.withJosa(CITY_SIZES[sz + 1].ko, '로')}</b> 승격합니다. (남은 내정 ${remain})</p>`;
      })()
    : '';
  const rows = gens.map((g) => officerRowHTML(g, 'do-command')).join('');
  const extra = sizeNote + (type === 'draft' ? `<p class="note">징병: 금 250 · 식량 400 · 행동력 2. 징병한 장수의 통솔이 많을수록 병력이 많이 모이고, 성 규모가 클수록 더 많이 모입니다(소형 ×1.0 · 중형 ×1.25 · 대형 ×1.5 · 특대형 ×1.8). 주둔 상한은 <b>${fmt(E.cityTroopsCap(game, cityId))}</b> — 성 인구 ${fmt(E.cityPopOf(game, cityId))}의 30%와 ${E.citySizeKoOf(game, cityId)} 맥스(${fmt(CITY_SIZES[E.citySizeOf(game, cityId)].troopCap)}) 중 작은 쪽입니다.</p>`
    : type === 'search' ? '<p class="note">탐색: 숨은 인재·금·식량을 찾습니다. 지력이 높을수록 유리합니다.</p>'
    : `<p class="note">${E.COMMANDS[type] ? E.COMMANDS[type].desc : ''} 행동력 1을 사용합니다.</p>`);
  openSheet(`${CITY_BY_ID[cityId].ko} — ${label}`, extra + rows);
}

/* ---------- 집중 탐색 (재야 장수 초빙) ---------- */
function openFocusSearchSheet(cityId) {
  const city = CITY_BY_ID[cityId];
  const all = E.focusSearchCandidates(game, cityId);
  const officer = E.bestOfficer(game, cityId, 'int');
  const cost = E.FOCUS_SEARCH.gold;
  const gold = game.cities[cityId] ? game.cities[cityId].gold : 0;
  const full = E.generalsInCity(game, cityId).length >= 12;
  const blocked = full ? '이 성의 장수가 12명을 넘어 더 맞아들일 수 없습니다. 다른 성에서 청하세요.'
    : !officer ? '이 성에서 사자로 나설 장수가 없습니다 — 모두 이번 달 명령을 마쳤습니다.'
    : game.actionPoints < 1 ? '행동력이 부족합니다. 다음 달에 다시 청하세요.'
    : gold < cost ? `이 성의 금이 부족합니다(금 ${fmt(cost)} 필요).` : null;
  const ot = officer ? gd(officer.id) : null;
  const rows = all.slice(0, 40).map((g) => {
    const chance = Math.round(g.chance * 100);
    return `<div class="officer-row hire">
      <img src="${portraitURL(g.id, g, 40, '#444')}" alt="${g.ko}" />
      <div class="or-main"><div class="or-name">${g.ko} ${orTagHTML(g)}</div>
      <div class="or-stats"><span>통<b>${g.lead}</b></span><span>무<b>${g.war}</b></span><span>지<b>${g.int}</b></span><span>매<b>${g.cha}</b></span></div>
      <div class="or-stats"><span>${g.cityKo}<b>${g.ownerName}</b></span><span>친밀 <b>${g.affinity}</b></span><span>승낙 <b>${chance}%</b></span></div></div>
      <div class="pw-btns"><button class="pw-btn rec" data-act="focus-do" data-gid="${g.id}" data-city="${cityId}" ${blocked ? 'disabled' : ''}>초빙</button></div>
    </div>`;
  }).join('');
  openSheet(`${city.ko} — 집중 탐색`, `
    ${blocked ? `<div class="warn-box">${blocked}</div>` : ''}
    <p class="note">사자로 나설 장수 <b>${ot ? `${ot.ko}` : '없음'}</b>${ot ? ` (지력 ${ot.int} · 매력 ${ot.cha})` : ''} — 금 ${fmt(cost)} · 행동력 1. 성공하면 그 인물이 이 성으로 와서 <b>인사 → 등용</b>으로 부를 수 있습니다. 이름난 명장일수록 사자를 사양하고, 친밀도·명성이 높으면 응합니다.</p>
    ${rows || '<p class="note">세상에 나온 재야 인재가 없습니다.</p>'}
    ${all.length > 40 ? `<p class="note">이름난 순 40명만 보여 줍니다 — 후보 모두 ${all.length}명.</p>` : ''}`);
}

function doFocusSearch(cityId, gid) {
  const officer = E.bestOfficer(game, cityId, 'int');
  const res = E.focusSearch(game, cityId, officer ? officer.id : null, gid);
  if (!res.ok) { sfx.fail(); toast(res.msg, 2600); return; }
  renderGame();
  autoSave();
  if (res.hit) sfx.win ? sfx.win() : sfx.ok(); else sfx.fail();
  toast(res.msg, res.hit ? 3600 : 2800);
  if ((res.onboard || []).length) setTimeout(() => onboardToast(res.onboard), res.hit ? 1200 : 400);
  if (!$('#sheet').classList.contains('hidden')) openFocusSearchSheet(cityId);
}

/* ---------- 진형 전수 (같은 성 스승 장수에게 배우기) ---------- */
let learnDraft = null;

function openFormationLearnSheet(cityId) {
  const rows = E.cityLearnableFormations(game, cityId);
  const first = rows.find((r) => r.id !== 'eorin') || rows[0];
  learnDraft = { cityId, formId: first ? first.id : null };
  renderFormationLearnSheet();
  if (rows.length) sfx.click(); else sfx.fail();
}

function renderFormationLearnSheet() {
  if (!learnDraft) return;
  const { cityId } = learnDraft;
  const city = CITY_BY_ID[cityId];
  const open = E.cityLearnableFormations(game, cityId);
  if (!open.some((r) => r.id === learnDraft.formId)) {
    const first = open.find((r) => r.id !== 'eorin') || open[0];
    learnDraft.formId = first ? first.id : null;
  }
  const formId = learnDraft.formId;
  const known = E.cityFormationTeachers(game, cityId);
  const ap = game.actionPoints;
  const form = formId ? FORMATIONS[formId] : null;
  const chips = known.length
    ? `<div class="chip-row learn-forms">${known.map((r) => {
      const can = open.some((x) => x.id === r.id);
      return `<button class="pick-chip ${r.id === formId ? 'on' : ''}" data-act="learn-form" data-form="${r.id}" ${can ? '' : 'disabled'}>${r.ko}<small>스승 ${r.teachers.map((t) => t.ko).join('·')}</small></button>`;
    }).join('')}</div>`
    : '';
  const rows = formId ? E.generalsInCity(game, cityId).map((g) => {
    const t = gd(g.id);
    const owns = E.knowsFormation(game, g.id, formId);
    const mastery = owns ? 100 : E.formationMasteryOf(game, g.id, formId);
    const blocked = owns || g.acted || ap < 1;
    const tag = owns ? '보유' : g.acted ? '완료' : ap < 1 ? '행동력' : '전수';
    return `<button class="officer-row learn ${owns ? 'done' : ''}" data-act="learn-do" data-officer="${g.id}" ${blocked ? 'disabled' : ''}>
      <img src="${portraitURL(g.id, t, 40, colorOf(g.faction))}" alt="${t.ko}" />
      <div class="or-main">
        <div class="or-name">${t.ko} ${orTagHTML(t)}</div>
        <div class="or-stats"><span>통솔<b>${t.lead}</b></span><span>지력<b>${t.int}</b></span><span>${owns ? '주력 진형' : '숙련도'}</span></div>
        <div class="learn-bar ${owns ? 'full' : ''}"><div class="learn-gauge"><i style="width:${Math.max(owns ? 100 : mastery, 3)}%"></i></div><em>${owns ? '익힘' : `${mastery}/100`}</em></div>
      </div>
      <div class="or-go">${tag}</div>
    </button>`;
  }).join('') : '';
  const warn = ap < 1 ? '<div class="warn-box">행동력이 부족합니다. 다음 달에 다시 시도하세요.</div>'
    : !known.length ? '<div class="warn-box">이 성에는 진형을 전수해 줄 스승 장수가 없습니다. 그 진형을 아는 장수를 같은 성에 두세요.</div>'
    : !formId ? '<div class="warn-box">이번 달에 전수받을 수 있는 장수가 없습니다 — 모두 이미 배웠거나 이번 달 행동을 마쳤습니다.</div>'
    : '';
  const detail = form ? `<div class="learn-info"><b>${form.ko}</b><span>${form.desc}</span><em>${formationCounterText(formId)}</em></div>` : '';
  openSheet(`${city.ko} — 진형 전수`, `
    ${warn}
    <p class="note">같은 성에 그 진형을 아는 아군 스승 장수가 있어야 전수받을 수 있습니다. 제자만 행동력 1과 이번 달 행동을 쓰고, 스승은 성에 주둔하기만 하면 됩니다. 한 번에 25~36%씩 쌓여 3~4번 훈련해야 익힐 수 있습니다.</p>
    ${chips}
    ${detail}
    ${rows || '<p class="note">전수받을 장수를 고르세요.</p>'}
    <p class="note" style="margin-top:8px">100%에 이르면 그 진형이 제자의 주력 진형에 영구히 붙어 출진 때 고를 수 있습니다.</p>`);
}

function doLearnFormation(gid) {
  if (!learnDraft || !learnDraft.formId) return;
  const res = E.trainFormation(game, learnDraft.cityId, gid, learnDraft.formId);
  if (!res.ok) { sfx.fail(); toast(res.msg, 2800); return; }
  if (res.known) sfx.win(); else sfx.ok();
  renderGame();
  autoSave();
  const t = gd(gid);
  const fx = res.fx || {};
  playActionFx({
    kind: 'learn', name: fx.name || t.ko, line: fx.line || res.msg, delta: fx.delta || '',
    merit: res.merit || 0, portrait: portraitURL(gid, t, 64, colorOf(game.playerId)),
  }).then(() => { if (learnDraft && !$('#sheet').classList.contains('hidden')) renderFormationLearnSheet(); });
}

function openTransportSheet(cityId) {
  const targets = E.adjacentFriends(game, cityId);
  const c = game.cities[cityId];
  const gens = E.generalsInCity(game, cityId);
  uiState.trTarget = targets[0];
  uiState.trGold = 0; uiState.trFood = 0; uiState.trTroops = 0;
  const room = transportRoomTo(uiState.trTarget);
  const maxTroops = Math.min(c.troops, room);
  openSheet(`${CITY_BY_ID[cityId].ko} 수송`,
    `<p class="note">인접한 아군 성으로 금·식량·병력을 보냅니다. 금·식량만, 병력만, 또는 셋 다 함께 보낼 수 있습니다.</p>
     <div class="chip-row" id="tr-targets">${targets.map((t, i) => `<button class="pick-chip ${i === 0 ? 'on' : ''}" data-act="tr-target" data-city="${t}">${CITY_BY_ID[t].ko}</button>`).join('')}</div>
     <div class="field-row"><label>금 (보유 ${fmt(c.gold)})</label><div class="stepper"><button data-act="tr-gold-" data-city="${cityId}">－</button><input id="tr-gold" type="number" value="0" min="0" max="${c.gold}" inputmode="numeric" /><button data-act="tr-gold+" data-city="${cityId}">＋</button></div></div>
     <div class="field-row"><label>식량 (보유 ${fmt(c.food)})</label><div class="stepper"><button data-act="tr-food-" data-city="${cityId}">－</button><input id="tr-food" type="number" value="0" min="0" max="${c.food}" inputmode="numeric" /><button data-act="tr-food+" data-city="${cityId}">＋</button></div></div>
     <div class="field-row"><label>병력 (보유 ${fmt(c.troops)})</label><div class="stepper"><button data-act="tr-troop-" data-city="${cityId}">－</button><input id="tr-troop" type="number" value="0" min="0" max="${maxTroops}" inputmode="numeric" /><button data-act="tr-troop+" data-city="${cityId}">＋</button></div></div>
     <p class="note" id="tr-room">${transportRoomText()}</p>
     <div id="tr-officers">${gens.map((g) => officerRowHTML(g, 'do-transport')).join('')}</div>
     <p class="note" id="tr-note">보낼 장수를 고르면 실행됩니다. 훈련도는 병력 수로 가중 평균해 옮겨집니다.</p>`);
}
const uiState = { trTarget: null, trGold: 0, trFood: 0, trTroops: 0 };

/* 도착 성의 병력 빈자리 — 주둔 상한(성 규모·인구 30%)까지 */
function transportRoomTo(cityId) {
  const to = cityId ? game.cities[cityId] : null;
  if (!to) return 0;
  return Math.max(0, E.cityTroopsCap(game, cityId) - to.troops);
}
function transportRoomText() {
  const to = uiState.trTarget ? game.cities[uiState.trTarget] : null;
  if (!to) return '';
  const cap = E.cityTroopsCap(game, uiState.trTarget);
  const room = transportRoomTo(uiState.trTarget);
  return `${CITY_BY_ID[uiState.trTarget].ko} 주둔 ${fmt(to.troops)} / 상한 ${fmt(cap)} — 보낼 수 있는 병력 ${fmt(room)}명`;
}
/* 도착 성을 바꾸면 병력 상한·안내를 그 성 기준으로 다시 맞춘다 */
function syncTransportTarget() {
  const to = game.cities[uiState.trTarget];
  const inp = $('#tr-troop');
  if (!inp || !to) return;
  const maxTroops = Math.min(game.cities[sheetCityId].troops, transportRoomTo(uiState.trTarget));
  inp.max = String(maxTroops);
  const cur = parseInt(inp.value || '0', 10) || 0;
  if (cur > maxTroops) inp.value = String(maxTroops);
  uiState.trTroops = parseInt(inp.value || '0', 10) || 0;
  const note = $('#tr-room');
  if (note) note.textContent = transportRoomText();
}

/* ---------- 명령 실행 ---------- */
const ANIMATED_COMMANDS = new Set(['agri', 'comm', 'order', 'water', 'draft', 'train', 'hire', 'reward']);

function doCommand(type, officerId, cityId) {
  const res = E.runCommand(game, type, { cityId, officerId });
  closeSheet();
  if (!res.ok) { sfx.fail(); toast(res.msg); return; }
  sfx.ok();
  renderGame();
  autoSave();
  // 규모 승격은 연출이 끝난 뒤 따로 한 번 더 알린다
  const up = res.sizeUp;
  const promoteToast = () => {
    if (!up) return;
    sfx.win ? sfx.win() : sfx.ok();
    toast(`${up.cityKo} — ${up.fromKo} → ${up.toKo} 승격! 농업·상업·수리 상한 ${up.capTo} · 치안 상한 100 · 징병 ×${up.draftTo}`, 3600);
  };
  const ob = res.onboard || [];
  if (!ANIMATED_COMMANDS.has(type)) { toast(ob.length ? `${res.msg}\n${onboardLine(ob)}` : res.msg); promoteToast(); return; }
  const fx = res.fx || {};
  const gid = officerId;
  const t = gd(gid);
  playActionFx({
    kind: fx.kind || type, name: fx.name || t.ko, line: fx.line || res.msg, delta: fx.delta || '',
    merit: fx.merit || res.merit || 0, tone: fx.tone, portrait: portraitURL(gid, t, 64, colorOf(game.playerId)),
  }).then(() => { if (ob.length) onboardToast(ob); });
  if (up) setTimeout(promoteToast, 2100);
}

function doHire(cityId, gid) {
  const officer = E.bestOfficer(game, cityId, 'cha');
  const need = E.commandCost('hire');
  if (!officer) {
    toast('등용에 나설 장수가 없습니다 — 이 성 장수가 모두 이번 달 명령을 마쳤습니다.', 2800);
    sfx.fail();
    openCommandSheet('hire', cityId);
    return;
  }
  if (game.actionPoints < need) {
    toast(`행동력이 부족합니다. (필요 ${need} · 남은 ${game.actionPoints})`, 2800);
    sfx.fail();
    openCommandSheet('hire', cityId);
    return;
  }
  const res = E.runCommand(game, 'hire', { cityId, officerId: officer.id, hireId: gid });
  closeSheet();
  if (!res.ok) { sfx.fail(); toast(res.msg, 2600); return; }
  sfx.ok();
  renderGame(); autoSave();
  const fx = res.fx || {};
  const t = gd(officer.id);
  playActionFx({
    kind: 'hire', name: fx.name || t.ko, line: fx.line || res.msg, delta: fx.delta || '',
    merit: res.merit || 0, tone: fx.tone, portrait: portraitURL(officer.id, t, 64, colorOf(game.playerId)),
  }).then(() => { if ((res.onboard || []).length) onboardToast(res.onboard); });
}

/* 친교 — 금 200 · 행동력 1 → 친밀도 +12~18 */
function doBefriend(gid) {
  const res = E.befriend(game, gid);
  if (!res.ok) { sfx.fail(); toast(res.msg, 2400); return; }
  sfx.coin();
  renderGame(); autoSave();
  const title = $('#sheet-title') ? $('#sheet-title').textContent : '';
  const refresh = () => {
    if ($('#sheet').classList.contains('hidden')) return;
    if (title.includes('등용') && sheetCityId) openCommandSheet('hire', sheetCityId);
    else if (title.includes('계략') && plotDraft) renderPlotSheet();
  };
  const fx = res.fx || {};
  const agentId = fx.gid || gid;
  const at = gd(agentId);
  playActionFx({
    kind: 'befriend', name: fx.name || at.ko, line: fx.line || res.msg, delta: fx.delta || '',
    merit: res.merit || 0, portrait: portraitURL(agentId, at, 64, colorOf(game.playerId)),
  }).then(refresh);
}

function doReward(cityId, gid) {
  const officer = E.bestOfficer(game, cityId, 'cha');
  if (!officer) return;
  const res = E.runCommand(game, 'reward', { cityId, officerId: officer.id, rewardId: gid });
  closeSheet();
  if (!res.ok) { sfx.fail(); toast(res.msg); return; }
  sfx.coin();
  renderGame(); autoSave();
  const fx = res.fx || {};
  const t = gd(officer.id);
  playActionFx({
    kind: 'reward', name: fx.name || t.ko, line: fx.line || res.msg, delta: fx.delta || '',
    merit: res.merit || 0, portrait: portraitURL(officer.id, t, 64, colorOf(game.playerId)),
  });
}

/* ---------- 도시간 장수 이동 ---------- */
let moveDraft = null;

function openMoveSheet(cityId) {
  const dests = E.moveDestinations(game, cityId);
  if (!dests.length) { toast('옮겨 갈 다른 내 성이 없습니다.'); sfx.fail(); return; }
  const ready = E.generalsInCity(game, cityId).filter((g) => !g.acted);
  if (!ready.length) { toast('이번 달에 움직일 수 있는 장수가 없습니다.'); sfx.fail(); return; }
  moveDraft = { fromCityId: cityId, toCityId: dests[0].cityId, gids: [] };
  renderMoveSheet();
  sfx.click();
}

function toggleMoveGeneral(gid) {
  if (!moveDraft) return;
  const i = moveDraft.gids.indexOf(gid);
  if (i >= 0) moveDraft.gids.splice(i, 1); else moveDraft.gids.push(gid);
  renderMoveSheet();
  sfx.click();
}

function renderMoveSheet() {
  const d = moveDraft;
  if (!d) return;
  const fromName = CITY_BY_ID[d.fromCityId].ko;
  const gens = E.generalsInCity(game, d.fromCityId);
  const lordId = game.factions[game.playerId].lord;
  const rows = gens.map((g) => {
    const t = gd(g.id);
    const on = d.gids.includes(g.id);
    const done = !!g.acted;
    return `<button class="officer-row ${done ? 'done' : ''} ${on ? 'picked' : ''}" data-act="mv-gen" data-officer="${g.id}" ${done ? 'disabled' : ''}>
      <img src="${portraitURL(g.id, t, 40, colorOf(g.faction))}" alt="${t.ko}" />
      <div class="or-main">
        <div class="or-name">${t.ko}${g.id === lordId ? ' <i class="mv-lord">군주</i>' : ''} ${orTagHTML(t)}</div>
        <div class="or-stats"><span>통<b>${t.lead}</b></span><span>무<b>${t.war}</b></span><span>지<b>${t.int}</b></span><span>충<b>${g.loyalty}</b></span></div>
      </div>
      <div class="or-go">${done ? '완료' : on ? '선택됨' : '선택'}</div>
    </button>`;
  }).join('');
  const dests = E.moveDestinations(game, d.fromCityId).map((x) => {
    const on = x.cityId === d.toCityId;
    return `<button class="mv-dest ${on ? 'on' : ''}" data-act="mv-dest" data-city="${x.cityId}">
      <b>${x.ko}</b>
      <span>장수 ${x.generals}명 · 병력 ${fmt(x.troops)}</span>
      <span class="mv-go-tag">${on ? '도착' : '고르기'}</span>
    </button>`;
  }).join('');
  const dest = E.moveDestinations(game, d.fromCityId).find((x) => x.cityId === d.toCityId);
  const check = E.canMoveGenerals(game, d.fromCityId, d.toCityId, d.gids);
  const room = dest ? E.MAX_OFFICERS_PER_CITY - dest.generals : 0;
  const over = !!dest && d.gids.length > room;
  let warn = '';
  if (d.gids.length && check.ok && check.warning) warn = `<p class="note warn">${check.warning}</p>`;
  else if (over) warn = `<p class="note warn">${dest.ko}의 장수 자리가 ${room}명 남았습니다. 선택을 줄여 주세요.</p>`;
  else if (d.gids.length && !check.ok) warn = `<p class="note warn">${check.why}</p>`;
  openSheet(`${fromName} — 장수 이동`,
    `<p class="note">옮길 장수를 고르고 도착할 성을 정하세요. 행동력 1을 쓰고, 옮긴 장수는 이번 달 행동을 마칩니다.</p>
     <p class="note" style="margin-top:8px">도착 성</p>
     <div class="mv-dest-row">${dests}</div>
     <p class="note">옮길 장수 — ${fromName} 주둔 ${gens.length}명</p>
     ${rows}
     <p class="note" style="margin-top:8px">아군 성끼리는 어디든 옮길 수 있습니다. 성을 완전히 비우면 적에게 그대로 노출됩니다.</p>
     <div class="sheet-foot">
       ${warn}
       <button class="btn big" data-act="mv-go" ${d.gids.length && check.ok && !over ? '' : 'disabled'}>
         ${E.withJosa(CITY_BY_ID[d.toCityId].ko, '로')} 이동 · ${d.gids.length}명 (행동력 1)
       </button>
     </div>`);
}

function doMoveGenerals() {
  const d = moveDraft;
  if (!d) return;
  const res = E.moveGenerals(game, d.fromCityId, d.toCityId, d.gids);
  closeSheet();
  moveDraft = null;
  if (res.ok) { sfx.ok(); toast(res.msg + (res.warning ? ' ' + res.warning : ''), 2800); }
  else { sfx.fail(); toast(res.msg); }
  renderGame();
  autoSave();
}

/* ---------- 장수 대화 ---------- */
function openTalkSheet(cityId) {
  const partners = E.talkPartners(game, cityId);
  if (!partners.length) { toast('이 성에는 이야기할 장수가 없습니다.'); sfx.fail(); return; }
  sheetCityId = cityId;
  renderTalkSheet();
  sfx.click();
}

function renderTalkSheet() {
  const cityId = sheetCityId;
  const partners = E.talkPartners(game, cityId);
  const rows = partners.map((g) => {
    const t = gd(g.id);
    const talked = E.talkedThisTurn(game, g.id);
    const maxed = g.loyalty >= 100;
    const off = talked || maxed || game.actionPoints < 1;
    const tag = talked ? '이번 달 완료' : maxed ? '충성 최대' : '대화';
    return `<button class="officer-row ${off ? 'done' : ''}" data-act="talk-go" data-officer="${g.id}" ${off ? 'disabled' : ''}>
      <img src="${portraitURL(g.id, t, 40, colorOf(g.faction))}" alt="${t.ko}" />
      <div class="or-main">
        <div class="or-name">${t.ko} ${orTagHTML(t)}</div>
        <div class="or-stats"><span>매력 <b>${t.cha}</b></span><span>충성 <b>${g.loyalty}</b></span></div>
        <div class="or-loy"><div class="loy-bar"><i style="width:${g.loyalty}%"></i></div><span>${g.loyalty}/100</span></div>
      </div>
      <div class="or-go">${tag}</div>
    </button>`;
  }).join('');
  openSheet(`${CITY_BY_ID[cityId].ko} — 대화`,
    `<p class="note">장수와 이야기를 나누면 충성도가 오릅니다(기본 4~8, 군주 매력·인덕 보정, 최대 100). 금은 들지 않고 행동력 1을 쓰며, 장수마다 한 달에 한 번입니다.</p>
     ${rows}`);
}

function doTalk(gid) {
  const res = E.talkToGeneral(game, sheetCityId, gid);
  if (!res.ok) { sfx.fail(); toast(res.msg); return; }
  sfx.ok();
  renderTalkScene(gid, res);
  renderGame();
  autoSave();
}

function renderTalkScene(gid, res) {
  const t = gd(gid);
  const lord = gd(game.factions[game.playerId].lord);
  openSheet(`${E.withJosa(t.ko, '과')}의 대화`,
    `<div class="talk-scene">
      <div class="talk-who">
        <img src="${portraitURL(gid, t, 64, colorOf(game.playerId))}" alt="${t.ko}" />
        <div style="flex:1">
          <div class="talk-name">${t.ko} ${orTagHTML(t)}</div>
          <div class="talk-loy">충성 <b>${res.before}</b> → <b class="up">${res.after}</b><em>+${res.gain}</em></div>
          <div class="loy-bar"><i style="width:${res.after}%"></i></div>
        </div>
      </div>
      <p class="talk-line"><b>${t.ko}</b>“${res.line.g}”</p>
      <p class="talk-line lord"><b>${lord.ko}</b>“${res.line.l}”</p>
    </div>
    <button class="btn big" data-act="talk-more" style="margin-top:12px">다른 장수와 대화</button>
    <button class="btn big ghost" data-act="sheet-close" style="margin-top:6px">닫기</button>`);
}

/* ---------- 부대 편성 (병사 재편 · 병종 변경) ---------- */
/* 성 총병력 = 장수별 편성 합계 + 예비병. 행동력 없이 언제든 다시 나눈다. */
let reorgDraft = null;

function openArmySheet(cityId) {
  const c = game.cities[cityId];
  if (!c || c.owner !== game.playerId) { toast('아군 성이 아닙니다.'); sfx.fail(); return; }
  if (!E.generalsInCity(game, cityId).length) { toast('이 성에는 편성할 장수가 없습니다.'); sfx.fail(); return; }
  const b = E.armyBreakdown(game, cityId);
  reorgDraft = { cityId, values: Object.fromEntries(b.rows.map((r) => [r.gid, r.troops])) };
  renderArmySheet();
  sfx.click();
}

function reorgRows() {
  return reorgDraft ? E.armyBreakdown(game, reorgDraft.cityId).rows : [];
}
function reorgSum() {
  return Object.values(reorgDraft ? reorgDraft.values : {}).reduce((s, n) => s + (Number(n) || 0), 0);
}

/* 한 장수의 편성을 바꿀 때 — 지휘 상한과 남는 예비병 안에서만 */
function reorgSet(gid, val) {
  if (!reorgDraft) return 0;
  const b = E.armyBreakdown(game, reorgDraft.cityId);
  const row = b.rows.find((r) => r.gid === gid);
  if (!row) return 0;
  const others = Object.entries(reorgDraft.values).reduce((s, [k, v]) => (k === gid ? s : s + (Number(v) || 0)), 0);
  const room = Math.max(0, b.total - others);
  const n = Math.max(0, Math.min(Math.round(Number(val) || 0), row.cap, room));
  reorgDraft.values[gid] = n;
  return n;
}

/* 슬라이더를 끄는 동안 숫자만 따라오게 한다(다시 그리면 손가락이 놓친다) */
function updateReorgNumbers() {
  if (!reorgDraft) return;
  const b = E.armyBreakdown(game, reorgDraft.cityId);
  const assigned = reorgSum();
  const set = (sel, v) => { const el = $(sel); if (el) el.textContent = fmt(v); };
  set('#rg-total', b.total);
  set('#rg-assigned', assigned);
  set('#rg-reserve', Math.max(0, b.total - assigned));
  for (const row of b.rows) {
    const el = $(`.rg-nums[data-gid="${row.gid}"] b`);
    if (el) el.textContent = fmt(reorgDraft.values[row.gid] || 0);
  }
  const save = $('#rg-save');
  if (save) save.disabled = assigned > b.total;
}

function renderArmySheet() {
  if (!reorgDraft) return;
  const cityId = reorgDraft.cityId;
  const b = E.armyBreakdown(game, cityId);
  const assigned = reorgSum();
  const reserve = Math.max(0, b.total - assigned);
  const ap = game.actionPoints;
  const cards = b.rows.map((row) => {
    const t = gd(row.gid);
    const cur = reorgDraft.values[row.gid] || 0;
    const arms = [...E.REORG_ARMS];
    if (row.baseArm === '수군') arms.push('수군');
    const armHTML = arms.map((arm) => {
      const on = row.arm === arm;
      const changed = on && row.changed;
      return `<button class="rg-arm ${on ? 'on' : ''} ${changed ? 'chg' : ''}" data-act="reorg-arm" data-gid="${row.gid}" data-arm="${arm}"
        aria-pressed="${on}" title="${arm} — ${B.armTraitText(arm)}" aria-label="${row.ko} 병종 ${arm} — ${B.armTraitText(arm)}">${arm}</button>`;
    }).join('');
    return `<div class="rg-card ${cur ? '' : 'empty'}" data-gid="${row.gid}">
      <div class="rg-head">
        <img src="${portraitURL(row.gid, t, 34, colorOf(game.playerId))}" alt="${row.ko}" />
        <div class="rg-id"><b>${row.ko}</b><span>${row.rankKo} · 지휘 ${fmt(row.cap)}</span>${specChipsHTML(t, 'rg-spec')}</div>
        <div class="rg-arms" role="group" aria-label="${row.ko} 병종">${armHTML}</div>
      </div>
      <input class="rg-slider" type="range" data-act="reorg-slide" data-gid="${row.gid}"
        min="0" max="${row.cap}" step="100" value="${cur}" aria-label="${row.ko} 병력" />
      <div class="rg-foot">
        <div class="rg-nums" data-gid="${row.gid}"><b>${fmt(cur)}</b><em>/${fmt(row.cap)}</em></div>
        <div class="rg-quick">
          <button data-act="reorg-step" data-gid="${row.gid}" data-delta="-500">-500</button>
          <button data-act="reorg-step" data-gid="${row.gid}" data-delta="500">+500</button>
          <button data-act="reorg-max" data-gid="${row.gid}">최대</button>
          <button data-act="reorg-zero" data-gid="${row.gid}">비우기</button>
        </div>
      </div>
    </div>`;
  }).join('');
  const over = assigned > b.total;
  const armGuide = `<div class="rg-arm-guide">
      <div class="rag-head"><b>병종 상성</b> <span>${B.ARM_CYCLE_KO}</span></div>
      <div class="rag-row">
        ${['기병', '궁병', '보병'].map((arm) => `<span class="rag-chip arm-${arm}"><b>${arm}</b>${B.ARM_TRAIT[arm]} · ${B.ARM_BEATS[arm]}에 강함</span>`).join('')}
      </div>
      <div class="rag-note">상성 유리 피해 +20% · 열세 -15% · 수군은 중립(물길에서 공격·방어 +15%)</div>
    </div>`;
  openSheet(`${CITY_BY_ID[cityId].ko} — 부대 편성`, `
    <div class="rg-sum">
      <div class="rg-k"><i>성 총병력</i><b id="rg-total">${fmt(b.total)}</b></div>
      <div class="rg-k on"><i>배분 합계</i><b id="rg-assigned">${fmt(assigned)}</b></div>
      <div class="rg-k"><i>예비병</i><b id="rg-reserve">${fmt(reserve)}</b></div>
    </div>
    <div class="rg-acts">
      <button class="btn" data-act="reorg-plan" data-mode="even">균등 편성</button>
      <button class="btn" data-act="reorg-plan" data-mode="max">상한 채우기</button>
      <button class="btn" data-act="reorg-plan" data-mode="none">모두 해제</button>
    </div>
    ${armGuide}
    <p class="note">장수마다 병력을 나눠 맡기고 병종을 바꿀 수 있습니다. <b>행동력은 쓰지 않습니다</b>(병종 변경은 금 ${E.ARM_CHANGE_GOLD}). 저장한 편성대로 <b>출진</b>하며, 맡기지 않은 병력은 예비병으로 성에 남습니다.</p>
    ${over ? `<div class="warn-box">배분 합계가 성 총병력을 넘습니다 — 병력을 덜어내세요.</div>` : ''}
    <div class="rg-list">${cards}</div>
    <button class="btn big" id="rg-save" data-act="reorg-save" ${over ? 'disabled' : ''}>저장 — 배분 ${fmt(assigned)} · 예비 ${fmt(reserve)}</button>
    <p class="note" style="margin-top:6px">${ap ? '' : '행동력이 없어도 편성은 바꿀 수 있습니다. '}편성을 바꾼 뒤에는 출진 시트에서 장수별 병력이 그대로 나섭니다.</p>`);
}

function doReorgSave() {
  if (!reorgDraft) return;
  const res = E.applyReorg(game, reorgDraft.cityId, reorgDraft.values);
  if (!res.ok) { sfx.fail(); toast(res.msg, 2400); return; }
  sfx.ok();
  toast(res.msg, 2200);
  const cityId = reorgDraft.cityId;
  reorgDraft = null;
  closeSheet();
  if (selectedCity === cityId) renderCityPanel();
  renderGame();
  autoSave();
}

function doChangeArm(gid, arm) {
  if (!reorgDraft) return;
  const res = E.changeArm(game, reorgDraft.cityId, gid, arm);
  if (!res.ok) { sfx.fail(); toast(res.msg, 2200); return; }
  sfx.ok();
  toast(res.msg, 2200);
  renderArmySheet();
  renderGame();
  autoSave();
}

/* ---------- 출진 ---------- */
/*
 * 내륙 성에서 출진을 눌렀을 때 — 적과 맞닿은 국경 성을 골라 준다.
 *
 * 219년 조조 시나리오는 26성 중 19성이 내륙이라, 허창·평원·북평에서 출진을 누르면
 * '적 성 없음' 비활성 버튼만 보였다. 성 하나의 인접 판정은 맞는 값이므로 그대로 두고,
 * 대신 **이 세력이 출진할 수 있는 국경 성**을 보여 주어 막다른 길을 없앤다.
 */
function openMarchFrontsSheet(cityId) {
  const fronts = E.marchFronts(game);
  if (!fronts.length) { toast('아직 맞닿은 적 성이 없습니다.'); sfx.fail(); return; }
  const here = CITY_BY_ID[cityId] ? CITY_BY_ID[cityId].ko : '';
  openSheet('출진 — 국경 성', `
    <p class="note">${here ? `<b>${here}</b>은(는) 적 성과 맞닿아 있지 않습니다. ` : ''}아래 국경 성에서 출진할 수 있습니다. 병력은 그 성의 주둔병에서 나섭니다.</p>
    <div class="front-list">${fronts.map((f) => `
      <button class="front-row" data-act="march-from" data-city="${f.cityId}">
        <div class="front-main">
          <div class="front-name">${CITY_BY_ID[f.cityId].ko}<small>병력 ${fmt(game.cities[f.cityId].troops)}</small></div>
          <div class="front-foes">${f.enemies.map((e) => CITY_BY_ID[e].ko + ' · ' + fname(game.cities[e].owner)).join(' / ')}</div>
        </div>
        <div class="front-go">출진</div>
      </button>`).join('')}</div>`);
}

function openMarchSheet(cityId, targetId = null) {
  const enemies = E.adjacentEnemies(game, cityId);
  if (!enemies.length) {
    // 내륙 성 — 국경 성이 있으면 그 목록으로, 정말 없으면 안내만
    if (E.marchFronts(game).length) { openMarchFrontsSheet(cityId); return; }
    toast('인접한 적 성이 없습니다.'); sfx.fail(); return;
  }
  const c = game.cities[cityId];
  const gens = E.generalsInCity(game, cityId);
  // 편성이 큰 장수부터 기본으로 세운다 — 나누어 맡긴 병력이 그대로 나서게
  const pref = gens.slice().sort((a, b) => E.assignedOf(game, b.id) - E.assignedOf(game, a.id));
  const targets = targetId ? enemies.filter((e) => e === targetId) : enemies;
  pendingSetup = {
    cityId, targetId: targets[0], generals: pref.slice(0, 5).map((g) => g.id),
    ratio: 1,
    forms: {},
    focus: gens.length ? gens[0].id : null,
    reinforce: [],
  };
  openSheet(`${CITY_BY_ID[cityId].ko} 출진`, marchSheetHTML());
}

function marchSheetHTML() {
  const p = pendingSetup;
  const c = game.cities[p.cityId];
  const gens = E.generalsInCity(game, p.cityId);
  const enemies = E.adjacentEnemies(game, p.cityId);
  const target = game.cities[p.targetId];
  const tname = fname(target.owner);
  // 장군 직위의 지휘 상한 — 넘는 병력은 성에 남는다
  const capSum = p.generals.reduce((s, gid) => s + E.maxTroopsOf(game, gid), 0);
  // 부대 편성 — 편성된 병력이 있으면 그 병력으로 나선다
  const plan = E.marchPlan(game, p.cityId, p.generals);
  const useAssign = plan.hasAssigned;
  const ask = Math.round(c.troops * p.ratio);
  const going = useAssign ? plan.total : Math.min(ask, capSum);
  // 예상 전력 — 실제 전장 승률을 옮긴 값(수비가 실제로 내는 병력·성 방어·원군까지 넣는다)
  const odds = E.siegeOdds(game, p.cityId, p.targetId, { generals: p.generals, troops: going, reinforce: p.reinforce });
  const myPower = odds ? odds.myPower : Math.round(going * (0.7 + c.train / 180) * 0.95);
  const defPower = odds ? odds.defPower : E.cityPower(game, p.targetId, true);
  const oddsKo = odds ? (odds.label === '우세' ? '승산 높음' : odds.label === '호각' ? '반반' : '열세') : '';
  const oddsColor = odds && odds.label === '우세' ? '#8ed18e' : odds && odds.label === '호각' ? '#d9c07a' : '#e08a7a';
  // 판정은 두 숫자의 절대값이 아니라 전력비(아군/수비)로 한다 — 비율과 기준을 함께 보여 줘야 '왜 열세인지'가 읽힌다
  const note = E.siegeOddsNote(odds, c.troops, going);
  const oddsTxt = odds
    ? `<br>예상 전력 — 아군 ${fmt(myPower)} vs 수비 ${fmt(defPower)} · ${note.ratioTxt} <span style="color:${oddsColor};font-weight:600">(공성 유리 기준 ×${E.SIEGE_EVEN} — ${note.oddsKo})</span>`
    : `<br>예상 전력 — 아군 ${fmt(myPower)} vs 수비 ${fmt(defPower)}`;
  const needMore = !note.needTxt ? '' : `<br>${note.needStrong ? `<b style="color:#e0a070">${note.needTxt}</b>` : note.needTxt}`;
  const defNote = !odds || !odds.defFielded ? ''
    : odds.defFielded < target.troops ? ` · 전장에는 ${fmt(odds.defFielded)}만 나섬(장수 지휘 상한)` : '';
  const reinNote = odds && odds.defReinforce ? ` · 수비 원군 ${fmt(odds.defReinforce)} 가능` : '';
  const ratioRow = useAssign
    ? `<div class="field-row"><label>출진 병력 ${fmt(going)} / ${fmt(c.troops)}</label><span class="rg-tag">부대 편성</span></div>
    <p class="note">부대 편성대로 출진합니다 — 편성하지 않은 병력(예비병 ${fmt(Math.max(0, c.troops - plan.total))})은 성에 남습니다. 병력을 다시 나누려면 <b>군사 › 부대 편성</b>.</p>`
    : `<div class="field-row"><label>출진 병력 ${fmt(going)} / ${fmt(c.troops)}</label>
      <div class="stepper"><button data-act="march-ratio-" >－</button><input id="march-ratio" type="number" value="${Math.round(p.ratio * 100)}" min="20" max="100" />%<button data-act="march-ratio+">＋</button></div></div>
    ${ask > capSum ? `<p class="note warn">장군 지휘 상한 ${fmt(capSum)}명 — 상한을 넘는 병력은 성에 남습니다. 품관을 올리면 더 많이 데려갈 수 있습니다.</p>` : ''}`;
  return `
    <div class="field-row"><label>공격 대상</label><div class="chip-row" style="margin:0">
      ${enemies.map((e) => `<button class="pick-chip ${e === p.targetId ? 'on' : ''}" data-act="march-target" data-city="${e}">${CITY_BY_ID[e].ko}</button>`).join('')}
    </div></div>
    <p class="note">${CITY_BY_ID[p.targetId].ko}: ${tname}군 · 병력 ${fmt(target.troops)}${defNote} · 성 방어 ${target.def}${reinNote}${oddsTxt}${needMore}</p>
    ${ratioRow}
    <p class="note">출진 장수 (최대 5명)</p>
    <div class="chip-row">${gens.map((g) => {
      const t = gd(g.id);
      const on = p.generals.includes(g.id);
      const rk = E.rankInfoOf(game, g.id);
      const share = plan.byGeneral[g.id];
      const full = p.generals.includes(g.id) && E.maxTroopsOf(game, g.id) < ask / Math.max(1, p.generals.length) * 1.05;
      const shareTxt = on && useAssign ? ` <b style="color:#8ed18e">${fmt(share || 0)}</b>` : '';
      return `<button class="pick-chip ${on ? 'on' : ''}" data-act="march-gen" data-officer="${g.id}" title="${rk.ko} · 최대 지휘 ${fmt(rk.cap)}명">${t.ko}${shareTxt} <b style="color:#9c9270">무${t.war}</b> <i class="mc-rank ${full ? 'full' : ''}">${rk.ko}</i></button>`;
    }).join('')}</div>
    ${formationPickerHTML()}
    ${reinforcePickerHTML()}
    <button class="btn big" data-act="march-go" style="margin-top:12px" ${p.generals.length ? '' : 'disabled'}>${CITY_BY_ID[p.targetId].ko}으로 출진 (${p.generals.length}부대)</button>
    <p class="note">전투에서는 부대별 이동·공격·계략과 일기토를 지휘합니다. 정면보다 측면(×1.25)·배후(×1.5)를 노리세요.</p>`;
}

/* 원군 — 인접한 아군·동맹 성에서 최대 2부대 동행 */
function reinforcePickerHTML() {
  const p = pendingSetup;
  const cands = E.reinforcementCandidates(game, [p.cityId], game.playerId, [p.cityId, p.targetId]);
  if (!cands.length) {
    return `<p class="note" style="margin-top:10px">원군 — 인접한 아군·동맹 성에 보낼 여유 병력이 없습니다.</p>`;
  }
  const chips = cands.map((c) => {
    const on = p.reinforce.includes(c.cityId);
    return `<button class="pick-chip ${on ? 'on' : ''}" data-act="march-reinforce" data-city="${c.cityId}">
      ${c.city} ${c.gname} <b style="color:${c.ally ? '#8fc0e8' : '#9c9270'}">${fmt(c.troops)}</b>${c.ally ? ' <i class="mr-ally">동맹</i>' : ''}
    </button>`;
  }).join('');
  return `<p class="note" style="margin-top:12px">원군 — 인접한 아군·동맹 성에서 최대 ${E.REINFORCE_MAX}부대 (<b>${p.reinforce.length}/${E.REINFORCE_MAX}</b>)</p>
    <div class="chip-row">${chips}</div>
    <p class="note">원군은 2라운드에 전장 가장자리로 들어옵니다. 보낸 성의 병력은 그만큼 줄어듭니다.</p>`;
}

/* 출진 전 진형 고르기 — 장수별 대형 미리보기 + 상성 */
function formOfPick(gid) {
  const own = E.formationsOf(game, gid);
  const picked = pendingSetup.forms[gid];
  return picked && own.includes(picked) ? picked : own[0];
}

function formationPickerHTML() {
  const p = pendingSetup;
  if (!p.generals.length) return '';
  const rows = p.generals.map((gid) => {
    const t = gd(gid);
    const own = E.formationsOf(game, gid);
    const cur = formOfPick(gid);
    return `<div class="fp-row">
      <span class="fp-name">${t.ko}</span>
      <div class="fp-chips">${own.map((fid) => {
        const f = FORMATIONS[fid];
        return `<button class="fp-chip ${fid === cur ? 'on' : ''}" data-act="march-form" data-officer="${gid}" data-form="${fid}" aria-label="${t.ko} ${f.ko}">
          ${formationSVG(fid, 'E', 22)}<span>${f.ko}</span></button>`;
      }).join('')}</div>
    </div>`;
  }).join('');
  const focus = p.focus && p.generals.includes(p.focus) ? p.focus : p.generals[0];
  const cur = FORMATIONS[formOfPick(focus)] || FORMATIONS.eorin;
  const grp = formationGroup(cur.id);
  const cols = Object.values(FORMATION_GROUPS).map((g) => `<div class="fl-col">
      <b class="fg-${g.id}">${g.ko}진</b>
      ${g.forms.filter((f) => FORMATIONS[f]).map((f) => `<span class="fl-item">${formationSVG(f, 'E', 16)}${FORMATIONS[f].ko}</span>`).join('')}
    </div>`).join('');
  return `<div class="form-pick-box">
    <p class="note" style="margin:12px 0 4px">진형 — 장수마다 대형과 상성이 다릅니다</p>
    ${rows}
    <div class="fp-detail">
      <b>${cur.ko}</b>
      ${grp ? `<em class="fg-${grp.id}">${grp.ko}진</em>` : ''}
      <span>${cur.desc}</span>
      <span class="fp-ct">${formationCounterText(cur.id)}</span>
    </div>
    <div class="form-legend">${cols}</div>
    <p class="note" style="margin-top:6px">돌격 → 포위 → 방어 → 돌격 순환 · 유리 ×1.25 · 불리 ×0.85</p>
  </div>`;
}

function openAttackEnemySheet(enemyCityId) {
  const sources = E.adjacentFriends(game, enemyCityId).filter((id) => E.generalsInCity(game, id).length && game.cities[id].troops >= 1000);
  if (!sources.length) { toast('공격할 수 있는 인접 아군 성이 없습니다.'); sfx.fail(); return; }
  openSheet(`${CITY_BY_ID[enemyCityId].ko} 공격`, `<p class="note">어느 성에서 출진할지 고르세요.</p>
    ${sources.map((s) => `<button class="officer-row" data-act="march-from" data-city="${s}" data-to="${enemyCityId}">
      <img src="${portraitURL(Object.values(game.generals).find((g) => g.city === s && g.faction === game.playerId)?.id || game.factions[game.playerId].lord, gd(game.factions[game.playerId].lord), 40, colorOf(game.playerId))}" alt="" />
      <div class="or-main"><div class="or-name">${CITY_BY_ID[s].ko}</div><div class="or-stats"><span>병력 <b>${fmt(game.cities[s].troops)}</b></span><span>장수 <b>${E.generalsInCity(game, s).length}</b></span></div></div>
      <div class="or-go">출진</div></button>`).join('')}`);
}

function startPlayerBattle() {
  const p = pendingSetup;
  const c = game.cities[p.cityId];
  const troops = Math.round(c.troops * p.ratio);
  // 원군 병력은 battleSetup이 미리 빼 두고, 전장에는 R2에 합류한다
  const setup = E.battleSetup(game, p.cityId, p.targetId, {
    atkGenerals: p.generals,
    atkTroops: troops,
    atkReinforcements: p.reinforce || [],
    useAssignments: true,
  });
  setup.formations = Object.fromEntries(p.generals.map((gid) => [gid, formOfPick(gid)]));
  closeSheet();
  beginBattle(setup, 'atk');
}

/* ---------- 전투 ---------- */
function beginBattle(setup, playerSide) {
  battle = B.createBattle({ ...setup, seed: (battleSeedCounter++), playerSide, generals: E.generalMap(game) });
  battleSel = null; battleMode = null; battleBusy = false;
  battleTileSel = null;
  pendingProvoke = null; pendingBattleEvent = null;
  lastBattleResult = null;
  retreatConfirm = false;
  clearTimeout(retreatConfirmT);
  // 새 전투는 직접 지휘로 시작한다 — 지난 전투에서 켜 둔 위임이 말없이 이어지지 않게(성향은 기억한다)
  delegateOn = false;
  delegateRun++;
  B.saveDelegate(battleStore(), delegateOn, delegateTrait);
  show('scr-battle');
  setTimeout(resizeBattleCanvas, 20);
  battleSel = firstReadyUnit();   // 진입하자마자 내 첫 부대를 집어 준다 — 명령 버튼이 왜 잠겼는지 헤매지 않게
  // 전장에 맞선 적 장수는 도감에 '전투에서 조우'로 남긴다
  Codex.meetMany(battle.units.filter((u) => u.side !== battle.playerSide).map((u) => u.gid), 'battle', codexStamp());
  renderBattle();
  sfx.battle();
  bgm.play('battle');
  if (battle.phase !== battle.playerSide) enemyPhase();
  else maybeDelegatedTurn();
}

/* 전장 바닥 톤 — 따뜻한 흙바닥 · 돌 · 물빛 */
const BATTLE_TILE = {
  plain: ['#3c3823', '#2a2817'], road: ['#4c4230', '#332c1f'],
  forest: ['#26361f', '#1a2617'], hill: ['#453a26', '#2c2618'],
  water: ['#1b4b57', '#0d2b34'], castle: ['#4a4030', '#2c2618'],
};

function resizeBattleCanvas() {
  const c = $('#battle-canvas');
  if (!c) return;
  const wrap = c.parentElement;
  const cssW = Math.max(200, wrap.clientWidth - 2);
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);
  const tile = Math.floor(cssW / B.BW);
  c.style.width = (tile * B.BW) + 'px';
  c.style.height = (tile * B.BH) + 'px';
  c.width = Math.round(tile * B.BW * dpr);
  c.height = Math.round(tile * B.BH * dpr);
  c._tile = tile; c._dpr = dpr;
  renderBattle();
}

function drawBattle() {
  const c = $('#battle-canvas');
  if (!c || !battle) return;
  const tile = c._tile || 28;
  const dpr = c._dpr || 1;
  const ctx = c.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = true;
  const vw = tile * B.BW, vh = tile * B.BH;
  ctx.fillStyle = '#0c0a07';
  ctx.fillRect(0, 0, vw, vh);

  const reach = battleSel && battleMode === 'move' && battleSel.side === battle.playerSide ? B.reachable(battle, battleSel) : null;
  const atkTargets = battleSel && battleMode === 'attack' ? B.targetsFor(battle, battleSel) : [];
  const tacTargets = battleSel && battleMode && battleMode.startsWith('tactic:') ? battle.units.filter((u) => u.alive && (battleMode.endsWith('rally') || battleMode.endsWith('heal') ? u.side === battleSel.side : u.side !== battleSel.side) && B.dist(battleSel, u) <= 3) : [];

  for (const t of battle.grid) {
    const x = t.x * tile, y = t.y * tile;
    const tone = BATTLE_TILE[t.t] || BATTLE_TILE.plain;
    const g = ctx.createLinearGradient(0, y, 0, y + tile);
    g.addColorStop(0, tone[0]);
    g.addColorStop(0.55, tone[0]);
    g.addColorStop(1, tone[1]);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, tile, tile);
    // 흙 알갱이 — 타일마다 같은 자리에
    for (let i = 0; i < 5; i++) {
      const hx = Math.abs(Math.sin((t.x * 7 + i * 13.3) * 12.9898)) % 1;
      const hy = Math.abs(Math.sin((t.y * 5 + i * 7.7) * 78.233)) % 1;
      ctx.fillStyle = i % 2 ? 'rgba(255, 230, 180, 0.06)' : 'rgba(10, 8, 4, 0.12)';
      ctx.fillRect(x + hx * tile * 0.9, y + hy * tile * 0.9, 1.2, 1.2);
    }

    if (t.t === 'forest') {
      for (let i = 0; i < 3; i++) {
        const px = x + tile * (0.24 + i * 0.26) + (i % 2 ? tile * 0.04 : 0);
        const py = y + tile * (0.72 + (i % 2) * 0.06);
        const ph = tile * (0.3 + (i % 2) * 0.05);
        ctx.beginPath();
        ctx.ellipse(px + tile * 0.04, py + tile * 0.02, tile * 0.11, tile * 0.04, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(8, 10, 5, 0.4)';
        ctx.fill();
        for (let k = 0; k < 2; k++) {
          const yy = py - ph * (0.15 + k * 0.4);
          ctx.beginPath();
          ctx.moveTo(px, yy - ph * 0.5);
          ctx.lineTo(px + tile * 0.11, yy);
          ctx.lineTo(px - tile * 0.11, yy);
          ctx.closePath();
          ctx.fillStyle = k ? '#3c5c30' : '#2c4526';
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(px, yy - ph * 0.5);
          ctx.lineTo(px - tile * 0.1, yy);
          ctx.lineTo(px - tile * 0.02, yy);
          ctx.closePath();
          ctx.fillStyle = 'rgba(180, 220, 140, 0.16)';
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(40, 28, 14, 0.9)';
        ctx.fillRect(px - 0.8, py - ph * 0.1, 1.6, ph * 0.16);
      }
    } else if (t.t === 'hill') {
      const cx = x + tile * 0.5, cy = y + tile * 0.68;
      const rg = ctx.createLinearGradient(cx - tile * 0.4, cy - tile * 0.4, cx + tile * 0.4, cy);
      rg.addColorStop(0, '#6b5c3c');
      rg.addColorStop(0.55, '#4a3f28');
      rg.addColorStop(1, '#262012');
      ctx.beginPath();
      ctx.moveTo(x + tile * 0.14, cy);
      ctx.quadraticCurveTo(cx - tile * 0.1, y + tile * 0.26, cx + tile * 0.04, y + tile * 0.3);
      ctx.quadraticCurveTo(x + tile * 0.62, y + tile * 0.38, x + tile * 0.9, cy);
      ctx.closePath();
      ctx.fillStyle = rg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 226, 170, 0.2)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(x + tile * 0.22, cy - tile * 0.02);
      ctx.quadraticCurveTo(cx - tile * 0.06, y + tile * 0.32, cx + tile * 0.06, y + tile * 0.34);
      ctx.stroke();
    } else if (t.t === 'water') {
      ctx.strokeStyle = 'rgba(140, 210, 220, 0.24)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 2; i++) {
        const wy = y + tile * (0.36 + i * 0.26);
        ctx.beginPath();
        ctx.moveTo(x + tile * 0.12, wy);
        ctx.quadraticCurveTo(x + tile * 0.36, wy - tile * 0.06, x + tile * 0.58, wy);
        ctx.quadraticCurveTo(x + tile * 0.76, wy + tile * 0.04, x + tile * 0.9, wy);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(180, 235, 240, 0.1)';
      ctx.fillRect(x, y, tile, 1);
    } else if (t.t === 'castle') {
      // 성벽 — 위에서 본 두꺼운 돌담
      ctx.fillStyle = 'rgba(20, 16, 10, 0.35)';
      ctx.fillRect(x, y + tile * 0.08, tile, tile * 0.9);
      ctx.fillStyle = '#6a5c42';
      ctx.fillRect(x, y + tile * 0.1, tile, tile * 0.74);
      ctx.fillStyle = 'rgba(255, 232, 180, 0.18)';
      ctx.fillRect(x, y + tile * 0.1, tile, 1.4);
      ctx.strokeStyle = 'rgba(24, 18, 10, 0.4)';
      ctx.lineWidth = 0.8;
      for (let i = 1; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(x, y + tile * (0.1 + i * 0.18));
        ctx.lineTo(x + tile, y + tile * (0.1 + i * 0.18));
        ctx.stroke();
      }
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = 'rgba(255, 226, 176, 0.28)';
        ctx.fillRect(x + tile * (0.12 + i * 0.3), y + tile * 0.02, tile * 0.14, tile * 0.1);
        ctx.fillStyle = 'rgba(10, 8, 4, 0.4)';
        ctx.fillRect(x + tile * (0.12 + i * 0.3), y + tile * 0.12, tile * 0.14, tile * 0.04);
      }
    } else if (t.t === 'road') {
      ctx.strokeStyle = 'rgba(232, 200, 140, 0.14)';
      ctx.lineWidth = Math.max(1, tile * 0.06);
      ctx.beginPath();
      ctx.moveTo(x + tile * 0.32, y);
      ctx.lineTo(x + tile * 0.32, y + tile);
      ctx.moveTo(x + tile * 0.68, y);
      ctx.lineTo(x + tile * 0.68, y + tile);
      ctx.stroke();
    } else {
      // 평지 풀섶
      if ((t.x * 3 + t.y * 5) % 7 === 0) {
        ctx.strokeStyle = 'rgba(140, 170, 96, 0.2)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 3; i++) {
          const gx = x + tile * (0.3 + i * 0.18), gy = y + tile * 0.78;
          ctx.beginPath();
          ctx.moveTo(gx, gy);
          ctx.lineTo(gx - 1.2, gy - tile * 0.1);
          ctx.moveTo(gx, gy);
          ctx.lineTo(gx + 1.4, gy - tile * 0.12);
          ctx.stroke();
        }
      }
    }

    if (reach && reach.has(t.y * battle.w + t.x)) {
      ctx.fillStyle = 'rgba(110, 170, 230, 0.16)';
      ctx.fillRect(x + 1, y + 1, tile - 2, tile - 2);
      ctx.strokeStyle = 'rgba(160, 215, 255, 0.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 1.5, y + 1.5, tile - 3, tile - 3);
    }
    if (atkTargets.some((u) => u.x === t.x && u.y === t.y) || tacTargets.some((u) => u.x === t.x && u.y === t.y)) {
      ctx.strokeStyle = 'rgba(240, 110, 80, 0.92)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(x + 1, y + 1, tile - 2, tile - 2);
    }
    ctx.strokeStyle = 'rgba(240, 206, 150, 0.05)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, tile, tile);
  }

  // 탭한 칸 — 지형 안내
  if (battleTileSel) {
    const hx = battleTileSel.x * tile, hy = battleTileSel.y * tile;
    ctx.fillStyle = 'rgba(255, 226, 160, 0.12)';
    ctx.fillRect(hx + 1, hy + 1, tile - 2, tile - 2);
    ctx.strokeStyle = 'rgba(255, 226, 160, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(hx + 1.5, hy + 1.5, tile - 3, tile - 3);
  }

  // 햇빛 — 좌상단에서 따뜻하게, 아래로 비네트
  const lg = ctx.createLinearGradient(0, 0, vw * 0.6, vh);
  lg.addColorStop(0, 'rgba(255, 200, 130, 0.12)');
  lg.addColorStop(0.5, 'rgba(255, 180, 100, 0.03)');
  lg.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = lg;
  ctx.fillRect(0, 0, vw, vh);
  const vg = ctx.createRadialGradient(vw / 2, vh * 0.45, Math.min(vw, vh) * 0.3, vw / 2, vh * 0.45, Math.max(vw, vh) * 0.8);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, vw, vh);

  drawWeatherOverlay(ctx, vw, vh, tile);

  for (const u of battle.units) {
    if (!u.alive) continue;
    drawBattleUnit(ctx, u, tile, u === battleSel);
  }
  // 공격 예상(정면/측면/배후 · 진형 상성) 힌트
  if (battleSel && battleMode === 'attack') {
    for (const t of atkTargets) drawAttackHint(ctx, t, tile);
  }
}

/* 전장 위 날씨 — 비/안개/강풍이 화면에서도 보이게 */
function drawWeatherOverlay(ctx, vw, vh, tile) {
  const id = (battle && battle.weather) || 'clear';
  if (id === 'clear') return;
  const rnd = (i, k) => Math.abs(Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1;
  if (id === 'rain') {
    ctx.fillStyle = 'rgba(28, 52, 82, 0.18)';
    ctx.fillRect(0, 0, vw, vh);
    ctx.strokeStyle = 'rgba(170, 210, 240, 0.22)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 70; i++) {
      const x = rnd(i, 1) * vw, y = rnd(i, 2) * vh, len = tile * (0.5 + rnd(i, 3) * 0.6);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - len * 0.28, y + len);
      ctx.stroke();
    }
  } else if (id === 'fog') {
    const g = ctx.createLinearGradient(0, 0, 0, vh);
    g.addColorStop(0, 'rgba(205, 212, 210, 0.22)');
    g.addColorStop(0.5, 'rgba(190, 198, 196, 0.13)');
    g.addColorStop(1, 'rgba(205, 212, 210, 0.24)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, vw, vh);
    ctx.fillStyle = 'rgba(232, 236, 232, 0.10)';
    for (let i = 0; i < 4; i++) ctx.fillRect(0, vh * (0.16 + i * 0.22), vw, tile * 0.5);
  } else if (id === 'wind') {
    ctx.strokeStyle = 'rgba(235, 225, 195, 0.16)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 36; i++) {
      const y = rnd(i, 4) * vh, x = rnd(i, 5) * vw, len = tile * (0.8 + rnd(i, 6));
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y - 2);
      ctx.stroke();
    }
  }
}

/* 진영 색 — 아군은 청, 적은 홍 */
function sidePalette(side) {
  const isPlayer = battle && side === battle.playerSide;
  return isPlayer
    ? { plate: 'rgba(24, 46, 68, 0.62)', edge: 'rgba(136, 190, 240, 0.7)', dot: '#a8cdf2', shade: '#0b1420', tip: '#ffd79a', text: '#d8ebff', metal: '#7fa8d0' }
    : { plate: 'rgba(62, 26, 22, 0.6)', edge: 'rgba(232, 148, 128, 0.66)', dot: '#eab0a0', shade: '#1e0f0c', tip: '#ffd79a', text: '#ffd2c6', metal: '#c98a76' };
}

function pixelText(ctx, text, x, y, size, fill, align = 'center') {
  ctx.font = `600 ${size}px "Paperlogy", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.lineWidth = 2.6; ctx.strokeStyle = 'rgba(6, 5, 3, 0.9)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill; ctx.fillText(text, x, y);
}

/* 부대 토큰 — 2.5D 판금 판 위에 진형 대형 · 정면 창벽 */
function drawBattleUnit(ctx, u, tile, selected) {
  const x = u.x * tile, y = u.y * tile;
  const pal = sidePalette(u.side);
  const dir = u.dir || 'E';
  const pad = Math.max(1.5, tile * 0.05);
  const r = Math.max(2, tile * 0.11);

  // 바닥 그림자
  ctx.beginPath();
  ctx.ellipse(x + tile / 2 + tile * 0.05, y + tile * 0.9, tile * 0.36, tile * 0.08, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(6, 5, 3, 0.45)';
  ctx.fill();

  // 판 — 위는 밝고 아래는 어두운 2.5D 금속판
  const px = x + pad, py = y + pad, pw = tile - pad * 2, ph = tile - pad * 2;
  const pg = ctx.createLinearGradient(px, py, px + pw * 0.6, py + ph);
  pg.addColorStop(0, lightenish(pal.plate, 0.16));
  pg.addColorStop(0.55, pal.plate);
  pg.addColorStop(1, 'rgba(8, 10, 14, 0.72)');
  roundRect(ctx, px, py, pw, ph, r);
  ctx.fillStyle = pg;
  ctx.fill();
  ctx.strokeStyle = selected ? '#ffe6b0' : pal.edge;
  ctx.lineWidth = selected ? 1.8 : 1;
  ctx.stroke();
  // 윗면 하이라이트
  ctx.beginPath();
  ctx.moveTo(px + r, py + 1);
  ctx.lineTo(px + pw - r, py + 1);
  ctx.strokeStyle = 'rgba(255, 240, 210, 0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 정면 창벽 — 바라보는 쪽에 세운 금빛 창 세 자루
  const bw = Math.max(2.2, tile * 0.075);
  const drawWall = (x0, y0, w, h, vertical) => {
    ctx.fillStyle = '#e8c884';
    ctx.fillRect(x0, y0, w, h);
    ctx.fillStyle = 'rgba(40, 26, 10, 0.45)';
    if (vertical) {
      for (let i = 0; i < 3; i++) ctx.fillRect(x0 + w * 0.1, y0 + h * (0.16 + i * 0.3), w * 0.8, Math.max(1, h * 0.06));
    } else {
      for (let i = 0; i < 3; i++) ctx.fillRect(x0 + w * (0.16 + i * 0.3), y0 + h * 0.1, Math.max(1, w * 0.06), h * 0.8);
    }
  };
  if (dir === 'E') drawWall(px + pw - bw - 1, py + tile * 0.12, bw, ph - tile * 0.24, true);
  else if (dir === 'W') drawWall(px + 1, py + tile * 0.12, bw, ph - tile * 0.24, true);
  else if (dir === 'N') drawWall(px + tile * 0.12, py + 1, pw - tile * 0.24, bw, false);
  else drawWall(px + tile * 0.12, py + ph - bw - 1, pw - tile * 0.24, bw, false);

  // 진형 대형 — 판 위쪽
  drawFormation(ctx, u.formation, x + tile / 2, y + tile * 0.3, tile * 0.56, dir, pal);

  // 아래 띠: 이름 + 병력
  const bandH = Math.max(14, Math.round(tile * 0.4));
  const by = y + tile - bandH;
  const bg = ctx.createLinearGradient(0, by, 0, y + tile);
  bg.addColorStop(0, 'rgba(20, 15, 10, 0.92)');
  bg.addColorStop(1, 'rgba(8, 6, 4, 0.96)');
  ctx.fillStyle = bg;
  ctx.fillRect(x + pad, by, tile - pad * 2, bandH - 1);
  ctx.strokeStyle = 'rgba(240, 200, 140, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + pad, by + 0.5);
  ctx.lineTo(x + tile - pad, by + 0.5);
  ctx.stroke();
  const ratio = Math.max(0, Math.min(1, u.troops / 4000));
  const bar = ctx.createLinearGradient(x + pad, 0, x + tile - pad, 0);
  bar.addColorStop(0, ratio > 0.4 ? '#7fae62' : '#c98d46');
  bar.addColorStop(1, ratio > 0.4 ? '#c8e29a' : '#f0c07a');
  ctx.fillStyle = bar;
  ctx.fillRect(x + pad, by, (tile - pad * 2) * ratio, 1.6);
  pixelText(ctx, u.name, x + tile / 2, by + bandH * 0.38, Math.max(7, Math.min(9.5, tile * 0.24)), '#f6ecd4', 'center');
  pixelText(ctx, fmt(u.troops), x + tile / 2, by + bandH * 0.8, Math.max(6, Math.min(7.5, tile * 0.2)), pal.text, 'center');

  if (u.acted) {
    ctx.fillStyle = 'rgba(8, 7, 5, 0.42)';
    roundRect(ctx, px, py, pw, ph, r);
    ctx.fill();
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  const rr = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/* rgba 문자열을 밝게/어둡게 */
function lightenish(rgbaStr, amt) {
  const m = String(rgbaStr).match(/rgba?\(([^)]+)\)/);
  if (!m) return rgbaStr;
  const parts = m[1].split(',').map((v) => parseFloat(v));
  const a = parts.length > 3 ? parts[3] : 1;
  const cl = (v) => Math.max(0, Math.min(255, Math.round(v + (amt >= 0 ? (255 - v) * amt : v * amt))));
  return `rgba(${cl(parts[0])},${cl(parts[1])},${cl(parts[2])},${a})`;
}

/* 공격 타겟 위에 방향·진형·병종 상성과 예상 피해를 띄운다 */
function drawAttackHint(ctx, t, tile) {
  const p = B.previewAttack(battle, battleSel, t);
  if (!p) return;
  const e = p.edge;
  const tone = e.side === 'rear' ? '#ff6a4d' : e.side === 'flank' ? '#ffb15c' : '#9fb6c8';
  const segs = [{ text: `${B.SIDE_KO[e.side]}${e.sideMult !== 1 ? ' ×' + e.sideMult.toFixed(2) : ''}`, color: tone }];
  if (e.relation === 'advantage') segs.push({ text: '진형↑', color: '#8ed18e' });
  else if (e.relation === 'disadvantage') segs.push({ text: '진형↓', color: '#e08a7a' });
  if (p.armRelation === 'advantage') segs.push({ text: B.ARM_REL_KO.advantage, color: '#a8e08e', badge: true });
  else if (p.armRelation === 'disadvantage') segs.push({ text: B.ARM_REL_KO.disadvantage, color: '#f0a08e', badge: true });
  const dmgText = p.ranged
    ? `사격 ~${fmt(Math.round(p.damage * 0.85))}–${fmt(Math.round(p.damage * 1.15))} · 반격 없음`
    : `피해 ~${fmt(Math.round(p.damage * 0.85))}–${fmt(Math.round(p.damage * 1.15))}${p.counter ? ` · 반격 ~${fmt(p.counter)}` : ''}`;
  ctx.font = `600 7px "Paperlogy", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif`;
  const gap = 3;
  let rowW = 0;
  for (const s of segs) { s.w = Math.ceil(ctx.measureText(s.text).width) + (s.badge ? 6 : 0); rowW += s.w + gap; }
  rowW -= gap;
  const w = Math.max(rowW, Math.ceil(ctx.measureText(dmgText).width)) + 7;
  const h = 18;
  const cx = t.x * tile + tile / 2;
  const top = t.y * tile;
  const bx = Math.max(1, Math.min(battle.w * tile - w - 1, cx - w / 2));
  const by = top > h + 1 ? top - h - 1 : top + 1;
  ctx.fillStyle = 'rgba(8,11,18,0.94)';
  ctx.fillRect(bx, by, w, h);
  ctx.strokeStyle = tone; ctx.lineWidth = 1;
  ctx.strokeRect(bx + 0.5, by + 0.5, w - 1, h - 1);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  let sx = bx + 4;
  for (const s of segs) {
    if (s.badge) {
      ctx.globalAlpha = 0.2;
      ctx.fillStyle = s.color;
      ctx.fillRect(sx, by + 1.6, s.w, 7.2);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = s.color;
    ctx.fillText(s.text, sx + (s.badge ? 3 : 0), by + 5.4);
    sx += s.w + gap;
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd9a0';
  ctx.fillText(dmgText, bx + w / 2, by + 13.4);
  ctx.textAlign = 'center';
}

function unitCardHTML(u, selected) {
  const t = gd(u.gid);
  const isPlayer = u.side === battle.playerSide;
  const arm = B.armOf(u);
  const rk = u.gid && game && game.generals && game.generals[u.gid] ? E.rankInfoOf(game, u.gid) : null;
  return `<button class="pick-chip bt-card arm-${arm} ${selected ? 'on' : ''} ${u.acted ? 'done' : ''}" data-act="bt-select" data-unit="${u.id}" title="${arm} · ${B.armTraitText(arm)}${rk ? ` · ${rk.ko}` : ''}">
    ${formationSVG(u.formation, u.dir || 'E', 18, isPlayer ? {} : { body: '#f0b3a3', shade: '#3c1310' })}
    <span class="bc-main">
      <span class="bc-name">${u.name}${u.confused > 0 ? ' <i class="bu-chaos">혼란</i>' : ''}</span>
      <b class="bc-troop">${fmt(u.troops)}</b>
      <span class="bc-morale">사기 ${Math.round(u.morale)}</span>
    </span>
  </button>`;
}

/* 선택한 부대 — 진형 대형 미리보기와 상성·방향 안내 */
function unitInfoHTML(u) {
  const f = B.formOf(u);
  const grp = formationGroup(u.formation);
  const rel = formationCounterText(u.formation);
  const dirKo = DIR_KO[u.dir || 'E'] || '동';
  const arm = B.armOf(u);
  const rk = u.gid && game && game.generals && game.generals[u.gid] ? E.rankInfoOf(game, u.gid) : null;
  const ti = B.terrainInfo(u.x, u.y, battle);
  const faced = u.gid ? gd(u.gid) : null;
  const faceCol = u.side === battle.playerSide ? colorOf(game.playerId) : '#8c2f24';
  return `<div class="bt-unitinfo">
    ${faced ? `<img class="bu-face" src="${portraitURL(u.gid, faced, 56, faceCol)}" alt="${faced.ko}" />` : ''}
    ${formationSVG(u.formation, u.dir || 'E', 34)}
    <div class="bu-main">
      <div class="bu-name"><b>${u.name}</b> <span>${fmt(u.troops)} · 사기 ${Math.round(u.morale)}</span>${u.acted ? ' <i class="bu-done">행동 완료</i>' : ''}${u.confused > 0 ? ' <i class="bu-chaos">혼란</i>' : ''}</div>
      <div class="bu-form">${f.ko} <em class="fg-${grp ? grp.id : 'none'}">${grp ? grp.ko + '진' : ''}</em> · 사거리 ${B.attackRange(u)} · ${dirKo}쪽을 바라봄</div>
      <div class="bu-arm"><b class="arm-${arm}">${arm}</b> ${B.armTraitText(arm)}</div>
      <div class="bu-ter">발밑 ${ti.icon ? ti.icon + ' ' : ''}<b>${ti.ko}</b> — ${ti.brief}</div>
      ${B.skillsOf(u).length ? `<span class="sp-chips bu-spec">${B.skillsOf(u).map((id) => specChipHTML(id)).join('')}</span>` : ''}
      ${rk ? `<div class="bu-rank">품관 <b>${rk.ko}</b> · 지휘 상한 ${fmt(rk.cap)}</div>` : ''}
      <div class="bu-ct">${rel}</div>
    </div>
  </div>`;
}

/* 탭한 칸의 지형과 유불리 — 빈 칸을 눌러도 전장을 읽을 수 있게 */
function terrainInfoHTML(t) {
  const info = B.terrainInfo(t.x, t.y, battle);
  const on = battle.units.find((o) => o.alive && o.x === t.x && o.y === t.y);
  return `<div class="bt-ter">
    <span class="ter-icon">${info.icon || ''}</span><b>${info.ko}</b>
    <span class="ter-brief">${info.brief}</span>
    ${on ? `<span class="ter-unit">${on.name} 부대</span>` : ''}
    <em class="ter-x" data-act="bt-ter-close">닫기 ✕</em>
  </div>`;
}

/* 상단 기상 배지 — 지금 날씨와 다음에 바뀔 라운드 */
function weatherBadgeHTML() {
  const w = B.weatherOf(battle);
  const next = Math.ceil((battle.round + 1) / B.WEATHER_SHIFT_ROUND) * B.WEATHER_SHIFT_ROUND;
  const til = next > battle.round ? ` · R${next}에 바뀔 수 있음` : '';
  return { text: `${w.icon} ${w.ko}`, title: `${w.ko} — ${w.desc}${til}` };
}

/* 전장의 기상·지형 안내 — 상단 배지를 누르면 펼쳐진다 */
function openWeatherSheet() {
  if (!battle) return;
  const w = B.weatherOf(battle);
  const next = (Math.floor(battle.round / B.WEATHER_SHIFT_ROUND) + 1) * B.WEATHER_SHIFT_ROUND;
  const seasonKo = B.SEASON_KO[battle.season] || '가을';
  openSheet('전장의 기상과 지형', `
    <div class="wx-now"><b>${w.icon} ${w.ko}</b><span>${w.desc}</span></div>
    <p class="note">${seasonKo} 전장 · ${B.WEATHER_SHIFT_ROUND}라운드마다 기상이 바뀔 수 있습니다 (다음 R${next})</p>
    <div class="wx-list">
      ${B.WEATHER_IDS.map((id) => {
        const it = B.WEATHERS[id];
        return `<div class="wx-row ${id === battle.weather ? 'on' : ''}"><b>${it.icon} ${it.ko}</b><span>${it.short}</span></div>`;
      }).join('')}
    </div>
    <div class="wx-sub">지형 — 칸을 누르면 그 칸의 유불리가 나옵니다</div>
    <div class="wx-list">
      ${Object.values(B.TERRAIN).map((t) => `<div class="wx-row"><b>${t.icon ? t.icon + ' ' : ''}${t.ko}</b><span>${t.brief}</span></div>`).join('')}
    </div>
  `);
}

/* 전장 아래 진형 상성표 — 기본은 접어 두고 ⓘ 를 누르면 펼친다 */
function battleGuideHTML() {
  const cols = Object.values(FORMATION_GROUPS).map((g) => `<div class="bg-col">
      <b class="fg-${g.id}">${g.ko}진</b>
      ${g.forms.filter((f) => FORMATIONS[f]).map((f) => `<span class="bg-item${battleSel && battleSel.formation === f ? ' on' : ''}">${formationSVG(f, 'E', 15)}${FORMATIONS[f].ko}</span>`).join('')}
    </div>`).join('');
  const selKo = battleSel && FORMATIONS[battleSel.formation] ? ` · ${FORMATIONS[battleSel.formation].ko}` : '';
  return `<button class="bg-toggle" data-act="bt-guide-toggle" aria-expanded="${battleGuideOpen}">
      진형 상성 <span>돌격 → 포위 → 방어 → 돌격${selKo}</span><em>${battleGuideOpen ? '접기 ▴' : '펼치기 ▾'}</em></button>
    <div class="bg-cols">${cols}</div>
    <div class="bg-tip">노란 창벽이 정면 — 옆에서 치면 <b class="lg-flank">측면 ×1.25</b>, 뒤에서 치면 <b class="lg-rear">배후 ×1.50</b></div>
    <div class="bg-tip bg-arm-tip"><b>병종 상성</b> ${B.ARM_CYCLE_KO} <span>기병 기동+1 · 궁병 사거리2 · 보병 피해-15% · 수군 물길+15%</span></div>`;
}

/* 하단 전술 안내 — 방향 배율과 진형·병종 상성 순환 */
function battleLegendHTML() {
  return `<div class="bt-legend-row">
    <span class="lg-front">정면 ×1.00</span> <span class="lg-flank">측면 ×1.25</span> <span class="lg-rear">배후 ×1.50</span>
    <span class="lg-sep">|</span>
    <span class="lg-charge">돌격</span>→<span class="lg-pincer">포위</span>→<span class="lg-guard">방어</span>→<span class="lg-charge">돌격</span>
    <small>유리 ×1.25 · 불리 ×0.85</small>
  </div>
  <div class="bt-legend-row bt-arm-row">
    <span class="lg-arm arm-기병">기병</span><span class="lg-sep">›</span><span class="lg-arm arm-궁병">궁병</span><span class="lg-sep">›</span><span class="lg-arm arm-보병">보병</span><span class="lg-sep">›</span><span class="lg-arm arm-기병">기병</span>
    <small>상성 유리 +20% · 열세 -15%</small>
  </div>`;
}

/* 아직 행동하지 않은 내 부대 중 첫 번째 — 전투 진입·내 차례 복귀 때 자동 선택 */
function firstReadyUnit() {
  if (!battle) return null;
  return battle.units.find((u) => u.alive && u.side === battle.playerSide && !u.acted) || null;
}

/* ---------- 전술 바 — 배속 · 위임 성향 · 자동 결판 ---------- */
function battleTacticsHTML() {
  if (!battle) return '';
  const traits = B.DELEGATE_TRAIT_IDS.map((id) => {
    const t = B.DELEGATE_TRAITS[id];
    return `<button class="bt-trait${delegateTrait === id ? ' on' : ''}" data-act="bt-trait" data-trait="${id}"
      title="${t.desc}" aria-pressed="${delegateTrait === id}">${t.icon} ${t.ko}</button>`;
  }).join('');
  const speed = B.BATTLE_SPEED_OPTIONS.map((v) => `<button class="bt-sp${battleSpeed === v ? ' on' : ''}" data-act="bt-speed" data-speed="${v}"
      aria-pressed="${battleSpeed === v}">${v}×</button>`).join('');
  return `<div class="bt-tac-row">
      <div class="bt-sp-group" role="group" aria-label="전투 배속">${speed}</div>
      <button class="bt-dg${delegateOn ? ' on' : ''}" data-act="bt-delegate" aria-pressed="${delegateOn}"
        title="아군 부대를 성향대로 자동 지휘">${delegateOn ? '위임 중' : '위임'}</button>
      <button class="bt-auto" data-act="bt-auto" ${battle.over ? 'disabled' : ''}>⏩ 자동 결판</button>
    </div>
    <div class="bt-tac-row traits${delegateOn ? '' : ' off'}">
      ${traits}
      <small>${B.traitOf(delegateTrait).short}</small>
    </div>`;
}

/* 명령 버튼이 잠겨 있을 때 이유를 한 줄로 — 선택 안내가 없으면 기능이 없는 줄 안다 */
function battleHintHTML() {
  if (!battle || battle.over) return '';
  const my = battle.playerSide;
  if (battleBusy) return `<div class="bt-hint">${delegateOn ? '위임 중 — 아군 부대가 성향대로 움직입니다…' : '적 부대가 움직이는 중입니다…'}</div>`;
  if (delegateOn) return `<div class="bt-hint"><b>${B.traitOf(delegateTrait).icon} ${B.traitOf(delegateTrait).ko}</b> 위임 중 — 내 차례에 아군이 성향대로 움직입니다. <b>위임</b>을 다시 누르면 직접 지휘로 돌아옵니다.</div>`;
  if (battle.phase !== my) return '<div class="bt-hint">적의 차례입니다 — <b>진행 ▶</b>을 누르면 적이 움직입니다.</div>';
  if (!battleSel) return '<div class="bt-hint">부대를 눌러 고르세요 — 고른 부대만 <b>이동·공격·계략</b>을 쓸 수 있습니다.</div>';
  if (battleSel.acted) return `<div class="bt-hint"><b>${battleSel.name}</b> 부대는 행동을 마쳤습니다. 다른 부대를 고르세요.</div>`;
  return '';
}

function renderBattle() {
  if (!battle) return;
  const my = battle.playerSide;
  $('#bt-name').textContent = `${CITY_BY_ID[battle.toCityId].ko} 전투 · R${battle.round}`;
  $('#bt-round').textContent = battle.over ? '전투 종료' : `${battle.phase === my ? '내 차례' : '적의 차례'} · ${battle.phase === 'atk' ? '공격측 행동' : '수비측 행동'}`;
  const wb = weatherBadgeHTML();
  const wxEl = $('#bt-wx');
  if (wxEl) {
    wxEl.textContent = wb.text;
    wxEl.title = wb.title;
    wxEl.className = `bt-wx wx-${battle.weather || 'clear'}`;
  }
  const atkAlive = B.unitsOf(battle, 'atk'), defAlive = B.unitsOf(battle, 'def');
  const atkTroops = atkAlive.reduce((s, u) => s + u.troops, 0);
  const defTroops = defAlive.reduce((s, u) => s + u.troops, 0);
  const isAtkPlayer = my === 'atk';
  $('#bt-side').innerHTML = `<b style="color:${isAtkPlayer ? '#7ec4ff' : '#ff9a8a'}">${isAtkPlayer ? '공격' : '수비'}</b> 아군 ${fmt(isAtkPlayer ? atkTroops : defTroops)}<br><b>${isAtkPlayer ? '수비' : '공격'}</b> 적 ${fmt(isAtkPlayer ? defTroops : atkTroops)}`;

  drawBattle();

  const mine = battle.units.filter((u) => u.side === my && u.alive);
  const ter = battleTileSel ? terrainInfoHTML(battleTileSel) : '';
  const info = battleSel ? unitInfoHTML(battleSel) : '';
  $('#bt-info').innerHTML = ter + info;
  $('#bt-legend').innerHTML = battleLegendHTML();
  const tacEl = $('#bt-tactics');
  if (tacEl) tacEl.innerHTML = battleTacticsHTML();
  $('#bt-guide').innerHTML = battleGuideHTML();
  $('#bt-guide').classList.toggle('collapsed', !battleGuideOpen);

  $('#bt-log').innerHTML = battle.log.slice(-40).map((l) => {
    const cls = /\[특기 발동!/.test(l) ? 'hi sp'
      : /\[오늘의 날씨\]/.test(l) ? 'wx'
      : /\[강풍\]|\[비 —|\[안개 —|\[숲 —|\[고지|\[물 —|\[성벽 엄폐\]/.test(l) ? 'ter'
      : /\[원군 도착!\]|\[야습 성공\]|\[화공 성공\]|\[내응\]|\[동요\]/.test(l) ? 'rein'
      : /\[야습 실패\]|\[화공 실패\]|\[일기토 도발\]|\[도발 거절\]/.test(l) ? 'bad'
      : /\[배후 기습!\]|\[측면 공격!\]|\[진형 유리!\]|\[상성 우위\]|\[일기토 승낙\]/.test(l) ? 'hi'
      : /\[진형 불리\]|\[상성 열세\]|궤멸/.test(l) ? 'bad' : '';
    return `<div class="${cls}">${l}</div>`;
  }).join('');
  $('#bt-log').scrollTop = $('#bt-log').scrollHeight;

  const canAct = !battleBusy && !battle.over && battle.phase === my && battleSel && !battleSel.acted && battleSel.side === my;
  const duelReady = canAct && B.duelOptions(battle, battleSel).length > 0;
  $('#bt-cmds').innerHTML = `
    ${battleHintHTML()}
    <button class="btn" data-act="bt-move" ${canAct ? '' : 'disabled'}>이동</button>
    <button class="btn" data-act="bt-attack" ${canAct && B.targetsFor(battle, battleSel).length ? '' : 'disabled'}>공격</button>
    <button class="btn" data-act="bt-tactic" ${canAct ? '' : 'disabled'}>계략</button>
    <button class="btn" data-act="bt-duel" ${duelReady ? '' : 'disabled'}>일기토</button>
    <button class="btn" data-act="bt-wait" ${canAct ? '' : 'disabled'}>대기</button>
  `;
  $('#bt-next').textContent = battle.phase === my ? '진행 ▶' : '적 행동…';
  $('#bt-next').disabled = battleBusy || battle.phase !== my || !!battle.over;
  const rb = $('[data-act="bt-retreat"]');
  if (rb) {
    rb.textContent = retreatConfirm ? '정말 퇴각?' : '퇴각';
    rb.classList.toggle('danger', retreatConfirm);
    rb.disabled = !!battle.over;
  }
  const cards = mine.map((u) => unitCardHTML(u, u === battleSel)).join('');
  if (cards) $('#bt-info').insertAdjacentHTML('beforeend', `<div class="bt-card-row">${cards}</div>`);
}

function battleTap(clientX, clientY) {
  const c = $('#battle-canvas');
  const rect = c.getBoundingClientRect();
  const tile = c._tile || 28;
  const x = Math.floor((clientX - rect.left) / tile);
  const y = Math.floor((clientY - rect.top) / tile);
  if (x < 0 || y < 0 || x >= battle.w || y >= battle.h) return;
  if (battleBusy || battle.over) return;
  const u = battle.units.find((o) => o.alive && o.x === x && o.y === y);
  const my = battle.playerSide;

  if (battleMode === 'move' && battleSel) {
    const r = B.moveUnit(battle, battleSel, x, y);
    if (r.ok) { sfx.march(); battleMode = null; }
    else toast(r.msg, 1200);
    renderBattle();
    return;
  }
  if (battleMode === 'attack' && battleSel) {
    if (u && u.side !== my) {
      const seed = Math.floor(Math.random() * 99999);
      const r = B.attack(battle, battleSel, u, seed);
      if (r.ok) {
        // 궁병은 화살, 나머지는 검격
        if ((E.armOf && E.armOf(game, battleSel.gid)) === '궁병') sfx.arrow(); else sfx.hit();
        battleMode = null;
        // 고유 특기가 발동했으면 전장 로그 위에 한 줄로 띄운다
        if (r.skillTags && r.skillTags.length) toast(r.skillTags.join(' '), btMs(1600));
      }
      renderBattle();
      checkBattleOver();
    }
    return;
  }
  if (battleMode && battleMode.startsWith('tactic:') && battleSel) {
    const kind = battleMode.split(':')[1];
    if (u) {
      const seed = Math.floor(Math.random() * 99999);
      const r = B.tactic(battle, battleSel, u, kind, seed);
      if (r.ok) {
        sfx.tactic(); battleMode = null;
        const line = r.lines && r.lines[0] ? r.lines[0] : '계략';
        const m = r.success ? line.match(/\[특기 발동![^\]]*\]/) : null;
        toast(m ? m[0] : line, btMs(m ? 1700 : 1500));
      }
    }
    renderBattle();
    checkBattleOver();
    return;
  }
  if (u) {
    if (u.side === my && battle.phase === my) { battleSel = u; battleMode = null; sfx.click(); }
    else { battleSel = u; battleMode = null; sfx.click(); }
    battleTileSel = null;
    renderBattle();
  } else if (!battleMode) {
    // 빈 칸 — 그 칸의 지형과 유불리를 보여 준다
    battleTileSel = { x, y };
    sfx.click();
    renderBattle();
  }
}

function checkBattleOver() {
  if (!battle) return;
  if (B.checkEnd(battle)) setTimeout(finishBattle, btMs(600));
}

function enemyPhase() {
  if (!battle || battle.over) { finishBattle(); return; }
  battleBusy = true;
  // 적의 차례가 열릴 때 호전적인 적 장수가 일기토를 걸어온다(전투당 한 번)
  const prov = B.duelProvokeRoll(battle, () => Math.random());
  if (prov) {
    battleBusy = false;
    renderBattle();
    openProvokeSheet(prov);
    return;
  }
  runEnemySteps();
}

/* 적 부대를 하나씩 움직인다 — 도발을 받아치고 나면 이어서 부른다 */
function runEnemySteps() {
  if (!battle || battle.over) { finishBattle(); return; }
  battleBusy = true;
  const side = battle.phase;
  const units = B.unitsOf(battle, side);
  let i = 0;
  const step = () => {
    if (!battle) return;
    if (battle.over) { finishBattle(); return; }
    if (i >= units.length) {
      B.nextPhase(battle);
      renderBattle();
      if (battle.over) { finishBattle(); return; }
      if (battle.phase !== battle.playerSide) { setTimeout(enemyPhase, btMs(300)); return; }
      battleBusy = false;
      battleSel = firstReadyUnit();
      renderBattle();
      maybeBattleEvent();   // 새 라운드가 열렸다 — 돌발 이벤트를 굴린다
      maybeDelegatedTurn(); // 위임 중이면 내 차례를 성향대로 이어 간다
      return;
    }
    const u = units[i++];
    if (u.alive && !u.acted) {
      B.aiUnitAct(battle, u, () => Math.random());
      sfx.hit();
      renderBattle();
    }
    setTimeout(step, btMs(170));
  };
  setTimeout(step, btMs(200));
}

function allOut() {
  if (!battle || battleBusy || battle.over || battle.phase !== battle.playerSide) return;
  battleBusy = true;
  battleSel = null; battleMode = null;
  renderBattle();
  const units = B.unitsOf(battle, battle.playerSide);
  let i = 0;
  const step = () => {
    if (!battle) return;
    if (battle.over) { finishBattle(); return; }
    if (i >= units.length) {
      battleBusy = false;
      playerNext();
      return;
    }
    const u = units[i++];
    if (u.alive && !u.acted) {
      B.aiUnitAct(battle, u, () => Math.random());
      sfx.hit();
      renderBattle();
    }
    setTimeout(step, btMs(190));
  };
  setTimeout(step, btMs(150));
}

/* ---------- 위임 지휘 실행 ----------
 * 내 차례가 열렸고 위임이 켜져 있으면 아군 부대를 한 부대씩 성향대로 움직인다.
 * 도중에 위임을 끄면 지금 부대에서 멈추고 직접 지휘로 돌아온다. */
function maybeDelegatedTurn() {
  if (!battle || battle.over || battleBusy || !delegateOn) return;
  if (battle.phase !== battle.playerSide) return;
  if (pendingBattleEvent || pendingProvoke || !$('#sheet').classList.contains('hidden')) return;
  const next = B.unitsOf(battle, battle.playerSide).find((u) => u.alive && !u.acted);
  if (!next) return;
  runDelegatedSteps();
}

function runDelegatedSteps() {
  if (!battle || battle.over) return;
  const run = ++delegateRun;   // 새 실행이 시작되면 걸려 있던 걸음은 무효
  battleBusy = true;
  battleSel = null; battleMode = null;
  renderBattle();
  const step = () => {
    if (!battle || run !== delegateRun) return;
    if (battle.over) { finishBattle(); return; }
    if (!delegateOn) {   // 도중에 위임을 껐다 — 직접 지휘로
      battleBusy = false;
      battleSel = firstReadyUnit();
      renderBattle();
      return;
    }
    if (pendingBattleEvent || pendingProvoke) {   // 변수 선택을 기다리는 중이면 잠시 멈춰 둔다
      battleBusy = false;
      battleSel = firstReadyUnit();
      renderBattle();
      return;
    }
    const next = B.unitsOf(battle, battle.playerSide).find((u) => u.alive && !u.acted);
    if (!next) {
      battleBusy = false;
      playerNext();
      return;
    }
    const r = B.delegateAct(battle, next, delegateTrait, () => Math.random());
    battleSel = next;
    if (r && r.action === 'tactic') sfx.tactic();
    else if (r && r.action === 'attack') sfx.hit();
    else sfx.march();
    renderBattle();
    checkBattleOver();
    if (battle && battle.over) return;
    setTimeout(step, btMs(260));
  };
  setTimeout(step, btMs(180));
}

/* 위임 끄기 — 걸려 있던 다음 걸음을 멈추고 바로 직접 지휘로 */
function stopDelegation() {
  delegateRun++;   // 예약된 걸음을 무효로
  delegateOn = false;
  B.saveDelegate(battleStore(), delegateOn, delegateTrait);
  if (!battle || battle.over) { renderBattle(); return; }
  battleBusy = false;
  battleMode = null;
  battleSel = firstReadyUnit();
  battle.log.push('[위임 해제] 다시 직접 지휘로 돌아옵니다.');
  renderBattle();
}

/* 내 차례가 아니어도 걸린 위임을 바로 켜 둔다 */
function toggleDelegation() {
  if (delegateOn) return stopDelegation();
  delegateOn = true;
  B.saveDelegate(battleStore(), delegateOn, delegateTrait);
  sfx.select();
  if (battle && !battle.over) {
    const t = B.traitOf(delegateTrait);
    battle.log.push(`[위임 지휘] ${t.icon} ${t.ko} 성향으로 아군 부대를 맡깁니다.`);
  }
  renderBattle();
  maybeDelegatedTurn();
}

function setDelegateTrait(id) {
  delegateTrait = B.normalizeTrait(id);
  B.saveDelegate(battleStore(), delegateOn, delegateTrait);
  sfx.click();
  renderBattle();
}

function setBattleSpeed(v) {
  battleSpeed = B.saveBattleSpeed(battleStore(), v);
  sfx.click();
  renderBattle();
}

/* ---------- ⏩ 자동 결판 ---------- */
function openAutoFinishSheet() {
  if (!battle || battle.over) return;   // 적이 움직이는 중이어도 바로 결판할 수 있다
  const t = B.traitOf(delegateTrait);
  const traitLabel = delegateOn ? `${t.icon} ${t.ko}` : `${t.icon} ${t.ko} (지금 성향)`;
  openSheet('자동 결판', `
    <p class="note">남은 전장을 <b style="color:#ffe3b4">${traitLabel}</b> 위임으로 끝까지 돌리고 바로 결과로 넘어갑니다.</p>
    <p class="note">전투 중 돌발 변수·일기토 도전은 건너뜁니다. 병력 손실과 승패는 그대로 반영됩니다.</p>
    <button class="btn big" data-act="bt-auto-go" style="margin-top:10px">결판한다</button>
    <button class="btn big ghost" data-act="sheet-close" style="margin-top:8px">취소</button>
  `);
}

function doAutoFinish() {
  if (!battle) { closeSheet(); return; }
  closeSheet();
  if (battle.over) { finishBattle(); return; }
  battleBusy = true;
  battleSel = null; battleMode = null;
  pendingBattleEvent = null;
  pendingProvoke = null;
  B.autoFinish(battle, delegateTrait, Math.floor(Math.random() * 99999));
  sfx.turn();
  renderBattle();
  finishBattle();
}

function playerNext() {
  if (!battle || battleBusy || battle.over) return;
  if (battle.phase !== battle.playerSide) return;
  const myUnits = B.unitsOf(battle, battle.playerSide);
  if (myUnits.some((u) => !u.acted)) {
    // 남은 부대 자동 대기 후 넘김
    myUnits.forEach((u) => { if (!u.acted) B.endUnit(u); });
  }
  B.nextPhase(battle);
  renderBattle();
  if (battle.over) { finishBattle(); return; }
  if (battle.phase !== battle.playerSide) enemyPhase();
  else maybeBattleEvent();
}

function retreat() {
  if (!battle || battle.over) return;
  // 오탭 방지 — 한 번 더 눌러야 실제로 퇴각한다
  if (!retreatConfirm) {
    retreatConfirm = true;
    sfx.select();
    renderBattle();
    const legionMsg = legionBattleCtx
      ? (legionBattleCtx.kind === 'invasion'
        ? '한 번 더 누르면 성문을 열고 물러섭니다 — 적이 금·군량을 털어 갑니다(성을 빼앗기지는 않습니다).'
        : '한 번 더 누르면 원정을 접고 돌아갑니다 — 모의전이라 병력은 타지 않습니다.')
      : null;
    toast(legionMsg || (battle.playerSide === 'def'
      ? '한 번 더 누르면 퇴각합니다 — 수비측이 퇴각하면 성을 내주게 됩니다.'
      : '한 번 더 누르면 퇴각합니다 — 공략을 접고 돌아갑니다.'), 2600);
    clearTimeout(retreatConfirmT);
    retreatConfirmT = setTimeout(() => { retreatConfirm = false; if (battle && !battle.over) renderBattle(); }, 6000);
    return;
  }
  retreatConfirm = false;
  clearTimeout(retreatConfirmT);
  battle.over = battle.playerSide === 'atk' ? 'def' : 'atk';
  finishBattle();
}
let retreatConfirm = false;
let retreatConfirmT = null;

function finishBattle() {
  if (!battle) return;
  if (lastBattleResult) return;
  const res = B.battleResult(battle);
  lastBattleResult = res;
  // 원정·습격은 본편 성을 바꾸지 않는다 — 보상·손실만 반영하는 별도 마무리
  if (legionBattleCtx) { finishLegionBattle(res); return; }
  const win = (res.winner === 'attacker' && battle.playerSide === 'atk') || (res.winner === 'defender' && battle.playerSide === 'def');
  const iAmAttacker = battle.playerSide === 'atk';
  const summary = iAmAttacker
    ? `아군 손실 ${fmt(res.atkLoss)} · 적 손실 ${fmt(res.defLoss)}`
    : `아군 손실 ${fmt(res.defLoss)} · 적 손실 ${fmt(res.atkLoss)}`;
  if (win) {
    sfx.win();
    bgm.play('victory');
    if (res.winner === 'attacker' && battle.playerSide === 'atk') setTimeout(() => sfx.castle(), 620);
  } else { sfx.lose(); bgm.play('peace'); }

  // 명성 변화 — 퇴각·패배는 병력 손실 0이어도 명성이 깎인다. 결과 화면에 함께 보여 준다.
  const fameBefore = game.factions[game.playerId] ? Number(game.factions[game.playerId].fame) || 0 : 0;
  // 엔진 반영 (포로는 여기서 붙잡혀 처분 대기 상태가 된다)
  const applied = E.applyBattleResult(game, res);
  const fameAfter = game.factions[game.playerId] ? Number(game.factions[game.playerId].fame) || 0 : fameBefore;
  const fameDelta = Math.round(fameAfter - fameBefore);
  const fameLine = fameDelta
    ? `<span style="color:${fameDelta > 0 ? '#c0d8a8' : '#e08a7a'}"> · 명성 ${Math.round(fameBefore)} → ${Math.round(fameAfter)} (${fameDelta > 0 ? '+' : ''}${fameDelta})</span>`
    : '';
  if (win && iAmAttacker) captureReviewPending = true;   // 성을 함락했다 — 앱 평점을 청할 순간
  const prisoners = (applied.prisoners || []).map((p) => gd(p.gid).ko).join(', ');
  // 잡힌 포로도 도감에 남긴다
  Codex.meetMany((applied.prisoners || []).map((p) => p.gid), 'prisoner', codexStamp());
  autoSave();

  // 제목(승전·패전)과 같은 뜻의 '승리·패배'를 또 크게 쓰면 두 줄이 겹쳐 읽힌다.
  //   → 제목은 승전·패전, 본문 큰 줄은 **전투 결과 자체**(함락/공략 실패)만 남긴다.
  openSheet(win ? '승전' : '패전', `
    <div style="text-align:center;padding:8px 0 4px">
      <div style="font-size:24px;letter-spacing:1px;color:${win ? '#f5d97a' : '#e08a7a'}">${battle.over === 'atk' ? CITY_BY_ID[battle.toCityId].ko + ' 함락' : CITY_BY_ID[battle.toCityId].ko + ' 공략 실패'}</div>
    </div>
    <p class="note">${summary}${fameLine} · ${res.rounds}라운드${prisoners ? '<br>사로잡은 장수: <b style="color:#f5d97a">' + prisoners + '</b> — 처분을 기다립니다' : ''}</p>
    ${win && res.winner === 'attacker' ? `<p class="note">${E.withJosa(CITY_BY_ID[battle.toCityId].ko, '이')} 우리 것이 되었습니다.</p>` : ''}
    ${win && applied.merit ? `<p class="note" style="color:#c0d8a8">승전 공적 — 나선 장수들이 합쳐 <b>+${fmt(applied.merit)}</b>을 쌓았습니다. 인사 → 품관 임명에서 확인하세요.</p>` : ''}
    ${(applied.onboard || []).length ? `<p class="note" style="color:#f5d97a">${onboardLine(applied.onboard)}</p>` : ''}
    <button class="btn big" data-act="bt-close" style="margin-top:12px">${prisoners ? '포로 처분으로 ▶' : '계속'}</button>
  `);
  // 전투로 금·식량·명성이 바뀌었다 — 뒤에 깔린 게임 화면(상단 바·첫걸음 배너)도 맞춰 둔다
  renderGame();
}

function closeBattle() {
  bgm.play('peace');
  closeSheet();
  lastBattleResult = null;
  battle = null; battleSel = null; battleMode = null; battleBusy = false;
  retreatConfirm = false;
  clearTimeout(retreatConfirmT);
  pendingProvoke = null; pendingBattleEvent = null;
  const wasLegion = !!legionBattleCtx;
  legionBattleCtx = null;
  legionGeneralMap = null;
  // 잡힌 장수가 있으면 처분 화면을 먼저 연다(원정·습격은 포로를 잡지 않는다)
  if (!wasLegion && (game.pendingPrisoners || []).length) {
    show('scr-game');
    openPrisonerSheet();
    return;
  }
  continueAfterBattle();
}

function continueAfterBattle() {
  show('scr-game');
  const pending = game.pendingBattles || [];
  if (pending.length) {
    const next = pending.shift();
    setTimeout(() => beginBattle(next, next.defenderFaction === game.playerId ? 'def' : 'atk'), 220);
    renderGame();
    return;
  }
  if (turnPending) {
    turnPending = false;
    if (!E.checkVictory(game)) {
      E.endTurnPhase2(game);
      sfx.turn();
      toast(`${game.year}년 ${game.month}월 — 새 달이 밝았습니다.`, 1600);
      setTimeout(maybeLegionInvasion, 1800);
    }
  }
  renderGame();
  autoSave();
  maybeAskReviewAfterCapture();
}

/* ---------- 승전 후 포로 처분 (등용 · 해방 · 참수) ---------- */
let prisonerNotes = [];
let execConfirm = null;

function openPrisonerSheet() {
  const list = game.pendingPrisoners || [];
  if (!list.length) {
    prisonerSheetOpen = true;
    openSheet('포로 처분', `${prisonerNotesHTML()}
      <p class="note">모든 포로를 처분했습니다.</p>
      <button class="btn big" data-act="prisoner-done" style="margin-top:10px">마무리</button>`);
    return;
  }
  prisonerSheetOpen = true;
  openSheet(`포로 처분 · ${list.length}명`, prisonerSheetHTML());
}

function prisonerNotesHTML() {
  if (!prisonerNotes.length) return '';
  return `<div class="pw-notes">${prisonerNotes.map((n) => `<div>${n}</div>`).join('')}</div>`;
}

function prisonerSheetHTML() {
  const list = game.pendingPrisoners || [];
  const f = game.factions[game.playerId];
  const lord = gd(f.lord);
  return `${prisonerNotesHTML()}
    <p class="note">${f.name}군 승전 — 잡힌 장수 <b>${list.length}</b>명. 등용 판정은 군주 ${lord.ko}의 매력 <b>${lord.cha}</b> · 명성 <b>${Math.round(f.fame)}</b>로 겨룹니다.</p>
    ${list.map(prisonerRowHTML).join('')}
    <p class="note" style="margin-top:8px">해방하면 명성 +5 · 참수하면 그 장수는 다시 나타나지 않고 명성이 조금 깎입니다.</p>`;
}

function prisonerRowHTML(rec) {
  const t = gd(rec.gid);
  const g = game.generals[rec.gid] || {};
  const chance = Math.round(E.recruitChance(game, rec.gid) * 100);
  const confirm = execConfirm === rec.gid;
  return `<div class="pw-row">
    <img src="${portraitURL(rec.gid, t, 46, colorOf(rec.faction))}" alt="" />
    <div class="pw-main">
      <div class="pw-name">${t.ko}${rec.isLord ? ' <i class="pw-lord">군주</i>' : ''}</div>
      <div class="pw-stats">통 <b>${t.lead}</b> 무 <b>${t.war}</b> 지 <b>${t.int}</b> 매 <b>${t.cha}</b></div>
      <div class="pw-meta">${fname(rec.faction)} 소속 · 충성 ${Math.round(g.loyalty || 0)} · 친밀 ${E.affinityOf(game, rec.gid)} · 등용 성공률 <b>${chance}%</b>${rec.tried ? ' · <i style="color:#e08a7a">등용 거절</i>' : ''}</div>
    </div>
    <div class="pw-btns">
      <button class="pw-btn rec" data-act="prisoner-recruit" data-gid="${rec.gid}" ${rec.tried ? 'disabled' : ''}>등용</button>
      <button class="pw-btn rel" data-act="prisoner-release" data-gid="${rec.gid}">해방</button>
      <button class="pw-btn exec ${confirm ? 'on' : ''}" data-act="prisoner-execute" data-gid="${rec.gid}">${confirm ? '참수 확정' : '참수'}</button>
    </div>
  </div>`;
}

function prisonerAct(kind, gid) {
  if (kind === 'execute' && execConfirm !== gid) {
    execConfirm = gid;
    sfx.select();
    openPrisonerSheet();
    return;
  }
  let r = null;
  if (kind === 'recruit') r = E.recruitPrisoner(game, gid, Math.random);
  else if (kind === 'release') r = E.releasePrisoner(game, gid);
  else if (kind === 'execute') r = E.executePrisoner(game, gid);
  if (!r) return;
  if (kind === 'recruit' && r.accepted === false) sfx.fail();
  else if (kind === 'execute') sfx.lose();
  else sfx.win();
  prisonerNotes.unshift(r.msg);
  execConfirm = null;
  autoSave();
  renderGame();
  openPrisonerSheet();
}

function closePrisonerSheet() {
  prisonerNotes = [];
  execConfirm = null;
  prisonerSheetOpen = false;
  closeSheet();
  continueAfterBattle();
}

/* 포로 창을 X로 닫아도 전투 흐름은 이어진다(남은 포로는 다음에 다시 묻는다) */
let prisonerSheetOpen = false;

/* ---------- 일기토 ---------- */
function openDuel(target, mineArg = null, opts = {}) {
  const mine = mineArg || battleSel;
  if (!mine || !target) return;
  const gA = gd(mine.gid);
  const gB = gd(target.gid);
  duelCtx = {
    d: createDuel(gA, gB, Math.floor(Math.random() * 99999), { a: '아군', b: '적군' }),
    mine, target, provoked: !!opts.provoked,
  };
  Codex.meetMany([mine.gid, target.gid], 'duel', codexStamp());
  $('#duel').classList.remove('hidden');
  sfx.duel();
  renderDuel();
}

function renderDuel() {
  const { d, mine, target } = duelCtx;
  const img = (gid, color) => `<img src="${portraitURL(gid, gd(gid), 62, color)}" alt="" />`;
  const sideColor = (isMine) => (isMine ? colorOf(game.playerId) : '#8c2f24');
  $('#duel-a').className = 'fighter a';
  $('#duel-a').innerHTML = `${img(d.a.gid, sideColor(true))}
    <div class="f-name">${d.a.name}</div><div class="f-war">무력 ${d.a.war}</div>
    <div class="hpbar"><i style="width:${(d.a.hp / d.a.maxHp) * 100}%"></i></div>
    <div class="ki">기백 ${'◆'.repeat(Math.max(0, d.a.ki))}</div>`;
  $('#duel-b').className = 'fighter b';
  $('#duel-b').innerHTML = `${img(d.b.gid, sideColor(false))}
    <div class="f-name">${d.b.name}</div><div class="f-war">무력 ${d.b.war}</div>
    <div class="hpbar"><i style="width:${(d.b.hp / d.b.maxHp) * 100}%"></i></div>
    <div class="ki">기백 ${'◆'.repeat(Math.max(0, d.b.ki))}</div>`;
  $('#duel-log').innerHTML = d.log.slice(-12).map((l) => `<div>${l}</div>`).join('');
  $('#duel-log').scrollTop = $('#duel-log').scrollHeight;
  if (d.over) {
    const won = d.winner === d.a;
    $('#duel-cmds').innerHTML = `<div class="duel-result" style="grid-column:1/3">${won ? '일기토 승리!' : '일기토 패배…'}<br>
      <span style="font-size:11px;color:#b3a884">${won ? target.name + ' 부대 사기 급락' : mine.name + ' 부대 사기 급락'}</span><br>
      <button class="btn" data-act="duel-close" style="margin-top:8px">돌아가기</button></div>`;
  } else {
    $('#duel-cmds').innerHTML = DUEL_ACTIONS.map((a) => `<button class="btn" data-act="duel-act" data-a="${a.id}"><b>${a.ko}</b></button>`).join('');
  }
}

function duelAct(action) {
  const { d } = duelCtx;
  if (d.over) return;
  duelRound(d, action, true);
  sfx.hit();
  renderDuel();
  if (d.over) applyDuelResult();
}

function applyDuelResult() {
  const { d, mine, target } = duelCtx;
  const winner = d.winner === d.a ? mine : target;
  const loser = d.winner === d.a ? target : mine;
  loser.morale = Math.max(0, loser.morale - 35);
  const loss = Math.round(loser.troops * 0.18);
  loser.troops = Math.max(0, loser.troops - loss);
  winner.morale = Math.min(100, winner.morale + 12);
  game.stats.duels++;
  if (winner === mine) game.stats.duelWins++;
  battle.log.push(`일기토 — ${winner.name} 승리! ${loser.name} 부대 사기 -35, ${fmt(loss)}명 손실.`);
  if (loser.troops <= 0) {
    loser.alive = false;
    battle.log.push(`${loser.name} 부대가 궤멸했습니다.`);
  }
  mine.acted = true; mine.moved = true;
  if (d.winner === d.a) sfx.win(); else sfx.lose();
  renderDuel();
  renderBattle();
  autoSave();
  checkBattleOver();
}

function closeDuel() {
  $('#duel').classList.add('hidden');
  const wasOver = duelCtx && duelCtx.d.over;
  const won = duelCtx && duelCtx.d.winner === duelCtx.d.a;
  const provoked = !!(duelCtx && duelCtx.provoked);
  duelCtx = null;
  if (battle) { battleSel = null; battleMode = null; renderBattle(); }
  if (wasOver && battle && battle.over) { setTimeout(finishBattle, 300); return; }
  // 상대가 걸어온 일기토였다면, 끝난 뒤 적의 차례를 이어 간다
  if (provoked && battle && !battle.over && battle.phase !== battle.playerSide) setTimeout(runEnemySteps, 280);
}

/* ---------- 적 장수의 일기토 도발 ---------- */
function openProvokeSheet(ev) {
  if (!battle || !ev) return;
  pendingProvoke = ev;
  const ct = gd(ev.challenger.gid), tt = gd(ev.target.gid);
  const warGap = tt.war - ct.war;
  const advice = E.duelAdvice(warGap);
  const odds = advice.text;
  openSheet('일기토 도발', `
    <div class="ev-box">
      <div class="ev-title">적장의 도전</div>
      <p class="ev-text">${ev.text}</p>
    </div>
    <div class="provoke-faces">
      <div class="pf a">
        <img src="${portraitURL(ev.target.gid, tt, 46, colorOf(game.playerId))}" alt="" />
        <div class="pf-main"><b>${tt.ko}</b><span>아군 · 무력 ${tt.war} · 병력 ${fmt(ev.target.troops)}</span></div>
      </div>
      <div class="pf-sep">VS</div>
      <div class="pf b">
        <img src="${portraitURL(ev.challenger.gid, ct, 46, '#8c2f24')}" alt="" />
        <div class="pf-main"><b>${ct.ko}</b><span>적군 · 무력 ${ct.war} · 병력 ${fmt(ev.challenger.troops)}</span></div>
      </div>
    </div>
    <p class="note">${odds}</p>
    <button class="btn big two-line" data-act="provoke-accept" style="margin-bottom:8px"><span>수락 — 일기토</span><small>이기면 적 부대 사기 급락</small></button>
    <button class="btn big ghost two-line" data-act="provoke-decline"><span>거절 — 아군 사기 소폭 하락</span><small>${ev.target.name} 부대 사기 -8~11 · 적 기세 상승</small></button>
  `);
  sfx.duel();
}

function acceptProvoke() {
  const ev = pendingProvoke;
  pendingProvoke = null;
  closeSheet();
  if (!battle || !ev) return;
  B.acceptDuelProvoke(battle, ev);
  renderBattle();
  openDuel(ev.challenger, ev.target, { provoked: true });
}

function declineProvoke() {
  const ev = pendingProvoke;
  pendingProvoke = null;
  closeSheet();
  if (!battle || !ev) return;
  const r = B.declineDuelProvoke(battle, ev);
  sfx.fail();
  toast(r.lines[0] || '일기토를 거절했습니다.', btMs(2400));
  renderBattle();
  checkBattleOver();
  if (!battle.over && battle.phase !== battle.playerSide) runEnemySteps();
}

/* ---------- 전투 중 돌발 이벤트 ---------- */
function maybeBattleEvent() {
  if (!battle || battle.over || pendingBattleEvent) return;
  const ev = B.battleEventRoll(battle, () => Math.random());
  if (!ev) return;
  pendingBattleEvent = ev;
  const tone = ev.tone === 'good' ? 'good' : '';
  openSheet('전장의 변수', `
    <div class="ev-box ${tone}">
      <div class="ev-title">${ev.title}</div>
      <p class="ev-text">${ev.text}</p>
    </div>
    ${ev.options.map((o) => `<button class="btn big two-line ${o.id === 'back' || o.id === 'decline' ? 'ghost' : ''}" data-act="battle-event-go" data-id="${o.id}" style="margin-bottom:8px">
      <span>${o.ko}</span>${o.hint ? `<small>${o.hint}</small>` : ''}</button>`).join('')}
  `);
  sfx.drum();
}

function doBattleEvent(choiceId) {
  const ev = pendingBattleEvent;
  pendingBattleEvent = null;
  closeSheet();
  if (!battle || !ev) return;
  const r = B.resolveBattleEvent(battle, ev, choiceId, () => Math.random());
  if (!r.ok) { renderBattle(); return; }
  if (r.success === false) sfx.fail(); else sfx.ok();
  toast(r.lines[0] || ev.title, btMs(2400));
  renderBattle();
  checkBattleOver();
  maybeDelegatedTurn();
}

/* ---------- 턴 종료 ---------- */
function cancelEndTurnConfirm() {
  endTurnConfirm = false;
  endTurnConfirmAp = 0;
  clearTimeout(endTurnConfirmT);
}

function endTurn() {
  if (!game || game.gameOver) return;
  if (battle) return;
  // 행동력이 남아 있으면 두 번 눌러야 넘어간다(한 번 누르면 남은 양을 알려 준다)
  if (game.actionPoints > 0 && !endTurnConfirm) {
    endTurnConfirm = true;
    endTurnConfirmAp = game.actionPoints;
    sfx.select();
    renderGame();
    toast(`행동력이 ${game.actionPoints} 남아 있습니다. 한 번 더 누르면 턴을 끝냅니다.`, 2800);
    clearTimeout(endTurnConfirmT);
    endTurnConfirmT = setTimeout(() => {
      if (!endTurnConfirm) return;
      cancelEndTurnConfirm();
      if (game && !battle) renderGame();
    }, 3200);
    return;
  }
  cancelEndTurnConfirm();
  sfx.turn();
  const battles = E.endTurnPhase1(game);
  if (battles && battles.length) {
    toast('적군이 쳐들어왔습니다!', 1600);
    turnPending = true;
    const first = battles.shift();
    setTimeout(() => beginBattle(first, first.defenderFaction === game.playerId ? 'def' : 'atk'), 250);
    renderGame();
    return;
  }
  turnPending = false;
  const obWas = game.onboarding ? E.onboardingView(game).show : false;
  E.endTurnPhase2(game);
  renderGame();
  autoSave();
  if (obWas && game.onboarding && game.onboarding.expired) {
    setTimeout(() => toast('첫걸음 안내를 닫았습니다 — 첫 3턴이 지났습니다.', 2800), 1700);
  }
  toast(`${game.year}년 ${game.month}월 — 새 달이 밝았습니다.`, 1500);
  setTimeout(maybeLegionInvasion, 1800);
}

/* ---------- 외교 ---------- */
let diploConfirm = null;
let diploTarget = null;   // 액션 선반을 연 세력

function openDiplomacy() { sfx.click(); diploConfirm = null; diploTarget = null; renderDiplomacySheet(); }

/* 세력을 펼쳤을 때의 선반 — 관계·힘 비교·예상 성공률·조건을 한눈에, 사신의 한 줄 대사와 함께 */
function diploPanelHTML(d, b) {
  const chk = (k) => E.diplomacyCheck(game, k, d.id).ok;
  const breaking = diploConfirm === d.id;
  const co = b.coalition.best;
  const offer = b.tribute.offer;
  const cond = [
    `항복 <b>${b.surrender.ready ? `${b.surrender.chance}%` : '조건 미달'}</b>`,
    `공물 <b>${b.tribute.ready ? `${b.tribute.chance}%` : '조건 미달'}</b>`,
    `연합 <b>${b.coalition.ready ? `${co.name} ${b.coalition.chance}%` : '공동의 적 없음'}</b>`,
  ].join('');
  const notes = [];
  if (!b.surrender.ready) notes.push(`항복 권고 — ${b.surrender.why}`);
  if (!b.tribute.ready) notes.push(`공물 요구 — ${b.tribute.why}`);
  if (!b.coalition.ready) notes.push('연합군 — 이 세력과 함께 칠 만한 공동의 적이 없습니다.');
  const warn = breaking
    ? '<div class="warn-box">동맹을 깨면 명성 -15, 그 세력 우호도 -30, 다른 세력 우호도 -6. 되돌릴 수 없습니다.</div>'
    : '';
  return `<div class="dp-power">
      <span>성 <b>${b.power.myCities} : ${b.power.theirCities}</b></span>
      <span>병력 <b>${fmt(b.power.myTroops)} : ${fmt(b.power.theirTroops)}</b></span>
      <span>힘 <b>${b.power.troopEdge.toFixed(1)}배</b></span>
    </div>
    <div class="dp-cond">${cond}</div>
    <div class="dp-envoy">${b.envoy ? `<b>사신 ${b.envoy.ko}</b> “${b.line}”` : b.line}</div>
    ${warn}
    <div class="dp-btns">
      <button class="dp-btn" data-act="diplo-act" data-fid="${d.id}" data-kind="giftGold" ${chk('giftGold') ? '' : 'disabled'}>증정 금 300<small>우호 +15~25</small></button>
      <button class="dp-btn" data-act="diplo-act" data-fid="${d.id}" data-kind="giftFood" ${chk('giftFood') ? '' : 'disabled'}>증정 식량 1,200<small>우호 +12~22</small></button>
      <button class="dp-btn" data-act="diplo-act" data-fid="${d.id}" data-kind="alliance" ${chk('alliance') ? '' : 'disabled'}>동맹 500<small>성사 ${b.allianceChance}%</small></button>
      <button class="dp-btn" data-act="diplo-act" data-fid="${d.id}" data-kind="truce" ${chk('truce') ? '' : 'disabled'}>정전 400<small>성사 ${b.truceChance}%</small></button>
      <button class="dp-btn joint" data-act="joint-open" data-fid="${d.id}" ${chk('joint') ? '' : 'disabled'}>공동 공격 400<small>${b.jointCount ? `함께 칠 성 ${b.jointCount}곳` : '맞닿은 적 없음'}</small></button>
      <button class="dp-btn coalition" data-act="coalition-open" data-fid="${d.id}" ${b.coalition.ready && chk('coalition') ? '' : 'disabled'}>연합군 600<small>${b.coalition.ready ? `vs ${co.name} ${b.coalition.chance}%` : '공동의 적 없음'}</small></button>
      <button class="dp-btn tribute" data-act="diplo-act" data-fid="${d.id}" data-kind="tribute" ${b.tribute.ready && chk('tribute') ? '' : 'disabled'}>공물 요구<small>${b.tribute.ready ? `${b.tribute.chance}% · 금 ${fmt(offer.gold)}` : '조건 미달'}</small></button>
      <button class="dp-btn advise" data-act="diplo-act" data-fid="${d.id}" data-kind="surrender" ${chk('surrender') && b.surrender.ready ? '' : 'disabled'}>항복 권고<small>${b.surrender.ready ? `${b.surrender.chance}% · 성째 거둔다` : '조건 미달'}</small></button>
      ${d.allied ? `<button class="dp-btn danger ${breaking ? 'on' : ''}" data-act="diplo-act" data-fid="${d.id}" data-kind="break">${breaking ? '파기 확정' : '동맹 파기'}<small>${breaking ? '한 번 더 누르면 파기' : '명성 -15 · 우호 -30'}</small></button>` : ''}
    </div>
    ${notes.length && !breaking ? `<div class="dp-why">${notes.map((n) => `<span>${n}</span>`).join('')}</div>` : ''}`;
}

function renderDiplomacySheet() {
  if (!game) return;
  const list = E.diplomacyView(game);
  const office = E.officeOf(game, game.playerId);
  const nx = E.nextOffice(game, game.playerId);
  const gold = E.factionGold(game, game.playerId);
  const head = `
    <div class="dp-head">
      <div class="dp-cell"><b>${office.ko}</b><span>관직</span></div>
      <div class="dp-cell"><b>${fmt(gold)}</b><span>세력 금</span></div>
      <div class="dp-cell"><b>${game.actionPoints}/${game.maxActionPoints}</b><span>행동력</span></div>
    </div>
    <p class="note">${nx ? `다음 관직 <b style="color:#e0c98a">${nx.ko}</b> — ${nx.needCities ? `성 ${nx.needCities}곳 더` : '성 조건 충족'}${nx.needFame ? ` · 명성 ${nx.needFame} 더` : ''} (행동력 +${nx.ap} · 세금 +${Math.round(nx.tax * 100)}%)` : '이미 황제의 자리에 올랐습니다.'}</p>
    <p class="note">증정 금 300 · 식량 1,200 · 동맹 500 · 정전 400 · 공동 공격 400 · 연합군 600 · 공물·권고는 행동력 1. 동맹·정전·연합 중에는 서로 칠 수 없습니다. 연합은 공동의 적을 칠 때 협공 보정 +8%와 함락 명성 +3을 준다.</p>`;
  if (!list.length) { openSheet('외교', head + '<p class="note">겨룰 세력이 남아 있지 않습니다.</p>'); return; }
  // 세력을 누르면 그 세력의 액션 선반이 열린다 — 40개 버튼을 한꺼번에 늘어놓지 않는다
  const rows = list.map((d) => {
    const tone = d.allied ? 'ally' : d.coalition ? 'coal' : d.truce ? 'truce' : d.rel >= 60 ? 'good' : d.rel < 30 ? 'bad' : 'mid';
    const open = diploTarget === d.id;
    const b = open ? E.diplomacyBrief(game, d.id) : null;
    const promise = E.jointPromiseOf(game, d.id);
    const btns = open ? diploPanelHTML(d, b) : '';
    return `<div class="dp-row ${tone} ${open ? 'open' : ''}">
      <button class="dp-top" data-act="diplo-open" data-fid="${d.id}" aria-expanded="${open}">
        <img src="${portraitURL(d.lordId, gd(d.lordId), 44, d.color)}" alt="${d.lordName}" />
        <div class="dp-main">
          <div class="dp-name">${d.name}군 <small>${d.lordName}</small></div>
          <div class="dp-meta">성 ${d.cities} · 병력 ${fmt(d.troops)} · 명성 ${d.fame}</div>
        </div>
        <div class="dp-rel"><b>${d.label}</b><span>우호 ${d.rel}</span>${d.allied ? `<em>동맹 ${d.allyMonths}개월</em>` : d.coalitionWith ? `<em>연합 ${d.coalitionWith.months}개월 · ${d.coalitionWith.targetName}</em>` : d.truce ? `<em>정전 ${d.truceMonths}개월</em>` : ''}${promise ? `<em>공동 ${promise.ko}</em>` : ''}</div>
        <span class="dp-chev">${open ? '▴' : '▾'}</span>
      </button>
      ${btns}
    </div>`;
  }).join('');
  openSheet('외교', head + `<p class="dp-hint">세력을 눌러 증정·동맹·정전·공동 공격·연합군·공물·항복 권고를 고르세요.</p>` + rows);
}

function doDiplomacy(kind, fid) {
  if (kind === 'break' && diploConfirm !== fid) { diploConfirm = fid; sfx.select(); renderDiplomacySheet(); return; }
  let res;
  if (kind === 'giftGold') res = E.giveGift(game, fid, 'gold');
  else if (kind === 'giftFood') res = E.giveGift(game, fid, 'food');
  else if (kind === 'envoy') res = E.giveGift(game, fid, 'gold');
  else if (kind === 'alliance') res = E.proposeAlliance(game, fid);
  else if (kind === 'truce') res = E.proposeTruce(game, fid);
  else if (kind === 'surrender') res = E.demandSurrender(game, fid);
  else if (kind === 'tribute') res = E.demandTribute(game, fid);
  else res = E.breakAlliance(game, fid);
  diploConfirm = null;
  if (!res.ok || res.accepted === false) { sfx.fail(); toast(res.msg, 2800); }
  else { sfx.ok(); toast(res.msg, 3000); }
  renderGame();
  autoSave();
  if (!$('#sheet').classList.contains('hidden')) renderDiplomacySheet();
}

/* ---------- 공동 공격 요청 ---------- */
let jointFid = null;

function openJointSheet(fid) {
  jointFid = fid;
  renderJointSheet();
}

function renderJointSheet() {
  const fid = jointFid;
  if (!fid) return;
  const d = E.diplomacyView(game).find((x) => x.id === fid);
  if (!d) { closeSheet(); return; }
  const targets = E.jointTargets(game, fid);
  const ap = game.actionPoints;
  const gold = E.factionGold(game, game.playerId);
  const cost = E.DIPLO.joint.gold;
  const warn = ap < 1 ? '<div class="warn-box">행동력이 부족합니다. 다음 달에 다시 청하세요.</div>'
    : gold < cost ? `<div class="warn-box">세력 금이 부족합니다(금 ${fmt(cost)} 필요).</div>` : '';
  const rows = targets.map((t) => {
    const chance = Math.round(E.jointChance(game, fid, t.id) * 100);
    return `<button class="officer-row joint" data-act="joint-do" data-fid="${fid}" data-tcity="${t.id}" ${ap < 1 || gold < cost ? 'disabled' : ''}>
      <div class="or-main">
        <div class="or-name">${t.ko} <span class="or-tag">${t.ownerName}</span></div>
        <div class="or-stats"><span>수비 병력<b>${fmt(t.troops)}</b></span><span>수비 전력<b>${fmt(t.def)}</b></span><span>${t.fromKo}에서</span></div>
        <div class="or-stats"><span>승낙 <b>${chance}%</b></span><span>금 ${fmt(cost)}</span></div>
      </div>
      <div class="or-go">청한다</div></button>`;
  }).join('');
  openSheet(`${d.name}군 — 공동 공격`, `
    ${warn}
    <p class="note">동맹(또는 우호 65 이상) 세력에 함께 칠 성을 청합니다. <b>금 ${fmt(cost)} · 행동력 1</b>, 승낙하면 이번 달 턴이 끝날 때 그 세력이 그 성을 실제로 칩니다. 성을 가져가는 것은 그 세력이지만, 공동의 적을 함께 꺾어 우리 국경이 편해집니다. 거절하면 우호도 -6.</p>
    ${rows || '<p class="note">이 세력과 맞닿은 적 성이 없습니다. 그 세력의 국경을 보세요.</p>'}`);
}

function doJointAttack(fid, cityId) {
  const officer = (() => {
    const own = Object.values(game.cities).filter((c) => c.owner === game.playerId && E.generalsInCity(game, c.id).length);
    let best = null;
    for (const c of own) {
      const o = E.bestOfficer(game, c.id, 'cha');
      if (o && (!best || o.cha > best.cha)) best = o;
    }
    return best ? best.id : null;
  })();
  const res = E.requestJointAttack(game, fid, cityId, officer);
  if (!res.ok) { sfx.fail(); toast(res.msg, 2800); return; }
  if (res.accepted === false) { sfx.fail(); toast(res.msg, 3000); }
  else { sfx.ok(); toast(res.msg, 3200); }
  renderGame();
  autoSave();
  if ($('#sheet').classList.contains('hidden')) return;
  if (jointFid === fid) renderJointSheet();
}

/* ---------- 연합군 결성 ---------- */
let coalitionFid = null;

function openCoalitionSheet(fid) {
  coalitionFid = fid;
  renderCoalitionSheet();
}

function renderCoalitionSheet() {
  const fid = coalitionFid;
  if (!fid) return;
  const d = E.diplomacyView(game).find((x) => x.id === fid);
  if (!d) { closeSheet(); return; }
  const targets = E.coalitionTargets(game, fid);
  const ap = game.actionPoints;
  const gold = E.factionGold(game, game.playerId);
  const cost = E.DIPLO.coalition.gold;
  const warn = ap < 1 ? '<div class="warn-box">행동력이 부족합니다. 다음 달에 다시 청하세요.</div>'
    : gold < cost ? `<div class="warn-box">세력 금이 부족합니다(금 ${fmt(cost)} 필요).</div>` : '';
  const rows = targets.map((t) => {
    const chance = Math.round(E.coalitionChance(game, fid, t.id) * 100);
    return `<button class="officer-row joint" data-act="coalition-do" data-fid="${fid}" data-tcity="${t.id}" ${ap < 1 || gold < cost ? 'disabled' : ''}>
      <div class="or-main">
        <div class="or-name">${t.name} <span class="or-tag">성 ${t.cities}</span></div>
        <div class="or-stats"><span>병력<b>${fmt(t.troops)}</b></span><span>${d.name}군의 <b>${t.myEdge}배</b></span><span>${t.fromKo.join('·')}에서</span></div>
        <div class="or-stats"><span>승낙 <b>${chance}%</b></span><span>금 ${fmt(cost)}</span></div>
      </div>
      <div class="or-go">청한다</div></button>`;
  }).join('');
  openSheet(`${d.name}군 — 연합군 결성`, `
    ${warn}
    <p class="note">한 강대 세력을 공동의 적으로 묶어 <b>12개월 연합</b>을 맺습니다. <b>금 ${fmt(cost)} · 행동력 1</b>. 연합 중에는 서로 치지 않고, 공동의 적을 칠 때 협공 보정 +8%와 함락 명성 +3을 얻습니다. 그 세력의 AI도 공동의 적을 우선 견제합니다. 거절하면 우호도 -6.</p>
    ${rows || '<p class="note">이 세력과 함께 칠 만한 공동의 적이 없습니다. 맞닿은 강대 세력이 있어야 합니다.</p>'}`);
}

function doCoalition(fid, cityId) {
  const res = E.formCoalition(game, fid, cityId);
  if (!res.ok) { sfx.fail(); toast(res.msg, 2800); return; }
  if (res.accepted === false) { sfx.fail(); toast(res.msg, 3000); }
  else { sfx.ok(); toast(res.msg, 3400); }
  renderGame();
  autoSave();
  if ($('#sheet').classList.contains('hidden')) return;
  renderDiplomacySheet();
}

/* ---------- 전략 계략 ---------- */
let plotDraft = null;

function bestIntIn(cityId) {
  const gens = E.generalsInCity(game, cityId).filter((g) => !g.acted);
  gens.sort((a, b) => gd(b.id).int - gd(a.id).int);
  return gens.length ? gens[0].id : null;
}

function openPlotSheet(toCityId = null, fromCityId = null) {
  const me = game.playerId;
  let from = fromCityId;
  let to = toCityId;
  if (!from && to) {
    const srcs = E.adjacentFriends(game, to).filter((id) => E.generalsInCity(game, id).length);
    if (!srcs.length) { toast('인접한 아군 성에 계략을 보낼 장수가 없습니다.'); sfx.fail(); return; }
    from = srcs.find((id) => game.cities[id].gold >= 200) || srcs[0];
  }
  if (!to && from) {
    const foes = E.neighborFoes(game, from).filter((n) => !E.isPacified(game, me, game.cities[n].owner));
    if (!foes.length) { toast('이 성과 인접한 적 성이 없습니다.'); sfx.fail(); return; }
    to = foes[0];
  }
  if (!from || !to) { toast('계략을 쓸 대상이 없습니다.'); sfx.fail(); return; }
  plotDraft = { toCityId: to, fromCityId: from, kind: 'sow', gid: bestIntIn(from) };
  renderPlotSheet();
  sfx.click();
}

function renderPlotSheet() {
  const d = plotDraft;
  if (!d) return;
  const me = game.playerId;
  const to = game.cities[d.toCityId];
  const srcs = E.adjacentFriends(game, d.toCityId).filter((id) => E.generalsInCity(game, id).length);
  const foes = E.neighborFoes(game, d.fromCityId).filter((n) => !E.isPacified(game, me, game.cities[n].owner));
  const si = E.isScouted(game, d.toCityId) ? E.scoutedInfo(game, d.toCityId) : null;
  const kinds = Object.entries(E.PLOTS).map(([k, p]) => `<button class="pick-chip ${d.kind === k ? 'on' : ''}" data-act="plot-kind" data-kind="${k}">${p.ko} <b style="color:#9c9270">${p.gold}</b></button>`).join('');
  const gold = game.cities[d.fromCityId].gold;
  const rows = E.generalsInCity(game, d.fromCityId).map((g) => {
    const t = gd(g.id);
    const on = d.gid === g.id;
    const chance = Math.round(E.plotChance(game, d.fromCityId, d.toCityId, d.kind, g.id) * 100);
    return `<button class="officer-row ${on ? 'picked' : ''} ${g.acted ? 'done' : ''}" data-act="plot-gen" data-officer="${g.id}" ${g.acted ? 'disabled' : ''}>
      <img src="${portraitURL(g.id, t, 40, colorOf(g.faction))}" alt="${t.ko}" />
      <div class="or-main">
        <div class="or-name">${t.ko} ${orTagHTML(t)}</div>
        <div class="or-stats"><span>지 <b>${t.int}</b></span><span>충 <b>${g.loyalty}</b></span><span>성공률 <b>${chance}%</b></span></div>
      </div>
      <div class="or-go">${g.acted ? '완료' : on ? '파견' : '선택'}</div>
    </button>`;
  }).join('');
  const check = d.gid ? E.plotCheck(game, d.fromCityId, d.toCityId, d.kind, d.gid) : { ok: false, why: '파견할 장수를 고르세요.' };
  const chance = d.gid ? Math.round(E.plotChance(game, d.fromCityId, d.toCityId, d.kind, d.gid) * 100) : 0;
  const intel = si
    ? `<div class="sc-box" style="margin:6px 0">
        <div class="sc-head">정탐 정보 <span>${E.scoutTurnsLeft(game, d.toCityId)}턴 남음</span></div>
        <div class="sc-meta">훈련 ${si.train} · 치안 ${si.order} · 방어 ${si.def} · 금 ${fmt(si.gold)} · 량 ${fmt(si.food)}</div>
        <div class="sc-gens">${si.generals.map((g) => `<div class="sc-gen"><b>${g.ko}</b><span>통${g.lead} 무${g.war} 지${g.int} 충${g.loyalty} 친${g.affinity}</span><button class="mini" data-act="befriend" data-gid="${g.gid}" ${E.befriendCheck(game, g.gid).ok ? '' : 'disabled'}>친교</button></div>`).join('') || '<span class="none">주둔 장수 없음</span>'}</div>
      </div>`
    : `<p class="note">적 성 최고 지력 ${E.cityBestInt(game, d.toCityId)} — 정탐을 보내면 속내를 볼 수 있습니다.</p>`;
  openSheet(`${CITY_BY_ID[d.toCityId].ko} 계략`, `
    <p class="note">${fname(to.owner)}군 · 병력 ${fmt(to.troops)} · 방어 ${to.def} · 치안 ${to.order} · 훈련 ${to.train}</p>
    ${foes.length > 1 ? `<div class="chip-row">${foes.map((n) => `<button class="pick-chip ${n === d.toCityId ? 'on' : ''}" data-act="plot-to" data-city="${n}">${CITY_BY_ID[n].ko}</button>`).join('')}</div>` : ''}
    ${intel}
    <div class="chip-row">${kinds}</div>
    <p class="note">${E.PLOTS[d.kind].desc} 이 성의 금 ${fmt(gold)} · 행동력 1을 씁니다.</p>
    ${srcs.length > 1 ? `<div class="chip-row">${srcs.map((s) => `<button class="pick-chip ${s === d.fromCityId ? 'on' : ''}" data-act="plot-from" data-city="${s}">${CITY_BY_ID[s].ko}</button>`).join('')}</div>` : ''}
    <p class="note" style="margin-top:8px">파견 장수 — 지력이 높을수록 성공률이 오릅니다. 예상 성공률 <b>${chance}%</b></p>
    ${rows}
    <div class="sheet-foot">
      ${check.ok ? '' : `<p class="note warn">${check.why}</p>`}
      <button class="btn big" data-act="plot-go" ${check.ok ? '' : 'disabled'}>${E.PLOTS[d.kind].ko} 실행 · 금 ${E.PLOTS[d.kind].gold} (성공률 ${chance}%)</button>
    </div>`);
}

function doPlot() {
  const d = plotDraft;
  if (!d || !d.gid) return;
  const res = E.runPlot(game, d.fromCityId, d.toCityId, d.kind, d.gid);
  closeSheet();
  plotDraft = null;
  if (!res.ok) { sfx.fail(); toast(res.msg); return; }
  if (res.success) sfx.win(); else sfx.fail();
  renderGame();
  autoSave();
  const t = gd(d.gid);
  const fx = res.fx || {};
  playActionFx({
    kind: 'plot', name: fx.name || t.ko, line: fx.line || res.msg, delta: fx.delta || '',
    merit: res.merit || 0, tone: fx.tone, portrait: portraitURL(d.gid, t, 64, colorOf(game.playerId)),
  });
}

/* ---------- 교역 (쌀 시세) ---------- */
/* 성의 금으로 식량을 사거나, 식량을 팔아 금을 얻는다 — 행동력 1 */
function openTradeSheet(cityId) {
  if (!cityId || !game.cities[cityId] || game.cities[cityId].owner !== game.playerId) {
    toast('아군 성을 고르세요.'); sfx.fail(); return;
  }
  sheetCityId = cityId;
  renderTradeSheet();
  sfx.click();
}

function renderTradeSheet() {
  const cityId = sheetCityId;
  const c = game.cities[cityId];
  const price = E.ricePriceOf(game);
  const buys = [300, 600, 1000].map((g) => {
    const q = E.tradeQuote(game, 'buy', g);
    const off = c.gold < q.gold || game.actionPoints < 1;
    return `<button class="tr-chip" data-act="trade" data-kind="buy" data-amount="${g}" ${off ? 'disabled' : ''}>
      <b>금 ${fmt(q.gold)}</b><span>→ 식량 ${fmt(q.food)}</span></button>`;
  }).join('');
  const sells = [500, 1000, 2000].map((f) => {
    const q = E.tradeQuote(game, 'sell', f);
    const off = c.food < q.food || game.actionPoints < 1;
    return `<button class="tr-chip sell" data-act="trade" data-kind="sell" data-amount="${f}" ${off ? 'disabled' : ''}>
      <b>식량 ${fmt(q.food)}</b><span>→ 금 ${fmt(q.gold)}</span></button>`;
  }).join('');
  openSheet(`${CITY_BY_ID[cityId].ko} — 교역`, `
    <div class="tr-price">
      <div class="tr-big">쌀 시세 <b>${price}</b></div>
      <div class="tr-sub">금 100으로 식량 ${price} · ${E.riceLabel(game)}</div>
    </div>
    <p class="note">행동력 1을 써서 이 성의 금과 식량을 맞바꿉니다. 시세는 달마다 흔들리고, 풍작이 들면 쌀이 싸지고 가뭄이 들면 비싸집니다.</p>
    <p class="note">이 성의 금 <b>${fmt(c.gold)}</b> · 식량 <b>${fmt(c.food)}</b> · 행동력 <b>${game.actionPoints}</b></p>
    <p class="note" style="margin-top:10px">사들인다 — 금으로 식량을 산다</p>
    <div class="tr-grid">${buys}</div>
    <p class="note" style="margin-top:10px">판다 — 식량을 팔아 금을 얻는다</p>
    <div class="tr-grid">${sells}</div>`);
}

function doTrade(kind, amount) {
  const res = E.trade(game, sheetCityId, kind, amount);
  if (!res.ok) { sfx.fail(); toast(res.msg, 2400); return; }
  sfx.coin();
  toast(res.msg, 2600);
  renderGame();
  autoSave();
  if (!$('#sheet').classList.contains('hidden') && $('#sheet-title').textContent.includes('교역')) renderTradeSheet();
}

/* ---------- 특수 (순찰 · 연회 · 징세 · 구휼 · 보물) ---------- */
let specialCity = null;

function openSpecialSheet(cityId = null) {
  const mine = E.factionCities(game, game.playerId);
  if (!mine.length) { toast('성이 없습니다.'); sfx.fail(); return; }
  const pick = cityId || (selectedCity && game.cities[selectedCity] && game.cities[selectedCity].owner === game.playerId ? selectedCity : mine[0].id);
  specialCity = pick;
  renderSpecialSheet();
  sfx.click();
}

function renderSpecialSheet() {
  const mine = E.factionCities(game, game.playerId);
  if (!specialCity || !game.cities[specialCity] || game.cities[specialCity].owner !== game.playerId) specialCity = mine[0].id;
  const c = game.cities[specialCity];
  const price = E.ricePriceOf(game);
  const adv = E.advisorOf(game);
  const owned = E.infoTreasures(game).filter((t) => t.owned);
  const equipped = owned.filter((t) => t.holder && t.holderMine).length;
  const rows = Object.entries(E.SPECIALS).map(([k, sp]) => {
    const chk = E.specialCheck(game, k, specialCity);
    const cost = [sp.gold ? `금 ${fmt(sp.gold)}` : '', sp.food ? `식량 ${fmt(sp.food)}` : ''].filter(Boolean).join(' · ') || '값 들지 않음';
    const effect = k === 'patrol' ? `치안 +4~7 · 명성 +2 · 가끔 보물/소문`
      : k === 'banquet' ? `이 성 장수 전원 충성 +4~7 · 친밀 +4~7`
      : k === 'levy' ? `금 +600~1,000 · 치안 -10~15 · 명성 -3`
      : `치안 +8~14 · 명성 +4`;
    return `<button class="sp-row" data-act="special" data-kind="${k}" ${chk.ok ? '' : 'disabled'}>
      <span class="sp-name">${sp.ko}<em>${cost} · 행동력 ${sp.ap}</em></span>
      <span class="sp-eff">${effect}</span>
      <span class="sp-go">${chk.ok ? '실행' : (chk.why || '불가')}</span>
    </button>`;
  }).join('');
  openSheet('특수', `
    <div class="chip-row">${mine.map((x) => `<button class="pick-chip ${x.id === specialCity ? 'on' : ''}" data-act="special-city" data-city="${x.id}">${CITY_BY_ID[x.id].ko}</button>`).join('')}</div>
    <div class="sp-head">
      <div><b>${CITY_BY_ID[specialCity].ko}</b> 치안 <b>${c.order}</b> · 명성 <b>${Math.round(game.factions[game.playerId].fame)}</b> · 행동력 <b>${game.actionPoints}</b></div>
      <div class="sp-price" data-act="trade-open" role="button">쌀 시세 <b>${price}</b> · 교역 ▶</div>
    </div>
    ${rows}
    <div class="sp-block">
      <div class="sp-block-head">보물 <span>${owned.length}/${E.TREASURES.length}종 · 장착 ${equipped}</span></div>
      <p class="note">탐색·순찰·포로 처분·세력 멸망으로 얻습니다. 장수는 종류별로 1개씩, 최대 5개까지 함께 지닐 수 있습니다.</p>
      <button class="btn big" data-act="treasures">보물 관리 ▶</button>
    </div>
    <div class="sp-block">
      <div class="sp-block-head">참모 ${adv ? `<span>${adv.ko} · 지력 ${adv.int} · 계략·등용·외교 +${Math.round(E.advisorBonus(game) * 100)}%</span>` : '<span>아직 없습니다</span>'}</div>
      <p class="note adv-line">${esc(E.advisorAdvice(game))}</p>
      <button class="btn big ghost" data-act="advisor">참모 임명·변경 ▶</button>
    </div>`);
}

function doSpecial(kind) {
  const res = E.runSpecial(game, kind, specialCity);
  if (!res.ok) { sfx.fail(); toast(res.msg, 2400); return; }
  sfx.ok();
  toast(res.msg, 3200);
  renderGame();
  autoSave();
  if (!$('#sheet').classList.contains('hidden') && $('#sheet-title').textContent === '특수') renderSpecialSheet();
}

/* ---------- 보물 ---------- */
function openTreasureSheet() {
  const list = E.infoTreasures(game);
  const rows = list.map((t) => {
    const status = t.holder
      ? (t.holderMine ? `<span class="ts-holder mine">${t.holderName}</span>` : `<span class="ts-holder">${t.holderFaction && t.holderFaction !== t.holderName ? t.holderFaction + ' ' : ''}${t.holderName}</span>`)
      : '<span class="ts-holder lost">행방 모름</span>';
    const btns = t.owned
      ? (t.holderMine
        ? `<button class="mini" data-act="treasure-revoke" data-tid="${t.id}">회수</button>`
        : `<button class="mini" data-act="treasure-pick" data-tid="${t.id}">수여</button>`)
      : '';
    return `<div class="ts-row ${t.owned ? 'own' : ''}">
      <div class="ts-main">
        <div class="ts-name">${t.ko} <em>${t.kind}</em></div>
        <div class="ts-bonus">${t.bonusText}</div>
      </div>
      <div class="ts-side">${status}${btns}</div>
    </div>`;
  }).join('');
  openSheet('보물', `<p class="note">보물은 지닌 장수의 능력치를 올립니다. 종류(말·무기·갑옷·서적·보물)별로 장수 1명에게 1개씩, 최대 5개까지 함께 지닐 수 있습니다. 우리가 손에 넣은 보물은 장수에게 수여하거나 창고로 회수할 수 있습니다.</p>${rows}`);
}

function openTreasurePick(tid) {
  const tr = (E.TREASURES || []).find((x) => x.id === tid);
  const gens = E.factionGenerals(game, game.playerId).map((g) => ({ g, t: gd(g.id) }));
  gens.sort((a, b) => (b.t.war + b.t.lead) - (a.t.war + a.t.lead));
  const rows = gens.map(({ g, t }) => {
    const held = E.treasuresOf(game, g.id);
    const same = tr ? held.find((x) => x.kind === tr.kind) : null;
    const tag = !held.length
      ? '빈손'
      : same
        ? `${same.kind} ${same.ko} → 교체`
        : `지닌 보물 ${held.map((x) => x.ko).join('·')}`;
    return `<button class="officer-row" data-act="treasure-award" data-tid="${tid}" data-gid="${g.id}">
      <img src="${portraitURL(g.id, t, 40, colorOf(g.faction))}" alt="${t.ko}" />
      <div class="or-main">
        <div class="or-name">${t.ko} <span class="or-tag">${tag}</span></div>
        <div class="or-stats"><span>통<b>${t.lead}</b></span><span>무<b>${t.war}</b></span><span>지<b>${t.int}</b></span><span>정<b>${t.pol}</b></span><span>매<b>${t.cha}</b></span></div>
      </div>
      <div class="or-go">수여</div>
    </button>`;
  }).join('');
  openSheet(`${tr ? tr.ko : '보물'} 수여`, `<p class="note">${tr ? tr.desc + ' (' + E.treasureBonusText(tr) + ')' : ''} 같은 종류(${tr ? tr.kind : '말·무기·갑옷·서적·보물'})의 보물을 지닌 장수에게 주면 그 보물만 창고로 돌아가고, 다른 종류의 보물은 그대로 남습니다.</p>${rows || '<p class="note">수여할 장수가 없습니다.</p>'}`);
}

function doTreasureAward(tid, gid) {
  const res = E.awardTreasure(game, tid, gid);
  if (!res.ok) { sfx.fail(); toast(res.msg, 2400); return; }
  sfx.ok(); toast(res.msg, 2800);
  renderGame(); autoSave();
  openTreasureSheet();
}

function doTreasureRevoke(tid) {
  const res = E.revokeTreasure(game, tid);
  if (!res.ok) { sfx.fail(); toast(res.msg); return; }
  sfx.select(); toast(res.msg);
  renderGame(); autoSave();
  openTreasureSheet();
}

/* ---------- 참모 ---------- */
function openAdvisorSheet() {
  const gens = E.advisorCandidates(game).map((g) => ({ g, t: gd(g.id) }));
  gens.sort((a, b) => b.t.int - a.t.int);
  const cur = game.advisorId;
  if (!gens.length) {
    openSheet('참모 임명', `<p class="note">참모의 지력에 따라 계략·등용·외교 성공률이 <b>2~8%</b> 오릅니다. 군주는 참모를 겸할 수 없습니다.</p>
      <p class="note adv-line">참모로 임명할 부하 장수가 없습니다.</p>
      <p class="note">등용으로 부하 장수를 먼저 들이면 그중 지력이 가장 높은 장수가 참모로 앉습니다.</p>`);
    return;
  }
  const rows = gens.map(({ g, t }) => `
    <button class="officer-row ${g.id === cur ? 'picked' : ''}" data-act="advisor-pick" data-gid="${g.id}">
      <img src="${portraitURL(g.id, t, 40, colorOf(g.faction))}" alt="${t.ko}" />
      <div class="or-main">
        <div class="or-name">${t.ko} ${g.id === cur ? '<i class="mv-lord">참모</i>' : ''} ${orTagHTML(t)}</div>
        <div class="or-stats"><span>지력 <b>${t.int}</b></span><span>정치 <b>${t.pol}</b></span><span>충성 <b>${g.loyalty}</b></span></div>
      </div>
      <div class="or-go">${g.id === cur ? '재임 중' : `+${Math.max(2, Math.min(8, Math.round((t.int - 55) / 6)))}%`}</div>
    </button>`).join('');
  openSheet('참모 임명', `<p class="note">참모의 지력에 따라 계략·등용·외교 성공률이 <b>2~8%</b> 오릅니다. 군주는 참모를 겸할 수 없고, 기본은 지력이 가장 높은 부하 장수가 앉습니다.</p>
    <p class="note adv-line">${esc(E.advisorAdvice(game))}</p>${rows}`);
}

function doAdvisorPick(gid) {
  const res = E.appointAdvisor(game, gid);
  if (!res.ok) { sfx.fail(); toast(res.msg); return; }
  sfx.ok(); toast(res.msg, 2800);
  renderGame(); autoSave();
  openAdvisorSheet();
}

/* ---------- 군사 브리핑 (참모의 한 달 보고) ----------
   참모가 위험과 기회를 2~3줄로 짚고, 그 줄에서 바로 명령을 내릴 수 있게 잇는다. */
function briefVerb(it) {
  if (!it) return '실행';
  if (it.kind === 'trade') return '교역';
  if (it.kind === 'march') return '출진';
  if (it.kind === 'special') return E.SPECIALS[it.action.special] ? E.SPECIALS[it.action.special].ko : '실행';
  return E.COMMANDS[it.action.cmd] ? E.COMMANDS[it.action.cmd].ko : '실행';
}

function briefRowHTML(it) {
  const lead = it.officerKo ? `${it.officerKo}에게 맡깁니다` : (it.lead || '');
  return `<div class="bfr-row ${it.tone}">
    <span class="bfr-ico" aria-hidden="true">${it.icon}</span>
    <div class="bfr-main">
      <p class="bfr-text">${esc(it.text)}</p>
      <div class="bfr-meta">${lead ? `<span>${esc(lead)}</span>` : ''}${it.ready ? `<em>${esc(it.cost)}</em>` : `<em class="why">${esc(it.why)}</em>`}</div>
    </div>
    <button class="bfr-go" data-act="brief-go" data-id="${it.id}" ${it.ready ? '' : 'disabled'}>${briefVerb(it)}</button>
  </div>`;
}

function openBriefingSheet() {
  if (!game) return;
  game.briefingTurn = game.turn;   // 이번 달 보고는 한 번만
  renderBriefingSheet();
  sfx.click();
}

function renderBriefingSheet() {
  const b = Brief.militaryBriefing(game);
  const sp = b.speaker;
  const face = sp ? `<img src="${portraitURL(sp.id, gd(sp.id), 44, colorOf(game.playerId))}" alt="${esc(sp.ko)}" />` : '';
  const role = sp ? (sp.isAdvisor ? `참모 · 지력 ${sp.int}` : '군주 · 참모 없음') : '참모 없음';
  const ad = b.autoDev;
  const autoBlock = `<div class="sp-block">
      <div class="sp-block-head">자동 내정 <span>${E.autoDevCities(game).length}성 위임 중</span></div>
      ${ad && ad.items.length ? `<div class="ad-mini">${ad.items.map((x) => `<span>${esc(x.ko)} <b>${esc(x.cmdKo)} +${fmt(x.gain)}</b></span>`).join('')}<em>${ad.turn === game.turn ? '이번 달' : `${ad.month}월`} · 행동력 ${ad.ap}</em></div>`
      : `<p class="note">이번 달에는 자동 내정이 돌지 않았습니다.${E.autoDevCities(game).length ? '' : ' 방침을 정해 두면 턴이 바뀔 때 알아서 개발합니다.'}</p>`}
      <button class="btn big ghost" data-act="autodev">자동 내정 설정·실행 ▶</button>
    </div>`;
  const rows = b.items.length
    ? b.items.map(briefRowHTML).join('')
    : '<p class="note">급한 곳도, 눈에 띄는 기회도 없습니다. 지금은 내정을 닦아 둘 때입니다.</p>';
  openSheet('군사 브리핑', `
    <div class="bfr-head">
      ${face}
      <div class="bfr-who"><b>${sp ? esc(sp.ko) : '군사'}</b><span>${role}</span></div>
      <em class="bfr-date">${b.year}년 ${b.month}월</em>
    </div>
    <p class="bfr-line">${esc(b.line)}</p>
    <div class="bfr-list">${rows}</div>
    ${autoBlock}
    <button class="btn big ghost" data-act="advisor" style="margin-top:8px">참모 임명·변경 ▶</button>`);
}

function doBriefAction(id) {
  const it = Brief.briefingItemById(game, id);
  if (!it) { sfx.fail(); toast('이미 해결되었거나 지금은 할 수 없는 일입니다.', 2400); return; }
  if (it.kind === 'march') { closeSheet(); openMarchSheet(it.action.city, it.action.target); return; }
  const res = Brief.runBriefingAction(game, it);
  if (!res.ok) { sfx.fail(); toast(res.msg, 2800); return; }
  sfx.ok();
  toast(res.msg, 3200);
  renderGame();
  autoSave();
  renderBriefingSheet();
}

/* ---------- 자동 내정 (방침 설정 · 실행) ---------- */
function autoChipHTML(policy, act, cityId, current) {
  const ko = policy === 'off' ? '끔' : E.autoDevPolicyShort(policy);
  const full = policy === 'off' ? '자동 내정을 이 성에서 끕니다' : E.AUTO_DEV_POLICIES[policy].desc;
  return `<button class="pick-chip ${current === policy ? 'on' : ''}" data-act="${act}" data-policy="${policy}"${cityId ? ` data-city="${cityId}"` : ''} title="${esc(full)}">${ko}</button>`;
}

let autoDevCity = null;   // 자동 내정 시트를 성에서 열었을 때 그 성

function openAutoDevSheet(cityId = null) {
  autoDevCity = cityId;
  renderAutoDevSheet();
  sfx.click();
}

function renderAutoDevSheet() {
  E.ensureAutoDev(game);
  const ad = game.autoDev;
  const cities = E.factionCities(game, game.playerId);
  const active = cities.filter((c) => E.autoDevPolicyOf(game, c.id) !== 'off').length;
  const allChips = ['off', ...Object.keys(E.AUTO_DEV_POLICIES)].map((p) => autoChipHTML(p, 'autodev-all', null, ad.all)).join('');
  const rows = cities.map((c) => {
    const p = E.autoDevPolicyOf(game, c.id);
    const own = Object.prototype.hasOwnProperty.call(ad.cities, c.id);
    const choice = E.autoDevChoice(game, c.id);
    return `<div class="ad-city ${p === 'off' ? 'off' : ''}">
      <div class="ad-city-head"><b>${CITY_BY_ID[c.id].ko}</b><span>${p === 'off' ? '자동 내정 끔' : `${E.autoDevPolicyKo(p)}${own ? ' · 이 성만' : ''}`}${choice ? ` · 다음 ${choice.ko}` : ''}</span></div>
      <div class="ad-chips">${['off', ...Object.keys(E.AUTO_DEV_POLICIES)].map((x) => autoChipHTML(x, 'autodev-city', c.id, p)).join('')}</div>
    </div>`;
  }).join('');
  const last = ad.last;
  const resultHTML = last && last.items.length
    ? `<div class="ad-result">
        <div class="ad-result-head">${last.year}년 ${last.month}월 결과 <span>행동력 ${last.ap}</span></div>
        ${last.items.map((x) => `<div class="ad-item"><b>${esc(x.ko)}</b><span>${esc(x.cmdKo)} +${fmt(x.gain)}</span><em>${esc(x.who)}</em></div>`).join('')}
        ${(last.blocked || []).length ? `<p class="note warn">${last.blocked.slice(0, 3).map((x) => esc(`${x.ko} — ${x.why}`)).join('<br>')}</p>` : ''}
      </div>`
    : '';
  const recent = (ad.log || []).slice(0, 3).map((l) => `<div class="ad-log">${esc(l)}</div>`).join('');
  openSheet('자동 내정', `
    <p class="note">방침을 정해 두면 <b>턴이 바뀔 때 남은 행동력 안에서</b> 성마다 한 가지씩 알아서 개발합니다. 성의 금·식량은 비상금(금 ${fmt(E.AUTO_DEV.reserveGold)} · 식량 ${fmt(E.AUTO_DEV.reserveFood)}) 밑으로 쓰지 않고, 성마다 방침을 따로 정할 수도 있습니다.</p>
    <div class="ad-all">
      <div class="sp-block-head">세력 전체 방침 <span>${active}성 위임 중</span></div>
      <div class="ad-chips">${allChips}</div>
    </div>
    <button class="btn big ${ad.turnEnd ? 'on' : 'ghost'}" data-act="autodev-turnend" style="margin-bottom:8px">${ad.turnEnd ? '턴 종료에 자동 실행 — 켜짐' : '턴 종료에 자동 실행 — 꺼짐'}</button>
    <button class="btn big" data-act="autodev-run" style="margin-bottom:10px" ${active && game.actionPoints > 0 ? '' : 'disabled'}>지금 자동 내정 실행 · 행동력 ${game.actionPoints} · ${active}성</button>
    ${resultHTML}
    <div class="ad-cities">${rows || '<p class="note">성이 없습니다.</p>'}</div>
    ${recent && !resultHTML ? `<div class="ad-recent"><div class="sp-block-head">최근 기록</div>${recent}</div>` : ''}
    <p class="note">담당(내정 위임)은 행동력 없이 조금씩 올리고, 자동 내정은 행동력을 써서 장수를 붙여 올립니다. 둘을 함께 켜 두어도 됩니다.</p>`);
}

function doAutoDevRun() {
  const res = E.runAutoDev(game, { manual: true });
  renderGame();
  autoSave();
  if (!res.items.length) {
    sfx.fail();
    const why = (res.blocked || [])[0];
    toast(why ? `${why.ko} — ${why.why}` : '지금은 자동으로 할 내정이 남아 있지 않습니다.', 2800);
  } else {
    sfx.ok();
    toast(res.text, 3200);
  }
  renderAutoDevSheet();
}

function doAutoDevAll(policy) {
  const res = E.setAutoDevAll(game, policy);
  if (!res.ok) { sfx.fail(); toast(res.msg); return; }
  sfx.ok(); toast(res.msg, 2200);
  renderGame(); autoSave();
  renderAutoDevSheet();
}

function doAutoDevCity(cityId, policy) {
  const res = E.setAutoDevCity(game, cityId, policy);
  if (!res.ok) { sfx.fail(); toast(res.msg); return; }
  sfx.ok(); toast(res.msg, 2200);
  renderGame(); autoSave();
  renderAutoDevSheet();
}

function doAutoDevTurnEnd() {
  const on = !game.autoDev.turnEnd;
  const res = E.setAutoDevTurnEnd(game, on);
  sfx.click(); toast(res.msg, 2200);
  autoSave();
  renderAutoDevSheet();
}

/* ---------- 정보 일람 ---------- */
let infoTab = 'rank';
let infoScope = 'mine';

function openInfoSheet(tab = null) {
  if (tab) infoTab = tab;
  renderInfoSheet();
  sfx.click();
}

function renderInfoSheet() {
  const tabs = [['rank', '세력 순위'], ['cities', '아군 도시'], ['generals', '무장 일람'], ['treasures', '보물 도감'], ['history', '연의 기록']];
  const adv = E.advisorOf(game);
  const head = `<div class="adv-box">
      <div class="adv-head">참모 ${adv ? `<b>${adv.ko}</b> <span>지력 ${adv.int} · 계략·등용·외교 +${Math.round(E.advisorBonus(game) * 100)}%</span>` : '<span>아직 없습니다</span>'}</div>
      <p class="adv-line">${esc(E.advisorAdvice(game))}</p>
    </div>`;
  const tabHTML = `<div class="info-tabs ${tabs.length > 4 ? 't5' : ''}">${tabs.map(([k, ko]) => `<button class="pick-chip ${infoTab === k ? 'on' : ''}" data-act="info-tab" data-tab="${k}">${ko}</button>`).join('')}</div>`;
  const L = E.ensureLegion(game);
  const legionBox = `<button class="lg-entry" data-act="legion">
      <b>⚔ 영웅전</b>
      <span>${L.registered ? `${esc(L.registered.nickname)} · 전적 ${LGC.recordLabel(L.records.wins, L.records.losses)} · 원정 도전장` : '내 군단을 등록하고 다른 군주와 겨룬다'}</span>
      ${L.pendingInvasion ? '<i class="lg-entry-alert">국경에 적이 있습니다</i>' : ''}
    </button>`;
  const cx = Codex.stats();
  const codexBox = `<button class="lg-entry cx-entry" data-act="codex">
      <b>📖 열전 도감</b>
      <span>장수 ${cx.generals.got}/${cx.generals.total} (${cx.generals.pct}%) · 보물 ${cx.treasures.got}/${cx.treasures.total} (${cx.treasures.pct}%)</span>
    </button>`;
  openSheet('정보', legionBox + codexBox + head + tabHTML + infoTabHTML());
}

/* 📊 어드민 링크 — 관리자 계정으로 로그인했을 때만 ☰ 군의 메뉴 맨 아래에 작게 보인다.
   실제 통계는 /admin.html 이 서버(DB 함수)에서 다시 확인하므로, 여기서는 보여 줄지만 정한다.
   로그인하지 않았거나 일반 계정이면 빈 문자열이라 지금까지 화면과 같다. */
function adminLinkHTML() {
  let email = '';
  try {
    const u = Cloud.currentUser && Cloud.currentUser();
    email = String((u && u.email) || '');
  } catch (e) { email = ''; }
  let ok = false;
  if (email) {
    const V = (typeof window !== 'undefined') ? window.SamgukVisits : null;
    if (V && typeof V.isAdmin === 'function') ok = V.isAdmin(email);
    else ok = ['andy.leesh33@gmail.com', 'shhy@kakao.com'].indexOf(email.trim().toLowerCase()) >= 0;
  }
  if (!ok) return '';
  return `<a class="admin-link" href="admin.html" title="접속자 통계">📊 어드민</a>`;
}

function infoTabHTML() {
  if (infoTab === 'cities') {
    const rows = E.infoCities(game).map((c) => `
      <button class="info-row city" data-act="info-city" data-city="${c.cityId}">
        <span class="ir-name">${c.ko}<em>${c.region}</em><i class="ir-size s${c.size}">${c.sizeKo}</i>${c.capital ? '<i class="cs-cap-badge">수도</i>' : ''}</span>
        <span class="ir-deleg ${c.delegation !== 'none' ? 'on' : ''}">${c.delegationKo}</span>
        <span class="ir-na">농업 ${c.agri}/${c.cap} · 상업 ${c.comm}/${c.cap} · 치안 ${c.order}/${c.orderCap ?? 100} · 수리 ${c.water}/${c.cap}</span>
        <span class="ir-nb">병 ${fmt(c.troops)} · 장수 ${c.generals}명 · 금 ${fmt(c.gold)} · 량 ${fmt(c.food)}</span>
      </button>`).join('');
    return `<p class="note">성 이름을 누르면 지도에서 그 성을 고릅니다. 위임한 성은 턴이 바뀔 때 스스로 내정·군사를 돌봅니다.<br>성 규모는 소형 → 중형 → 대형 → 특대형 — 농업·상업·수리를 그 규모의 상한(100→130→160→200)까지, 치안을 100까지 채우면 저절로 한 단계 오릅니다(징병도 늘어납니다).</p>${rows}`;
  }
  if (infoTab === 'generals') {
    const scope = `<div class="chip-row" style="margin:6px 0"><button class="pick-chip ${infoScope === 'mine' ? 'on' : ''}" data-act="info-scope" data-scope="mine">아군</button><button class="pick-chip ${infoScope === 'all' ? 'on' : ''}" data-act="info-scope" data-scope="all">전체</button></div>`;
    const all = E.infoGenerals(game, infoScope);
    const pool = infoScope === 'all' ? all : E.infoGenerals(game, 'all');
    const mine = pool.filter((g) => g.faction === game.playerId).length;
    const freeN = pool.filter((g) => !g.faction).length;
    const count = `<p class="note ig-count">전체 장수 <b>${pool.length}</b>명 — 아군 ${mine} · 재야 ${freeN} · 그 외 ${pool.length - mine - freeN}</p>`;
    const list = all.slice(0, 60);
    const rows = list.map((g) => {
      const trNames = g.treasure ? g.treasure.split('·') : [];
      const trTag = trNames.length > 1 ? `${trNames[0]} +${trNames.length - 1}` : trNames[0];
      return `
      <button class="info-gen" data-act="gen-detail" data-gid="${g.gid}">
        <img src="${portraitURL(g.gid, gd(g.gid), 34, g.faction ? colorOf(g.faction) : '#6b6b6b')}" alt="${g.ko}" />
        <div class="ig-main">
          <div class="ig-name">${g.ko}${g.isAdvisor ? ' <i class="mv-lord">참모</i>' : ''}${trTag ? ` <i class="ig-tr">${trTag}</i>` : ''}<em>${infoScope === 'all' ? g.factionName + ' · ' + g.city : g.city}</em></div>
          <div class="ig-stats"><span>통 ${g.lead}</span><span>무 ${g.war}</span><span>지 ${g.int}</span><span>정 ${g.pol}</span><span>매 ${g.cha}</span>${infoScope === 'mine' ? `<span>충 ${g.loyalty}</span><span>친 ${g.affinity}</span>` : ''}</div>
        </div>
      </button>`;
    }).join('');
    return `${scope}${count}${rows || '<p class="note">장수가 없습니다.</p>'}<button class="pick-chip cx-link" data-act="codex" data-tab="generals">📖 열전 도감 — 만난 장수 모아 보기</button><p class="note">장수를 누르면 상세(능력치·보유 보물 전부)를 봅니다. 보물을 지닌 장수는 능력치가 보정된 값으로 보입니다. 여러 개를 지녔으면 첫 보물 이름 뒤에 +n으로 표시합니다.${all.length > 60 ? ' (상위 60명만)' : ''}</p>`;
  }
  if (infoTab === 'history') {
    const rowsAll = E.historyRecords(game);
    const done = rowsAll.filter((h) => h.fired).length;
    const rows = rowsAll.map((h) => {
      const when = h.fired
        ? `${h.year}년 ${h.month}월 · ${h.choiceKo || '선택'}${h.choice ? '' : ' (지나침)'}`
        : (h.available ? '지금 겪을 수 있습니다 — 새 달에 찾아옵니다'
          : (h.years && game.year < h.years[0] ? '아직 오지 않은 이야기' : '이번 회차에서는 지나갔습니다'));
      const locked = !h.fired && h.years && game.year < h.years[0];
      return `<div class="hi-row ${h.fired ? 'done' : ''} ${locked ? 'locked' : ''}">
        <div class="hi-head"><b>${h.title}</b><em>${h.era || ''}</em>${h.fired ? '<i class="hi-mark">겪음</i>' : ''}</div>
        <p class="hi-text">${h.text}</p>
        <div class="hi-when">${when}</div>
        <div class="hi-opts">${h.optionKos.map((k) => `<span>${k}</span>`).join('')}</div>
      </div>`;
    }).join('');
    return `<p class="note">큰 줄기의 역사가 연도와 세력에 맞춰 새 달에 찾아옵니다. 연의 ${done} / ${rowsAll.length}를 겪었습니다. 선택에 따라 장수가 합류하고 자원·명성·외교가 달라지며, 한 회차에 한 번뿐입니다.</p>${rows}`;
  }
  if (infoTab === 'treasures') {
    const rows = E.infoTreasures(game).map((t) => `
      <div class="ts-row ${t.owned ? 'own' : ''}">
        <div class="ts-main"><div class="ts-name">${t.ko} <em>${t.kind}</em></div><div class="ts-bonus">${t.bonusText}</div></div>
        <div class="ts-side">${t.holder ? (t.holderMine ? `<span class="ts-holder mine">${t.holderName}</span>` : `<span class="ts-holder">${t.holderFaction && t.holderFaction !== t.holderName ? t.holderFaction + ' ' : ''}${t.holderName}</span>`) : '<span class="ts-holder lost">행방 모름</span>'}</div>
      </div>`).join('');
    return `<p class="note">보물 ${E.infoTreasures(game).filter((t) => t.owned).length}종을 손에 넣었습니다. 수여와 회수는 <b>특수 › 보물</b>에서 합니다.</p>${rows}<button class="pick-chip cx-link" data-act="codex" data-tab="treasures">📖 열전 도감 — 손에 넣은 보물 모아 보기</button>`;
  }
  const rows = E.infoFactions(game).map((f, i) => `
    <div class="info-row fac ${f.mine ? 'mine' : ''}">
      <span class="ir-name" style="color:${f.color}">${i + 1}. ${f.name}${f.lordName && f.lordName !== f.name ? `<em>${f.lordName}</em>` : ''}</span>
      <span class="ir-rel ${f.relation === '동맹' ? 'ally' : f.relation === '정전' ? 'truce' : f.relation === '적대' ? 'bad' : ''}">${f.relation}${f.allyMonths ? ` ${f.allyMonths}개월` : f.truceMonths ? ` ${f.truceMonths}개월` : ''}</span>
      <span class="ir-nums">성 <b>${f.cities}</b> · 병 ${fmt(f.troops)} · 금 ${fmt(f.gold)} · 량 ${fmt(f.food)} · 명성 ${f.fame}</span>
    </div>`).join('');
  return `<p class="note">전력(성·병력) 순입니다. 우리와의 관계는 동맹 · 정전 · 우호 · 중립 · 적대입니다.</p>${rows}`;
}

/* ---------- 열전 도감 (회차를 넘어 남는 수집 기록) ----------
 * 세이브와 별개인 메타 도감(js/codex.js · localStorage samguk5.codex).
 * 장수는 아군으로 등용·전투 조우·일기토·포로로, 보물은 한 번이라도 손에 넣으면 해금된다.
 * 390px 폭에서 한 줄에 세 장 — 미수집은 흐린 실루엣과 '???' 로 이름을 가린다. */
const CODEX_PAGE = 48;
let codexTab = 'generals';
const codexFilter = { fac: 'all', arms: 'all', got: 'all', tgot: 'all', q: '', limit: CODEX_PAGE };

function codexStamp() { return { year: game ? game.year : 0, month: game ? game.month : 0 }; }

function openCodexSheet(tab = null) {
  if (tab === 'generals' || tab === 'treasures') codexTab = tab;
  codexFilter.limit = CODEX_PAGE;
  if (game) Codex.harvest(game, codexStamp());
  renderCodexSheet();
  sfx.click();
}

function renderCodexSheet(keepScroll = false) {
  const body = $('#sheet-body');
  const top = keepScroll && body ? body.scrollTop : 0;
  openSheet('열전 도감', codexBodyHTML());
  const b = $('#sheet-body');
  if (b) b.scrollTop = top;
}

function codexBodyHTML() {
  const st = Codex.stats();
  const chip = (act, key, val, ko, on, n) => `<button class="pick-chip ${on ? 'on' : ''}" data-act="${act}" data-${key}="${val}">${ko}${n != null ? ` <b>${n}</b>` : ''}</button>`;
  const head = `<div class="cx-sum">
      <div class="cx-sum-cell"><span>장수</span><b>${st.generals.got}</b><span>/ ${st.generals.total} · ${st.generals.pct}%</span></div>
      <div class="cx-sum-cell"><span>보물</span><b>${st.treasures.got}</b><span>/ ${st.treasures.total} · ${st.treasures.pct}%</span></div>
    </div>
    <div class="cx-bar" role="img" aria-label="장수 수집률 ${st.generals.pct}%"><i style="width:${Math.max(2, st.generals.pct)}%"></i></div>
    <div class="cx-tabs">
      <button class="pick-chip ${codexTab === 'generals' ? 'on' : ''}" data-act="codex-tab" data-tab="generals">장수 열전</button>
      <button class="pick-chip ${codexTab === 'treasures' ? 'on' : ''}" data-act="codex-tab" data-tab="treasures">보물 도감</button>
    </div>`;
  return head + (codexTab === 'treasures' ? codexTreasureHTML() : codexGeneralHTML(chip));
}

function codexGeneralHTML(chip) {
  const counts = Codex.standingCounts(game);
  const arms = Codex.armsCounts(game, { fac: codexFilter.fac, got: codexFilter.got, q: codexFilter.q });
  const facRow = [['all', '전체'], ['mine', '아군'], ['enemy', '적군'], ['free', '재야'], ['unseen', '미등장']]
    .map(([v, ko]) => chip('codex-fac', 'fac', v, ko, codexFilter.fac === v, counts[v] != null ? counts[v] : 0)).join('');
  const armsRow = [['all', '전체'], ['보병', '보병'], ['기병', '기병'], ['궁병', '궁병'], ['수군', '수군']]
    .map(([v, ko]) => chip('codex-arms', 'arms', v, ko, codexFilter.arms === v, arms[v] != null ? arms[v] : 0)).join('');
  const gotRow = [['all', '전체'], ['yes', '수집'], ['no', '미수집']]
    .map(([v, ko]) => chip('codex-got', 'got', v, ko, codexFilter.got === v)).join('');
  const filters = `<div class="cx-filters">
      <div class="cx-frow"><span>세력</span>${facRow}</div>
      <div class="cx-frow"><span>병과</span>${armsRow}</div>
      <div class="cx-frow"><span>수집</span>${gotRow}</div>
      <input class="cx-search" id="cx-search" data-act="cx-search" type="search" value="${esc(codexFilter.q)}" placeholder="장수 이름 검색" aria-label="장수 이름 검색" autocomplete="off" />
    </div>`;
  return filters + `<div id="cx-list">${codexListHTML()}</div>`;
}

function codexListHTML() {
  const rows = Codex.generalRows(game, codexFilter);
  const shown = rows.slice(0, codexFilter.limit);
  const count = `<p class="note cx-count" id="cx-count">${rows.length}명 중 ${shown.length}명 표시 — 수집 ${rows.filter((r) => r.got).length}명</p>`;
  const cards = shown.map((r) => {
    const fac = Codex.historyFactionOf(r.gid);
    const color = r.got ? ((fac && fac.color) || '#8a7a5a') : '#3a3428';
    return `<button class="cx-card ${r.got ? 'got' : 'locked'}" data-act="codex-gen" data-gid="${r.gid}" aria-label="${r.got ? r.ko : '미수집 장수'}">
      <img src="${portraitURL(r.gid, gd(r.gid), 52, color)}" alt="" />
      <b>${r.got ? r.ko : '???'}</b>
      <span>${r.got ? `${r.arms} · ${r.mark}` : '아직 만나지 못함'}</span>
    </button>`;
  }).join('');
  const more = rows.length > shown.length
    ? `<button class="btn big ghost cx-more" data-act="codex-more">더 보기 · ${rows.length - shown.length}명 남음</button>` : '';
  return count + (cards ? `<div class="cx-grid">${cards}</div>` : '<p class="note">조건에 맞는 장수가 없습니다.</p>') + more;
}

function codexTreasureHTML() {
  const st = Codex.stats();
  const show = (v) => `<button class="pick-chip ${codexFilter.tgot === v ? 'on' : ''}" data-act="codex-tgot" data-tgot="${v}">${v === 'all' ? '전체' : v === 'yes' ? '수집' : '미수집'}</button>`;
  const rows = Codex.treasureRows({ got: codexFilter.tgot || 'all' });
  const cards = rows.map((t) => `<button class="cx-card treasure ${t.got ? 'got' : 'locked'}" data-act="codex-treasure" data-tid="${t.tid}" aria-label="${t.got ? t.ko : '미수집 보물'}">
      <i class="cx-kind">${t.mark}</i>
      <b>${t.got ? t.ko : '???'}</b>
      <span>${t.got ? t.kind : '아직 손에 넣지 못함'}</span>
    </button>`).join('');
  return `<p class="note">한 번이라도 손에 넣은 보물이 기록됩니다 — 보물 ${st.treasures.got} / ${st.treasures.total}종.</p>
    <div class="cx-frow cx-frow-only"><span>수집</span>${show('all')}${show('yes')}${show('no')}</div>
    <div class="cx-grid treasure">${cards}</div>
    <p class="note">${Codex.TREASURE_SOURCES} — 이렇게 얻습니다.</p>`;
}

function openCodexGeneral(gid) {
  const r = Codex.generalRow(game, gid);
  if (!r || !r.got) return;
  const g = gd(gid);
  const fac = Codex.historyFactionOf(gid);
  const bio = Codex.bioOf(gid);
  const stats = Codex.statLine(gid).map((s) => `<div class="cx-stat">
      <span>${s.ko}</span><b>${s.val}</b>
      <div class="gs-bar"><i style="width:${Math.max(4, Math.min(100, s.val))}%"></i></div>
    </div>`).join('');
  openSheet(`${r.ko} — 열전`, `
    <div class="cx-detail">
      <img class="cx-face" src="${portraitURL(gid, g, 96, (fac && fac.color) || '#8a7a5a')}" alt="${r.ko}" />
      <div class="cx-id">
        <div class="cx-name">${r.ko}</div>
        <div class="cx-sub"><b>${fac ? fac.name + '군' : '재야'}</b> · ${r.arms} · 지금 ${r.standingKo}</div>
        <div class="cx-badges">${specChipsHTML(g)}</div>
      </div>
    </div>
    <div class="cx-stats">${stats}</div>
    <p class="cx-bio">${esc(bio)}</p>
    <div class="cx-meta"><span>만난 기록</span><b>${r.at ? `${r.at} · ` : ''}${r.howKo}</b></div>
    <div class="cx-specs">${specialtiesOf(g).map((id) => `<div class="cx-spec"><b>${SPECIALTIES[id].icon} ${SPECIALTIES[id].ko}</b><span>${SPECIALTIES[id].desc}</span></div>`).join('')}</div>
    <button class="btn big ghost" data-act="codex-back" style="margin-top:10px">목록으로</button>
  `);
  if (r.how === 'ally') Codex.meet(gid, 'ally', codexStamp());
}

function openCodexTreasure(tid) {
  const t = Codex.treasureRows({ got: 'all' }).find((x) => x.tid === tid);
  if (!t || !t.got) return;
  openSheet(`${t.ko} — 보물 열전`, `
    <div class="cx-detail">
      <i class="cx-face cx-face-treasure">${t.mark}</i>
      <div class="cx-id">
        <div class="cx-name">${t.ko}</div>
        <div class="cx-sub"><b>${t.kind}</b> · ${t.bonusText}</div>
      </div>
    </div>
    <p class="cx-bio">${esc(t.desc)}</p>
    <div class="cx-meta"><span>손에 넣은 기록</span><b>${t.at ? `${t.at} · ` : ''}${t.howKo}</b></div>
    <p class="note">${Codex.TREASURE_SOURCES} — 이렇게 얻습니다. 수여와 회수는 특수 › 보물에서 합니다.</p>
    <button class="btn big ghost" data-act="codex-back" style="margin-top:10px">목록으로</button>
  `);
}

/* ---------- 영웅전 (비동기 유저 군단 · 원정 도전장 · 습격) ---------- */
/* 다른 사람이 키운 군단과 겨루는 비동기 멀티플레이.
   - 내 군단 등록: 성 하나의 최정예 장수 5명 + 병력 스냅샷 (성 병력은 그대로)
   - 원정 도전장: 전력이 비슷한 군단 3~5개에 도전 — 모의전이라 병력이 타지 않는다
   - 습격: 12개월 뒤부터 달마다 확률로 상대 군단이 국경을 넘는다 — 막아내면 보상
   서버가 없으면 프리셋 군단(연습 상대)으로 그대로 논다. */
let legionView = 'mine';
let legionCache = { list: null, offline: false, error: '', at: 0, loading: false };
let legionDraft = null;          // 등록 화면의 선택 (cityId·nickname)
let legionBattleCtx = null;      // 원정·습격 전투 한 판의 문맥
let legionInvasionBusy = false;
let legionWeekly = { list: null, mine: null, week: '', total: 0, offline: false, unsupported: false, error: '', at: 0, loading: false };
let legionRevenge = { list: null, offline: false, unsupported: false, error: '', at: 0, loading: false };
let legionRevengePick = null;    // 복수전으로 부를 상대

function legionOfGame() { return E.ensureLegion(game); }

/* 지금 전장에 세울 내 군단 — 등록본이 있으면 그것, 없으면 가장 강한 성에서 즉석으로 */
function myLegionForBattle(cityId) {
  const L = legionOfGame();
  const cid = cityId || (L.registered && game.cities[L.registered.cityId] && game.cities[L.registered.cityId].owner === game.playerId ? L.registered.cityId : E.bestLegionCity(game));
  if (!cid) return null;
  return E.legionSnapshot(game, cid) || null;
}

function legionGeneralChipsHTML(gens, color = '') {
  return `<div class="lg-gens">${(gens || []).map((g) => `<span class="lg-gen"${color ? ` style="border-color:${color}"` : ''}>${esc(g.ko)} <i>${fmt(g.troops || 0)}</i></span>`).join('')}</div>`;
}

function legionMyCardHTML(compact = false) {
  const L = legionOfGame();
  const reg = L.registered;
  const rec = LGC.recordLabel(L.records.wins, L.records.losses);
  if (!reg) {
    const preview = myLegionForBattle();
    return `<div class="lg-empty">
      <b>아직 군단을 등록하지 않았습니다</b>
      <p>성 하나의 최정예 장수 ${LGC.LEGION.MAX_GENERALS}명과 병력을 그대로 떠서 군단으로 세웁니다.<br>등록해도 그 성의 장수·병력은 줄지 않습니다.</p>
      ${preview ? `<p class="note">지금 등록하면 — <b>${esc(preview.cityName)}</b> · 전력 ${fmt(preview.power)} · 병 ${fmt(preview.troopsTotal)}</p>` : '<p class="note">장수가 있는 성이 하나도 없습니다.</p>'}
      <button class="btn big" data-act="legion-register" style="margin-top:10px">내 군단 등록</button>
    </div>`;
  }
  const chip = L.records.defenseWins + L.records.defenseLosses > 0
    ? ` · 수비 ${L.records.defenseWins}승 ${L.records.defenseLosses}패` : '';
  const wk = E.legionWeek(game, Date.now());
  const weekLine = `<div class="lg-record">이번 주 <b>${wk.wins}승 ${wk.losses}패</b> · 승점 ${fmt(LGC.weeklyPoints(wk))}${wk.revengeWins ? ` · 복수 ${wk.revengeWins}승` : ''}</div>`;
  const revengeN = LGC.liveVendettas(L.vendettas, Date.now()).filter((v) => !v.revenged).length;
  return `<div class="lg-card mine">
      <div class="lg-nick">${esc(reg.nickname)}<em>${reg.server ? '등록됨' : '오프라인'}</em></div>
      <div class="lg-meta">${esc(reg.factionName || '내 세력')} · ${esc(reg.cityName || '')} · 전력 <b>${fmt(reg.power)}</b> · 병 ${fmt(reg.troopsTotal)}</div>
      ${legionGeneralChipsHTML(reg.generals)}
      <div class="lg-record">내 전적 <b>${rec}</b>${chip}</div>
      ${weekLine}
    </div>
    ${compact ? '' : `<div class="lg-btns">
      <button class="btn" data-act="legion-register">군단 갱신</button>
      <button class="btn" data-act="legion-view" data-view="expedition">원정 도전장</button>
      <button class="btn ghost" data-act="legion-view" data-view="weekly">주간 랭킹</button>
      <button class="btn ghost" data-act="legion-view" data-view="revenge">복수전${revengeN ? ` <b class="lg-rev-n">${revengeN}</b>` : ''}</button>
    </div>`}`;
}

const LEGION_VIEWS = ['mine', 'expedition', 'weekly', 'revenge'];

function loadLegionView() {
  if (legionView === 'expedition') loadLegionList();
  else if (legionView === 'weekly') loadLegionWeekly();
  else if (legionView === 'revenge') loadLegionRevenge();
}

function openLegionSheet(view = null) {
  if (view) legionView = view;
  renderLegionSheet();
  sfx.click();
  loadLegionView();
}

function renderLegionSheet() {
  const L = legionOfGame();
  const pending = L.pendingInvasion;
  const tab = (id, ko) => `<button class="pick-chip ${legionView === id ? 'on' : ''}" data-act="legion-view" data-view="${id}">${ko}</button>`;
  const tabs = `<div class="info-tabs lg-tabs">
      ${tab('mine', '내 군단')}${tab('expedition', '원정 도전장')}${tab('weekly', '주간 랭킹')}${tab('revenge', '복수전')}
    </div>`;
  const invasion = pending ? `<button class="lg-alert" data-act="legion-invasion-open">
      <b>${esc(pending.foe.nickname)} 님의 군단이 국경에 있습니다</b>
      <span>눌러서 대응하세요 — 전장으로 나가거나 성문을 닫습니다.</span>
    </button>` : '';
  const body = legionView === 'expedition' ? legionListHTML()
    : legionView === 'weekly' ? legionWeeklyHTML()
      : legionView === 'revenge' ? legionRevengeHTML()
        : legionMyCardHTML();
  const foot = legionView === 'mine'
    ? '<p class="note lg-foot">원정은 모의전 — 본편 성의 병력과 장수는 그대로입니다. 습격에서 지면 금·군량을 털리지만 성을 빼앗기지는 않습니다.</p>'
    : legionView === 'weekly'
      ? '<p class="note lg-foot">주는 월요일 00시(한국 시간)에 바뀝니다. 지난 주 기록은 순위에서 빠지고 이번 주 1위부터 다시 셉니다.</p>'
      : legionView === 'revenge'
        ? '<p class="note lg-foot">복수전도 모의전 — 지더라도 성의 병력과 장수는 그대로입니다. 명단은 14일이 지나면 접힙니다.</p>'
        : '';
  openSheet('영웅전', `${invasion}${tabs}${body}${foot}`);
}

function legionListHTML() {
  const L = legionOfGame();
  if (!legionCache.list && !legionCache.loading) loadLegionList();
  if (legionCache.loading && !legionCache.list) {
    return '<p class="note lg-loading">원정 도전장을 펼치는 중…</p>';
  }
  const list = legionCache.list || [];
  const mine = L.registered || myLegionForBattle();
  const head = mine
    ? `<p class="note">내 전력 <b>${fmt(mine.power)}</b> 근처의 군단을 모았습니다.${legionCache.offline ? ' <i class="lg-off">서버에 닿지 못해 연습 상대와 겨룹니다</i>' : ''}</p>`
    : `<p class="note">먼저 내 군단을 등록하면 전력이 비슷한 상대를 모아 드립니다.</p>`;
  if (!list.length) {
    return `${head}<p class="note">겨룰 군단이 아직 없습니다. 조금 뒤에 다시 열어 보세요.</p>
      <button class="btn ghost lg-wide" data-act="legion-reload" style="margin-top:8px">다시 찾기</button>`;
  }
  const cards = list.map((o) => {
    const rel = mine ? Math.round((o.power / Math.max(1, mine.power)) * 100) : 100;
    const tone = rel > 125 ? 'hard' : rel < 80 ? 'easy' : 'fair';
    return `<button class="lg-card foe ${tone}" data-act="legion-foe" data-id="${esc(o.id)}">
      <div class="lg-nick">${esc(o.nickname)}${o.isPreset ? '<em>연습</em>' : ''}<i class="lg-pw">전력 ${fmt(o.power)}</i></div>
      <div class="lg-meta">${esc(o.factionName || '')}${o.cityName ? ' · ' + esc(o.cityName) : ''} · ${LGC.recordLabel(o.wins, o.losses)} · 병 ${fmt(o.troopsTotal)}</div>
      ${legionGeneralChipsHTML(o.generals.slice(0, 4))}
    </button>`;
  }).join('');
  return `${head}${cards}<button class="btn ghost lg-wide lg-reload" data-act="legion-reload">다른 상대 찾기</button>`;
}

function loadLegionList(force = false) {
  if (legionCache.loading) return;
  if (!force && legionCache.list && Date.now() - legionCache.at < 60000) return;
  const mine = legionOfGame().registered || myLegionForBattle();
  legionCache.loading = true;
  if (legionView === 'expedition' && !$('#sheet').classList.contains('hidden')) renderLegionSheet();
  Legion.fetchOpponents(mine, LGC.LEGION.LIST_MAX).then((res) => {
    legionCache = { list: res.list || [], offline: !!res.offline, error: res.error || '', at: Date.now(), loading: false };
    // 서버에 내 군단이 남아 있으면 그 전적을 그대로 보여 준다
    if (res.mine) {
      const L = legionOfGame();
      if (L.registered) { L.registered.id = res.mine.id || L.registered.id; L.registered.wins = res.mine.wins; L.registered.losses = res.mine.losses; }
      L.records.wins = res.mine.wins;
      L.records.losses = res.mine.losses;
    }
    if (!$('#sheet').classList.contains('hidden') && legionView === 'expedition') renderLegionSheet();
  }).catch(() => {
    legionCache.loading = false;
    if (!$('#sheet').classList.contains('hidden') && legionView === 'expedition') renderLegionSheet();
  });
}

/* — 주간 랭킹 — */
function legionWeeklyHTML() {
  const L = legionOfGame();
  const now = Date.now();
  const local = E.legionWeek(game, now);
  if (!legionWeekly.at && !legionWeekly.loading) loadLegionWeekly();
  const head = `<p class="note">이번 주 <b>${LGC.weekLabel(now)}</b> 순위 — 승리 <b>3점</b> · 패배 <b>1점</b> · 복수전 승리 <b>+2점</b>.</p>`;
  const myLocal = `<div class="lg-card mine">
      <div class="lg-nick">내 이번 주<em>이 기기</em></div>
      <div class="lg-meta">승점 <b>${fmt(LGC.weeklyPoints(local))}</b> · ${local.wins}승 ${local.losses}패${local.revengeWins ? ` · 복수전 ${local.revengeWins}승` : ''}</div>
    </div>`;
  if (legionWeekly.loading && !legionWeekly.list) {
    return `${head}<p class="note lg-loading">이번 주 순위를 모으는 중…</p>`;
  }
  if (!legionWeekly.list || legionWeekly.offline) {
    const why = legionWeekly.unsupported
      ? '서버 순위를 아직 쓰지 못합니다 — 이 기기의 이번 주 기록만 보여 드립니다.'
      : '서버에 닿지 못했습니다 — 이 기기의 이번 주 기록만 보여 드립니다.';
    return `${head}<p class="note"><i class="lg-off">${why}</i></p>${myLocal}
      <button class="btn ghost lg-wide" data-act="legion-week-reload">다시 불러오기</button>`;
  }
  const myId = (L.registered && L.registered.id) || (legionWeekly.mine && legionWeekly.mine.id) || '';
  const rows = LGC.rankWeekly(legionWeekly.list, LGC.WEEKLY.LIST);
  if (!rows.length) {
    return `${head}<p class="note">이번 주에 아직 겨룬 군단이 없습니다. 원정 도전장에서 한 판 올라오르면 순위가 생깁니다.</p>${myLocal}
      <button class="btn ghost lg-wide" data-act="legion-week-reload">다시 불러오기</button>`;
  }
  const cards = rows.map((o) => {
    const me = myId && o.id === myId;
    const top = o.rank <= 3 ? ` top${o.rank}` : '';
    return `<div class="lg-rank${me ? ' me' : ''}${top}">
      <span class="lg-rank-no">${o.rank}</span>
      <span class="lg-rank-main">
        <b>${esc(o.nickname)}${o.isPreset ? '<em>연습</em>' : ''}</b>
        <i>${esc(o.factionName || '내 세력')} · 전력 ${fmt(o.power)} · ${o.wins}승 ${o.losses}패${o.revengeWins ? ` · 복수 ${o.revengeWins}승` : ''}</i>
      </span>
      <span class="lg-rank-pt">${fmt(o.points)}<i>점</i></span>
    </div>`;
  }).join('');
  const mineRow = legionWeekly.mine ? LGC.normalizeWeeklyRow(legionWeekly.mine) : null;
  const outside = mineRow && !rows.some((r) => r.id === mineRow.id)
    ? `<div class="lg-rank me">
        <span class="lg-rank-no">${mineRow.rank || '-'}</span>
        <span class="lg-rank-main"><b>${esc(mineRow.nickname)}</b><i>내 순위 · ${mineRow.wins}승 ${mineRow.losses}패 · 전력 ${fmt(mineRow.power)}</i></span>
        <span class="lg-rank-pt">${fmt(mineRow.points)}<i>점</i></span>
      </div>` : '';
  const totalLine = legionWeekly.total ? `<p class="note">이번 주 참가 군단 <b>${fmt(legionWeekly.total)}</b>개 · 상위 ${rows.length}위까지 보여 줍니다.</p>` : '';
  return `${head}${cards}${outside}${totalLine}
    <button class="btn ghost lg-wide" data-act="legion-week-reload">새로 고침</button>`;
}

function loadLegionWeekly(force = false) {
  if (legionWeekly.loading) return;
  if (!force && legionWeekly.at && Date.now() - legionWeekly.at < 60000) return;
  legionWeekly.loading = true;
  if (legionView === 'weekly' && !$('#sheet').classList.contains('hidden')) renderLegionSheet();
  Legion.fetchWeekly(LGC.WEEKLY.LIST).then((res) => {
    legionWeekly = {
      list: res.list || [], mine: res.mine || null, week: res.week || '', total: res.total || 0,
      offline: !!res.offline, unsupported: !!res.unsupported, error: res.error || '', at: Date.now(), loading: false,
    };
    // 서버가 내 이번 주 전적을 알려 주면 그것을 보여 준다(전체 전적은 그대로 둔다)
    if (res.mine && res.mine.wins != null) {
      legionOfGame().weekly = { key: LGC.weekKey(Date.now()), wins: res.mine.wins, losses: res.mine.losses, revengeWins: res.mine.revengeWins || 0 };
    }
    if (!$('#sheet').classList.contains('hidden') && legionView === 'weekly') renderLegionSheet();
  }).catch(() => {
    legionWeekly.loading = false;
    if (!$('#sheet').classList.contains('hidden') && legionView === 'weekly') renderLegionSheet();
  });
}

/* — 복수전 — */
function revengeListForUI() {
  const L = legionOfGame();
  const now = Date.now();
  const local = LGC.liveVendettas(L.vendettas, now);
  if (legionRevenge.list && !legionRevenge.offline) return LGC.mergeVendettas(legionRevenge.list, local, now);
  return local;
}

function legionRevengeHTML() {
  if (!legionRevenge.at && !legionRevenge.loading) loadLegionRevenge();
  const head = '<p class="note">원정에서 지거나 습격을 막지 못한 상대가 여기 남습니다. 이기면 보통 원정보다 두둑한 금·군량과 명성 보너스가 붙고, 전적과 주간 승점이 갱신됩니다.</p>';
  if (legionRevenge.loading && !legionRevenge.list && !legionRevenge.at) {
    return `${head}<p class="note lg-loading">되갚을 상대를 찾는 중…</p>`;
  }
  const list = revengeListForUI();
  if (!list.length) {
    return `${head}<p class="lg-empty"><b>아직 되갚을 상대가 없습니다</b>
      <p>원정에서 지거나 습격을 받아내지 못하면 그 상대가 이 자리에 남습니다.<br>한 번 이기면 '복수 완료'가 됩니다.</p></div>`;
  }
  const cards = list.map((v) => {
    const kind = LGC.VENDETTA_KIND_KO[v.kind] || '도전패';
    const ago = LGC.agoLabel(v.atMs, Date.now());
    return `<button class="lg-card foe rev${v.revenged ? ' done' : ''}" data-act="legion-revenge" data-id="${esc(v.foeId)}" ${v.revenged ? 'disabled' : ''}>
      <div class="lg-nick">${esc(v.nickname)}<em>${kind}</em><i class="lg-pw">전력 ${fmt(v.foe.power)}</i></div>
      <div class="lg-meta">${ago ? ago + ' · ' : ''}${LGC.recordLabel(v.foe.wins, v.foe.losses)} · 병 ${fmt(v.foe.troopsTotal)} · ${v.revenged ? '<b class="lg-done">복수 완료</b>' : '복수전 가능'}</div>
      ${legionGeneralChipsHTML(v.foe.generals.slice(0, 4))}
    </button>`;
  }).join('');
  const off = legionRevenge.offline && legionRevenge.unsupported === false
    ? '<p class="note"><i class="lg-off">서버에 닿지 못해 이 기기에 남은 기록만 보여 드립니다.</i></p>' : '';
  return `${head}${off}${cards}<button class="btn ghost lg-wide" data-act="legion-revenge-reload">명단 새로 고침</button>`;
}

function loadLegionRevenge(force = false) {
  if (legionRevenge.loading) return;
  if (!force && legionRevenge.at && Date.now() - legionRevenge.at < 60000) return;
  legionRevenge.loading = true;
  if (legionView === 'revenge' && !$('#sheet').classList.contains('hidden')) renderLegionSheet();
  Legion.fetchRevenge(LGC.WEEKLY.VENDETTA_DAYS, LGC.WEEKLY.MAX_VENDETTAS).then((res) => {
    legionRevenge = {
      list: res.list || [], offline: !!res.offline, unsupported: !!res.unsupported,
      error: res.error || '', at: Date.now(), loading: false,
    };
    if (!$('#sheet').classList.contains('hidden') && legionView === 'revenge') renderLegionSheet();
  }).catch(() => {
    legionRevenge.loading = false;
    if (!$('#sheet').classList.contains('hidden') && legionView === 'revenge') renderLegionSheet();
  });
}

function openLegionRevengeSheet(foeId) {
  const rec = revengeListForUI().find((v) => String(v.foeId) === String(foeId));
  if (!rec) { toast('상대를 찾을 수 없습니다.'); sfx.fail(); return; }
  if (rec.revenged) { toast('이미 복수한 상대입니다.'); sfx.fail(); return; }
  const mine = legionOfGame().registered || myLegionForBattle();
  if (!mine) { toast('먼저 내 군단을 등록해 주세요.'); sfx.fail(); return; }
  legionRevengePick = rec;
  const reward = LGC.revengeReward(rec.foe.power, () => 0.5);
  const kindKo = LGC.VENDETTA_KIND_KO[rec.kind] || '도전패';
  const when = LGC.agoLabel(rec.atMs, Date.now());
  openSheet('복수전 — ' + rec.nickname, `
    <div class="lg-vs rev">
      <div class="lg-vs-side"><b>${esc(mine.nickname)}</b><span>전력 ${fmt(mine.power)}</span><span>병 ${fmt(mine.troopsTotal)}</span></div>
      <div class="lg-vs-mid">VS</div>
      <div class="lg-vs-side foe"><b>${esc(rec.nickname)}</b><span>전력 ${fmt(rec.foe.power)}</span><span>병 ${fmt(rec.foe.troopsTotal)}</span></div>
    </div>
    <p class="note">${when ? when + ' · ' : ''}${kindKo}로 남은 상대입니다(상대 전적 <b>${LGC.recordLabel(rec.foe.wins, rec.foe.losses)}</b>).<br>
      이기면 금 <b>${fmt(reward.gold)}</b> · 군량 <b>${fmt(reward.food)}</b> · 명성 <b>+${reward.fame + LGC.WEEKLY.REVENGE_FAME}</b> · 나선 장수 공적 +${fmt(reward.merit)}에 주간 승점 <b>+2점</b>이 더 붙습니다.</p>
    ${legionGeneralChipsHTML(rec.foe.generals)}
    <button class="btn big" data-act="legion-revenge-go">복수전 개전 (수동 지휘)</button>
    <button class="btn ghost lg-wide" data-act="legion-view" data-view="revenge" style="margin-top:8px">복수전 명단으로</button>
  `);
  sfx.select();
}

/* — 내 군단 등록 — */
function openLegionRegister() {
  const L = legionOfGame();
  const best = (L.registered && game.cities[L.registered.cityId] && game.cities[L.registered.cityId].owner === game.playerId)
    ? L.registered.cityId : E.bestLegionCity(game);
  if (!best) { toast('군단을 세울 성이 없습니다.'); sfx.fail(); return; }
  legionDraft = { cityId: best, nickname: (L.registered && L.registered.nickname) || Legion.savedNickname() || '' };
  renderLegionRegister();
  sfx.click();
}

function renderLegionRegister() {
  const d = legionDraft;
  const cities = E.factionCities(game, game.playerId).filter((c) => E.generalsInCity(game, c.id).length);
  const snap = E.legionSnapshot(game, d.cityId);
  const nick = d.nickname || (snap ? snap.nickname : '');
  const cityRows = cities.map((c) => {
    const on = c.id === d.cityId;
    return `<button class="pick-chip ${on ? 'on' : ''}" data-act="legion-city" data-city="${c.id}">${CITY_BY_ID[c.id].ko} <b>${fmt(c.troops)}</b></button>`;
  }).join('');
  const gens = snap ? snap.generals.map((g) => `<div class="lg-genrow">
      <img src="${portraitURL(g.id, gd(g.id), 34, colorOf(game.playerId))}" alt="" />
      <span class="lg-gn">${esc(g.ko)}<em>${g.arm} · ${esc((FORMATIONS[g.formation] || {}).ko || '')}</em></span>
      <span class="lg-gs">통 ${g.lead} · 무 ${g.war} · 지 ${g.int}</span>
      <b class="lg-gt">${fmt(g.troops)}</b>
    </div>`).join('') : '';
  openSheet('내 군단 등록', `
    <p class="note">군단을 세울 성을 고르세요. 그 성의 최정예 장수 ${LGC.LEGION.MAX_GENERALS}명과 병력이 그대로 군단이 됩니다.<br>등록해도 성의 장수·병력은 줄지 않고, 원정은 모의전입니다.</p>
    <div class="chip-row lg-cityrow">${cityRows}</div>
    <label class="lg-nickrow">군단 이름<input id="lg-nick" class="cst-input" maxlength="12" value="${esc(nick)}" placeholder="예: 조조의 군단" autocomplete="off" /></label>
    ${snap ? `<div class="lg-snaphead">${esc(snap.cityName)} 군단 · 전력 <b>${fmt(snap.power)}</b> · 병 ${fmt(snap.troopsTotal)}</div>${gens}` : '<p class="note">이 성에는 장수가 없습니다.</p>'}
    <button class="btn big" data-act="legion-save" style="margin-top:12px" ${snap ? '' : 'disabled'}>${legionOfGame().registered ? '군단 갱신' : '군단 등록'}</button>
  `);
}

function doLegionSave() {
  const d = legionDraft;
  if (!d) return;
  const input = $('#lg-nick');
  const typed = input ? String(input.value || '').trim() : '';
  const snap = E.legionSnapshot(game, d.cityId, { nickname: typed || undefined });
  if (!snap) { toast('이 성에는 장수가 없습니다.'); sfx.fail(); return; }
  const payload = { ...snap, nickname: typed || snap.nickname };
  const check = LGC.sanitizeLegion(payload);
  if (!check.ok) { toast(check.error); sfx.fail(); return; }
  const btn = $('[data-act="legion-save"]');
  if (btn) btn.disabled = true;
  Legion.registerLegion(check.legion).then((res) => {
    const stored = E.setRegisteredLegion(game, res.legion || check.legion, { server: res.ok, id: res.row ? res.row.id : '' });
    if (res.row) {
      stored.wins = res.row.wins; stored.losses = res.row.losses;
      legionOfGame().records.wins = res.row.wins;
      legionOfGame().records.losses = res.row.losses;
    }
    Legion.saveNickname(stored.nickname);
    legionCache = { list: null, offline: false, error: '', at: 0, loading: false };
    autoSave();
    sfx.ok();
    toast(res.ok ? `${stored.nickname} — 군단을 등록했습니다.` : `${stored.nickname} — 서버에 닿지 못해 이 기기에만 저장했습니다.`, 2600);
    legionView = 'mine';
    renderLegionSheet();
  });
}

/* — 도전장 → 상대 확인 → 전장 — */
function legionFoeById(id) {
  const fromList = (legionCache.list || []).find((o) => o.id === id);
  if (fromList) return fromList;
  const p = legionOfGame().pendingInvasion;
  if (p && p.foe && p.foe.id === id) return p.foe;
  return null;
}

function openLegionFoe(id) {
  const foe = legionFoeById(id);
  if (!foe) { toast('상대를 찾을 수 없습니다.'); sfx.fail(); return; }
  const mine = legionOfGame().registered || myLegionForBattle();
  if (!mine) { toast('먼저 내 군단을 등록해 주세요.'); sfx.fail(); return; }
  const myP = Math.max(1, mine.power);
  const ratio = Math.round((foe.power / myP) * 100);
  const tone = ratio > 125 ? '상대가 더 강합니다' : ratio < 80 ? '우리가 앞섭니다' : '비슷한 전력입니다';
  const reward = LGC.expeditionReward(foe.power, () => 0.5);
  openSheet(`${foe.nickname} 님의 군단`, `
    <div class="lg-vs">
      <div class="lg-vs-side"><b>${esc(mine.nickname)}</b><span>전력 ${fmt(mine.power)}</span><span>병 ${fmt(mine.troopsTotal)}</span></div>
      <div class="lg-vs-mid">VS</div>
      <div class="lg-vs-side foe"><b>${esc(foe.nickname)}</b><span>전력 ${fmt(foe.power)}</span><span>병 ${fmt(foe.troopsTotal)}</span></div>
    </div>
    <p class="note">${tone} (${ratio}%) · 상대 전적 <b>${LGC.recordLabel(foe.wins, foe.losses)}</b></p>
    ${legionGeneralChipsHTML(foe.generals)}
    <p class="note">이기면 금 <b>${fmt(reward.gold)}</b> · 군량 <b>${fmt(reward.food)}</b> · 명성 +2~4와 가끔 보물을 얻고, 전적이 남습니다.<br>원정은 모의전 — 지더라도 성의 병력과 장수는 그대로입니다.</p>
    <button class="btn big" data-act="legion-go" data-id="${esc(foe.id)}">전장으로 (수동 지휘)</button>
    <button class="btn ghost lg-wide" data-act="legion-view" data-view="expedition" style="margin-top:8px">다른 상대 보기</button>
  `);
  sfx.click();
}

function startLegionBattle(kind, foe, opts = {}) {
  if (!game || battle) return;
  const L = legionOfGame();
  const reg = L.registered;
  const cid = kind === 'invasion'
    ? (reg && game.cities[reg.cityId] && game.cities[reg.cityId].owner === game.playerId ? reg.cityId : E.bestLegionCity(game))
    : (reg && game.cities[reg.cityId] && game.cities[reg.cityId].owner === game.playerId ? reg.cityId : E.bestLegionCity(game));
  const mine = myLegionForBattle(cid);
  if (!mine) { toast('전장에 세울 군단이 없습니다.'); sfx.fail(); return; }
  if (!foe || !foe.generals || !foe.generals.length) { toast('상대 군단 정보가 없습니다.'); sfx.fail(); return; }
  const caps = {};
  for (const g of mine.generals) caps[g.id] = E.maxTroopsOf(game, g.id);
  const city = game.cities[cid] || {};
  const setup = LGC.legionBattleSetup({
    kind, mine, enemy: foe, caps,
    cityTroops: Math.round(city.troops || 0), cityDef: city.def,
  });
  const enemy = LGC.enemySpecsOf(foe);
  legionGeneralMap = enemy.map;
  legionBattleCtx = {
    kind, foe, cityId: cid,
    revenge: !!opts.revenge,
    key: Legion.newBattleKey(kind),
    generals: { ...E.generalMap(game), ...enemy.map },
  };
  closeSheet();
  // 습격은 내가 수비측 — 지휘는 그대로 수동
  beginLegionBattle(setup, kind === 'invasion' ? 'def' : 'atk');
}

function beginLegionBattle(setup, playerSide) {
  const ctx = legionBattleCtx;
  battle = B.createBattle({ ...setup, month: game.month, seed: (battleSeedCounter++), playerSide, generals: ctx.generals });
  battleSel = null; battleMode = null; battleBusy = false;
  battleTileSel = null;
  pendingProvoke = null; pendingBattleEvent = null;
  lastBattleResult = null;
  retreatConfirm = false;
  clearTimeout(retreatConfirmT);
  // 새 전투는 직접 지휘로 시작한다 — 지난 전투에서 켜 둔 위임이 말없이 이어지지 않게(성향은 기억한다)
  delegateOn = false;
  delegateRun++;
  B.saveDelegate(battleStore(), delegateOn, delegateTrait);
  show('scr-battle');
  setTimeout(resizeBattleCanvas, 20);
  battleSel = firstReadyUnit();
  renderBattle();
  sfx.battle();
  bgm.play('battle');
  toast(ctx.revenge
    ? `${ctx.foe.nickname} 님에게 복수전을 겁니다 — 지휘로 이기세요!`
    : ctx.kind === 'invasion'
      ? `${ctx.foe.nickname} 님의 군단이 성에 닿았습니다 — 막아내세요!`
      : `${ctx.foe.nickname} 님의 군단과 겨룹니다 — 지휘로 이기세요!`, 2600);
  if (battle.phase !== battle.playerSide) enemyPhase();
}

/* 원정·습격 전투가 끝났을 때 — 본편 세이브에는 보상·손실만 반영한다 */
function finishLegionBattle(res) {
  const ctx = legionBattleCtx;
  const L = legionOfGame();
  const mySide = battle.playerSide;
  const win = (res.winner === 'attacker' && mySide === 'atk') || (res.winner === 'defender' && mySide === 'def');
  const iAmAtk = mySide === 'atk';
  const summary = iAmAtk ? `아군 손실 ${fmt(res.atkLoss)} · 적 손실 ${fmt(res.defLoss)}` : `아군 손실 ${fmt(res.defLoss)} · 적 손실 ${fmt(res.atkLoss)}`;
  const lines = [];
  const revenge = !!ctx.revenge;
  if (win) {
    const reward = revenge
      ? LGC.revengeReward(ctx.foe.power, Math.random)
      : ctx.kind === 'invasion' ? LGC.defenseReward(ctx.foe.power, Math.random) : LGC.expeditionReward(ctx.foe.power, Math.random);
    if (revenge) reward.fame += LGC.WEEKLY.REVENGE_FAME;   // 복수전 승리 — 명성 보너스
    const got = E.legionReward(game, ctx.cityId, reward);
    L.records.wins++;
    if (ctx.kind === 'invasion') L.records.defenseWins++;
    lines.push(`금 <b>${fmt(got.gold)}</b> · 군량 <b>${fmt(got.food)}</b> · 명성 +${got.fame} · 나선 장수 공적 +${fmt(got.merit)}`);
    if (revenge) lines.push(`복수전 승리 — 명성 <b>+${LGC.WEEKLY.REVENGE_FAME}</b> 보너스와 주간 승점 <b>+${LGC.WEEKLY.REVENGE}</b>가 더 붙었습니다.`);
    // 가끔 임자 없는 보물을 거둔다 — 특수 › 보물에서 장수에게 수여
    const tr = E.legionTreasureFind(game, revenge ? 0.3 : 0.18);
    if (tr) lines.push(`보물 <b>${esc(tr.ko)}</b>을(를) 거두었습니다 — 특수 › 보물에서 수여하세요.`);
    sfx.win();
  } else {
    L.records.losses++;
    if (ctx.kind === 'invasion') {
      const lost = E.legionRaidLoss(game, ctx.cityId, LGC.invasionLoss(ctx.foe.power, Math.random));
      L.records.defenseLosses++;
      lines.push(`${CITY_BY_ID[ctx.cityId] ? CITY_BY_ID[ctx.cityId].ko : '성'}에서 금 <b>${fmt(lost.gold)}</b> · 군량 <b>${fmt(lost.food)}</b> · 병사 <b>${fmt(lost.troops)}</b>을 잃었습니다. 성을 빼앗기지는 않았습니다.`);
    } else {
      lines.push('원정은 모의전입니다 — 성의 병력과 장수는 그대로 돌아옵니다.');
    }
    sfx.lose();
  }
  // 이번 주 기록 · 복수전 명단 — 이기면 복수 완료, 지면 그 상대가 명단에 남는다
  const noted = E.legionNoteResult(game, { kind: ctx.kind, win, revenge, foe: ctx.foe, nowMs: Date.now() });
  const wk = noted.weekly;
  lines.push(`이번 주 <b>${wk.wins}승 ${wk.losses}패</b> · 승점 <b>${fmt(LGC.weeklyPoints(wk))}</b>`);
  if (!win && ctx.foe && ctx.foe.id) lines.push(`<b>${esc(ctx.foe.nickname)}</b> 님이 복수전 명단에 남았습니다 — 영웅전 › 복수전에서 되갚을 수 있습니다.`);
  if (win && noted.avenged) lines.push(`<b>복수 완료</b> — ${esc(ctx.foe.nickname)} 님에게 되갚았습니다.`);
  L.lastResult = { kind: ctx.kind, win, foe: ctx.foe.nickname, at: game.turn, revenge };
  L.pendingInvasion = null;
  legionWeekly.at = 0; legionWeekly.list = null;
  legionRevenge.at = 0; legionRevenge.list = null;
  autoSave();
  // 서버 전적 — 같은 열쇠로는 한 번만 센다
  Legion.reportBattle({
    key: ctx.key, kind: ctx.kind, enemyId: ctx.foe.id,
    // battle.js 는 'attacker'/'defender' 로 알려 준다 — 서버는 'atk'/'def' 로 센다
    winner: res.winner === 'attacker' ? 'atk' : 'def', revenge,
    atkTroops: battle.initial.atk, defTroops: battle.initial.def,
    atkLoss: res.atkLoss, defLoss: res.defLoss, rounds: res.rounds,
  }).then((r) => {
    if (r.ok && r.applied && r.mine) {
      L.records.wins = r.mine.wins; L.records.losses = r.mine.losses;
      if (L.registered) { L.registered.wins = r.mine.wins; L.registered.losses = r.mine.losses; }
      autoSave();
    }
  }).catch(() => {});
  renderGame();
  const baseTitle = ctx.kind === 'invasion' ? (win ? '습격을 막아냈다' : '습격을 받았다') : (win ? '원정 승전' : '원정 패전');
  const title = revenge ? (win ? '복수전 성공' : '복수전 패배') : baseTitle;
  const inner = revenge
    ? (win ? '복수전 성공' : '복수전 패배')
    : ctx.kind === 'invasion' ? (win ? '습격 방어 성공' : '습격 피해') : (win ? '원정 성공' : '원정 실패');
  openSheet(title, `
    <div style="text-align:center;padding:6px 0 2px">
      <div style="font-size:22px;letter-spacing:1px;color:${win ? '#f5d97a' : '#e08a7a'}">${inner}</div>
      <p style="margin:6px 0;color:#cbbf9d">${revenge ? '복수전' : ctx.kind === 'invasion' ? '유저 군단 습격' : '원정 도전장'} · ${esc(ctx.foe.nickname)} 님의 군단</p>
    </div>
    <p class="note">${summary} · ${res.rounds}라운드</p>
    ${lines.map((l) => `<p class="note lg-result-line">${l}</p>`).join('')}
    <button class="btn big" data-act="bt-close" style="margin-top:12px">계속</button>
  `);
}

/* — 습격 — */
function openInvasionSheet(foe, offline) {
  const L = legionOfGame();
  if (!L.pendingInvasion) L.pendingInvasion = { atTurn: game.turn, offline: !!offline, foe };
  const cid = (L.registered && game.cities[L.registered.cityId] && game.cities[L.registered.cityId].owner === game.playerId)
    ? L.registered.cityId : E.bestLegionCity(game);
  const city = game.cities[cid] || {};
  const mine = myLegionForBattle(cid);
  openSheet('국경에 적이 나타났습니다', `
    <div class="lg-invasion">
      <div class="lg-inv-title">${esc(foe.nickname)} 님의 군단이 국경을 넘었습니다!</div>
      <div class="lg-meta">전력 ${fmt(foe.power)} · 병 ${fmt(foe.troopsTotal)} · ${LGC.recordLabel(foe.wins, foe.losses)}${foe.isPreset ? ' · 연습 상대' : ''}</div>
      ${legionGeneralChipsHTML(foe.generals)}
    </div>
    <p class="note">${CITY_BY_ID[cid] ? esc(CITY_BY_ID[cid].ko) : '성'}을 지킵니다 — 수비 병력 <b>${fmt(city.troops || 0)}</b> · 성 방어 <b>${fmt(city.def || 0)}</b>${mine ? ` · 지휘 ${esc(mine.nickname)}` : ''}.<br>막아내면 보상과 전적이 남고, 지면 금·군량을 털립니다(성을 빼앗기지는 않습니다).</p>
    <button class="btn big" data-act="legion-defense" data-id="${esc(foe.id)}">전장으로 나가 막는다</button>
    <button class="btn ghost lg-wide" data-act="legion-hold" style="margin-top:8px">성문을 닫는다 (금·군량 소폭 손실)</button>
  `);
  sfx.select();
}

function doSiegeHold() {
  const L = legionOfGame();
  const p = L.pendingInvasion;
  if (!p) { closeSheet(); return; }
  const cid = (L.registered && game.cities[L.registered.cityId] && game.cities[L.registered.cityId].owner === game.playerId)
    ? L.registered.cityId : E.bestLegionCity(game);
  const lost = E.legionRaidLoss(game, cid, LGC.siegeHold(p.foe.power, Math.random));
  L.pendingInvasion = null;
  L.lastResult = { kind: 'hold', win: false, foe: p.foe.nickname, at: game.turn };
  autoSave(); renderGame();
  sfx.fail();
  openSheet('성을 닫았다', `<p class="note">${esc(p.foe.nickname)} 님의 군단이 성문 앞에서 사흘을 머물다 군량만 털어 갔습니다.</p>
    <p class="note">금 <b>${fmt(lost.gold)}</b> · 군량 <b>${fmt(lost.food)}</b> · 명성 ${lost.fame} — 성과 장수는 그대로입니다.</p>
    <button class="btn big" data-act="sheet-close" style="margin-top:10px">계속</button>`);
}

/* 턴이 바뀐 직후 — 유저 군단이 국경을 넘을 달인가 */
function showPendingInvasion() {
  if (!game || battle || game.gameOver) return;
  if (!$('#sheet').classList.contains('hidden')) return;
  if ($('#scr-game').classList.contains('hidden')) return;
  const p = legionOfGame().pendingInvasion;
  if (p && p.foe) openInvasionSheet(p.foe, p.offline);
}


function maybeLegionInvasion() {
  if (!game || game.gameOver || battle) return;
  if (legionInvasionBusy) return;
  const L = legionOfGame();
  if (L.pendingInvasion) return;
  const mine = myLegionForBattle();
  if (!mine) return;
  const roll = LGC.invasionRoll({ turn: game.turn, month: game.month, power: mine.power, lastTurn: L.lastInvasionTurn });
  if (!roll.invade) return;
  legionInvasionBusy = true;
  Legion.fetchOpponents(mine, 3).then((res) => {
    legionInvasionBusy = false;
    if (!game || game.gameOver || battle || !res.list.length) return;
    const foe = res.list[Math.floor(Math.random() * res.list.length)];
    L.lastInvasionTurn = game.turn;
    L.pendingInvasion = { atTurn: game.turn, offline: !!res.offline, foe };
    autoSave();
    if ($('#sheet').classList.contains('hidden') && !$('#scr-game').classList.contains('hidden')) {
      openInvasionSheet(foe, res.offline);
    } else {
      // 다른 창을 보고 있어도 놓치지 않는다 — 군의·정보 › 영웅전에 붉은 안내가 남는다
      toast(`${foe.nickname} 님의 군단이 국경에 나타났습니다 — 정보 › 영웅전에서 대응하세요.`, 3600);
    }
  }).catch(() => { legionInvasionBusy = false; });
}

/* ---------- 월간 이벤트 ---------- */
function openEventSheet() {
  const ev = game && game.pendingEvent;
  if (!ev) return;
  const gold = E.factionGold(game, game.playerId);
  const opts = (ev.options || []).map((o) => {
    const needGold = o.gold != null ? o.gold : (ev.id === 'plague' && o.id === 'treat' ? 300 : ev.id === 'drought' && o.id === 'irrigate' ? 250 : null);
    const off = needGold != null && gold < needGold;
    const soft = o.id === 'endure' || o.id === 'refuse' || o.id === 'ignore' || o.id === 'decline' || o.id === 'pass' || o.id === 'back' || o.id === 'wait';
    return `<button class="btn big ev-opt ${soft ? 'ghost' : ''}" data-act="event-go" data-id="${o.id}" ${off ? 'disabled' : ''} style="margin-bottom:8px">
      <span>${o.ko}</span>${o.hint ? `<small>${off ? `금이 부족합니다(금 ${needGold} 필요)` : o.hint}</small>` : ''}</button>`;
  }).join('');
  const era = ev.history ? `<div class="ev-era">역사 연의${ev.era ? ` · ${ev.era}` : ''}</div>` : '';
  const foot = ev.history ? '<p class="note">연의는 한 회차에 한 번뿐입니다. 고른 길은 정보 → 연의 기록에 남습니다.</p>' : '';
  openSheet(`${ev.year}년 ${ev.month}월 — 달의 소식`, `<div class="ev-box ${ev.history ? 'ev-history' : ''}">
      ${era}
      <div class="ev-title">${ev.title}</div>
      <p class="ev-text">${ev.text}</p>
    </div>${opts || '<button class="btn big" data-act="sheet-close">닫기</button>'}${foot}`);
  if (ev.history) sfx.promote(); else sfx.select();
}

function doEvent(choiceId) {
  const res = E.resolveEvent(game, choiceId);
  if (!res.ok) { toast(res.msg); return; }
  closeSheet();
  sfx.ok();
  toast(res.msg, 3200);
  renderGame();
  autoSave();
}

/* ---------- 5월 무예 대회 · 10월 설전 대회 ---------- */
let tourTreasure = null;

function tournamentBracketHTML(tv) {
  const names = E.TOURNAMENT.rounds;
  return (tv.rounds || []).map((matches, ri) => `
    <div class="tour-round">
      <div class="tour-round-head">${names[ri] || ''}</div>
      ${matches.map((m) => {
        const aWin = m.winner === 'a';
        return `<div class="tour-match">
          <span class="tm-team ${aWin ? 'win' : 'lose'}">${m.a.ko}<em>${m.a.score}</em></span>
          <span class="tm-vs">vs</span>
          <span class="tm-team ${aWin ? 'lose' : 'win'}">${m.b.ko}<em>${m.b.score}</em></span>
        </div>`;
      }).join('')}
    </div>`).join('');
}

function openTournamentSheet() {
  const tv = game && game.pendingTournament;
  if (!tv) return;
  const gold = E.factionGold(game, game.playerId);
  const prizes = E.tournamentPrizes(game);
  if (tourTreasure && !prizes.some((p) => p.id === tourTreasure)) tourTreasure = null;
  if (!tourTreasure && prizes.length) tourTreasure = prizes[0].id;
  const R = E.TOURNAMENT.reward;
  const goldOff = gold < R.gold.gold;
  const prize = prizes.find((p) => p.id === tourTreasure) || null;
  const chipRow = prizes.length > 1
    ? `<div class="chip-row" style="margin:6px 0 4px">${prizes.map((p) => `<button class="pick-chip ${p.id === tourTreasure ? 'on' : ''}" data-act="tour-treasure" data-tid="${p.id}">${p.ko}</button>`).join('')}</div><p class="note" style="margin:0 0 6px">${prize ? prize.bonusText : ''}${prize && prize.from === 'prize' ? ' · 대회 포상' : ''}</p>`
    : '';
  openSheet(`${tv.year}년 ${tv.month}월 — ${tv.title}`, `
    <div class="ev-box tour-head-box">
      <div class="ev-title">${tv.title}</div>
      <p class="ev-text">세력 장수 ${tv.totalGenerals || tv.entrants}명 중 ${tv.statKo} 상위 ${tv.entrants}명이 ${tv.statKo === '무력' ? '연무장에서' : '의정당에서'} 기량을 겨뤘습니다.</p>
    </div>
    ${tournamentBracketHTML(tv)}
    <div class="tour-champ">
      <span>우승</span>
      <b>${tv.championKo}</b>
      <em>${tv.statKo} ${tv.championStat}</em>
    </div>
    <p class="note" style="margin-top:10px">우승 장수를 치하하는 방식을 고르세요. 하사는 세력 금과 보물을 씁니다.</p>
    <button class="btn big ev-opt" data-act="tour-reward" data-kind="gold" ${goldOff ? 'disabled' : ''} style="margin-bottom:8px">
      <span>금 하사</span><small>${goldOff ? `세력 금이 부족합니다 (보유 ${fmt(gold)} / 필요 ${R.gold.gold})` : `금 ${R.gold.gold} · 충성 +${R.gold.loyalty} · 친밀 +${R.gold.affinity} · 명성 +${R.gold.fame}`}</small>
    </button>
    <button class="btn big ev-opt" data-act="tour-reward" data-kind="treasure" ${prizes.length ? '' : 'disabled'} style="margin-bottom:8px">
      <span>보물 하사${prize ? ` — ${prize.ko}` : ''}</span><small>${prizes.length ? `충성 +${R.treasure.loyalty} · 친밀 +${R.treasure.affinity} · 명성 +${R.treasure.fame}${prizes.length > 1 ? ' · 위에서 보물 선택' : ''}` : '하사할 보물이 없습니다'}</small>
    </button>
    ${chipRow}
    <button class="btn big ghost ev-opt" data-act="tour-reward" data-kind="praise">
      <span>치하만 하기</span><small>비용 없음 · 충성 +${R.praise.loyalty} · 친밀 +${R.praise.affinity} · 명성 +${R.praise.fame}</small>
    </button>
  `);
  sfx.win();
}

function doTournamentReward(kind) {
  if (!game || !game.pendingTournament) { closeSheet(); return; }
  const res = E.resolveTournamentReward(game, kind, { treasureId: tourTreasure });
  if (!res.ok) { sfx.fail(); toast(res.msg, 2800); return; }
  closeSheet();
  sfx.win();
  toast(res.msg, 3600);
  renderGame();
  autoSave();
}

/* ---------- 장수 상세 ---------------- */
const GD_STAT_LABELS = [['lead', '통솔'], ['war', '무력'], ['int', '지력'], ['pol', '정치'], ['cha', '매력']];

function openGeneralDetail(gid) {
  if (!game) return;
  const rec = game.generals[gid];
  const t = gd(gid);
  if (!rec || !t) return;
  const eff = E.effectiveGeneral(game, gid) || t;
  const fac = rec.faction ? game.factions[rec.faction] : null;
  const city = rec.city ? CITY_BY_ID[rec.city] : null;
  const aff = E.affinityOf(game, gid);
  const trList = E.treasuresOf(game, gid);
  // 전수로 익힌 진형과 진행 중인 숙련도
  const learned = E.learnedFormationsOf(game, gid);
  const learning = Object.entries((game.formationMastery || {})[gid] || {})
    .filter(([fid, v]) => FORMATIONS[fid] && !E.knowsFormation(game, gid, fid) && Number(v) > 0)
    .map(([fid, v]) => ({ fid, v: Math.round(Number(v)) }));
  const formHTML = [
    ...E.formationsOf(game, gid).map((fid) => `<span class="gd-form${learned.includes(fid) ? ' learned' : ''}">${FORMATIONS[fid].ko}</span>`),
    ...learning.map(({ fid, v }) => `<span class="gd-form learning">${FORMATIONS[fid].ko}<em>${v}%</em></span>`),
  ].join('');
  const status = rec.dead ? '전사' : rec.captive ? '포로' : rec.acted ? '이번 달 행동 완료' : '이번 달 대기';
  const statusCls = rec.captive || rec.dead ? 'bad' : rec.acted ? 'done' : 'ready';
  const rk = E.rankInfoOf(game, gid);
  const canUp = E.canPromote(game, gid);
  const arm = E.armOf(game, gid);
  const baseArm = E.baseArmOf(game, gid);
  const isMine = rec.faction === game.playerId && city && game.cities[rec.city] && game.cities[rec.city].owner === game.playerId;
  const own = isMine ? Math.min(E.assignedOf(game, gid), rk.cap) : 0;
  const reserve = isMine ? E.armyBreakdown(game, rec.city).reserve : 0;
  const stats = GD_STAT_LABELS.map(([key, ko]) => {
    const base = t[key] || 0, val = eff[key] || base;
    const plus = val > base ? `<i>+${val - base}</i>` : '';
    return `<div class="gd-stat">
      <span class="gs-ko">${ko}</span>
      <b>${val}${plus}</b>
      <div class="gs-bar"><i style="width:${Math.max(4, Math.min(100, val))}%"></i></div>
    </div>`;
  }).join('');
  openSheet(`${t.ko} — 장수`, `
    <div class="gd-top">
      <img class="gd-face" src="${portraitURL(gid, t, 92, colorOf(rec.faction))}" alt="${t.ko}" />
      <div class="gd-id">
        <div class="gd-name">${t.ko}</div>
        <div class="gd-sub"><b style="color:${fac ? fac.color : '#9a8f7a'}">${fac ? fac.name + '군' : '재야'}</b>${city ? ` · ${city.ko} 주둔` : ''}</div>
        <div class="gd-tags"><span${arm !== baseArm ? ' class="chg"' : ''}>${arm}</span>${specChipsHTML(t, 'gd-specs')}</div>
        <div class="gd-status ${statusCls}">${status}</div>
      </div>
    </div>
    <div class="gd-stats">${stats}</div>
    <div class="gd-rows">
      <div class="gd-row"><span>충성</span><b>${rec.faction === game.playerId ? rec.loyalty : '-'}</b></div>
      <div class="gd-row"><span>친밀</span><b>${aff} <em>${E.affinityLabel(aff)}</em></b></div>
      <div class="gd-row"><span>품관</span><b>${rk.ko}${!rk.isLord && !rk.hasTitle ? ' <span class="gd-notitle">장군 직위 없음</span>' : ''} <em>전투 보정 +${Math.round(rk.bonus * 100)}%</em></b></div>
      <div class="gd-row"><span>공적</span><b>${rk.merit}${rk.next ? ` / ${rk.next.merit}` : ' <em>최고 품관</em>'}</b></div>
      <div class="gd-merit"><div class="merit-bar"><i style="width:${Math.round(rk.progress * 100)}%"></i></div><em>${rk.next ? `다음 ${rk.next.ko}까지 ${rk.toNext}` : '1품관 · 대장군'}</em></div>
      ${!rk.isLord && !rk.hasTitle && isMine ? `<p class="note">9품관은 장군 직위가 없습니다 — 공적 ${rk.next ? rk.next.merit : 80}을 쌓아 <b>8품관 · 비장군</b>으로 임명되면 첫 장군 직위를 얻습니다.</p>` : ''}
      <div class="gd-row"><span>최대 지휘</span><b>${fmt(rk.cap)}명</b></div>
      <div class="gd-row"><span>병종</span><b>${arm}${arm !== baseArm ? ` <em>원래 ${baseArm}</em>` : ''}</b></div>
      ${isMine ? `<div class="gd-row"><span>편성 병력</span><b>${own ? `${fmt(own)}명` : '없음'} <em>예비 ${fmt(reserve)}</em></b></div>` : ''}
      <div class="gd-row"><span>보유 보물</span><b class="gd-treasures">${trList.length ? trList.map((x) => `${x.ko} <em>${E.treasureBonusText(x)}</em>`).join('<br>') : '없음'}</b></div>
      <div class="gd-row"><span>특기</span><b class="gd-spec-line">${specialtiesOf(t).map((id) => specChipHTML(id, 'big')).join('') || '없음'}</b></div>
      ${specDescHTML(t)}
      <div class="gd-row"><span>주력 진형</span><b class="gd-forms">${formHTML || '어린'}</b></div>
    </div>
    ${canUp.ok ? `<button class="btn big promote" data-act="promote-do" data-officer="${gid}" style="margin-top:10px">${E.withJosa(rk.next.ko, '로')} 임명</button>` : ''}
    <button class="btn big ghost" data-act="sheet-close" style="margin-top:6px">닫기</button>
  `);
  sfx.select();
}

/* ---------- 품관 임명 (공적 → 9품관~1품관) ---------- */
function openPromoteSheet() {
  const fid = game.playerId;
  const lordId = game.factions[fid].lord;
  const gens = E.factionGenerals(game, fid).filter((g) => g.id !== lordId && !g.dead && !g.captive);
  if (!gens.length) { toast('임명할 부하 장수가 없습니다.'); sfx.fail(); return; }
  const ranked = gens.slice().sort((a, b) => E.meritOf(game, b.id) - E.meritOf(game, a.id));
  const ready = E.promotableGenerals(game).length;
  const rows = ranked.map((g) => {
    const t = gd(g.id);
    const rk = E.rankInfoOf(game, g.id);
    const chk = E.canPromote(game, g.id);
    const next = rk.next;
    return `<div class="officer-row promo-row ${chk.ok ? 'ready' : ''}">
      <img src="${portraitURL(g.id, t, 40, colorOf(g.faction))}" alt="${t.ko}" />
      <div class="or-main">
        <div class="or-name">${t.ko} <span class="or-rank ${chk.ok ? 'up' : ''}">${rk.ko}</span></div>
        <div class="pm-gauge">
          <div class="merit-bar"><i style="width:${Math.round(rk.progress * 100)}%"></i></div>
          <em>공적 ${rk.merit}</em>
        </div>
        <div class="or-stats"><span>최대 지휘 <b>${fmt(rk.cap)}</b></span><span>전투 <b>+${Math.round(rk.bonus * 100)}%</b></span><span>충성 <b>${g.loyalty}</b></span></div>
        <div class="pm-next">${next ? `다음 ${next.ko} — 공적 ${next.merit} · 지휘 ${fmt(next.cap)} · 전투 +${Math.round(next.bonus * 100)}%${rk.toNext ? ` · <i>${rk.toNext} 남음</i>` : ' · <i class="ok">지금 임명 가능</i>'}` : '1품관 · 대장군 — 더 오를 품관이 없습니다.'}</div>
      </div>
      <button class="pw-btn ${chk.ok ? 'rec' : 'rel'}" data-act="promote-do" data-officer="${g.id}" ${chk.ok ? '' : 'disabled'}>
        ${chk.ok ? '임명' : next ? '공적 부족' : '최고'}
      </button>
    </div>`;
  }).join('');
  openSheet('품관 임명', `
    <p class="note">장수는 <b>9품관</b>으로 시작해 공적을 쌓아 <b>8품관 · 비장군</b>부터 <b>1품관 · 대장군</b>까지 오릅니다. 9품관은 장군 직위가 없고, <b>8품관 비장군이 첫 장군 직위</b>입니다. 임명하면 <b>최대 지휘 병력</b>과 <b>전투 보정</b>이 오르고 <b>충성 +5</b>. <b>행동력은 쓰지 않습니다 — 언제든 즉시</b> 임명할 수 있습니다.</p>
    ${ready ? `<div class="pm-ready">지금 임명할 수 있는 장수 <b>${ready}명</b></div>` : '<div class="pm-ready dim">아직 공적이 모자랍니다 — 개발·징병·훈련·등용·전투로 공적을 쌓으세요.</div>'}
    ${rows}`);
}

function doPromote(gid) {
  const res = E.promoteGeneral(game, gid);
  if (!res.ok) { sfx.fail(); toast(res.msg, 2600); return; }
  closeSheet();
  sfx.promote();
  renderGame();
  autoSave();
  const t = gd(gid);
  playActionFx({
    kind: 'promote', name: t.ko, line: `${E.withJosa(res.to, '로')} 임명되었습니다!`,
    delta: `최대 지휘 ${fmt(res.cap)} · 충성 +${res.loyaltyGain != null ? res.loyaltyGain : E.PROMOTE_LOYALTY}`,
    merit: 0, portrait: portraitURL(gid, t, 64, colorOf(game.playerId)),
  }).then(() => { if (game) openPromoteSheet(); });
}

/* ---------- 관직 승급 ---------- */
function openPromotionSheet() {
  const list = (game.lastPromotions || []).filter((p) => p.factionId === game.playerId);
  if (!list.length) return;
  const p = list[list.length - 1];
  E.clearPromotions(game);
  const before = game.maxActionPoints;
  game.maxActionPoints = E.calcActionPoints(game, game.playerId);
  game.actionPoints += Math.max(0, game.maxActionPoints - before);
  const f = game.factions[game.playerId];
  const nx = E.nextOffice(game, game.playerId);
  $('#res-ap').textContent = `${game.actionPoints}/${game.maxActionPoints}`;
  $('#turn-hint').textContent = `행동력 ${game.actionPoints}/${game.maxActionPoints}`;
  sfx.win();
  openSheet('관직 승급', `
    <div class="promo">
      <div class="promo-to">${p.to}</div>
      <p class="promo-text">${f.name}군의 관직이 ${p.from}에서 ${E.withJosa(p.to, '로')} 올랐습니다.<br>천하에 그 이름이 더 크게 울립니다.</p>
      <div class="promo-bonus">
        <div><b>+${p.ap}</b><span>최대 행동력</span></div>
        <div><b>+${Math.round(p.tax * 100)}%</b><span>세금 수입</span></div>
      </div>
      ${nx ? `<p class="note">다음 관직 <b>${nx.ko}</b> — 성 ${nx.cities}곳 · 명성 ${nx.fame}</p>` : '<p class="note">이제 천하의 황제입니다.</p>'}
    </div>
    <button class="btn big" data-act="promo-ok" style="margin-top:10px">받들겠습니다</button>`);
}

/* ---------- 메뉴/저장 ---------- */
/* ---------- 🗑 계정 · 클라우드 기록 삭제 (App Store 5.1.1(v)) ----------
   로그인한 사람이 앱 안에서 직접 지울 수 있어야 한다. 2단계 확인(내용 확인 체크 → 삭제하기)을 거친다. */
function openDeleteAccount() {
  const name = Cloud.state().name || '';
  openSheet('계정 · 클라우드 기록 삭제', `
    <div class="del-account">
      <p class="note">${name ? `${name} 님의 ` : ''}클라우드 저장(자동 저장·슬롯 1~3)과 <b>이 기기의 저장 기록</b>을 모두 지우고 로그아웃합니다.</p>
      <p class="note">누르면 곧바로(즉시) 지워지고 되돌릴 수 없습니다. 같은 계정으로 다시 로그인하면 새 기록으로 시작합니다.</p>
      <p class="note">로그인에 쓴 Google·카카오·Apple 계정 자체는 지워지지 않습니다. 삼국 한 턴에만 쓰는 계정이면 이 게임의 계정까지 함께 지우고, 다른 앱에서도 같은 계정을 쓰고 있으면 그 앱의 기록은 그대로 둡니다. 계정 자체의 삭제를 원하시면 <b>andy.leesh33@gmail.com</b> 으로 요청해 주세요 — 영업일 7일 이내에 처리합니다.</p>
      <label class="del-ack"><input type="checkbox" id="del-ack" /> 위 내용을 확인했고, 삭제에 동의합니다</label>
      <button class="btn big" id="del-go" data-act="account-delete-go" disabled style="margin-top:12px">삭제하기</button>
      <button class="btn big ghost" data-act="sheet-close" style="margin-top:8px">취소</button>
    </div>`);
  const ack = $('#del-ack');
  const go = $('#del-go');
  if (ack && go) {
    ack.addEventListener('change', () => { go.disabled = !ack.checked; });
  }
}

function doDeleteAccount() {
  const go = $('#del-go');
  if (go) { go.disabled = true; go.textContent = '삭제하는 중…'; }
  Cloud.deleteAccountAndData().then((out) => {
    closeSheet();
    game = null;
    refreshContinue();
    show('scr-title');
    drawTitleArt();
    toast(out && out.keptForOtherApps
      ? '삼국 한 턴의 클라우드 기록과 이 기기의 저장을 지웠습니다. 같은 계정을 쓰는 다른 앱 기록은 그대로 두었습니다.'
      : '계정과 클라우드 기록, 이 기기의 저장을 모두 지웠습니다.', 3200);
    sfx.ok();
  }).catch((e) => {
    if (go) { go.disabled = false; go.textContent = '삭제하기'; }
    toast('삭제하지 못했습니다 · ' + ((e && e.message) || '잠시 뒤 다시 시도해 주세요'), 2800);
    sfx.fail();
  });
}

function openMenu() {  openSheet('군의', `
    <div class="acc-box acc-menu" id="menu-account"></div>
    ${onboardMenuButton()}
    <button class="btn big" data-act="save-slot" data-slot="1" style="margin-bottom:8px">슬롯 1에 저장</button>
    <button class="btn big" data-act="save-slot" data-slot="2" style="margin-bottom:8px">슬롯 2에 저장</button>
    <button class="btn big" data-act="save-slot" data-slot="3" style="margin-bottom:8px">슬롯 3에 저장</button>
    <button class="btn big ghost" data-act="open-load" style="margin-bottom:8px">불러오기</button>
    <button class="btn big ghost" data-act="open-reports" style="margin-bottom:8px">군보</button>
    <button class="btn big" data-act="briefing" style="margin-bottom:8px">군사 브리핑</button>
    <button class="btn big ghost" data-act="autodev" style="margin-bottom:8px">자동 내정</button>
    <button class="btn big ghost" data-act="legion" style="margin-bottom:8px">⚔ 영웅전 · 원정</button>
    <button class="btn big ghost" data-act="diplomacy" style="margin-bottom:8px">외교 · 관직</button>
    ${game && game.pendingEvent ? '<button class="btn big ghost" data-act="open-event" style="margin-bottom:8px">달의 소식</button>' : ''}
    ${game && game.pendingTournament ? '<button class="btn big ghost" data-act="open-tournament" style="margin-bottom:8px">이달의 대회</button>' : ''}
    <button class="btn big ghost" data-act="open-rank" style="margin-bottom:8px">세력 순위</button>
    <button class="btn big ghost" data-act="history-record" style="margin-bottom:8px">연의 기록</button>
    <button class="btn big ghost" data-act="codex" style="margin-bottom:8px">📖 열전 도감</button>
    <button class="btn big ghost" data-act="hof-open" style="margin-bottom:8px">🏛 명예의 전당</button>
    <button class="btn big ghost" data-act="open-help" style="margin-bottom:8px">게임 방법</button>
    <button class="btn big ghost" data-act="sound" style="margin-bottom:8px">소리 설정</button>
    <div class="menu-legal">
      <button class="btn big ghost" data-act="legal-privacy" style="margin-bottom:8px">개인정보처리방침</button>
      <button class="btn big ghost" data-act="legal-terms" style="margin-bottom:8px">이용약관</button>
    </div>
    <button class="btn big ghost" data-act="to-title">타이틀로</button>
    ${adminLinkHTML()}
  `);
  Cloud.mount($('#menu-account'));
}

/* 메뉴의 첫걸음 줄 — 안내를 닫았거나 접었어도 첫 3턴 안에는 여기서 다시 연다 */
function onboardMenuButton() {
  if (!game) return '';
  const v = E.onboardingView(game);
  if (!v.active || v.finished) return '';
  return `<button class="btn big ghost" data-act="ob-open" style="margin-bottom:8px">🎯 첫걸음 안내 (${v.done}/${v.total}${v.skipped ? ' · 닫음' : ''})</button>`;
}

function syncMuteIcons() {
  const m = sound.settings().muted;
  $$('[data-act="mute"]').forEach((b) => { b.textContent = m ? '✕' : '♪'; b.setAttribute('aria-label', m ? '소리 꺼짐' : '소리 켜짐'); });
  $$('[data-act="sound"]').forEach((b) => { b.textContent = m ? '✕' : '♪'; b.setAttribute('aria-label', m ? '소리 꺼짐' : '소리 켜짐'); });
}

/* 소리 설정 — 음소거 · 배경 음악 · 효과음 · 테마 미리듣기 */
function openSoundSheet() {
  const st = sound.settings();
  const cur = bgm.current();
  const themeBtn = (id) => `<button class="pick-chip ${cur === id ? 'on' : ''}" data-act="snd-theme" data-theme="${id}">${THEMES[id].ko}</button>`;
  openSheet('소리', `
    <p class="note">처음 한 번 화면을 누르면 소리가 켜집니다. 화면을 벗어나면 저절로 멈춥니다.</p>
    <button class="btn big ${st.muted ? '' : 'on'}" data-act="snd-mute" style="margin-bottom:10px">
      ${st.muted ? '소리 꺼짐 — 눌러서 켜기' : '소리 켜짐 — 눌러서 끄기'}
    </button>
    <div class="snd-row">
      <label for="snd-bgm">배경 음악 <b id="snd-bgm-val">${Math.round(st.bgm * 100)}</b></label>
      <input id="snd-bgm" class="snd-slider" type="range" min="0" max="100" step="5" value="${Math.round(st.bgm * 100)}" data-act="snd-bgm" aria-label="배경 음악 볼륨" />
    </div>
    <div class="snd-row">
      <label for="snd-fx">효과음 <b id="snd-fx-val">${Math.round(st.sfx * 100)}</b></label>
      <input id="snd-fx" class="snd-slider" type="range" min="0" max="100" step="5" value="${Math.round(st.sfx * 100)}" data-act="snd-fx" aria-label="효과음 볼륨" />
    </div>
    <div class="snd-themes">
      <span class="snd-label">테마 미리듣기</span>
      ${themeBtn('peace')}${themeBtn('battle')}${themeBtn('victory')}
    </div>
    <p class="note">배경 음악은 내정·전투·승리에 맞춰 바뀌고, 효과음은 버튼·턴 종료·출진·타격·함락·승급마다 다르게 납니다. 두 볼륨 모두 이 기기에 기억됩니다.</p>
  `);
  sound.unlock();
}

function onSoundInput(e) {
  const el = e.target;
  if (!el || !el.dataset) return;
  if (el.dataset.act === 'snd-bgm') {
    const v = Number(el.value) / 100;
    sound.setBgm(v);
    const b = $('#snd-bgm-val'); if (b) b.textContent = String(Math.round(v * 100));
  } else if (el.dataset.act === 'snd-fx') {
    const v = Number(el.value) / 100;
    sound.setSfx(v);
    const b = $('#snd-fx-val'); if (b) b.textContent = String(Math.round(v * 100));
  }
}

function openLoad() {
  const rows = [];
  if (Cloud.state().signedIn) {
    rows.push(`<p class="note acc-load-note">☁ ${Cloud.state().name} 님으로 로그인됨 — 기기 저장과 클라우드 저장을 합친 상태입니다.</p>`);
  }
  for (let i = 1; i <= 3; i++) {
    const raw = localStorage.getItem(KEYS.slot(i));
    rows.push(loadRow(i, raw, `슬롯 ${i}`));
  }
  rows.push(loadRow('auto', localStorage.getItem(KEYS.auto), '자동 저장'));
  openSheet('불러오기', rows.join('') || '<p class="note">저장된 기록이 없습니다.</p>');
}

function loadRow(slot, raw, label) {
  if (!raw) return `<button class="officer-row done" disabled><div class="or-main"><div class="or-name">${label}</div><div class="or-stats">비어 있음</div></div></button>`;
  let info = null;
  try {
    const s = JSON.parse(raw);
    const f = s.factions[s.playerId];
    info = `${s.year}년 ${s.month}월 · ${f.name} · 성 ${E.factionCities(s, s.playerId).length}곳`;
  } catch (e) { info = '손상된 기록'; }
  return `<button class="officer-row" data-act="do-load" data-slot="${slot}">
    <img src="${portraitURL('save-' + slot, { war: 60, lead: 60 }, 40, '#3a3428')}" alt="" />
    <div class="or-main"><div class="or-name">${label}</div><div class="or-stats">${info}</div></div>
    <div class="or-go">불러오기</div></button>`;
}

function doLoad(slot) {
  const raw = slot === 'auto' ? localStorage.getItem(KEYS.auto) : localStorage.getItem(KEYS.slot(slot));
  if (!raw) { toast('저장 기록이 없습니다.'); return; }
  try {
    game = E.deserialize(raw);
    closeSheet();
    selectedCity = E.factionCities(game, game.playerId)[0]?.id || null;
    cityPanelOpen = true;
    if (!mapView) {
      mapView = createMapView($('#map'), { onSelectCity: (id) => selectCity(id) });
    }
    show('scr-game');
    mapView.setState(game);
    mapView.setSelected(selectedCity);
    if (selectedCity) mapView.focusCity(selectedCity);
    mapView.resize();
    renderGame();
    sfx.ok();
    toast('기록을 불러왔습니다.', 1400);
    if ((game.pendingPrisoners || []).length) setTimeout(openPrisonerSheet, 500);
  } catch (e) {
    toast('불러오기 실패: ' + e.message);
    sfx.fail();
  }
}

function openRank() {
  const list = E.ranking(game);
  openSheet('세력 순위', list.map((r, i) => `
    <div class="officer-row">
      <div style="width:22px;text-align:center;color:${i < 3 ? '#d8b34a' : '#7d745a'}">${i + 1}</div>
      <div class="or-main">
        <div class="or-name" style="color:${r.color}">${r.name}${r.id === game.playerId ? ' <small>(아군)</small>' : ''}</div>
        <div class="or-stats"><span>성 <b>${r.cities}</b></span><span>병력 <b>${fmt(r.troops)}</b></span><span>장수 <b>${r.generals}</b></span><span>전력 <b>${fmt(r.power)}</b></span></div>
      </div>
    </div>`).join(''));
}

function openHelp() {
  openSheet('게임 방법', `
    <p class="note" style="line-height:1.9">
    <b style="color:#e6d9b3">1. 목표</b> — 전국 42개 성을 모두 차지하면 천하통일입니다.<br>
    <b style="color:#e6d9b3">2. 달마다</b> — 행동력만큼 명령을 내립니다. 장수는 한 달에 한 번만 움직입니다.<br>
    <b style="color:#e6d9b3">3. 내정</b> — 개발(농업)·상업·치안·수리로 성을 키우고, 징병·훈련으로 군세를 만듭니다. 성에는 규모(소형·중형·대형·특대형)가 있어 농업·상업·수리를 그 성의 상한(소형 100 → 중형 130 → 대형 160 → 특대형 200)까지, 치안을 100까지 채우면 저절로 다음 규모로 승격합니다. 규모가 클수록 징병이 많이 모이고(×1.0·1.25·1.5·1.8) 세입과 주둔 병력 상한도 올라갑니다. 성에는 <b>인구</b>가 있어 <b>인구의 30%</b>와 규모 맥스(소형 3만 · 중형 5만 · 대형 10만 · 특대형 20만) 중 작은 쪽까지만 병력을 둘 수 있습니다 — 성 시트의 병력 칸이 <b>병력 / 최대치</b>입니다. 인구는 농업·상업·수리·치안을 올리면 수용력까지 자라므로, 군세를 키우려면 성을 닦아야 합니다.<br>
    <b style="color:#e6d9b3">4. 인사</b> — 탐색으로 인재를 찾고 등용합니다. 장수마다 친밀도가 있어 낯설면 등용이 어렵습니다. 친교(금 200·행동력 1)로 친밀도를 쌓고, 포상(금 120)으로 충성과 친밀도를 함께 올립니다. **집중 탐색**(금 500·행동력 1)은 지력 높은 장수를 사자로 보내 마음에 둔 재야 장수를 직접 초빙합니다 — 성공하면 그 인물이 우리 성으로 와서 등용할 수 있습니다.<br>
    <b style="color:#e6d9b3">5. 이동</b> — 아군 성끼리 장수를 옮깁니다. 행동력 1을 쓰고, 옮긴 장수는 그 달 행동을 마칩니다.<br>
    <b style="color:#e6d9b3">6. 대화</b> — 성의 장수와 이야기를 나누면 충성도와 친밀도가 오릅니다(행동력 1, 장수마다 한 달 1회, 금은 들지 않음).<br>
    <b style="color:#e6d9b3">7. 출진</b> — 인접한 적 성을 공격합니다. 전장에서 부대를 움직여 성을 함락시키세요.<br>
    <b style="color:#e6d9b3">8. 진형</b> — 어린(공격)·방원(방어)·학익(원거리)·봉시(돌격) 등 9종. 부대의 진형에 따라 공격·방어·사거리가 달라집니다.<br>
    <b style="color:#e6d9b3">9. 계략</b> — 지력이 높은 장수는 화계·혼란·고무·치료를 씁니다.<br>
    <b style="color:#e6d9b3">10. 일기토</b> — 인접한 적 장수에게 1:1 대결을 걸 수 있습니다. 이기면 적 부대 사기가 급락합니다.<br>
    <b style="color:#e6d9b3">11. 외교</b> — 성 시트의 외교 버튼에서 증정(금 300·식량 1,200)·동맹(금 500·12개월)·정전(금 400·6개월)·공동 공격(금 400)·항복 권고를 씁니다. 동맹·정전 중인 세력은 서로 치지 못하고, 동맹은 원군도 보냅니다. 동맹 파기는 명성 -15. **공동 공격**은 동맹(또는 우호 65 이상) 세력에 함께 칠 성을 청해, 승낙하면 그 달에 그 세력이 그 성을 치게 합니다. 항복 권고는 성·병력이 압도적일 때만 통하며 성공하면 그 세력을 통째로 거둡니다.<br>
    <b style="color:#e6d9b3">12. 계략</b> — 적 성을 고르면 계략을 쓸 수 있습니다. 이간(충성 하락)·정탐(3턴 속내 열람)·유언비어(치안·훈련·물자 약화). 지력이 높은 장수일수록 성공합니다.<br>
    <b style="color:#e6d9b3">13. 관직</b> — 성 수와 명성에 따라 현령→자사→주목→대장군→승상→왕→황제로 오르며 행동력·세금이 늘어납니다.<br>
    <b style="color:#e6d9b3">14. 원군</b> — 출진할 때 인접한 아군·동맹 성에서 원군을 고르면 2라운드에 전장 가장자리로 들어옵니다. 방어전에서는 자동으로 합류합니다.<br>
    <b style="color:#e6d9b3">15. 달의 소식</b> — 새 달에 풍작·도적·역병·가뭄·유랑 무장 같은 일이 생깁니다. 선택에 따라 결과가 달라집니다.<br>
    <b style="color:#e6d9b3">16. 교역</b> — 성 시트의 내정 → 교역. 금 100으로 사는 식량(쌀 시세)이 달마다 흔들립니다. 풍작이면 싸지고 가뭄이면 비싸집니다. 행동력 1로 금과 식량을 맞바꿉니다.<br>
    <b style="color:#e6d9b3">17. 특수</b> — 성 시트 하단 명령 줄의 특수에서 순찰(치안·명성, 가끔 보물)·연회(장수 충성·친밀)·징세(금, 대신 치안·명성 손해)·구휼(식량으로 치안·명성)을 씁니다.<br>
    <b style="color:#e6d9b3">18. 보물</b> — 적토마·청룡언월도·손자병법 같은 보물 14종. 탐색·순찰·포로 처분·세력 멸망으로 얻고, 장수에게 수여하면 능력치가 오릅니다(정보 → 보물 도감).<br>
    <b style="color:#e6d9b3">19. 참모</b> — 군주를 뺀 부하 장수 중 지력이 가장 높은 장수가 참모로 앉아 계략·등용·외교 성공률을 2~8% 올리고 조언을 합니다(정보에서 변경).<br>
    <b style="color:#e6d9b3">20. 담당</b> — 성마다 직할·내정 위임·군사 위임을 정합니다. 위임한 성은 턴이 바뀔 때 행동력 없이 스스로 개발·징병·훈련을 합니다.<br>
    <b style="color:#e6d9b3">21. 전술 계략</b> — 화계·혼란·고무·치료에 수계(물가)·낙석(산기슭)이 더해집니다. 계략마다 지력·매력으로 정해지는 성공률이 표시됩니다.<br>
    <b style="color:#e6d9b3">22. 저장</b> — 매 명령마다 자동 저장되며, 슬롯 3개에 수동 저장할 수 있습니다.<br>
    <b style="color:#e6d9b3">23. 공적·품관 임명</b> — 개발·상업·징병·훈련·등용·친교·계략·전투 승리로 장수마다 공적이 쌓입니다. 장수는 9품관(장군 직위 없음)으로 시작해 인사 → 품관 임명에서 9품관→8품관 비장군→7품관 편장군→6품관 아장군→5품관 중랑장→4품관 진북장군→3품관 정북장군→2품관 거기장군→1품관 대장군으로 오릅니다. 최대 지휘 병력(7,500→25,000)과 전투 보정(0→+18%)이 오르고 충성 +5. 행동력은 들지 않습니다.<br>
    <b style="color:#e6d9b3">24. 행동 연출</b> — 징병·훈련·개발·등용 같은 주요 명령을 실행하면 장수 초상화와 2초 도트 연출이 재생되고 저절로 닫힙니다.<br>
    <b style="color:#e6d9b3">25. 부대 편성</b> — 군사 → 부대 편성에서 성 총병력을 장수마다 나누어 맡기고(예: 하후돈 3,000 · 조인 2,000 · 나머지 예비병), 병종을 보병·기병·궁병으로 바꿉니다(금 100, 행동력 0). 병종은 서로 물고 물립니다 — <b>기병 &gt; 궁병 &gt; 보병 &gt; 기병</b>(수군은 중립). 상성에서 이기면 피해 +20%, 지면 -15%이며, 기병은 기동 +1, 궁병은 사거리 2(원거리 사격은 반격 없음), 보병은 받는 피해 -15%, 수군은 물길에서 공격·방어 +15%입니다. 균등 편성·상한 채우기·모두 해제로 한 번에 나누고, 저장한 편성 그대로 출진합니다. 성에 남긴 병력은 예비병이 되어 다음 출진·수비에 쓰입니다.<br>
    <b style="color:#e6d9b3">26. 역사 연의</b> — 삼고초려·관도 대치·적벽의 화공·연환계·장판파·천자 봉영·손책의 강동 평정·황건의 잔당·형주 쟁탈·출사표처럼 큰 줄기의 일이 연도와 세력에 맞춰 새 달에 찾아옵니다. 선택에 따라 장수가 합류하고 충성·친밀·명성·금·식량·병력·외교가 실제로 달라집니다. 연의는 한 회차에 한 번뿐이며, 겪은 이야기는 정보 → 연의 기록에 남습니다.<br>
    <b style="color:#e6d9b3">27. 군사 브리핑</b> — 새 달이 밝으면 참모가 위험과 기회를 두세 줄로 짚어 줍니다(☰ 군의 → 군사 브리핑에서 다시 열기). 군량·치안·국경 위험, 재야 명장·충성·수비 허술한 적 성을 짚고, 줄마다 붙은 버튼을 한 번 누르면 그 자리에서 징병·훈련·등용·포상·치안·교역·탐색이 실행됩니다. 참모가 없거나 행동력·금이 모자라면 왜 안 되는지 그 줄에 적힙니다.<br>
    <b style="color:#e6d9b3">28. 자동 내정</b> — ☰ 군의 → 자동 내정에서 세력 전체 또는 성마다 방침(균형·금·식량·치안·징병)을 정해 둘 수 있습니다. 턴이 바뀔 때(또는 '지금 자동 내정 실행') 남은 행동력 안에서 성마다 한 가지씩 알아서 개발하고, 어느 성에서 무엇이 올랐는지 요약해 보여 줍니다. 성의 금 300·식량 500은 비상금으로 남겨 둡니다. 담당(내정 위임)은 행동력 없이 조금씩 올리는 것이라 함께 켜 두어도 됩니다.<br>
    <b style="color:#e6d9b3">29. 열전 도감</b> — ☰ 군의 → 열전 도감(또는 정보 → 열전 도감)에서 지금까지 만난 장수와 손에 넣은 보물을 모아 봅니다. 장수는 아군으로 등용했거나 전투·일기토에서 맞붙어 보면 열리고, 보물은 한 번이라도 손에 넣으면 기록됩니다. 미수집 장수는 이름을 가린 실루엣으로 남고, 세력·병과·수집 여부로 걸러 보거나 이름으로 찾을 수 있습니다. 이 기록은 새 게임을 시작해도 이 기기에 그대로 남습니다.
    <b style="color:#e6d9b3">30. 엔딩 연표 · 명예의 전당</b> — 천하통일(또는 은퇴·멸망)로 한 회차를 마치면 그 판이 걸어온 길을 한 장의 연표로 보여 줍니다. 거병한 달부터 성 함락·천도·역사 연의·대첩·멸망시킨 세력까지 시간 순으로 남고, 걸린 턴·통일 연월·전투 승률·휘하 명장 TOP 3·최종 명성과 관직·평가 등급이 함께 실립니다. 이 기록은 이 기기의 명예의 전당(타이틀 → 명예의 전당, 또는 ☰ 군의 → 명예의 전당)에 영구히 남아, 지난 회차의 시나리오·군주·통일 연월·턴 수·등급·주요 장수를 다시 보고 그 판의 연표 상세를 열어 볼 수 있습니다. 예전 세이브도 남아 있는 기록에서 연표를 되살립니다.<br>
    </p>`);
}

/* ---------- 엔딩 연표 · 명예의 전당 (10번) ---------- */
let hofSort = Hof.HOF_DEFAULT_SORT;
let hofDetailId = null;
let hofNote = null;   // 이번 회차를 전당에 남긴 안내 — 화면을 다시 그려도 유지

/* 연표 한 장 — 해마다 머리줄을 세우고, 그 사이에 그달그달의 일을 쌓는다 */
function chronicleHTML(c) {
  if (!c || !c.timeline || !c.timeline.length) return `<p class="note">남은 기록이 없습니다.</p>`;
  let lastWhen = null;
  const rows = [];
  for (const e of c.timeline) {
    if (e.when && e.when !== lastWhen) {
      rows.push(`<div class="ec-year">${esc(e.when)}</div>`);
      lastWhen = e.when;
    }
    const troops = e.troops && (e.troops.attack || e.troops.defend)
      ? `<span class="ec-troops">아군 ${fmt(e.troops.attack)} · 적 ${fmt(e.troops.defend)}</span>`
      : '';
    rows.push(`<div class="ec-row ${e.k}${e.great ? ' great' : ''}">
      <span class="ec-dot"></span>
      <div class="ec-body">
        <div class="ec-line"><em>${e.month ? e.month + '월' : ''}</em><b>${esc(e.kindKo || '기록')}</b> ${esc(e.text)}</div>
        ${troops}
      </div>
    </div>`);
  }
  return `<div class="ec-list">${rows.join('')}</div>`;
}

function topGeneralsHTML(top) {
  if (!top || !top.length) return `<p class="note">남은 장수가 없습니다.</p>`;
  return top.map((g, i) => `<div class="ec-top-row">
      <span class="ec-top-rank">${i + 1}</span>
      <span class="ec-top-name">${esc(g.ko)}</span>
      <span class="ec-top-meta">${esc(g.rankKo || '')}${g.merit ? ` · 공적 ${fmt(g.merit)}` : ''}</span>
    </div>`).join('');
}

function chipsHTML(list, on, act, key) {
  return `<div class="hof-sorts">${list.map((x) => `<button class="pick-chip ${x.id === on ? 'on' : ''}" data-act="${act}" data-${key}="${esc(x.id)}">${esc(x.ko)}</button>`).join('')}</div>`;
}

/* 명예의 전당 목록 */
function renderHall() {
  const st = Hof.stats();
  const rows = Hof.list({ sort: hofSort });
  const best = st.best ? ` · 최고 ${esc(st.best.gradeMark)} ${esc(st.best.gradeKo)} ${st.best.score}점` : '';
  const head = `<div class="hof-sum">
      <b>${st.total}</b>회 기록 · 천하통일 <b>${st.victories}</b>회${best}
    </div>`;
  const listHTML = rows.length
    ? rows.map((r, i) => {
      const done = r.type === 'victory' ? `${r.year}년 ${r.month}월 통일` : `${r.year}년 ${r.month}월 종막`;
      return `<button class="hof-row ${r.type}" data-act="hof-detail" data-id="${esc(r.id)}">
        <span class="hof-rank">${i + 1}</span>
        <span class="hof-main">
          <span class="hof-title">${esc(r.scenarioName)} · ${esc(r.lordKo)}군</span>
          <span class="hof-meta">${done} · ${r.turns}턴 · ${esc(r.gradeMark)} ${esc(r.gradeKo)} ${r.score}점</span>
          <span class="hof-top">${r.top.length ? esc(r.top.join(' · ')) : '남은 장수 없음'}</span>
        </span>
        <span class="hof-badge ${r.type}">${esc(r.badge || r.endingKo)}</span>
      </button>`;
    }).join('')
    : `<p class="note" style="line-height:1.9">아직 기록이 없습니다. 한 회차를 마치면(천하통일·은퇴·멸망) 이 기기에 기록과 연표가 남습니다.</p>`;
  openSheet('명예의 전당', `${head}${chipsHTML(Hof.HOF_SORTS, hofSort, 'hof-sort', 'sort')}${listHTML}`);
}

/* 전당에서 한 판의 연표 상세 */
function renderHallDetail(id) {
  const r = Hof.detail(id);
  if (!r) { renderHall(); return; }
  hofDetailId = r.id;
  const c = r.chronicle;
  const span = c.span && c.span.label ? c.span.label : `${r.year}년 ${r.month}월`;
  openSheet(`${r.badge || r.endingKo} 연표`, `
    <div class="ec-detail-head ${r.type}">
      <span class="ec-detail-mark">${esc(r.mark)}</span>
      <div>
        <b>${esc(r.scenarioName)} · ${esc(r.lordKo)}군</b>
        <small>${esc(r.endingKo)} · ${esc(r.gradeMark)} ${esc(r.gradeKo)} ${r.score}점</small>
      </div>
    </div>
    <p class="end-text" style="text-align:left;margin:10px 0 12px">${esc(c.headline || '')}</p>
    <div class="end-stats">
      <div class="end-stat"><i>걸린 턴</i><b>${r.turns}턴</b></div>
      <div class="end-stat"><i>${r.type === 'victory' ? '통일' : '종막'}</i><b>${r.year}년 ${r.month}월</b></div>
      <div class="end-stat"><i>전투 승률</i><b>${r.winRate}%</b></div>
      <div class="end-stat"><i>명성 · 관직</i><b>${r.fame} · ${esc(r.office)}</b></div>
      <div class="end-stat"><i>보유 성</i><b>${r.cities} / ${(c.stats && c.stats.cityTotal) || 42}</b></div>
      <div class="end-stat"><i>휘하 장수</i><b>${r.generals}명</b></div>
    </div>
    <div class="ec-head">휘하 명장 TOP 3</div>
    ${topGeneralsHTML(c.topGenerals && c.topGenerals.length ? c.topGenerals : r.top.map((ko) => ({ ko })))}
    <div class="ec-head">연표<span>${esc(span)}</span></div>
    ${chronicleHTML(c)}
    <button class="btn big ghost" data-act="hof-back" style="margin-top:12px">목록으로</button>
  `);
}

function openHall() {
  sfx.click();
  hofSort = Hof.HOF_DEFAULT_SORT;
  hofDetailId = null;
  renderHall();
}

/* ---------- 엔딩 ---------- */
function showEnding() {
  if (!game || !game.gameOver) return;
  const c = E.endingChronicle(game);
  if (!c) return;
  const win = c.ending.type === 'victory';
  sfx[win ? 'win' : 'lose']();
  // 한 회차를 마치면 이 기기의 명예의 전당에 남는다(같은 판은 두 번 남지 않는다).
  // 화면을 다시 그릴 때도 처음에 남긴 안내를 그대로 보여 준다.
  const sig = Hof.signatureOf(game);
  if (!hofNote || hofNote.sig !== sig) {
    const saved = Hof.record(game);
    hofNote = {
      sig,
      text: saved && saved.ok
        ? `🏛 명예의 전당에 이 회차를 남겼습니다. (${saved.count}번째 기록)`
        : '🏛 이미 명예의 전당에 남아 있는 회차입니다.',
    };
  }
  const hofLine = hofNote.text;
  const st = c.stats;
  $('#end-wrap').innerHTML = `
    <div class="end-mark">${esc(c.ending.mark)}</div>
    <div class="end-scenario">${esc(c.scenario.name)} · ${esc(c.lord.ko)}군</div>
    <div class="end-title">${win ? '천하통일' : esc(c.ending.ko)}</div>
    <p class="end-text">${esc(c.headline)}</p>
    <div class="ec-grade">
      <b>${esc(c.grade.mark)} ${esc(c.grade.ko)}</b>
      <span>평가 ${c.grade.score}점</span>
      <small>${esc(c.grade.line)}</small>
    </div>
    <div class="end-stats">
      <div class="end-stat"><i>걸린 턴</i><b>${st.turns}턴</b></div>
      <div class="end-stat"><i>${win ? '통일' : '종막'} 연월</i><b>${st.year}년 ${st.month}월</b></div>
      <div class="end-stat"><i>전투 승률</i><b>${st.winRate}% <small>${st.battles}전 ${st.wins}승</small></b></div>
      <div class="end-stat"><i>명성 · 관직</i><b>${st.fame} · ${esc(st.office)}</b></div>
      <div class="end-stat"><i>보유 성</i><b>${st.cities} / ${st.cityTotal}</b></div>
      <div class="end-stat"><i>휘하 장수</i><b>${st.generals}명</b></div>
    </div>
    <div class="ec-head">휘하 명장 TOP 3</div>
    ${topGeneralsHTML(c.topGenerals)}
    <div class="ec-head">연표<span>${esc(c.span.label)} · ${c.span.turns}턴</span></div>
    ${chronicleHTML(c)}
    <p class="end-hof">${hofLine}</p>
    <button class="btn big" data-act="hof-open" style="margin-bottom:8px">🏛 명예의 전당</button>
    <button class="btn big ghost" data-act="to-title" style="margin-bottom:8px">타이틀로</button>
    <button class="btn big ghost" data-act="new">새 게임</button>
  `;
  show('scr-end');
}

/* ---------- 이벤트 ---------- */
function onClick(e) {
  if (Date.now() < suppressClickUntil) { e.preventDefault(); e.stopPropagation(); return; }
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  switch (act) {
    case 'new': sfx.click(); game = null; renderScenarios(); show('scr-scenario'); break;
    case 'continue': {
      const raw = localStorage.getItem(KEYS.auto);
      if (!raw) { toast('이어할 기록이 없습니다.'); break; }
      doLoad('auto');
      break;
    }
    case 'load': openLoad(); break;
    case 'mute': {
      sound.toggleMute();
      syncMuteIcons();
      if (!sound.settings().muted && !bgm.isPlaying()) bgm.play('peace');
      break;
    }
    case 'sound': openSoundSheet(); break;
    case 'snd-mute': {
      sound.toggleMute();
      syncMuteIcons();
      if (!sound.settings().muted && !bgm.isPlaying()) bgm.play('peace');
      openSoundSheet();
      break;
    }
    case 'snd-theme': {
      const name = el.dataset.theme;
      if (sound.settings().muted) { sound.setMuted(false); syncMuteIcons(); }
      bgm.play(name);
      openSoundSheet();
      break;
    }
    case 'back-title': refreshContinue(); show('scr-title'); drawTitleArt(); break;
    case 'back-scenario': renderScenarios(); show('scr-scenario'); break;
    case 'pick-scenario': renderLords(el.dataset.id); show('scr-lord'); break;
    case 'pick-lord': startGame(el.dataset.sc, el.dataset.id); break;
    case 'open-custom': openCustomScreen(el.dataset.sc || (currentScenario && currentScenario.id) || SCENARIOS[0].id); break;
    case 'cst-scenario': customDraft.scenarioId = el.dataset.v; renderCustomBody(); break;
    case 'cst-mark': customDraft.mark = el.dataset.v; renderCustomBody(); break;
    case 'cst-color': customDraft.color = el.dataset.v; renderCustomBody(); break;
    case 'cst-style': customDraft.style[el.dataset.k] = Number(el.dataset.v); renderCustomBody(); break;
    case 'cst-stat': adjustCustomStat(el.dataset.k, Number(el.dataset.d)); break;
    case 'cst-dice': {
      const dice = E.rollCustomDice();
      Object.assign(customDraft, customDiceFields(dice));
      renderCustomBody();
      if (dice.legend) {
        sfx.ok();
        toast(`✨ 전설 탄생! 능력치 총합 ${dice.total} — 100번 중 1번의 대박입니다.`, 3200);
      } else sfx.click();
      break;
    }
    case 'cst-skill': customDraft.skill = el.dataset.v; renderCustomBody(); break;
    case 'cst-arms': customDraft.arms = el.dataset.v; renderCustomBody(); break;
    case 'cst-retinue': customDraft.retinue = Number(el.dataset.v); renderCustomBody(); break;
    case 'cst-start': startCustomGame(); break;
    case 'jump-region': {
      closeSheet();
      if (el.dataset.region === '__mine') {
        const mine = E.factionCities(game, game.playerId);
        if (mine.length) { cityPanelOpen = true; selectedCity = mine[0].id; mapView.focusCity(selectedCity); mapView.setSelected(selectedCity); renderCityPanel(); }
        else if (E.wanderingOf(game)) { mapView.focusCity(E.wanderingOf(game).at); toast('방랑군이 머무는 곳으로 지도를 옮겼습니다.'); }
      } else {
        mapView.focusRegion(el.dataset.region);
      }
      break;
    }
    case 'region-menu': sfx.click(); openRegionMenu(); break;
    case 'capital-info': sfx.click(); openCapitalSheet(selectedCity); break;
    case 'capital-open': sfx.click(); openCapitalSheet(el.dataset.city || selectedCity); break;
    case 'capital-do': doCapitalMove(el.dataset.city); break;
    case 'wander-move-open': sfx.click(); openWanderMoveSheet(); break;
    case 'wander-move': doWanderMove(el.dataset.city); break;
    case 'wander-recruit': doWanderRecruit(); break;
    case 'wander-attack-open': sfx.click(); openWanderAttackSheet(); break;
    case 'wander-banner': doWanderBanner(el.dataset.city); break;
    case 'wander-raid': doWanderRaid(el.dataset.city); break;
    case 'wander-shelter-open': sfx.click(); openWanderShelterSheet(); break;
    case 'wander-shelter': doWanderShelter(el.dataset.fid); break;
    case 'wander-retire-open': sfx.click(); openWanderRetireSheet(); break;
    case 'wander-retire': doWanderRetire(); break;
    case 'wander-revive': doWanderRevive(); break;
    case 'wander-decline': doWanderDecline(); break;
    case 'ad-supply': sfx.click(); openAdSupply(); break;
    case 'ad-supply-go': watchAdSupply(); break;
    case 'diplomacy': openDiplomacy(); break;
    case 'diplo-act': doDiplomacy(el.dataset.kind, el.dataset.fid); break;
    case 'joint-open': openJointSheet(el.dataset.fid); break;
    case 'joint-do': doJointAttack(el.dataset.fid, el.dataset.tcity); break;
    case 'coalition-open': openCoalitionSheet(el.dataset.fid); break;
    case 'coalition-do': doCoalition(el.dataset.fid, el.dataset.tcity); break;
    case 'plot-city': openPlotSheet(el.dataset.city, null); break;
    case 'plot-to': plotDraft.toCityId = el.dataset.city; renderPlotSheet(); sfx.click(); break;
    case 'plot-kind': plotDraft.kind = el.dataset.kind; renderPlotSheet(); sfx.click(); break;
    case 'plot-from': plotDraft.fromCityId = el.dataset.city; plotDraft.gid = bestIntIn(el.dataset.city); renderPlotSheet(); sfx.click(); break;
    case 'plot-gen': plotDraft.gid = el.dataset.officer; renderPlotSheet(); sfx.click(); break;
    case 'plot-go': doPlot(); break;
    case 'march-reinforce': {
      const id = el.dataset.city;
      const i = pendingSetup.reinforce.indexOf(id);
      if (i >= 0) pendingSetup.reinforce.splice(i, 1);
      else if (pendingSetup.reinforce.length < E.REINFORCE_MAX) pendingSetup.reinforce.push(id);
      else { toast(`원군은 ${E.REINFORCE_MAX}부대까지 함께 갈 수 있습니다.`); sfx.fail(); }
      $('#sheet-body').innerHTML = marchSheetHTML();
      sfx.click();
      break;
    }
    case 'event-go': doEvent(el.dataset.id); break;
    case 'gen-detail': openGeneralDetail(el.dataset.gid); break;
    case 'open-tournament': openTournamentSheet(); break;
    case 'tour-treasure': tourTreasure = el.dataset.tid; openTournamentSheet(); sfx.click(); break;
    case 'tour-reward': doTournamentReward(el.dataset.kind); break;
    case 'promo-ok': closeSheet(); break;
    case 'open-event': openEventSheet(); break;
    case 'open-reports': sfx.click(); openReports(); break;
    case 'city-toggle': cityPanelOpen = !cityPanelOpen; cityCmdGroup = null; sfx.click(); renderCityPanel(); break;
    case 'cmd-group': {
      const g = el.dataset.group;
      cityCmdGroup = cityCmdGroup === g ? null : g;
      sfx.click();
      syncCmdPopover();
      break;
    }
    case 'city-prev': cityCmdGroup = null; stepCity(-1); break;
    case 'city-next': cityCmdGroup = null; stepCity(1); break;
    case 'zoom-in': mapView.zoomBy(1.25); break;
    case 'zoom-out': mapView.zoomBy(0.8); break;
    case 'zoom-reset': mapView.resetView(); break;
    case 'endturn': cityCmdGroup = null; syncCmdPopover(); endTurn(); break;
    case 'close-city': selectedCity = null; cityPanelOpen = false; cityCmdGroup = null; mapView.setSelected(null); renderCityPanel(); break;
    case 'cmd': {
      const cmd = el.dataset.cmd;
      cityCmdGroup = null;
      syncCmdPopover();
      if (cmd === 'move') openMoveSheet(el.dataset.city);
      else if (cmd === 'talk') openTalkSheet(el.dataset.city);
      else if (cmd === 'plot') openPlotSheet(null, el.dataset.city);
      else if (cmd === 'trade') openTradeSheet(el.dataset.city);
      else if (cmd === 'learn') openFormationLearnSheet(el.dataset.city);
      else if (cmd === 'focus') openFocusSearchSheet(el.dataset.city);
      else openCommandSheet(cmd, el.dataset.city);
      break;
    }
    /* 진형 전수 */
    case 'learn-form': learnDraft.formId = el.dataset.form; renderFormationLearnSheet(); sfx.click(); break;
    case 'learn-do': doLearnFormation(el.dataset.officer); break;
    /* 교역 · 특수 · 보물 · 참모 · 정보 */
    case 'trade': doTrade(el.dataset.kind, Number(el.dataset.amount)); break;
    case 'trade-open': openTradeSheet(specialCity || selectedCity); break;
    case 'special-menu': openSpecialSheet(el.dataset.city || null); break;
    case 'special': doSpecial(el.dataset.kind); break;
    case 'special-city': specialCity = el.dataset.city; renderSpecialSheet(); sfx.click(); break;
    case 'treasures': openTreasureSheet(); break;
    case 'treasure-pick': openTreasurePick(el.dataset.tid); break;
    case 'treasure-award': doTreasureAward(el.dataset.tid, el.dataset.gid); break;
    case 'treasure-revoke': doTreasureRevoke(el.dataset.tid); break;
    case 'advisor': cityCmdGroup = null; syncCmdPopover(); openAdvisorSheet(); break;
    /* 군사 브리핑 · 자동 내정 */
    case 'briefing': cityCmdGroup = null; syncCmdPopover(); openBriefingSheet(); break;
    case 'brief-go': doBriefAction(el.dataset.id); break;
    case 'autodev': cityCmdGroup = null; syncCmdPopover(); openAutoDevSheet(el.dataset.city || null); break;
    case 'autodev-all': doAutoDevAll(el.dataset.policy); break;
    case 'autodev-city': doAutoDevCity(el.dataset.city, el.dataset.policy); break;
    case 'autodev-run': doAutoDevRun(); break;
    case 'autodev-turnend': doAutoDevTurnEnd(); break;
    case 'promote-open': cityCmdGroup = null; syncCmdPopover(); openPromoteSheet(); break;
    case 'promote-do': doPromote(el.dataset.officer); break;
    case 'advisor-pick': doAdvisorPick(el.dataset.gid); break;
    case 'info': openInfoSheet(); break;
    case 'info-tab': infoTab = el.dataset.tab; renderInfoSheet(); sfx.click(); break;
    case 'info-scope': infoScope = el.dataset.scope; renderInfoSheet(); sfx.click(); break;
    /* 열전 도감 — 회차를 넘어 남는 수집 기록 */
    case 'codex': cityCmdGroup = null; syncCmdPopover(); openCodexSheet(el.dataset.tab || null); break;
    case 'codex-tab': codexTab = el.dataset.tab === 'treasures' ? 'treasures' : 'generals'; codexFilter.limit = CODEX_PAGE; renderCodexSheet(true); sfx.click(); break;
    case 'codex-fac': codexFilter.fac = el.dataset.fac; codexFilter.limit = CODEX_PAGE; renderCodexSheet(true); sfx.click(); break;
    case 'codex-arms': codexFilter.arms = el.dataset.arms; codexFilter.limit = CODEX_PAGE; renderCodexSheet(true); sfx.click(); break;
    case 'codex-got': codexFilter.got = el.dataset.got; codexFilter.limit = CODEX_PAGE; renderCodexSheet(true); sfx.click(); break;
    case 'codex-tgot': codexFilter.tgot = el.dataset.tgot; renderCodexSheet(true); sfx.click(); break;
    case 'codex-more': codexFilter.limit += CODEX_PAGE; renderCodexSheet(true); sfx.click(); break;
    case 'codex-gen': openCodexGeneral(el.dataset.gid); break;
    case 'codex-treasure': openCodexTreasure(el.dataset.tid); break;
    case 'codex-back': renderCodexSheet(); sfx.click(); break;
    /* 명예의 전당 — 엔딩 기록과 연표 상세 */
    case 'hof-open': cityCmdGroup = null; syncCmdPopover(); openHall(); break;
    case 'hof-sort': hofSort = el.dataset.sort || Hof.HOF_DEFAULT_SORT; renderHall(); sfx.click(); break;
    case 'hof-detail': renderHallDetail(el.dataset.id); sfx.click(); break;
    case 'hof-back': renderHall(); sfx.click(); break;
    /* 영웅전 — 비동기 유저 군단 */
    case 'legion': cityCmdGroup = null; syncCmdPopover(); openLegionSheet('mine'); break;
    case 'legion-view': legionView = el.dataset.view || 'mine'; renderLegionSheet(); sfx.click(); loadLegionView(); break;
    case 'legion-register': openLegionRegister(); break;
    case 'legion-city': if (legionDraft) { legionDraft.cityId = el.dataset.city; const inp = $('#lg-nick'); if (inp) legionDraft.nickname = inp.value; renderLegionRegister(); sfx.click(); } break;
    case 'legion-save': doLegionSave(); break;
    case 'legion-reload': legionCache.list = null; legionCache.at = 0; loadLegionList(true); sfx.click(); break;
    case 'legion-foe': openLegionFoe(el.dataset.id); break;
    case 'legion-go': {
      const foe = legionFoeById(el.dataset.id);
      if (foe) startLegionBattle('expedition', foe);
      break;
    }
    case 'legion-defense': {
      const p = legionOfGame().pendingInvasion;
      const foe = p && p.foe ? p.foe : legionFoeById(el.dataset.id);
      if (foe) startLegionBattle('invasion', foe);
      break;
    }
    case 'legion-hold': doSiegeHold(); break;
    case 'legion-week-reload': loadLegionWeekly(true); sfx.click(); break;
    case 'legion-revenge-reload': loadLegionRevenge(true); sfx.click(); break;
    case 'legion-revenge': openLegionRevengeSheet(el.dataset.id); break;
    case 'legion-revenge-go': {
      const rec = legionRevengePick;
      if (rec) startLegionBattle('expedition', rec.foe, { revenge: true });
      break;
    }
    case 'legion-invasion-open': {
      const p = legionOfGame().pendingInvasion;
      if (p && p.foe) openInvasionSheet(p.foe, p.offline);
      break;
    }
    case 'info-city': {
      const cid = el.dataset.city;
      closeSheet();
      cityPanelOpen = true;
      selectedCity = cid;
      if (mapView) { mapView.setSelected(cid); mapView.focusCity(cid); }
      renderCityPanel();
      sfx.select();
      break;
    }
    case 'deleg': {
      const res = E.setDelegation(game, selectedCity, el.dataset.mode);
      if (!res.ok) { sfx.fail(); toast(res.msg); break; }
      sfx.ok(); toast(res.msg, 2000);
      renderGame(); autoSave();
      break;
    }
    case 'mv-gen': toggleMoveGeneral(el.dataset.officer); break;
    case 'mv-dest': moveDraft.toCityId = el.dataset.city; renderMoveSheet(); sfx.click(); break;
    case 'mv-go': doMoveGenerals(); break;
    case 'talk-go': doTalk(el.dataset.officer); break;
    case 'talk-more': renderTalkSheet(); break;
    case 'do-command': doCommand(sheetCommandType, el.dataset.officer, sheetCityId); break;
    case 'focus-do': doFocusSearch(el.dataset.city, el.dataset.gid); break;
    case 'do-hire': doHire(sheetCityId, el.dataset.officer); break;
    case 'befriend': doBefriend(el.dataset.gid || el.dataset.officer); break;
    case 'do-reward': doReward(sheetCityId, el.dataset.officer); break;
    case 'tr-target': {
      uiState.trTarget = el.dataset.city;
      $$('#tr-targets .pick-chip').forEach((b) => b.classList.toggle('on', b.dataset.city === el.dataset.city));
      syncTransportTarget();
      break;
    }
    case 'tr-gold+': case 'tr-gold-': case 'tr-food+': case 'tr-food-': case 'tr-troop+': case 'tr-troop-': adjustTransport(act); break;
    case 'do-transport': doTransport(el.dataset.officer); break;
    case 'march': pendingSetup = null; cityCmdGroup = null; syncCmdPopover(); openMarchSheet(el.dataset.city); break;
    case 'march-fronts': cityCmdGroup = null; syncCmdPopover(); openMarchFrontsSheet(el.dataset.city); break;
    /* 부대 편성 */
    case 'army-reorg': cityCmdGroup = null; syncCmdPopover(); openArmySheet(el.dataset.city); break;
    case 'reorg-arm': doChangeArm(el.dataset.gid, el.dataset.arm); break;
    case 'reorg-step': {
      if (!reorgDraft) break;
      const cur = reorgDraft.values[el.dataset.gid] || 0;
      reorgSet(el.dataset.gid, cur + Number(el.dataset.delta || 0));
      renderArmySheet();
      sfx.click();
      break;
    }
    case 'reorg-max': {
      if (!reorgDraft) break;
      const row = reorgRows().find((r) => r.gid === el.dataset.gid);
      if (row) reorgSet(el.dataset.gid, row.cap);
      renderArmySheet();
      sfx.click();
      break;
    }
    case 'reorg-zero': if (reorgDraft) { reorgSet(el.dataset.gid, 0); renderArmySheet(); sfx.click(); } break;
    case 'reorg-plan': {
      if (!reorgDraft) break;
      const plan = E.reorgPlan(game, reorgDraft.cityId, el.dataset.mode);
      reorgDraft.values = Object.fromEntries(Object.entries(plan));
      renderArmySheet();
      sfx.click();
      break;
    }
    case 'reorg-save': doReorgSave(); break;
    case 'attack-enemy': openAttackEnemySheet(el.dataset.city); break;
    case 'march-from': openMarchSheet(el.dataset.city, el.dataset.to); break;
    case 'march-target': pendingSetup.targetId = el.dataset.city; $('#sheet-body').innerHTML = marchSheetHTML(); break;
    case 'march-gen': {
      const id = el.dataset.officer;
      const idx = pendingSetup.generals.indexOf(id);
      if (idx >= 0) pendingSetup.generals.splice(idx, 1);
      else if (pendingSetup.generals.length < 5) pendingSetup.generals.push(id);
      $('#sheet-body').innerHTML = marchSheetHTML();
      break;
    }
    case 'march-ratio+': case 'march-ratio-': {
      const inp = $('#march-ratio');
      let v = parseInt(inp.value, 10) || 100;
      v = act === 'march-ratio+' ? Math.min(100, v + 10) : Math.max(20, v - 10);
      pendingSetup.ratio = v / 100;
      $('#sheet-body').innerHTML = marchSheetHTML();
      break;
    }
    case 'march-form': {
      pendingSetup.forms[el.dataset.officer] = el.dataset.form;
      pendingSetup.focus = el.dataset.officer;
      $('#sheet-body').innerHTML = marchSheetHTML();
      sfx.click();
      break;
    }
    case 'march-go': startPlayerBattle(); break;
    case 'sheet-close':
      // 일기토 도발은 답을 받아야 적의 차례가 이어진다 — 배경·✕로 닫히지 않게 한다
      if (pendingProvoke) { toast('일기토 도발에 답해 주세요.', 1600); break; }
      // 전투 결과 창 — ✕·배경으로 닫아도 전장에 갇히지 않고 전투를 마친다
      if (battle && lastBattleResult) { closeBattle(); break; }
      // 달의 소식·대회는 선택지가 있다 — ✕는 '나중에'(군의 메뉴에서 다시 열 수 있다)로 둔다
      pendingBattleEvent = null;   // 돌발 이벤트를 그냥 닫으면 다음 기회를 막지 않는다
      const closedTitle = $('#sheet-title').textContent || '';
      if (prisonerSheetOpen) closePrisonerSheet(); else closeSheet();
      if (closedTitle.includes('달의 소식') && game && game.pendingEvent) {
        toast('이번 달 소식은 ☰ 군의 → 달의 소식에서 다시 열 수 있습니다.', 2400);
      } else if (closedTitle.includes('대회') && game && game.pendingTournament) {
        toast('이달의 대회는 ☰ 군의 → 이달의 대회에서 다시 열 수 있습니다.', 2400);
      }
      // 미적 둔 습격 안내가 있으면 전투·시트를 닫은 김에 띄운다(습격 창을 스스로 닫았을 때는 띄우지 않는다)
      if (closedTitle !== '국경에 적이 나타났습니다') setTimeout(showPendingInvasion, 400);
      // 시트를 닫으면 남은 달의 소식·브리핑이 있는지 다시 본다(이미 한 번 띄운 것은 플래그로 걸러진다)
      setTimeout(queueGameNotice, 420);
      maybeDelegatedTurn();   // 시트를 닫았으면 위임 지휘를 이어 간다
      break;
    case 'diplo-open': {
      const fid = el.dataset.fid;
      diploTarget = diploTarget === fid ? null : fid;
      diploConfirm = null;
      sfx.click();
      renderDiplomacySheet();
      break;
    }
    case 'menu': openMenu(); break;
    /* 첫걸음 — 접기·닫기·다시 열기 */
    case 'ob-fold': {
      const v = E.onboardingView(game);
      E.onboardingFold(game, !v.folded);
      sfx.click();
      renderGame(); autoSave();
      break;
    }
    case 'ob-skip': {
      if (!E.onboardingSkip(game)) { toast('첫걸음 안내는 이미 끝났습니다.'); break; }
      sfx.click();
      renderGame(); autoSave();
      toast('첫걸음 안내를 닫았습니다 — ☰ 군의 → 첫걸음 안내에서 다시 볼 수 있어요.', 2800);
      break;
    }
    case 'ob-open': {
      closeSheet();
      if (E.onboardingReopen(game)) { sfx.click(); renderGame(); autoSave(); toast('첫걸음 — 남은 단계를 이어서 채워 보세요.', 2200); }
      else toast('첫걸음 안내는 이미 끝났습니다.');
      break;
    }
    case 'open-load': openLoad(); break;
    case 'open-rank': openRank(); break;
    case 'history-record': openInfoSheet('history'); break;
    case 'open-help': openHelp(); break;
    case 'legal-privacy': openLegal('privacy'); break;
    case 'legal-terms': openLegal('terms'); break;
    case 'account-delete-open': openDeleteAccount(); break;
    case 'account-delete-go': doDeleteAccount(); break;
    case 'save-slot': {
      const slot = el.dataset.slot;
      try {
        localStorage.setItem(KEYS.slot(slot), E.serialize(game));
        Cloud.noteSaved(slot);
        toast(Cloud.state().signedIn ? `슬롯 ${slot}에 저장했습니다 · 클라우드로도 올립니다.` : `슬롯 ${slot}에 저장했습니다.`);
        sfx.ok();
      } catch (err) { toast('저장 실패'); }
      break;
    }
    case 'do-load': doLoad(el.dataset.slot); break;
    case 'to-title': closeSheet(); $('#duel').classList.add('hidden'); refreshContinue(); show('scr-title'); drawTitleArt(); break;
    case 'new-game': break;
    /* 전투 */
    case 'bt-select': {
      const u = battle.units.find((x) => x.id === el.dataset.unit);
      if (u) { battleSel = u; battleMode = null; renderBattle(); }
      break;
    }
    case 'bt-move': battleMode = 'move'; renderBattle(); break;
    case 'bt-attack': battleMode = 'attack'; renderBattle(); break;
    case 'bt-tactic': {
      const opts = B.tacticOptions(battle, battleSel);
      openSheet('계략 선택', `<p class="note">지력·매력에 따라 성공률이 달라집니다. 수계는 물, 낙석은 산에 닿은 적에게만 통합니다.</p>
        <div class="tactic-grid">${opts.map((o) => `<button class="btn tc-btn" data-act="bt-tactic-kind" data-kind="${o.kind}" ${o.blocked ? 'disabled' : ''}>
          <b>${o.ko}</b><em>성공률 ${Math.round(o.rate * 100)}%</em><small>${o.blocked || (o.terrain ? (o.terrain === 'water' ? '물에 닿은 적' : '산에 닿은 적') : o.ally ? '아군 부대' : '적 부대')}</small>
        </button>`).join('')}</div>`);
      break;
    }
    case 'bt-tactic-kind': {
      battleMode = 'tactic:' + el.dataset.kind;
      closeSheet();
      toast(el.dataset.kind === 'rally' || el.dataset.kind === 'heal' ? '아군 부대를 고르세요' : '적 부대를 고르세요', 1200);
      renderBattle();
      break;
    }
    case 'bt-duel': {
      const opts = B.duelOptions(battle, battleSel);
      openSheet('일기토 상대', opts.map((u) => {
        const t = gd(u.gid);
        return `<button class="officer-row" data-act="bt-duel-go" data-unit="${u.id}">
          <img src="${portraitURL(u.gid, t, 40, '#8c2f24')}" alt="" />
          <div class="or-main"><div class="or-name">${t.ko}</div>
          <div class="or-stats"><span>무력 <b>${t.war}</b></span><span>병력 <b>${fmt(u.troops)}</b></span><span>사기 <b>${Math.round(u.morale)}</b></span></div></div>
          <div class="or-go">일기토</div></button>`;
      }).join(''));
      break;
    }
    case 'bt-duel-go': {
      const target = battle.units.find((u) => u.id === el.dataset.unit);
      closeSheet();
      openDuel(target);
      break;
    }
    case 'duel-act': duelAct(el.dataset.a); break;
    case 'duel-close': closeDuel(); break;
    case 'provoke-accept': acceptProvoke(); break;
    case 'provoke-decline': declineProvoke(); break;
    case 'battle-event-go': doBattleEvent(el.dataset.id); break;
    case 'bt-wait': if (battleSel) { B.endUnit(battleSel); battleMode = null; renderBattle(); maybeDelegatedTurn(); } break;
    case 'bt-speed': setBattleSpeed(Number(el.dataset.speed)); break;
    case 'bt-delegate': toggleDelegation(); break;
    case 'bt-trait': setDelegateTrait(el.dataset.trait); break;
    case 'bt-auto': openAutoFinishSheet(); break;
    case 'bt-auto-go': doAutoFinish(); break;
    case 'bt-guide-toggle': battleGuideOpen = !battleGuideOpen; sfx.click(); renderBattle(); break;
    case 'bt-weather': openWeatherSheet(); break;
    case 'bt-ter-close': battleTileSel = null; sfx.click(); renderBattle(); break;
    case 'bt-next': playerNext(); break;
    case 'bt-all': allOut(); break;
    case 'bt-retreat': retreat(); break;
    case 'bt-close': closeBattle(); break;
    case 'prisoner-recruit': prisonerAct('recruit', el.dataset.gid); break;
    case 'prisoner-release': prisonerAct('release', el.dataset.gid); break;
    case 'prisoner-execute': prisonerAct('execute', el.dataset.gid); break;
    case 'prisoner-done': closePrisonerSheet(); break;
    default: break;
  }
}

function adjustTransport(act) {
  const goldInp = $('#tr-gold'), foodInp = $('#tr-food'), troopInp = $('#tr-troop');
  const cityId = sheetCityId;
  if (act === 'tr-gold+') uiState.trGold = Math.min(game.cities[cityId].gold, uiState.trGold + 500);
  if (act === 'tr-gold-') uiState.trGold = Math.max(0, uiState.trGold - 500);
  if (act === 'tr-food+') uiState.trFood = Math.min(game.cities[cityId].food, uiState.trFood + 1000);
  if (act === 'tr-food-') uiState.trFood = Math.max(0, uiState.trFood - 1000);
  if (act === 'tr-troop+' || act === 'tr-troop-') {
    const maxTroops = parseInt(troopInp?.max || '0', 10) || 0;
    uiState.trTroops = act === 'tr-troop+'
      ? Math.min(maxTroops, uiState.trTroops + 500)
      : Math.max(0, uiState.trTroops - 500);
  }
  if (goldInp) goldInp.value = uiState.trGold;
  if (foodInp) foodInp.value = uiState.trFood;
  if (troopInp) troopInp.value = uiState.trTroops;
}

function doTransport(officerId) {
  const cityId = sheetCityId;
  const gold = parseInt($('#tr-gold')?.value || '0', 10) || 0;
  const food = parseInt($('#tr-food')?.value || '0', 10) || 0;
  const troops = parseInt($('#tr-troop')?.value || '0', 10) || 0;
  const res = E.runCommand(game, 'transport', { cityId, officerId, targetCityId: uiState.trTarget, gold, food, troops });
  closeSheet();
  if (res.ok) { sfx.ok(); toast(res.msg, 3000); } else { sfx.fail(); toast(res.msg, 2800); }
  renderGame(); autoSave();
}

/* ---------- 부트 ---------- */
export function boot() {
  syncMuteIcons();
  // 첫 손가락 접촉에서 오디오를 열고 평시 테마를 시작한다(iOS 정책)
  const startMusic = () => {
    sound.unlock();
    if (!sound.settings().muted && !bgm.isPlaying()) bgm.play('peace');
    document.removeEventListener('pointerdown', startMusic, true);
    document.removeEventListener('keydown', startMusic, true);
  };
  document.addEventListener('pointerdown', startMusic, true);
  document.addEventListener('keydown', startMusic, true);
  document.addEventListener('input', onSoundInput);
  // 전투 배속·위임 성향은 지난번 설정을 그대로 이어 받는다
  battleSpeed = B.loadBattleSpeed(battleStore());
  const savedDelegate = B.loadDelegate(battleStore());
  delegateOn = savedDelegate.on;
  delegateTrait = savedDelegate.trait;
  document.addEventListener('click', onClick);
  document.addEventListener('pointerdown', onDocPointerDown, true);
  document.addEventListener('input', onCustomInput);
  document.addEventListener('change', onCustomInput);
  bindCityPanelSwipe();
  refreshContinue();
  $('#map') && $('#map').addEventListener('pointerdown', () => sfx.unlock(), { once: true });
  const bc = $('#battle-canvas');
  bc && bc.addEventListener('click', (e) => { if (battle) battleTap(e.clientX, e.clientY); });
  window.addEventListener('resize', () => {
    if (mapView) mapView.resize();
    if (!$('#scr-battle').classList.contains('hidden')) resizeBattleCanvas();
    if (!$('#scr-title').classList.contains('hidden')) drawTitleArt();
    fitResValues();
    placeCmdPopover();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeSheet();
      // ✕·배경으로 닫을 때와 같게 — 남은 달의 소식·브리핑이 있으면 이어서 띄운다(전투 중에는 두었다)
      if (!battle) setTimeout(queueGameNotice, 420);
    }
  });
  renderScenarios();
  show('scr-title');
  drawTitleArt();
  Cloud.mount($('#title-account'));
  window.addEventListener('samguk-sync-signed-in', (e) => {
    const nm = (e && e.detail && e.detail.name) || '';
    toast(`${nm} 님으로 로그인했습니다. 저장을 동기화합니다.`, 2600);
  });
  Cloud.start({
    onStatus: () => { const b = $('#btn-continue'); if (b) b.disabled = !localStorage.getItem(KEYS.auto); },
    onDeleteRequest: () => openDeleteAccount(),
    onApplied: () => {
      const b = $('#btn-continue');
      if (b) b.disabled = !localStorage.getItem(KEYS.auto);
      drawTitleArt();
    },
    onSignedIn: ({ name }) => toast(`${name} 님으로 로그인했습니다. 저장을 동기화합니다.`, 2600),
  }).then((res) => {
    if (res && Cloud.state().signedIn && !$('#scr-title').classList.contains('hidden')) {
      toast('☁ 클라우드 저장과 동기화했습니다.', 1800);
    }
  });
  setTimeout(drawTitleArt, 100);
  setTimeout(() => { if (!$('#scr-title').classList.contains('hidden')) drawTitleArt(); }, 500);

  // Paperlogy 는 self-host 라도 첫 페인트 전에 도착하지 않을 수 있다.
  // 캔버스 글자가 대체 폰트로 굳지 않도록, 폰트가 준비되면 한 번 더 그린다.
  if (document.fonts) {
    const refreshFonts = () => {
      if (mapView && mapView.render) mapView.render();
      if (!$('#scr-title').classList.contains('hidden')) drawTitleArt();
    };
    Promise.all([
      document.fonts.load('500 16px "Paperlogy"'),
      document.fonts.load('700 16px "Paperlogy"'),
    ]).then(refreshFonts).catch(() => {});
    if (document.fonts.ready) document.fonts.ready.then(refreshFonts).catch(() => {});
  }
}

export { game };
