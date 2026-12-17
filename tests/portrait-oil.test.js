import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { GENERALS } from '../js/data.js';
import { portraitSrc, portraitURL, PORTRAIT_ASSETS, hasPortraitAsset } from '../js/portrait.js';

/* 유화풍 초상화 — 핵심 명장 20명만 WebP, 나머지는 도트 SVG 폴백 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const CORE = [
  'liu_bei', 'guan_yu', 'zhang_fei', 'zhao_yun', 'zhuge_liang', 'ma_chao', 'huang_zhong', 'jiang_wei',
  'cao_cao', 'xiahou_dun', 'zhang_liao', 'sima_yi', 'guo_jia', 'dian_wei',
  'sun_quan', 'sun_ce', 'zhou_yu', 'lu_xun', 'lu_bu', 'dong_zhuo',
];

test('유화 초상화: 핵심 명장 20명이 목록에 있다', () => {
  assert.equal(PORTRAIT_ASSETS.size, 20);
  for (const id of CORE) {
    assert.ok(PORTRAIT_ASSETS.has(id), id);
    assert.ok(hasPortraitAsset(id), id);
    assert.ok(GENERALS.some((g) => g.id === id), `${id} — 실제 장수 id`);
  }
});

test('유화 초상화: 20명은 WebP 경로, 나머지는 도트 SVG data URL', () => {
  for (const g of GENERALS) {
    const src = portraitSrc(g.id, g, 40, '#3b4f6b');
    if (CORE.includes(g.id)) assert.equal(src, `assets/portraits/${g.id}.webp`, g.ko);
    else assert.match(src, /^data:image\/svg\+xml;base64,/, g.ko);
  }
});

test('유화 초상화: 신군주(직접 고른 얼굴)는 유화가 아니라 SVG로 그린다', () => {
  const preview = { war: 70, lead: 70 };
  const src = portraitSrc('cl_lord', preview, 104, '#3b4f6b', { hat: 0, beard: 0, skin: 0 });
  assert.match(src, /^data:image\/svg\+xml;base64,/);
});

test('유화 초상화: 그림 파일 20장이 저장소에 있고 장당 45KB를 넘지 않는다', () => {
  let total = 0;
  for (const id of CORE) {
    const p = join(ROOT, 'assets/portraits', `${id}.webp`);
    assert.ok(existsSync(p), `${id}.webp`);
    const buf = readFileSync(p);
    total += buf.length;
    // WebP 컨테이너 머리(RIFF .... WEBP)
    assert.equal(buf.slice(0, 4).toString('ascii'), 'RIFF', `${id} RIFF`);
    assert.equal(buf.slice(8, 12).toString('ascii'), 'WEBP', `${id} WEBP`);
    assert.ok(statSync(p).size < 45 * 1024, `${id} ${statSync(p).size}바이트`);
  }
  assert.ok(total < 800 * 1024, `20장 합계 ${Math.round(total / 1024)}KB`);
});

test('유화 초상화: 기존 portraitURL은 그대로 SVG를 돌려준다(도트 폴백 보존)', () => {
  const g = GENERALS.find((x) => x.id === 'guan_yu');
  assert.match(portraitURL('guan_yu', g, 64, '#3b4f6b'), /^data:image\/svg\+xml;base64,/);
});
