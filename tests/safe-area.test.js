/* 📱 상단 안전 여백 — 안드로이드 앱(WebView)에서 헤더가 상태바와 겹치지 않게
 *
 * 안드로이드 앱은 상태바가 화면 위에 겹쳐 그려지는데(translucent) WebView 의
 * env(safe-area-inset-top) 은 0 이라, 헤더가 통신사·시계·배터리와 겹쳤다.
 *   · iOS : env(safe-area-inset-top) 이 실제 값(47~59)을 준다 → 지금과 똑같아야 한다
 *   · 안드로이드 앱 : 앱이 심는 window.__SAMGUK_NATIVE__(platform 'android') 의
 *     insets.top 을 --app-safe-top 으로 쓰고, 값이 없는 예전 앱은 32px
 *   · 웹 브라우저 : 둘 다 0 → 여백 없음
 * 이 테스트는 그 규칙이 CSS·HTML 한 곳에서 지켜지는지, 상단 여백을 쓰는 규칙이
 * env() 를 직접 쓰지 않고 --safe-top 을 거치는지 지킨다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (rel) => readFileSync(fileURLToPath(new URL('../' + rel, import.meta.url)), 'utf8');

const css = read('css/style.css');
const html = read('index.html');
const legal = read('js/legal.js');

test('CSS — --safe-top 은 iOS env 값과 앱이 준 값을 함께 쓴다', () => {
  assert.match(
    css,
    /--safe-top:\s*max\(\s*env\(safe-area-inset-top,\s*0px\),\s*var\(--app-safe-top,\s*0px\)\s*\)/,
    ':root 의 --safe-top 정의'
  );
});

test('CSS — 상단 여백을 쓰는 규칙은 env() 를 직접 쓰지 않고 --safe-top 을 쓴다', () => {
  const envTop = css.match(/env\(safe-area-inset-top/g) || [];
  assert.equal(envTop.length, 1, 'env(safe-area-inset-top) 는 --safe-top 정의 한 곳에만');
  for (const [name, re] of [
    ['상단 바(.topbar)', /\.topbar \{[\s\S]*?padding: calc\(9px \+ var\(--safe-top\)\)/],
    ['타이틀(.title-wrap)', /\.title-wrap \{[\s\S]*?calc\(24px \+ var\(--safe-top\)\)/],
    ['HUD(.hud)', /\.hud \{[\s\S]*?padding: calc\(5px \+ var\(--safe-top\)\)/],
    ['전투 상단(.bt-top)', /\.bt-top \{[\s\S]*?calc\(7px \+ var\(--safe-top\)\)/],
    ['시트 열린 토스트', /body\.sheet-open \.toast \{[\s\S]*?top: calc\(10px \+ var\(--safe-top\)\)/],
  ]) {
    assert.match(css, re, name);
  }
});

test('CSS — 아래쪽 여백은 그대로 env(safe-area-inset-bottom) 을 쓴다(안드로이드는 내비바가 콘텐츠를 밀어 올린다)', () => {
  assert.match(css, /env\(safe-area-inset-bottom/);
});

test('HTML — 안드로이드 앱에서만 --app-safe-top 을 채운다', () => {
  const script = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(script, 'index.html 인라인 스크립트');
  const src = script[1];
  assert.match(src, /__SAMGUK_NATIVE__/, '앱 다리를 읽는다');
  assert.match(src, /n\.platform !== 'android'\) return/, 'iOS·브라우저는 건너뛴다');
  assert.match(src, /n\.insets && typeof n\.insets\.top === 'number'/, '앱이 준 실제 상태바 높이');
  assert.match(src, /: 32;/, '값이 없는 예전 앱은 32px');
  assert.match(src, /setProperty\('--app-safe-top', top \+ 'px'\)/);
  /* 앱이 로드 뒤에 한 번 더 심으므로 그때도 다시 계산한다 */
  assert.match(src, /addEventListener\('load', applySafeTop\)/);
});

test('HTML — 스크립트는 첫 화면을 그리기 전(head)에 있다', () => {
  const head = html.slice(html.indexOf('<head>'), html.indexOf('</head>'));
  assert.ok(head.includes('applySafeTop'), 'head 안에서 실행');
  assert.ok(head.indexOf('applySafeTop') < head.indexOf('css/style.css'), '스타일시트보다 먼저');
});

test('약관 창도 같은 상단 여백을 쓴다', () => {
  assert.match(legal, /max\(10px, var\(--safe-top\)\)/);
  assert.doesNotMatch(legal, /env\(safe-area-inset-top/);
});
