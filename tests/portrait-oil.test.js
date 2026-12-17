import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { GENERALS } from '../js/data.js';
import { portraitSrc, portraitURL, PORTRAIT_ASSETS, hasPortraitAsset } from '../js/portrait.js';

/* 유화풍 초상화 — PORTRAIT_ASSETS에 든 장수는 WebP, 나머지는 도트 SVG 폴백 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'assets/portraits');

/* 1순위로 반드시 유화가 있어야 하는 이름난 장수 — portrait.js SIGN 표에 손으로 정한 값이 있는 34명 */
const SIGN_34 = [
  'sun_jian', 'taishi_ci', 'gan_ning', 'zhou_tai', 'lu_meng', 'wei_yan', 'pang_tong', 'deng_ai',
  'yan_liang', 'wen_chu', 'hua_xiong', 'gao_shun', 'zhang_he', 'xu_huang', 'cao_ren', 'xiahou_yuan',
  'jia_xu', 'fa_zheng', 'chen_gong', 'ju_shou', 'tian_feng', 'yue_jin', 'wutugu', 'wen_yang',
  'lu_kang', 'huangfu_song', 'zhu_jun', 'lu_zhi', 'cheng_yu', 'li_ru', 'zhong_hui', 'pang_de',
  'xu_chu', 'xun_yu',
];

/* WebP 컨테이너에서 가로·세로를 읽는다 */
function webpSize(buf) {
  const kind = buf.slice(12, 16).toString('ascii');
  if (kind === 'VP8 ') return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
  if (kind === 'VP8L') {
    const b = buf.readUInt32LE(21);
    return [(b & 0x3fff) + 1, ((b >> 14) & 0x3fff) + 1];
  }
  if (kind === 'VP8X') return [buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1];
  return [0, 0];
}

const files = readdirSync(DIR).filter((f) => f.endsWith('.webp'));

test('유화 초상화: 표와 그림 파일 수가 같고, 모두 실제 장수 id다', () => {
  assert.equal(PORTRAIT_ASSETS.size, files.length, '표 항목 수 = webp 파일 수');
  const ids = new Set(GENERALS.map((g) => g.id));
  for (const [gid, ko] of PORTRAIT_ASSETS) {
    assert.ok(ids.has(gid), `${gid} — 실제 장수 id`);
    assert.ok(ko && ko.length <= 4, `${gid} 한글명`);
    assert.ok(hasPortraitAsset(gid), gid);
  }
});

test('유화 초상화: 1순위 이름난 장수 34명은 모두 유화가 있다', () => {
  for (const id of SIGN_34) assert.ok(PORTRAIT_ASSETS.has(id), id);
});

test('유화 초상화: 그림이 있는 장수는 WebP 경로, 없는 장수는 도트 SVG data URL', () => {
  let webp = 0, svg = 0;
  for (const g of GENERALS) {
    const src = portraitSrc(g.id, g, 40, '#3b4f6b');
    if (PORTRAIT_ASSETS.has(g.id)) { assert.equal(src, `assets/portraits/${g.id}.webp`, g.ko); webp++; }
    else { assert.match(src, /^data:image\/svg\+xml;base64,/, g.ko); svg++; }
  }
  assert.equal(webp, PORTRAIT_ASSETS.size);
  assert.equal(webp + svg, GENERALS.length, '384명 전원이 어느 쪽으로든 그려진다');
  assert.ok(svg + webp === GENERALS.length);
});

test('유화 초상화: 신군주(직접 고른 얼굴)는 유화가 아니라 SVG로 그린다', () => {
  const preview = { war: 70, lead: 70 };
  const src = portraitSrc('cl_lord', preview, 104, '#3b4f6b', { hat: 0, beard: 0, skin: 0 });
  assert.match(src, /^data:image\/svg\+xml;base64,/);
});

test('유화 초상화: 그림 파일은 384×384 WebP, 장당 45KB를 넘지 않는다', () => {
  let total = 0;
  for (const id of PORTRAIT_ASSETS.keys()) {
    const p = join(DIR, `${id}.webp`);
    assert.ok(existsSync(p), `${id}.webp`);
    const buf = readFileSync(p);
    total += buf.length;
    assert.equal(buf.slice(0, 4).toString('ascii'), 'RIFF', `${id} RIFF`);
    assert.equal(buf.slice(8, 12).toString('ascii'), 'WEBP', `${id} WEBP`);
    const [w, h] = webpSize(buf);
    assert.equal(w, 384, `${id} 가로 ${w}`);
    assert.equal(h, 384, `${id} 세로 ${h}`);
    assert.ok(statSync(p).size < 45 * 1024, `${id} ${statSync(p).size}바이트`);
  }
  const avg = total / PORTRAIT_ASSETS.size;
  assert.ok(avg < 40 * 1024, `장당 평균 ${Math.round(avg / 1024)}KB`);
});

test('유화 초상화: 기존 portraitURL은 그대로 SVG를 돌려준다(도트 폴백 보존)', () => {
  const g = GENERALS.find((x) => x.id === 'guan_yu');
  assert.match(portraitURL('guan_yu', g, 64, '#3b4f6b'), /^data:image\/svg\+xml;base64,/);
});
