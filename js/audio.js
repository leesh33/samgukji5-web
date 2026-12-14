/* 소리 — Web Audio API로 그때그때 합성한다. 음원 파일이 없으니 배포 용량은 0.
   · 효과음: 버튼 탭·선택·성공·실패·출진 함성·검격·화살·성 함락·턴 종료 북·연의/승급 징
   · 배경 음악: 평시(내정)·전투(긴장)·승리 팡파르 — 짧은 악절을 이어 붙여 계속 돈다
   · 설정: 음소거 · 배경 음악 볼륨 · 효과음 볼륨을 브라우저에 기억한다
   · iOS Safari: 첫 손가락 접촉에서 오디오를 열고, 화면이 가려지면 스스로 멈춘다 */

export const SOUND_KEYS = { muted: 'samguk5.muted', bgm: 'samguk5.bgm', sfx: 'samguk5.sfxvol' };
export const SOUND_DEFAULTS = { muted: false, bgm: 0.55, sfx: 0.8 };

const clamp01 = (v) => (typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);
export function volumeCurve(v) { return Math.pow(clamp01(v), 1.5); }

function store() {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; }
}

/* 저장된 설정 읽기 — 값이 깨져 있으면 기본값 */
export function readSoundSettings(s) {
  const out = { ...SOUND_DEFAULTS };
  if (!s || typeof s.getItem !== 'function') return out;
  try {
    out.muted = s.getItem(SOUND_KEYS.muted) === '1';
    const b = parseFloat(s.getItem(SOUND_KEYS.bgm));
    if (isFinite(b)) out.bgm = clamp01(b);
    const f = parseFloat(s.getItem(SOUND_KEYS.sfx));
    if (isFinite(f)) out.sfx = clamp01(f);
  } catch (e) { /* 저장소를 못 쓰는 브라우저 */ }
  return out;
}

export function writeSoundSettings(s, v) {
  if (!s || typeof s.setItem !== 'function') return;
  try {
    s.setItem(SOUND_KEYS.muted, v.muted ? '1' : '0');
    s.setItem(SOUND_KEYS.bgm, String(Math.round(clamp01(v.bgm) * 100) / 100));
    s.setItem(SOUND_KEYS.sfx, String(Math.round(clamp01(v.sfx) * 100) / 100));
  } catch (e) { /* noop */ }
}

const settings = readSoundSettings(store());

/* ---------- 테마 악보 ----------
   음이름 대신 주파수(Hz)를 쓴다. 한 칸 = 8분음표. 0은 쉼표. */
const N = {
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0,
  C2: 65.41, D2: 73.42, E2: 82.41, F2: 87.31, G2: 98.0, A2: 110.0,
};

export const THEMES = {
  peace: {
    ko: '평시',
    bpm: 80,
    melody: [
      [0, N.A4, 1], [2, N.C5, 1], [3, N.D5, 1], [4, N.E5, 2], [6, N.D5, 1], [7, N.C5, 1],
      [8, N.A4, 2], [10, N.G4, 1], [11, N.A4, 1], [12, N.C5, 3], [15, 0, 1],
      [16, N.D5, 1], [17, N.E5, 1], [18, N.G5, 2], [20, N.E5, 1], [21, N.D5, 1],
      [22, N.C5, 2], [24, N.A4, 2], [26, N.G4, 1], [27, N.E4, 1], [28, N.D4, 4],
    ],
    bass: [
      [0, N.A2, 4], [4, N.F2, 4], [8, N.C3, 4], [12, N.G2, 4],
      [16, N.F2, 4], [20, N.C3, 4], [24, N.G2, 4], [28, N.A2, 4],
    ],
    pad: [
      [0, N.A3, 8], [8, N.F3, 8], [16, N.G3, 8], [24, N.E3, 8],
    ],
    drums: [[0, 0.28], [8, 0.2], [16, 0.26], [24, 0.2]],
  },
  battle: {
    ko: '전투',
    bpm: 132,
    melody: [
      [0, N.D4, 1], [1, N.D4, 1], [2, N.F4, 2], [4, N.D4, 1], [5, N.C4, 1], [6, N.D4, 2],
      [8, N.A4, 2], [10, N.G4, 1], [11, N.F4, 1], [12, N.E4, 2], [14, N.D4, 2],
      [16, N.D4, 1], [17, N.D4, 1], [18, N.F4, 2], [20, N.G4, 2], [22, N.A4, 2],
      [24, N.F4, 2], [26, N.E4, 2], [28, N.D4, 4],
    ],
    bass: [
      [0, N.D2, 2], [2, N.D2, 2], [4, N.A2, 2], [6, N.D2, 2],
      [8, N.F2, 2], [10, N.F2, 2], [12, N.C3, 2], [14, N.A2, 2],
      [16, N.D2, 2], [18, N.D2, 2], [20, N.G2, 2], [22, N.G2, 2],
      [24, N.F2, 2], [26, N.C3, 2], [28, N.D2, 4],
    ],
    pad: [[0, N.D3, 8], [8, N.F3, 8], [16, N.A3, 8], [24, N.C3, 8]],
    drums: [
      [0, 0.55], [3, 0.3], [4, 0.45], [7, 0.3], [8, 0.55], [11, 0.32], [12, 0.45], [15, 0.3],
      [16, 0.55], [19, 0.3], [20, 0.45], [23, 0.3], [24, 0.55], [27, 0.36], [28, 0.5], [30, 0.34],
    ],
    snare: [[2, 0.3], [6, 0.3], [10, 0.28], [14, 0.3], [18, 0.3], [22, 0.28], [26, 0.3], [30, 0.3]],
  },
  victory: {
    ko: '승리',
    bpm: 116,
    once: true,
    melody: [
      [0, N.C5, 1], [1, N.E5, 1], [2, N.G5, 1], [3, N.C5 * 2, 3],
      [6, N.G5, 1], [7, N.E5, 1], [8, N.C5 * 2, 4],
    ],
    bass: [[0, N.C3, 4], [4, N.G2, 4], [8, N.C3, 4]],
    pad: [[0, N.C4, 8], [8, N.E4, 4]],
    drums: [[0, 0.6], [2, 0.4], [4, 0.55], [8, 0.7]],
    snare: [[1, 0.28], [3, 0.28], [6, 0.26], [9, 0.26]],
  },
};

export const SFX_NAMES = ['click', 'select', 'ok', 'fail', 'march', 'hit', 'arrow', 'tactic', 'duel', 'win', 'lose', 'turn', 'coin', 'drum', 'battle', 'castle', 'promote'];

/* ---------- 엔진 ---------- */
let ctx = null;
let master = null, musicBus = null, fxBus = null, delay = null;
let unlocked = false;
let suspendedByPage = false;
let timer = null;
let noiseBuf = null;
const state = { theme: null, nextTime: 0, step: 0, playing: false };

function AC() {
  if (ctx) return ctx;
  const Ctor = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = settings.muted ? 0 : 1;
    musicBus = ctx.createGain();
    fxBus = ctx.createGain();
    delay = ctx.createDelay(0.6);
    const fb = ctx.createGain();
    fb.gain.value = 0.22;
    const wet = ctx.createGain();
    wet.gain.value = 0.16;
    delay.connect(fb).connect(delay);
    delay.connect(wet).connect(master);
    musicBus.connect(master);
    fxBus.connect(master);
    fxBus.connect(delay);
    master.connect(ctx.destination);
    applyVolumes();
    const len = Math.floor(ctx.sampleRate * 0.5);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { ctx = null; }
  return ctx;
}

function applyVolumes() {
  if (!ctx) return;
  const t = ctx.currentTime;
  if (master) master.gain.setTargetAtTime(settings.muted ? 0 : 1, t, 0.02);
  if (musicBus) musicBus.gain.setTargetAtTime(volumeCurve(settings.bgm) * 0.5, t, 0.03);
  if (fxBus) fxBus.gain.setTargetAtTime(volumeCurve(settings.sfx) * 0.7, t, 0.03);
}

/* iOS — 첫 손가락 접촉에서만 오디오를 열 수 있다 */
export function unlock() {
  const a = AC();
  if (!a) return false;
  if (a.state === 'suspended') a.resume().catch(() => {});
  unlocked = true;
  return true;
}

if (typeof document !== 'undefined' && document.addEventListener) {
  const once = () => {
    unlock();
    document.removeEventListener('pointerdown', once, true);
    document.removeEventListener('keydown', once, true);
    document.removeEventListener('touchend', once, true);
  };
  document.addEventListener('pointerdown', once, true);
  document.addEventListener('touchend', once, true);
  document.addEventListener('keydown', once, true);
  // 화면이 가려지면 멈추고, 돌아오면 이어서
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) {
      suspendedByPage = true;
      stopTicker();
      if (ctx.state === 'running') ctx.suspend().catch(() => {});
    } else if (suspendedByPage) {
      suspendedByPage = false;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      if (state.playing) startTicker();
    }
  });
}

/* ---------- 소리 한 점 ---------- */
function tone(freq, dur = 0.08, type = 'square', vol = 0.05, when = 0, slideTo = null, bus = null) {
  const a = AC();
  if (!a || settings.muted || !unlocked) return null;
  const t0 = a.currentTime + when;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(20, freq), t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(bus || fxBus || a.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.03);
  return osc;
}

function noise(dur = 0.12, vol = 0.06, when = 0, lowpass = 1200, bus = null) {
  const a = AC();
  if (!a || settings.muted || !unlocked) return;
  if (!noiseBuf) return;
  const t0 = a.currentTime + when;
  const src = a.createBufferSource();
  src.buffer = noiseBuf;
  src.playbackRate.value = 1;
  const g = a.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  const f = a.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = lowpass;
  src.connect(f).connect(g).connect(bus || fxBus || a.destination);
  src.start(t0);
  src.stop(t0 + dur + 0.02);
}

/* ---------- 효과음 ---------- */
export const sfx = {
  click() { tone(760, 0.045, 'triangle', 0.045); tone(1140, 0.03, 'sine', 0.02, 0.01); },
  select() { tone(620, 0.05, 'triangle', 0.05); tone(930, 0.06, 'triangle', 0.04, 0.05); },
  ok() { tone(523, 0.07, 'triangle', 0.05); tone(784, 0.09, 'triangle', 0.05, 0.07); },
  fail() { tone(220, 0.14, 'sawtooth', 0.04, 0, 130); },
  // 출진 함성 — 낮게 깔리는 북과 함께 여러 목소리가 한 번 올라간다
  march() {
    noise(0.34, 0.055, 0, 700);
    noise(0.42, 0.03, 0.02, 2600);
    [150, 190, 240].forEach((f, i) => tone(f, 0.3, 'sawtooth', 0.022, 0.02 + i * 0.03, f * 1.6));
    tone(110, 0.4, 'sine', 0.05, 0, 68);
    tone(330, 0.18, 'triangle', 0.02, 0.28, 520);
  },
  hit() { noise(0.1, 0.11, 0, 3000); tone(180, 0.08, 'square', 0.05, 0, 80); },
  arrow() { noise(0.16, 0.06, 0, 5000); tone(1200, 0.1, 'triangle', 0.03, 0, 500); },
  tactic() { tone(740, 0.1, 'triangle', 0.05, 0, 1400); tone(1100, 0.1, 'square', 0.03, 0.08); },
  duel() { tone(330, 0.1, 'square', 0.05); tone(440, 0.1, 'square', 0.05, 0.1); tone(590, 0.14, 'square', 0.05, 0.2); noise(0.2, 0.05, 0.24, 2400); },
  win() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'triangle', 0.06, i * 0.1));
    tone(1568, 0.3, 'sine', 0.03, 0.4);
  },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.2, 'triangle', 0.055, i * 0.13)); },
  turn() {
    // 종 한 번, 북 한 번 — 턴이 넘어간다
    tone(1046, 0.5, 'sine', 0.05); tone(1568, 0.4, 'sine', 0.025, 0.02); tone(2093, 0.3, 'sine', 0.014, 0.04);
    noise(0.22, 0.06, 0.16, 900);
    tone(96, 0.24, 'sine', 0.06, 0.16, 62);
  },
  coin() { tone(1046, 0.05, 'square', 0.035); tone(1318, 0.08, 'square', 0.035, 0.05); },
  drum() { noise(0.26, 0.1, 0, 800); tone(88, 0.24, 'sine', 0.07, 0.01, 58); },
  battle() {
    for (let i = 0; i < 3; i++) { noise(0.16, 0.07, i * 0.14, 1400); tone(200 + i * 40, 0.12, 'square', 0.04, i * 0.14, 120); }
    tone(330, 0.4, 'sawtooth', 0.03, 0.1, 220);
  },
  castle() {
    // 성이 무너진다 — 낮은 울림이 길게
    noise(0.9, 0.12, 0, 420);
    tone(70, 1.0, 'sine', 0.08, 0, 42);
    tone(110, 0.7, 'sawtooth', 0.03, 0.1, 60);
  },
  promote() {
    // 연의·승급 — 작은 징과 가락
    [659, 784, 988, 1319].forEach((f, i) => tone(f, 0.22, 'sine', 0.055, i * 0.08));
    noise(0.3, 0.03, 0, 6000);
  },
  mute(v) {
    settings.muted = v == null ? !settings.muted : !!v;
    writeSoundSettings(store(), settings);
    if (ctx) applyVolumes();
    if (!settings.muted) { unlock(); sfx.click(); }
  },
  isMuted: () => settings.muted,
  unlock,
};

/* ---------- 배경 음악 ---------- */
const STEP_SEC = (theme) => (60 / THEMES[theme].bpm) / 2;   // 8분음표 길이

/* 한 번만 치는 테마의 끝 — 마지막 음이 끝나는 칸 */
function themeLength(theme) {
  const T = THEMES[theme];
  let end = 0;
  for (const list of [T.melody, T.bass, T.pad]) {
    for (const [s, f, d] of list || []) if (f) end = Math.max(end, s + (d || 1));
  }
  return end + 2;
}

function pluck(freq, when, dur, vol, bus) {
  tone(freq, dur, 'triangle', vol, when, null, bus);
  tone(freq * 2, dur * 0.6, 'sine', vol * 0.35, when, null, bus);
}

function scheduleStep(theme, step, when, bus) {
  const T = THEMES[theme];
  if (!T) return;
  const loop = 32;
  for (const [s, f, d] of T.melody || []) {
    if (s % loop !== step % loop) continue;
    if (f) pluck(f, when, Math.max(0.08, d * STEP_SEC(theme) * 0.9), 0.06, bus);
  }
  for (const [s, f, d] of T.bass || []) {
    if (s % loop !== step % loop) continue;
    if (f) tone(f, Math.max(0.15, d * STEP_SEC(theme)), 'sine', 0.05, when, null, bus);
  }
  for (const [s, f, d] of T.pad || []) {
    if (s % loop !== step % loop) continue;
    if (f) {
      tone(f, Math.max(0.3, d * STEP_SEC(theme)), 'sine', 0.02, when, null, bus);
      tone(f * 1.5, Math.max(0.3, d * STEP_SEC(theme) * 0.9), 'sine', 0.011, when, null, bus);
    }
  }
  for (const [s, v] of T.drums || []) {
    if (s % loop !== step % loop) continue;
    noise(0.18, 0.05 * v, when, 700, bus);
    tone(84, 0.2, 'sine', 0.05 * v, when, 56, bus);
  }
  for (const [s, v] of T.snare || []) {
    if (s % loop !== step % loop) continue;
    noise(0.1, 0.035 * v, when, 3600, bus);
  }
}

function tick() {
  const a = ctx;
  if (!a || !state.playing || !state.theme) return;
  const theme = state.theme;
  const T = THEMES[theme];
  const stepDur = STEP_SEC(theme);
  while (state.nextTime < a.currentTime + 0.35) {
    scheduleStep(theme, state.step, state.nextTime - a.currentTime, musicBus);
    state.step++;
    state.nextTime += stepDur;
    if (T.once && state.step >= themeLength(theme)) { state.playing = false; stopTicker(); break; }
    if (state.step > 32) state.step %= 32;
  }
}

function startTicker() {
  if (timer) return;
  timer = setInterval(tick, 90);
}
function stopTicker() {
  if (timer) { clearInterval(timer); timer = null; }
}

export const bgm = {
  play(name) {
    if (!THEMES[name]) return false;
    state.theme = name;
    if (!unlock()) return false;
    if (settings.bgm <= 0 || settings.muted) { state.playing = false; return true; }
    if (state.playing && timer) return true;
    state.playing = true;
    state.step = 0;
    state.nextTime = ctx.currentTime + 0.15;
    startTicker();
    return true;
  },
  stop() {
    state.playing = false;
    state.theme = null;
    stopTicker();
  },
  current: () => state.theme,
  isPlaying: () => state.playing,
};

/* ---------- 설정 ---------- */
/* 검증용 — 화면 없이도 지금 무엇이 흐르는지 확인할 수 있게 (제품 동작에는 영향 없음) */
if (typeof window !== 'undefined') {
  window.__samgukAudio = {
    theme: () => state.theme,
    playing: () => state.playing,
    unlocked: () => unlocked,
    context: () => (ctx ? ctx.state : 'none'),
    settings: () => ({ ...settings }),
  };
}

export const sound = {
  settings: () => ({ ...settings }),
  theme: () => state.theme,
  setMuted(v) {
    settings.muted = !!v;
    writeSoundSettings(store(), settings);
    applyVolumes();
    if (!settings.muted) { unlock(); if (state.theme && !state.playing) bgm.play(state.theme); }
    return settings.muted;
  },
  toggleMute() { return sound.setMuted(!settings.muted); },
  setBgm(v) {
    settings.bgm = clamp01(v);
    writeSoundSettings(store(), settings);
    applyVolumes();
    // 볼륨을 0에서 올리면 멈춰 있던 테마가 다시 흐른다
    if (settings.bgm > 0 && !settings.muted && state.theme && !state.playing) bgm.play(state.theme);
    if (settings.bgm <= 0 && state.playing) { state.playing = false; stopTicker(); }
    return settings.bgm;
  },
  setSfx(v) { settings.sfx = clamp01(v); writeSoundSettings(store(), settings); applyVolumes(); return settings.sfx; },
  unlock,
  isUnlocked: () => unlocked,
  pause() { if (ctx && ctx.state === 'running') { ctx.suspend().catch(() => {}); stopTicker(); } },
  resume() { if (ctx && ctx.state === 'suspended') { ctx.resume().catch(() => {}); } if (state.playing) startTicker(); },
};
