/* ─────────────────────────────────────────────
   ads.js — 1.0.1 iOS 앱 다리: 앱 평점 · 보상형 광고(금·군량 보급)
   ─────────────────────────────────────────────
   앱은 페이지 스크립트보다 먼저 아래를 심는다.
     window.__SAMGUK_NATIVE__ = { shell:'ios', appleAuth, storeReview, rewardedAd, appVersion:'1.0.1', ... }
   · 브라우저 / 1.0.0 앱 : storeReview·rewardedAd 가 없어 아래 함수는 모두 '아무 일도 하지 않는다'.
     그래서 웹에 그대로 배포해도 화면·동작이 달라지지 않는다.
   · 1.0.1 앱 : 보급 버튼이 보이고, 누르면 AdMob 보상형 광고를 띄운다.

   페이지 → 앱 : postMessage { type:'requestReview' }
                 postMessage { type:'showRewardedAd', requestId, rewardKey }
   앱 → 페이지 : SamgukNative.onRewardedAdResult(requestId, status)
                 SamgukNative.onReviewResult(status)   (sync.js 가 이 파일의 함수로 넘겨 준다)
   status: EARNED_REWARD(끝까지 봄) · CLOSED(보상 없이 닫힘) · ERROR(못 띄움)
   ───────────────────────────────────────────── */

const REVIEW_KEY = 'samguk5.reviewAsked';
const AD_TIMEOUT_MS = 90000;   // 앱 광고가 이 시간 안에 끝나지 않으면 실패로 본다

let seq = 0;
const pending = new Map();

export function nativeInfo() {
  const n = globalThis.__SAMGUK_NATIVE__;
  return (n && typeof n === 'object') ? n : null;
}

/* 앱 평점을 청할 수 있는 앱인가(iOS 16.4+ 등) */
export function reviewAvailable() {
  const n = nativeInfo();
  return !!(n && n.storeReview);
}

/* 보상형 광고를 띄울 수 있는 앱인가 — 웹·1.0.0 앱은 false */
export function adsAvailable() {
  const n = nativeInfo();
  return !!(n && n.rewardedAd);
}

function post(msg) {
  try {
    const rn = globalThis.ReactNativeWebView;
    if (rn && typeof rn.postMessage === 'function') {
      rn.postMessage(JSON.stringify(msg));
      return true;
    }
  } catch (e) { /* 다리가 없으면 웹 방식으로 */ }
  return false;
}

/* 앱 평점 — 기기당 한 번만 청한다. 실제로 창이 뜰지는 iOS 가 정한다(Apple 정책). */
export function maybeRequestReview() {
  if (!reviewAvailable()) return false;
  try {
    if (localStorage.getItem(REVIEW_KEY) === '1') return false;
    localStorage.setItem(REVIEW_KEY, '1');
  } catch (e) { /* 저장 못 해도 한 번은 보낸다 */ }
  return post({ type: 'requestReview' });
}

/**
 * 보상형 광고를 띄우고 끝날 때까지 기다린다.
 * @param {string} rewardKey  'supply' 같은 보상 이름(앱은 로그·분석에만 쓴다)
 * @returns {Promise<'EARNED_REWARD'|'CLOSED'|'ERROR'|'UNAVAILABLE'|'TIMEOUT'>}
 */
export function showRewardedAd(rewardKey) {
  return new Promise((resolve) => {
    if (!adsAvailable()) { resolve('UNAVAILABLE'); return; }
    const id = 'ad-' + Date.now().toString(36) + '-' + (++seq);
    const timer = setTimeout(() => {
      if (pending.delete(id)) resolve('TIMEOUT');
    }, AD_TIMEOUT_MS);
    pending.set(id, (status) => { clearTimeout(timer); resolve(status); });
    if (!post({ type: 'showRewardedAd', requestId: id, rewardKey })) {
      pending.delete(id);
      clearTimeout(timer);
      resolve('ERROR');
    }
  });
}

/* 앱이 결과를 돌려주는 자리 — sync.js 의 SamgukNative 가 부른다 */
export function onRewardedAdResult(requestId, status) {
  const done = pending.get(requestId);
  if (!done) return 'ok';
  pending.delete(requestId);
  done(status);
  return 'ok';
}

export function onReviewResult(status) {
  if (typeof console !== 'undefined' && console.debug) console.debug('[samguk] review', status);
  return 'ok';
}

/* sync.js 가 쓰는 전역 훅 — 모듈 로드 순서와 상관없이 늘 같은 함수를 가리킨다 */
try {
  globalThis.__SAMGUK_AD_RESULT__ = onRewardedAdResult;
  globalThis.__SAMGUK_REVIEW_RESULT__ = onReviewResult;
} catch (e) { /* 무시 */ }
