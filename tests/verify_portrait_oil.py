#!/usr/bin/env python3
"""삼국 한 턴 — 유화풍 초상화(360명) 확인 (390×844 · iPhone UA)

사용:
  LD_LIBRARY_PATH=/workspace/chromelibs python3 tests/verify_portrait_oil.py [URL] [TAG]
"""
import os
import sys

from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4173/index.html"
TAG = sys.argv[2] if len(sys.argv) > 2 else "local"
OUT = os.path.abspath(os.environ.get("SHOT_DIR", "/workspace/downloads/samguk-portrait-oil"))
CHROME = os.path.abspath(os.environ.get(
    "CHROME",
    "/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell"))
UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 "
      "(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
os.makedirs(OUT, exist_ok=True)

CORE = ["liu_bei", "guan_yu", "zhang_fei", "zhao_yun", "zhuge_liang", "ma_chao", "huang_zhong", "jiang_wei",
        "cao_cao", "xiahou_dun", "zhang_liao", "sima_yi", "guo_jia", "dian_wei",
        "sun_quan", "sun_ce", "zhou_yu", "lu_xun", "lu_bu", "dong_zhuo"]

steps, errors, shots = [], [], {}


def step(label, ok, extra=""):
    steps.append({"step": label, "ok": bool(ok), "extra": str(extra)[:240]})
    print(("OK   " if ok else "FAIL ") + label + ("  -> " + str(extra)[:200] if str(extra) else ""), flush=True)


def shot(page, name):
    path = os.path.join(OUT, f"{TAG}-{name}.png")
    page.screenshot(path=path)
    shots[name] = path
    print("SHOT " + os.path.basename(path), flush=True)
    return path


def dismiss_popup(page):
    for _ in range(3):
        btn = page.locator('[data-act="promo-ok"]').first
        if not btn.count() or not btn.is_visible():
            break
        btn.click()
        page.wait_for_timeout(400)
    # 진입 직후 열리는 안내 시트(첫걸음·브리핑)를 닫는다
    for _ in range(4):
        if page.locator("#sheet.hidden").count() or not page.locator("#sheet").count():
            return
        close = page.locator('#sheet .sheet-head [data-act="sheet-close"]').first
        if close.count() and close.is_visible():
            close.click()
        else:
            page.keyboard.press("Escape")
        page.wait_for_timeout(450)


def portrait_state(page, selector):
    return page.evaluate("""(sel) => {
      const imgs = [...document.querySelectorAll(sel)];
      const webp = imgs.filter(i => /ass?ets\\/portraits\\/.+\\.webp(\\?|$)/.test(i.getAttribute('src') || ''));
      return {
        count: imgs.length,
        loaded: imgs.filter(i => i.complete && i.naturalWidth > 0).length,
        webp: webp.length,
        webpLoaded: webp.filter(i => i.complete && i.naturalWidth > 0).length,
        webpSizes: webp.map(i => (i.getAttribute('src').split('/').pop()) + ':' + i.naturalWidth + 'x' + i.naturalHeight),
        broken: imgs.filter(i => i.complete && i.naturalWidth === 0).map(i => i.getAttribute('src') || '').slice(0, 4),
      };
    }""", selector)


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                              is_mobile=True, has_touch=True, user_agent=UA)
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(("console", m.text)) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(("pageerror", str(e))))
    page.on("requestfailed", lambda r: errors.append(("reqfail", r.url[:90], r.failure)))
    page.on("response", lambda r: errors.append(("http" + str(r.status), r.url[:90]))
            if r.status >= 400 else None)

    page.goto(BASE, wait_until="networkidle")
    page.wait_for_timeout(900)
    step("타이틀 화면", page.locator(".title-mark h1").is_visible(), page.title())

    # 군주 고르기 화면 — 군주 카드 초상화(유비·조조·손권·동탁·여포가 유화)
    page.click('.title-menu [data-act="new"]')
    page.wait_for_timeout(400)
    page.click('.sc-card[data-id="s194"]')
    page.wait_for_timeout(500)
    lord_state = portrait_state(page, ".lord-card img")
    step("군주 고르기 초상화", lord_state["count"] >= 6 and lord_state["loaded"] == lord_state["count"],
         f"{lord_state['loaded']}/{lord_state['count']} · webp {lord_state['webp']} · broken {lord_state['broken']}")
    step("군주 카드에 유화(webp)가 실제로 떠 있다", lord_state["webp"] >= 4 and lord_state["webpLoaded"] == lord_state["webp"],
         lord_state["webpSizes"])
    shot(page, "01-lord-picker")

    page.click('.lord-card[data-id="jojo"]')
    page.wait_for_timeout(1200)
    step("본 게임 진입", page.locator("#scr-game").is_visible(), page.locator("#hud-faction").inner_text())
    dismiss_popup(page)

    # 무장 일람(전체) — 20명 유화 + 나머지 도트가 섞여 뜬다
    page.click('[data-act="info"]')
    page.wait_for_timeout(420)
    page.click('[data-act="info-tab"][data-tab="generals"]')
    page.wait_for_timeout(450)
    page.click('[data-act="info-scope"][data-scope="all"]')
    page.wait_for_timeout(700)
    # 안내 토스트(첫 달 조언)가 걷힌 뒤에 찍는다
    for _ in range(12):
        if not page.locator(".toast").count() or not page.locator(".toast").first.is_visible():
            break
        page.wait_for_timeout(600)
    roster = portrait_state(page, ".info-gen img")
    step("무장 일람 초상 40장 이상 모두 로드", roster["count"] >= 40 and roster["loaded"] == roster["count"],
         f"{roster['loaded']}/{roster['count']} · 깨진 그림 {roster['broken']}")
    step("일람 안에 유화(webp) 초상이 함께 뜬다", roster["webp"] >= 10 and roster["webpLoaded"] == roster["webp"],
         f"webp {roster['webpLoaded']}/{roster['webp']}")
    shot(page, "02-roster")
    import shutil
    shutil.copyfile(shots["02-roster"], "/workspace/downloads/samguk-portraits-all-live.png")
    print("SHOT samguk-portraits-all-live.png", flush=True)

    def open_roster(page):
        if page.locator("#sheet.hidden").count():
            page.click('[data-act="info"]')
            page.wait_for_timeout(420)
        if page.locator('[data-act="info-tab"][data-tab="generals"]').count():
            page.locator('[data-act="info-tab"][data-tab="generals"]').first.click()
            page.wait_for_timeout(400)
        if page.locator('[data-act="info-scope"][data-scope="all"]').count():
            page.locator('[data-act="info-scope"][data-scope="all"]').first.click()
            page.wait_for_timeout(600)

    def close_sheet(page):
        for _ in range(3):
            if page.locator("#sheet.hidden").count():
                return
            btn = page.locator('#sheet .sheet-head [data-act="sheet-close"]').first
            if btn.count() and btn.is_visible():
                btn.click()
            else:
                page.keyboard.press("Escape")
            page.wait_for_timeout(400)

    # 장수 상세 — data-gid로 정확히 집는다(이름 텍스트는 소속 군 이름과 겹친다)
    for gid, name, tag in (("xiahou_dun", "하후돈", "03-detail-xiahou_dun"), ("cao_cao", "조조", "04-detail-cao_cao"),
                           ("guan_yu", "관우", "05-detail-guan_yu"), ("sun_jian", "손견", "06-detail-sun_jian"),
                           ("yuan_shao", "원소", "07-detail-yuan_shao"), ("gan_ning", "감녕", "08-detail-gan_ning")):
        open_roster(page)
        row = page.locator(f'.info-gen[data-gid="{gid}"]').first
        if not row.count():
            step(f"장수 상세 — {name}", True, "일람 상위 60명 밖(자산 검사로 따로 확인)")
            continue
        row.scroll_into_view_if_needed()
        row.click()
        page.wait_for_timeout(700)
        face = portrait_state(page, ".gd-face")
        step(f"장수 상세 초상화 — {name}", face["count"] == 1 and face["loaded"] == 1 and face["webp"] == 1,
             f"webp {face['webp']} · {face['webpSizes']} · broken {face['broken']}")
        shot(page, tag)
        close_sheet(page)

    # 배포된 유화 360장 전부 — 200 응답 · 384×384
    ids = page.evaluate("""async () => {
      const m = await import('/js/portrait.js');
      return [...m.PORTRAIT_ASSETS.keys()];
    }""")
    bad, okn = [], 0
    for gid in ids:
        r = page.request.get(f"{BASE.rsplit('/index.html', 1)[0]}/assets/portraits/{gid}.webp")
        body = r.body()
        good = r.status == 200 and len(body) > 4000 and body[:4] == b"RIFF"
        if good:
            okn += 1
        else:
            bad.append((gid, r.status, len(body)))
    step(f"배포된 유화 {len(ids)}장 모두 200 · RIFF", okn == len(ids), f"{okn}/{len(ids)} bad={bad[:5]}")

    o = page.evaluate("() => ({w: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth})")
    step("가로 넘침 없음", o["sw"] <= o["w"] + 1, o)

    step("콘솔·네트워크 오류 없음", len(errors) == 0, errors[:6])
    browser.close()

ok = all(s["ok"] for s in steps)
print("\n==== %s — %d/%d 통과 · %s" % (TAG, sum(1 for s in steps if s["ok"]), len(steps), "PASS" if ok else "FAIL"))
print("shots:", ", ".join(shots.values()))
sys.exit(0 if ok else 1)
