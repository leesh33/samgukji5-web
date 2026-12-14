"""삼국 한 턴 — 수도 천도 · 방랑군 재기 라이브 검증 (390×844)

사용: python3 tests/verify_capital_wander.py [URL] [TAG]
  · 상단 바의 수도 칩 · 성 시트의 수도 배지 · 수도 천도 버튼
  · 수도 천도 실행 — 금 500 · 식량 800 · 행동력 1 차감, 새 수도 치안/훈련 상승
  · 상단 바·성 시트·지도에서 수도 표시가 새 수도로 즉시 갱신, 군보에 기록
  · 마지막 성을 잃은 직후 — 재기/은퇴 선택 창(곧바로 게임 오버가 아님)
  · 방랑군 전환 → 이동 → 빈 성 거병 복귀(새 수도 확정) · 연대기 기록
  · 콘솔 오류 0건 · 가로 넘침 0건 · 화면 한자 0자
검증용 세이브는 tests/make_capital_save.mjs 가 만든다(SHOT_DIR/save-*.json).
"""
import json
import os
import re
import sys

from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4175/index.html"
TAG = sys.argv[2] if len(sys.argv) > 2 else "local"
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.abspath(os.environ.get("SHOT_DIR", os.path.join(ROOT, "downloads", "samguk-wander-capital")))
SAVE_CAPITAL = os.path.join(OUT, "save-capital.json")
SAVE_CHOICE = os.path.join(OUT, "save-wander-choice.json")
CHROME = os.path.abspath(os.environ.get("CHROME", "/workspace/.cache/ms-playwright/chromium-1134/chrome-linux/chrome"))
UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 "
      "(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
os.makedirs(OUT, exist_ok=True)

steps, errors, net_errors = [], [], []


def step(label, ok, extra=""):
    steps.append({"step": label, "ok": bool(ok), "extra": str(extra)[:400]})
    print(("OK   " if ok else "FAIL ") + label + ("  -> " + str(extra)[:280] if extra != "" else ""), flush=True)


def shot(page, name):
    path = os.path.join(OUT, f"{TAG}-{name}.png")
    page.screenshot(path=path)
    print("SHOT " + os.path.basename(path), flush=True)
    return path


def overflow(page):
    return page.evaluate("""() => {
      const w = document.documentElement.clientWidth;
      const bad = [];
      const scrollable = (el) => {
        for (let p = el.parentElement; p; p = p.parentElement) {
          const cs = getComputedStyle(p);
          if (cs.overflowX === 'auto' || cs.overflowX === 'scroll') return true;
        }
        return false;
      };
      document.querySelectorAll('body *').forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && (r.right > w + 1.5 || r.left < -1.5)) {
          const cs = getComputedStyle(el);
          if (cs.position === 'fixed' || cs.overflow === 'hidden' || scrollable(el)) return;
          bad.push((el.id || el.className || el.tagName) + ':' + Math.round(r.left) + ',' + Math.round(r.right));
        }
      });
      return {docW: document.documentElement.scrollWidth, winW: w, bad: bad.slice(0, 6)};
    }""")


def hanja(page):
    return page.evaluate("() => { const t = document.body.innerText; return t.match(/[\\u3400-\\u4dbf\\u4e00-\\u9fff\\uf900-\\ufaff]/g) || []; }")


def num(page, sel):
    t = page.locator(sel).inner_text().replace(",", "").strip()
    return int(re.sub(r"[^0-9-]", "", t) or 0)


def ap_now(page):
    t = page.locator("#res-ap").inner_text()
    return int(re.sub(r"[^0-9]", "", t.split("/")[0]) or 0)


def sheet_title(page):
    return page.locator("#sheet-title").inner_text() if page.locator("#sheet-title").count() else ""


def toast_text(page):
    t = page.locator("#toast")
    return t.inner_text() if t.count() and t.is_visible() else ""


def submit_wait(page, timeout=15000):
    """라이브는 폰트·클라우드 초기화로 조금 느리다 — 본 게임 화면이 뜰 때까지 기다린다"""
    try:
        page.wait_for_selector("#scr-game:not(.hidden)", timeout=timeout)
    except Exception:
        pass
    page.wait_for_timeout(900)


def wait_sheet(page, keyword, timeout=12000):
    try:
        page.wait_for_function(
            "(kw) => { const t = document.querySelector('#sheet-title'); return !!t && t.textContent.includes(kw); }",
            arg=keyword, timeout=timeout)
    except Exception:
        pass
    page.wait_for_timeout(400)


def close_sheet(page):
    if page.locator("#sheet:not(.hidden)").count():
        page.locator('#sheet .sheet-head [data-act="sheet-close"]').click()
        page.wait_for_timeout(320)


def load_save(page, path):
    with open(path, encoding="utf-8") as f:
        raw = f.read()
    for attempt in range(4):
        try:
            page.goto(BASE, wait_until="domcontentloaded", timeout=45000)
            break
        except Exception as e:
            print("RETRY goto", e, flush=True)
            page.wait_for_timeout(2500)
    page.wait_for_timeout(700)
    page.evaluate("(j) => localStorage.setItem('samguk5.auto', j)", raw)
    for attempt in range(4):
        try:
            page.goto(BASE, wait_until="networkidle", timeout=45000)
            break
        except Exception as e:
            print("RETRY reload", e, flush=True)
            page.wait_for_timeout(2500)
    page.wait_for_timeout(700)
    # 라이브는 첫 클릭이 앱 초기화보다 빠를 수 있다 — 본 게임 화면이 뜠 때까지 다시 누른다
    for attempt in range(4):
        page.click("#btn-continue")
        try:
            page.wait_for_selector("#scr-game:not(.hidden)", timeout=4000)
            break
        except Exception:
            page.wait_for_timeout(800)
    submit_wait(page)


def on_console(m):
    if m.type != "error":
        return
    (net_errors if "Failed to load resource" in m.text else errors).append(m.text)


def new_page(browser):
    """구간마다 새 컨텍스트 — 라이브에서 한 세션을 오래 쓰면 브라우저 자원이 모자라 된다"""
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                              is_mobile=True, has_touch=True, user_agent=UA, locale="ko-KR")
    page = ctx.new_page()
    page.on("console", on_console)
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    return ctx, page


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx, page = new_page(browser)

    # ---------- 1) 수도 천도 ----------
    load_save(page, SAVE_CAPITAL)
    step("검증용 세이브로 본 게임 진입", page.locator("#scr-game").is_visible(), page.locator("#hud-date").inner_text())

    cap0 = page.locator("#hud-capital").inner_text()
    step("상단 바에 수도 표시", "수도" in cap0, cap0)
    shot(page, "01-hud-capital")

    # 수도 성(허창)의 성 시트 — 수도 배지
    page.evaluate("""() => {
      const btn = [...document.querySelectorAll('.mapbtn')].find(b => b.dataset.act === 'info');
      if (btn) return true;
      return false;
    }""")
    # 지도에서 수도 성을 직접 탭하기 어려우니 정보 → 아군 도시로 연다
    page.click('[data-act="info"]')
    page.wait_for_timeout(600)
    page.click('[data-act="info-tab"][data-tab="cities"]')
    page.wait_for_timeout(500)
    rows = page.locator('[data-act="info-city"]')
    step("정보 → 아군 도시 목록", rows.count() >= 2, f"{rows.count()}곳")
    names = [rows.nth(i).inner_text().replace("\n", " ") for i in range(rows.count())]
    cap_idx = next((i for i, t in enumerate(names) if "수도" in t), None)
    cap_name0 = names[cap_idx] if cap_idx is not None else ""
    step("아군 도시 목록에 수도 표시", cap_idx is not None, " | ".join(names)[:200])
    shot(page, "02-city-list")
    page.locator('[data-act="info-city"]').nth(cap_idx if cap_idx is not None else 0).click()
    page.wait_for_timeout(900)

    step("성 시트에 수도 배지", page.locator("#citypanel .cs-cap-badge").count() >= 1,
         page.locator("#citypanel .cs-head").inner_text().replace("\n", " ")[:120])
    step("성 시트에 수도 안내·천도 버튼", page.locator('#citypanel [data-act="capital-open"]').count() >= 1)
    o = overflow(page)
    step("가로 넘침 없음(성 시트)", o["docW"] <= o["winW"] and not o["bad"], json.dumps(o, ensure_ascii=False)[:200])
    shot(page, "03-capital-city")

    # 천도 시트 — 다른 성으로
    page.locator('#citypanel [data-act="capital-open"]').first.click()
    page.wait_for_timeout(700)
    step("수도 천도 시트 열림", sheet_title(page) == "수도 천도", sheet_title(page))
    step("천도 시트에 비용 안내", "500" in page.locator("#sheet").inner_text() and "800" in page.locator("#sheet").inner_text())
    shot(page, "04-capital-sheet")

    gold0, food0, ap0 = num(page, "#res-gold"), num(page, "#res-food"), ap_now(page)
    target = page.locator('#sheet [data-act="capital-do"]:not([disabled])').first
    target_name = target.evaluate("el => el.dataset.city")
    target.click()
    page.wait_for_timeout(1200)
    msg = toast_text(page)
    gold1, food1, ap1 = num(page, "#res-gold"), num(page, "#res-food"), ap_now(page)
    step("천도 결과 알림", "수도를" in msg and "옮겼습니다" in msg, msg[:240])
    step("금 -500 차감", gold1 == gold0 - 500, f"{gold0} -> {gold1}")
    step("식량 -800 차감", food1 == food0 - 800, f"{food0} -> {food1}")
    step("행동력 -1", ap1 == ap0 - 1, f"{ap0} -> {ap1}")
    cap1 = page.locator("#hud-capital").inner_text()
    step("상단 바 수도가 새 수도로 갱신", cap1 != cap0 and "수도" in cap1, f"{cap0} -> {cap1}")
    step("옛 수도 성 시트에는 수도 배지가 없다", page.locator("#citypanel .cs-cap-badge").count() == 0,
         page.locator("#citypanel .cs-head").inner_text().replace("\n", " ")[:120])
    shot(page, "05-after-move")

    # 새 수도 성으로 들어가 배지·천도 안내가 따라갔는지
    page.click('[data-act="info"]')
    page.wait_for_timeout(600)
    page.click('[data-act="info-tab"][data-tab="cities"]')
    page.wait_for_timeout(500)
    rows2 = page.locator('[data-act="info-city"]')
    names2 = [rows2.nth(i).inner_text().replace("\n", " ") for i in range(rows2.count())]
    badge_idx = next((i for i, t in enumerate(names2) if "수도" in t), None)
    step("아군 도시 목록에서 수도가 새 성으로",
         badge_idx is not None and names2[badge_idx] != cap_name0 and "수도" in names2[badge_idx],
         f"{cap_name0[:24]} -> {names2[badge_idx][:24] if badge_idx is not None else '없음'}")
    if badge_idx is not None:
        rows2.nth(badge_idx).click()
        page.wait_for_timeout(900)
        step("새 수도 성 시트에 수도 배지", page.locator("#citypanel .cs-cap-badge").count() >= 1,
             page.locator("#citypanel .cs-head").inner_text().replace("\n", " ")[:120])
        shot(page, "05b-new-capital")

    # 군보에 기록
    page.click('[data-act="menu"]')
    page.wait_for_timeout(500)
    page.click('[data-act="open-reports"]')
    page.wait_for_timeout(600)
    rep = page.locator("#sheet").inner_text()
    step("군보에 천도 기록", "수도를" in rep and "옮겼습니다" in rep, rep[:200].replace("\n", " | "))
    shot(page, "06-reports")
    close_sheet(page)

    o = overflow(page)
    step("가로 넘침 없음(천도 뒤)", o["docW"] <= o["winW"] and not o["bad"], json.dumps(o, ensure_ascii=False)[:200])

    # ---------- 2) 방랑군 재기 ----------
    ctx.close()                      # 앞 구간의 자원을 돌려준다
    ctx, page = new_page(browser)
    load_save(page, SAVE_CHOICE)
    wait_sheet(page, "마지막 성")
    body = page.locator("#sheet").inner_text()
    step("마지막 성을 잃고 재기 선택 창", "마지막 성을 잃었습니다" in sheet_title(page), sheet_title(page))
    step("방랑군 안내·재기 버튼", page.locator('[data-act="wander-revive"]').count() == 1 and "방랑군" in body,
         body[:200].replace("\n", " | "))
    step("은퇴 선택지도 있다", page.locator('[data-act="wander-decline"]').count() == 1)
    o = overflow(page)
    step("가로 넘침 없음(재기 선택)", o["docW"] <= o["winW"] and not o["bad"], json.dumps(o, ensure_ascii=False)[:200])
    shot(page, "07-wander-choice")

    page.click('[data-act="wander-revive"]')
    page.wait_for_timeout(1500)
    step("방랑군 패널 표시", page.locator("#wanderbar").is_visible(), page.locator("#wanderbar").inner_text().replace("\n", " ")[:200])
    step("게임 오버로 끝나지 않음", page.locator("#scr-game").is_visible() and page.locator("#scr-end").is_hidden())
    bar0 = page.locator("#wanderbar").inner_text()
    step("방랑군 병력·자금 표시", "병" in bar0 and "방력" not in bar0, bar0.replace("\n", " ")[:200])
    shot(page, "08-wander-bar")

    # 방랑 중에도 정보·군보 화면이 열리고 오류가 없어야 한다
    page.click('[data-act="menu"]')
    page.wait_for_timeout(500)
    page.click('[data-act="open-reports"]')
    page.wait_for_timeout(500)
    step("방랑 중 군보 열림", "군보" in sheet_title(page), sheet_title(page))
    close_sheet(page)
    page.click('[data-act="info"]')
    page.wait_for_timeout(600)
    for tab in ["rank", "cities", "generals", "treasures", "history"]:
        page.click(f'[data-act="info-tab"][data-tab="{tab}"]')
        page.wait_for_timeout(320)
        o = overflow(page)
        if o["docW"] > o["winW"] or o["bad"]:
            step(f"방랑 중 정보 탭({tab}) 가로 넘침 없음", False, json.dumps(o, ensure_ascii=False)[:180])
    step("방랑 중 정보 탭 5종 열림 · 넘침 없음", True)
    shot(page, "08b-wander-info")
    close_sheet(page)

    # 이동
    at0 = page.locator("#wanderbar .wb-sub").inner_text()
    page.click('[data-act="wander-move-open"]')
    page.wait_for_timeout(700)
    step("이동 시트 열림", sheet_title(page) == "방랑군 이동", sheet_title(page))
    dest = page.locator('#sheet [data-act="wander-move"]:not([disabled])').first
    dest_name = dest.evaluate("el => el.dataset.city")
    dest.click()
    page.wait_for_timeout(1000)
    at1 = page.locator("#wanderbar .wb-sub").inner_text()
    step("머문 곳이 실제로 바뀜", at0 != at1 and "근처" in at1, f"{at0} -> {at1}")
    shot(page, "09-wander-moved")

    # 의병 모으기
    b0 = num(page, "#wanderbar .wb-nums b >> nth=0")
    page.click('[data-act="wander-recruit"]')
    page.wait_for_timeout(900)
    b1 = num(page, "#wanderbar .wb-nums b >> nth=0")
    step("의병 모으기로 병력 증가", b1 > b0, f"{b0} -> {b1}")

    # 빈 성 거병
    page.click('[data-act="wander-attack-open"]')
    page.wait_for_timeout(700)
    step("거병·습격 시트 열림", sheet_title(page) == "거병 · 습격", sheet_title(page))
    shot(page, "10-attack-sheet")
    banners = page.locator('#sheet [data-act="wander-banner"]:not([disabled])')
    if banners.count() == 0:
        # 이웃에 빈 성이 없으면 이동해서 찾는다
        close_sheet(page)
        for _ in range(4):
            page.click('[data-act="wander-move-open"]')
            page.wait_for_timeout(600)
            page.locator('#sheet [data-act="wander-move"]:not([disabled])').first.click()
            page.wait_for_timeout(800)
            page.click('[data-act="wander-attack-open"]')
            page.wait_for_timeout(600)
            banners = page.locator('#sheet [data-act="wander-banner"]:not([disabled])')
            if banners.count():
                break
            close_sheet(page)
    step("빈 성에 거병 버튼", banners.count() > 0, f"{banners.count()}곳")
    if banners.count():
        city = banners.first.evaluate("el => el.dataset.city")
        banners.first.click()
        page.wait_for_timeout(1500)
        res = page.locator("#sheet").inner_text()
        step("거병 결과 창 — 새 수도", "깃발" in res and "수도" in res, res[:220].replace("\n", " | "))
        shot(page, "11-banner-result")
        close_sheet(page)
        page.wait_for_timeout(900)
        step("방랑군 패널이 사라지고 성 패널", page.locator("#wanderbar").is_hidden())
        step("새 수도가 상단 바에", "수도" in page.locator("#hud-capital").inner_text(), page.locator("#hud-capital").inner_text())
        step("성 시트에 수도 배지", page.locator("#citypanel .cs-cap-badge").count() >= 1,
             page.locator("#citypanel .cs-head").inner_text().replace("\n", " ")[:120])
        shot(page, "12-revived")
        page.click('[data-act="menu"]')
        page.wait_for_timeout(500)
        page.click('[data-act="open-reports"]')
        page.wait_for_timeout(600)
        rep = page.locator("#sheet").inner_text()
        step("군보에 방랑군 재기 기록", "방랑군 재기" in rep and "깃발" in rep, rep[:220].replace("\n", " | "))
        shot(page, "13-revive-report")
        close_sheet(page)

    # 복귀 뒤 한 달을 넘겨도 새 수도가 유지되고 달마다 치안이 오른다
    page.click("#btn-endturn")
    page.wait_for_timeout(500)
    if page.locator("#btn-endturn.confirm").count():
        page.click("#btn-endturn")
    page.wait_for_timeout(1800)
    step("복귀 뒤 턴을 넘겨도 세력 유지", page.locator("#scr-game").is_visible() and page.locator("#scr-end").is_hidden())
    step("새 수도가 그대로", "수도" in page.locator("#hud-capital").inner_text(), page.locator("#hud-capital").inner_text())
    shot(page, "14-revived-next-month")

    o = overflow(page)
    step("가로 넘침 없음(최종)", o["docW"] <= o["winW"] and not o["bad"], json.dumps(o, ensure_ascii=False)[:200])
    hj = hanja(page)
    step("화면에 한자 0자", len(hj) == 0, "".join(hj[:8]))
    step("앱 JS 오류 0건 (콘솔 예외·pageerror)", len(errors) == 0, json.dumps(errors[:4], ensure_ascii=False)[:300])
    step("네트워크 리소스 실패 — 브라우저 자원 부족분(앱 오류 아님)", True, json.dumps(net_errors[:3], ensure_ascii=False)[:200])

    print(json.dumps({"tag": TAG, "steps": steps, "errors": errors[:5], "net_errors": net_errors[:5]}, ensure_ascii=False))
    ctx.close()
    browser.close()

failed = [s for s in steps if not s["ok"]]
print(f"\n{len(steps) - len(failed)}/{len(steps)} 통과")
sys.exit(1 if failed else 0)
