/* 🎬 1.0.1 iOS 앱 — 보상형 광고(금·군량 보급) · 앱 평점
   ① 웹 브라우저·1.0.0 앱에서는 다리가 없어 버튼도, 동작도 그대로여야 한다
   ② 1.0.1 앱(window.__SAMGUK_NATIVE__.rewardedAd)에서만 보급 버튼이 보인다
   ③ 광고를 끝까지 본(EARNED_REWARD) 경우에만 보급이 적용된다 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (rel) => readFileSync(fileURLToPath(new URL('../' + rel, import.meta.url)), 'utf8');

const ads = read('js/ads.js');
const ui = read('js/ui.js');
const sync = read('js/sync.js');
const html = read('index.html');
const css = read('css/style.css');

test('ads.js — 앱 다리(storeReview · rewardedAd)가 없으면 아무 일도 하지 않는다', () => {
  assert.match(ads, /n && n\.storeReview/);
  assert.match(ads, /n && n\.rewardedAd/);
  assert.match(ads, /if \(!reviewAvailable\(\)\) return false;/);
  assert.match(ads, /if \(!adsAvailable\(\)\) \{ resolve\('UNAVAILABLE'\); return; \}/);
});

test('ads.js — 앱에 requestId·rewardKey 를 보내고 결과를 기다린다', () => {
  assert.match(ads, /type: 'showRewardedAd', requestId: id, rewardKey/);
  assert.match(ads, /onRewardedAdResult\(requestId, status\)/);
  assert.match(ads, /AD_TIMEOUT_MS = 90000/);
  assert.match(ads, /globalThis\.__SAMGUK_AD_RESULT__/);
});

test('ads.js — 평점은 기기당 한 번(Apple 정책)', () => {
  assert.match(ads, /REVIEW_KEY = 'samguk5\.reviewAsked'/);
  assert.match(ads, /localStorage\.setItem\(REVIEW_KEY, '1'\)/);
  assert.match(ads, /type: 'requestReview'/);
});

test('sync.js — 앱이 부르는 SamgukNative.onRewardedAdResult 다리', () => {
  assert.match(sync, /onRewardedAdResult\(requestId, status\)/);
  assert.match(sync, /__SAMGUK_AD_RESULT__/);
  assert.match(sync, /onReviewResult\(status\)/);
});

test('index.html — 보급 버튼은 기본 hidden(앱에서만 보인다)', () => {
  assert.match(html, /id="btn-ad-supply" data-act="ad-supply" hidden/);
  assert.match(css, /\.mapbtn\.ad/);
});

test('ui.js — 보급은 앱 + 올해 몫이 남았을 때만 보인다', () => {
  assert.match(ui, /import \* as SamgukAds from '\.\/ads\.js'/);
  assert.match(ui, /SamgukAds\.adsAvailable\(\)/);
  assert.match(ui, /game\.adSupplyYear !== game\.year/);
  assert.match(ui, /b\.hidden = !\(adSupplyAvailable\(\) && adSupplyLeft\(\)\)/);
});

test('ui.js — 광고를 끝까지 본 경우에만 보급한다', () => {
  assert.match(ui, /await SamgukAds\.showRewardedAd\('supply'\)/);
  assert.match(ui, /if \(status !== 'EARNED_REWARD'\)/);
  assert.match(ui, /function grantAdSupply\(\)/);
  assert.match(ui, /game\.adSupplyYear = game\.year/);
  assert.match(ui, /case 'ad-supply': sfx\.click\(\); openAdSupply\(\); break;/);
  assert.match(ui, /case 'ad-supply-go': watchAdSupply\(\); break;/);
});

test('ui.js — 성을 함락한 뒤 앱 평점을 한 번 청한다(앱에서만)', () => {
  assert.match(ui, /if \(win && iAmAttacker\) captureReviewPending = true;/);
  assert.match(ui, /maybeAskReviewAfterCapture\(\)/);
  assert.match(ui, /SamgukAds\.maybeRequestReview\(\)/);
});

test('app-ads.txt — 구글 발행자 ID 한 줄', () => {
  const txt = read('app-ads.txt');
  assert.match(txt, /^google\.com, pub-1842356287298197, DIRECT, f08c47fec0942fa0$/m);
});
