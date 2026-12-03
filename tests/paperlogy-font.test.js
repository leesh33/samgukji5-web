/* 🖋️ Paperlogy(페이퍼로지) self-host — 게임 UI 전체가 한 글꼴로 그려지게
 *
 * 외부 CDN 을 쓰면 iOS WKWebView·안드로이드 WebView 에서 CORS 로 막히거나
 * 첫 화면이 대체 폰트로 굳는 일이 생긴다. 그래서 woff2 를 assets/fonts/ 에
 * 두고 @font-face 로 서빙한다(2026-12-03 Gmarket Sans → Paperlogy 교체).
 * 이 테스트는 그 배선이 흩어지지 않게 지킨다.
 *   · CSS : 쓰는 굵기 400·500·600·700·800·900 의 @font-face · font-display: swap
 *   · 스택 : --font-body / --font-head 1순위가 'Paperlogy'
 *   · HTML : 첫 화면 전에 400·600 을 preload
 *   · 캔버스 : 지도·전장 글자가 같은 글꼴을 쓴다(ctx.font)
 *   · 외부 폰트 CDN(fonts.googleapis.com 등) 미사용
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (rel) => readFileSync(fileURLToPath(new URL('../' + rel, import.meta.url)), 'utf8');
const here = (rel) => fileURLToPath(new URL('../' + rel, import.meta.url));

const css = read('css/style.css');
const legalCss = read('css/legal.css');
const html = read('index.html');
const adminHtml = read('admin.html');
const mapview = read('js/mapview.js');
const ui = read('js/ui.js');

test('CSS — 쓰는 굵기 여섯 가지가 모두 @font-face 로 등록된다', () => {
  for (const [weight, file] of [
    [400, 'Paperlogy-4Regular.woff2'],
    [500, 'Paperlogy-5Medium.woff2'],
    [600, 'Paperlogy-6SemiBold.woff2'],
    [700, 'Paperlogy-7Bold.woff2'],
    [800, 'Paperlogy-8ExtraBold.woff2'],
    [900, 'Paperlogy-9Black.woff2'],
  ]) {
    const re = new RegExp(
      "@font-face \\{\\s*font-family: 'Paperlogy';\\s*font-style: normal;\\s*font-weight: " + weight +
      ";\\s*font-display: swap;\\s*src: url\\('\\.\\./assets/fonts/" + file + "'\\) format\\('woff2'\\);\\s*\\}"
    );
    assert.match(css, re, `${weight} → ${file}`);
  }
});

test('CSS — 폰트 파일이 실제로 저장소에 있다', () => {
  for (const f of ['4Regular', '5Medium', '6SemiBold', '7Bold', '8ExtraBold', '9Black']) {
    assert.ok(existsSync(here(`assets/fonts/Paperlogy-${f}.woff2`)), f);
  }
});

test('CSS — 본문·제목 스택 1순위가 Paperlogy 이고 시스템 한글 폰트가 바로 뒤에 온다', () => {
  assert.match(css, /--font-body: 'Paperlogy', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif;/);
  assert.match(css, /--font-head: 'Paperlogy', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif;/);
  /* 이모지 폰트를 스택 맨 앞에 두면 띄어쓰기가 벌어진다 */
  assert.doesNotMatch(css, /--font-(body|head):[^;]*(Apple Color Emoji|Noto Color Emoji|Segoe UI Emoji)/);
});

test('HTML — 게임·어드민 모두 Paperlogy 400·600 을 첫 화면 전에 미리 받는다', () => {
  for (const [name, doc] of [['index.html', html], ['admin.html', adminHtml]]) {
    assert.ok(doc.includes('href="assets/fonts/Paperlogy-4Regular.woff2"'), name + ' 400');
    assert.ok(doc.includes('href="assets/fonts/Paperlogy-6SemiBold.woff2"'), name + ' 600');
    const head = doc.slice(doc.indexOf('<head>'), doc.indexOf('</head>'));
    assert.ok(head.includes('Paperlogy-4Regular.woff2'), name + ' preload 는 head 안');
  }
});

test('캔버스 글자(지도·전장)도 Paperlogy 를 쓴다', () => {
  const fonts = [...mapview.matchAll(/ctx\.font = |c\.font = /g)];
  assert.ok(fonts.length >= 2, '지도 라벨·권역 이름');
  for (const [file, src] of [['mapview.js', mapview], ['ui.js', ui]]) {
    const lines = src.split('\n').filter((l) => /(?:c|ctx)\.font = `/.test(l));
    assert.ok(lines.length > 0, file + ' 캔버스 글꼴 줄');
    for (const line of lines) {
      assert.ok(line.includes('"Paperlogy"'), file + ': ' + line.trim().slice(0, 60));
      assert.ok(!line.includes('"Gmarket Sans"'), file + ' 에 옛 글꼴이 남았다');
    }
  }
});

test('첫 페인트 뒤 다시 그리기 — fonts.load 도 Paperlogy 로 기다린다', () => {
  assert.match(ui, /document\.fonts\.load\('500 16px "Paperlogy"'\)/);
  assert.match(ui, /document\.fonts\.load\('700 16px "Paperlogy"'\)/);
  assert.doesNotMatch(ui, /fonts\.load\('[^']*Gmarket Sans/);
});

test('약관·개인정보 페이지도 같은 글꼴을 쓴다', () => {
  assert.match(legalCss, /font-family: 'Paperlogy', -apple-system/);
  assert.ok(legalCss.includes("url('../assets/fonts/Paperlogy-4Regular.woff2')"));
});

test('외부 폰트 CDN 을 쓰지 않는다', () => {
  for (const [name, src] of [['style.css', css], ['index.html', html], ['admin.html', adminHtml], ['legal.css', legalCss]]) {
    assert.doesNotMatch(src, /fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|use\.typekit\.net/, name);
  }
});
