import test from 'node:test';
import assert from 'node:assert/strict';
import { GENERALS, PORTRAIT_HATS, PORTRAIT_BEARDS, PORTRAIT_SKINS } from '../js/data.js';
import {
  portraitURL, portraitSVGText, portraitFeatures, portraitCacheSize,
} from '../js/portrait.js';
import {
  SOUND_DEFAULTS, SOUND_KEYS, SFX_NAMES, THEMES, readSoundSettings, writeSoundSettings,
  volumeCurve, sfx, sound, bgm,
} from '../js/audio.js';

/* ---------------- 초상화 ---------------- */

test('초상화: data URL 한 장으로 나오고 viewBox·크기가 요청대로다', () => {
  const g = GENERALS[0];
  const url = portraitURL(g.id, g, 64, '#3b4f6b');
  assert.match(url, /^data:image\/svg\+xml;base64,/);
  const svg = portraitSVGText(g.id, g, 64, '#3b4f6b');
  assert.match(svg, /viewBox="0 0 96 96"/);
  assert.match(svg, /width="64"/);
  assert.match(svg, /height="64"/);
  assert.match(svg, /shape-rendering="crispEdges"/);
});

test('초상화: HD-2D 배경 조명과 금빛 액자가 함께 그려진다', () => {
  const svg = portraitSVGText('cao_cao', GENERALS[0], 92, '#8c2f24');
  assert.match(svg, /radialGradient id="bg"/, '배경 조명');
  assert.match(svg, /fill="url\(#bg\)"/, '배경 채움');
  assert.match(svg, /linearGradient id="fg"/, '액자 금테');
  assert.match(svg, /stroke="url\(#fg\)"/, '액자 적용');
  assert.match(svg, /radialGradient id="vg"/, '가장자리 어둡게');
  // 액자 모서리 장식 네 개
  assert.equal((svg.match(/M6\.6 6\.6h8\.6/g) || []).length, 1, '왼쪽 위 장식');
  assert.equal((svg.match(/M89\.4 89\.4h-8\.6/g) || []).length, 1, '오른쪽 아래 장식');
});

test('초상화: 몸·얼굴 픽셀이 색 경로로 채워진다(빈 그림이 아니다)', () => {
  const svg = portraitSVGText('guan_yu', GENERALS.find((g) => g.id === 'guan_yu'), 104, '#2f6b4a');
  const paths = svg.match(/<path fill="#[0-9a-f]{6}" d="[^"]+"/g) || [];
  assert.ok(paths.length >= 25, `색 경로 ${paths.length}개 — 이목구비가 살아 있어야 한다`);
  const pixels = [...svg.matchAll(/h(\d+)v1h-\1z/g)].reduce((a, m) => a + Number(m[1]), 0);
  assert.ok(pixels > 1200, `칠한 칸 ${pixels} — 얼굴과 갑주가 차 있어야 한다`);
});

test('초상화: 같은 장수는 언제나 같은 그림, 다른 장수는 다른 그림', () => {
  const a1 = portraitURL('cao_cao', GENERALS[0], 40, '#3b4f6b');
  const a2 = portraitURL('cao_cao', GENERALS[0], 40, '#3b4f6b');
  assert.equal(a1, a2, '결정론');
  const b = portraitURL('guan_yu', GENERALS.find((g) => g.id === 'guan_yu'), 40, '#3b4f6b');
  assert.notEqual(a1, b, '장수마다 다른 얼굴');
});

test('초상화: 384명 전원이 빠짐없이 그려지고 서로 다른 그림이다', () => {
  assert.equal(GENERALS.length, 384);
  const seen = new Set();
  for (const g of GENERALS) {
    const url = portraitURL(g.id, g, 34, '#3b4f6b');
    assert.match(url, /^data:image\/svg\+xml;base64,/, `${g.ko} 초상화`);
    seen.add(url);
  }
  // 세력색이 같아도 장수마다 그림이 달라야 한다 (우연한 중복은 허용하지 않는다)
  assert.equal(seen.size, GENERALS.length, `서로 다른 그림 ${seen.size} / ${GENERALS.length}`);
});

test('초상화: 세력색이 바뀌면 배경도 바뀐다', () => {
  const g = GENERALS[0];
  const red = portraitURL(g.id, g, 40, '#8c2f24');
  const blue = portraitURL(g.id, g, 40, '#2f5fa8');
  assert.notEqual(red, blue);
});

test('초상화: 인상이 병과·능력치·이름난 장수 표에서 뽑힌다', () => {
  const guan = GENERALS.find((g) => g.id === 'guan_yu');
  const f1 = portraitFeatures('guan_yu', guan);
  assert.equal(f1.hat, 'band', '관우 — 두건');
  assert.equal(f1.beard, 'long', '관우 — 장수염');
  assert.equal(f1.skin, 'ruddy', '관우 — 붉은 얼굴');
  const zhuge = portraitFeatures('zhuge_liang', GENERALS.find((g) => g.id === 'zhuge_liang'));
  assert.equal(zhuge.hat, 'scholar');
  assert.equal(zhuge.acc, 'fan');
  const zhang = portraitFeatures('zhang_fei', GENERALS.find((g) => g.id === 'zhang_fei'));
  assert.equal(zhang.eye, 'fierce');
  // 이름없는 장수도 병과·능력치에서 결정론적으로 뽑힌다
  const plain = GENERALS[200];
  const p1 = portraitFeatures(plain.id, plain);
  const p2 = portraitFeatures(plain.id, plain);
  assert.deepEqual({ ...p1, r: 0 }, { ...p2, r: 0 });
  assert.ok(['helm', 'cap', 'band', 'topknot', 'jeonrip', 'crown', 'scholar'].includes(p1.hat));
});

test('초상화: 신군주가 고른 쓰개·수염·살색이 그대로 반영된다', () => {
  for (const h of PORTRAIT_HATS) {
    const st = { hat: h.id, beard: 0, skin: 0 };
    const f = portraitFeatures('cl_lord', { war: 70, lead: 70 }, st);
    assert.equal(f.hat, ['helm', 'cap', 'band', 'topknot', 'jeonrip'][h.id], h.ko);
  }
  const bf = portraitFeatures('cl_lord', { war: 70 }, { hat: 0, beard: 3, skin: 2 });
  assert.equal(bf.beard, 'long');
  assert.equal(bf.skin, 'tan');
  for (const b of PORTRAIT_BEARDS) {
    const f = portraitFeatures('cl_lord', {}, { hat: 1, beard: b.id, skin: 0 });
    assert.equal(f.beard, ['none', 'mustache', 'jaw', 'long'][b.id], b.ko);
  }
  assert.equal(PORTRAIT_SKINS.length, 4);
});

test('초상화: 한 장이 가볍다 — data URL이 40KB를 넘지 않는다', () => {
  const g = GENERALS[3];
  const url = portraitURL(g.id, g, 92, '#3b4f6b');
  assert.ok(url.length < 40000, `data URL ${url.length}바이트`);
  const svg = portraitSVGText(g.id, g, 92, '#3b4f6b');
  assert.ok(svg.length < 30000, `SVG ${svg.length}바이트`);
});

test('초상화: 캐시가 같은 그림을 다시 만들지 않는다', () => {
  const g = GENERALS[5];
  portraitURL(g.id, g, 56, '#7a5a1e');
  const before = portraitCacheSize();
  portraitURL(g.id, g, 56, '#7a5a1e');
  assert.equal(portraitCacheSize(), before);
});

test('초상화: 그림 안에 글자를 넣지 않는다', () => {
  const svg = portraitSVGText('cao_cao', GENERALS[0], 64, '#3b4f6b');
  assert.equal(/<text/.test(svg), false);
  assert.equal(/[가-힣]/.test(svg), false);
});

/* ---------------- 소리 ---------------- */

function fakeStorage(init = {}) {
  const mem = new Map(Object.entries(init));
  return {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    _mem: mem,
  };
}

test('소리: 기본 설정은 음소거 아님 · 배경 55 · 효과음 80', () => {
  assert.deepEqual(SOUND_DEFAULTS, { muted: false, bgm: 0.55, sfx: 0.8 });
  assert.deepEqual(readSoundSettings(null), SOUND_DEFAULTS);
  assert.deepEqual(readSoundSettings(fakeStorage()), SOUND_DEFAULTS);
});

test('소리: 음소거와 두 볼륨이 브라우저에 저장되고 다시 읽힌다', () => {
  const s = fakeStorage();
  writeSoundSettings(s, { muted: true, bgm: 0.25, sfx: 0.9 });
  assert.equal(s.getItem(SOUND_KEYS.muted), '1');
  const back = readSoundSettings(s);
  assert.equal(back.muted, true);
  assert.equal(back.bgm, 0.25);
  assert.equal(back.sfx, 0.9);
});

test('소리: 볼륨은 0~1로 다듬고 깨진 값은 무시한다', () => {
  const s = fakeStorage({ 'samguk5.bgm': '3.7', 'samguk5.sfxvol': '-2', 'samguk5.muted': '0' });
  const v = readSoundSettings(s);
  assert.equal(v.bgm, 1);
  assert.equal(v.sfx, 0);
  assert.equal(v.muted, false);
  const s2 = fakeStorage({ 'samguk5.bgm': 'abc' });
  assert.equal(readSoundSettings(s2).bgm, SOUND_DEFAULTS.bgm);
  assert.equal(sound.setBgm(2), 1);
  assert.equal(sound.setSfx(-1), 0);
  sound.setBgm(SOUND_DEFAULTS.bgm);
  sound.setSfx(SOUND_DEFAULTS.sfx);
});

test('소리: 음소거 토글이 상태와 아이콘 값을 함께 바꾼다', () => {
  const before = sfx.isMuted();
  const now = sound.setMuted(!before);
  assert.equal(now, !before);
  assert.equal(sfx.isMuted(), !before);
  sound.setMuted(before);
  assert.equal(sfx.isMuted(), before);
  assert.equal(sound.settings().muted, before);
});

test('소리: 효과음 이름이 요구된 열일곱 가지를 모두 갖췄다', () => {
  for (const name of ['click', 'select', 'ok', 'fail', 'march', 'hit', 'arrow', 'tactic', 'duel', 'win', 'lose', 'turn', 'coin', 'drum', 'battle', 'castle', 'promote']) {
    assert.equal(typeof sfx[name], 'function', name);
    assert.ok(SFX_NAMES.includes(name), name);
  }
  // 오디오 장치가 없는 환경에서도 터지지 않는다
  assert.doesNotThrow(() => { sfx.click(); sfx.turn(); sfx.castle(); sfx.promote(); });
});

test('소리: 테마 세 가지 — 평시·전투·승리 악보가 온전하다', () => {
  assert.deepEqual(Object.keys(THEMES).sort(), ['battle', 'peace', 'victory']);
  assert.equal(THEMES.peace.ko, '평시');
  assert.equal(THEMES.battle.ko, '전투');
  assert.equal(THEMES.victory.ko, '승리');
  for (const [id, t] of Object.entries(THEMES)) {
    assert.ok(t.bpm >= 60 && t.bpm <= 180, `${id} 빠르기`);
    assert.ok(t.melody.length >= 6, `${id} 가락`);
    assert.ok(t.bass.length >= 2, `${id} 저음`);
    for (const [step, freq, dur] of t.melody) {
      assert.ok(step >= 0 && step < 32, `${id} 칸`);
      assert.ok(freq === 0 || (freq >= 60 && freq <= 1200), `${id} 음높이 ${freq}`);
      assert.ok(dur >= 1 && dur <= 8, `${id} 길이`);
    }
  }
  assert.equal(THEMES.victory.once, true, '승리는 한 번만');
});

test('소리: 오디오가 없는 환경에서도 안전하게 실패한다', () => {
  assert.equal(sfx.unlock(), false);
  assert.equal(bgm.play('peace'), false);
  assert.equal(bgm.play('없는테마'), false);
  assert.equal(bgm.isPlaying(), false);
  assert.doesNotThrow(() => { bgm.stop(); sound.pause(); sound.resume(); });
  assert.ok(volumeCurve(0.5) > 0 && volumeCurve(0.5) < 0.5);
  assert.equal(volumeCurve(0), 0);
  assert.equal(volumeCurve(1), 1);
});
