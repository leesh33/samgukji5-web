"""삼국 한 턴 — 전투 기상·지형 라이브 검증 (390×844)

사용: python3 tests/verify_weather.py [URL] [TAG]
  · 상단 기상 배지 · 기상/지형 안내 시트 · 칸 지형 안내 · 부대 발밑 지형
  · [오늘의 날씨] 로그 · 라운드가 바뀌며 기상이 바뀌는지
  · 콘솔 오류 0건 · 가로 넘침 0건 · 한자 0자
"""
import json
import os
import re
import sys

from playwright.sync_api import sync_playwright

from _cmdmenu import open_group

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4173/index.html"
TAG = sys.argv[2] if len(sys.argv) > 2 else "local"
OUT = os.path.abspath(os.environ.get("SHOT_DIR", "/workspace/downloads/samguk-weather"))
CHROME = os.path.abspath(os.environ.get("CHROME", "/workspace/.cache/ms-playwright/chromium-1134/chrome-linux/chrome"))
UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 "
      "(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
CJK = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]")
os.makedirs(OUT, exist_ok=True)

steps, errors = [], []
WEATHER_KO = ["맑음", "안개", "비", "강풍"]


def step(label, ok, extra=""):
    steps.append({"step": label, "ok": bool(ok), "extra": str(extra)[:400]})
    print(("OK   " if ok else "FAIL ") + label + ("  -> " + str(extra)[:260] if extra != "" else ""), flush=True)


def shot(page, name, full=False):
    path = os.path.join(OUT, f"{TAG}-{name}.png")
    page.screenshot(path=path, full_page=full)
    print("SHOT " + os.path.basename(path), flush=True)
    return path


def overflow(page):
    return page.evaluate("""() => {
      const w = document.documentElement.clientWidth;
      const bad = [];
      document.querySelectorAll('body *').forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && (r.right > w + 1.5 || r.left < -1.5)) {
          const cs = getComputedStyle(el);
          if (cs.position === 'fixed' || cs.overflowX === 'auto' || cs.overflowX === 'scroll') return;
          bad.push({tag: el.tagName, cls: String(el.className || '').slice(0, 40), txt: (el.textContent || '').trim().slice(0, 24)});
        }
      });
      return { docW: document.documentElement.scrollWidth, winW: w, bad: bad.slice(0, 8) };
    }""")


def hanja(page):
    return page.evaluate("() => { const t = document.body.innerText; return t.match(/[\\u3400-\\u4dbf\\u4e00-\\u9fff\\uf900-\\ufaff]/g) || []; }")


def close_sheet(page):
    page.keyboard.press("Escape")
    page.wait_for_timeout(300)


def clear_popups(page):
    """전투 중 뜨는 일기토 도발·돌발 이벤트 시트를 처리한다(검증은 기상·지형이 목적).
    도발은 거절, 돌발 이벤트는 '물러난다'/첫 선택지로 답한다."""
    for _ in range(3):
        dec = page.locator('[data-act="provoke-decline"]').first
        if dec.count() and dec.is_visible():
            dec.click(force=True)
            page.wait_for_timeout(650)
            continue
        back = page.locator('[data-act="battle-event-go"][data-id="back"]').first
        if back.count() and back.is_visible():
            back.click(force=True)
            page.wait_for_timeout(650)
            continue
        ev = page.locator('[data-act="battle-event-go"]').first
        if ev.count() and ev.is_visible():
            ev.click(force=True)
            page.wait_for_timeout(650)
            continue
        sheet = page.locator('#sheet')
        if sheet.count() and sheet.first.is_visible():
            page.keyboard.press("Escape")
            page.wait_for_timeout(400)
            continue
        return


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                             is_mobile=True, has_touch=True, user_agent=UA, locale="ko-KR")
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))

    page.goto(BASE, wait_until="networkidle")
    page.wait_for_timeout(900)
    page.click('[data-act="new"]')
    page.wait_for_timeout(300)
    page.click('.sc-card[data-id="s194"]')
    page.wait_for_timeout(350)
    page.click('.lord-card[data-id="jojo"]')
    page.wait_for_timeout(1500)
    step("새 게임 시작(194년 조조)", page.locator('[data-act="cmd-group"]').count() > 0)

    # 출진 → 전장
    open_group(page, "army")
    page.wait_for_timeout(250)
    march = page.locator('[data-act="march"]')
    if march.count():
        march.first.click()
        page.wait_for_timeout(850)
        if page.locator('[data-act="march-target"]').count():
            page.locator('[data-act="march-target"]').first.click()
            page.wait_for_timeout(600)
        for _ in range(3):
            if page.locator('[data-act="march-gen"]:not(.on)').count():
                page.locator('[data-act="march-gen"]:not(.on)').first.click()
                page.wait_for_timeout(180)
        if page.locator('[data-act="march-go"]').count():
            page.locator('[data-act="march-go"]').first.click()
            page.wait_for_timeout(2000)
    inbattle = page.locator("#scr-battle:not(.hidden)").count() > 0
    step("전장 진입", inbattle)
    if not inbattle:
        print(json.dumps({"tag": TAG, "steps": steps, "errors": errors[:5]}, ensure_ascii=False))
        browser.close()
        sys.exit(1)

    # 1) 상단 기상 배지
    wx = page.locator("#bt-wx")
    badge = wx.inner_text() if wx.count() else ""
    step("상단에 기상 배지", wx.count() > 0 and any(k in badge for k in WEATHER_KO), badge)
    step("기상 배지 툴팁", bool(wx.get_attribute("title")), (wx.get_attribute("title") or "")[:80])
    shot(page, "01-battle-enter")

    # 2) 기상·지형 안내 시트
    wx.click()
    page.wait_for_timeout(500)
    sheet = page.locator(".sheet, #sheet").inner_text() if page.locator(".sheet, #sheet").count() else page.locator("body").inner_text()
    step("기상 안내 시트에 네 날씨", all(k in sheet for k in WEATHER_KO), sheet[:120].replace("\n", " | "))
    step("기상 안내 시트에 지형 설명", "지형" in sheet and "숲" in sheet and "성벽" in sheet)
    ov1 = overflow(page)
    step("기상 시트 가로 넘침 없음", ov1["docW"] <= ov1["winW"] and not ov1["bad"], json.dumps(ov1, ensure_ascii=False)[:200])
    shot(page, "02-weather-sheet")
    close_sheet(page)

    # 3) [오늘의 날씨] 로그
    log = page.locator("#bt-log").inner_text()
    step("전장 로그에 [오늘의 날씨]", "[오늘의 날씨]" in log, log[:120].replace("\n", " | "))

    # 4) 빈 칸 탭 → 칸 지형 안내
    box = page.locator("#battle-canvas").bounding_box()
    tile = None
    if box:
        tile = int((box["width"] - 2) // 11)
        # (5,1) 칸 — 첫 라운드에 비어 있을 가능성이 높다
        page.mouse.click(box["x"] + tile * 5 + tile / 2, box["y"] + tile * 1 + tile / 2)
        page.wait_for_timeout(500)
    ter = page.locator(".bt-ter")
    ter_txt = ter.inner_text() if ter.count() else ""
    step("빈 칸을 누르면 지형 안내", ter.count() > 0 and any(k in ter_txt for k in ["평지", "숲", "산", "강", "성벽", "도로"]), ter_txt[:120])
    shot(page, "03-tile-terrain")

    # 5) 부대 선택 → 발밑 지형
    clear_popups(page)
    if page.locator('[data-act="bt-select"]').count():
        page.locator('[data-act="bt-select"]').first.click(force=True)
        page.wait_for_timeout(450)
    bu = page.locator(".bu-ter")
    bu_txt = bu.inner_text() if bu.count() else ""
    step("부대 정보에 발밑 지형", bu.count() > 0 and "발밑" in bu_txt, bu_txt[:120])
    shot(page, "04-unit-terrain")

    # 6) 라운드를 넘기며 기상 변화 — 3라운드마다 [오늘의 날씨] 알림
    seen_badge = {badge}
    changes = 0
    for i in range(14):
        if page.locator("#scr-battle.hidden").count():
            break
        clear_popups(page)
        allbtn = page.locator('[data-act="bt-all"]')
        if allbtn.count() and not allbtn.first.is_disabled():
            allbtn.first.click(force=True)
            page.wait_for_timeout(1200)
        clear_popups(page)
        nxt = page.locator('[data-act="bt-next"]')
        if nxt.count() and not nxt.first.is_disabled():
            nxt.first.click(force=True)
            page.wait_for_timeout(950)
        else:
            page.wait_for_timeout(400)
        if page.locator("#scr-battle.hidden").count():
            break
        cur = page.locator("#bt-wx").inner_text() if page.locator("#bt-wx").count() else ""
        if cur and cur not in seen_badge:
            seen_badge.add(cur)
            changes += 1
        log = page.locator("#bt-log").inner_text()
        if log.count("[오늘의 날씨]") >= 2 and changes >= 1:
            break
    log = page.locator("#bt-log").inner_text()
    step("라운드가 바뀌며 기상 알림이 다시 남는다", log.count("[오늘의 날씨]") >= 2, f"{log.count('[오늘의 날씨]')}회 / 배지 변화 {changes}")
    step("기상이 실제로 바뀌었다(배지)", changes >= 1, " / ".join(sorted(seen_badge)))
    if not page.locator("#scr-battle.hidden").count():
        shot(page, "05-weather-changed")

    ov2 = overflow(page)
    step("전장 가로 넘침 없음", ov2["docW"] <= ov2["winW"] and not ov2["bad"], json.dumps(ov2, ensure_ascii=False)[:200])
    hj = hanja(page)
    step("화면에 한자 0자", len(hj) == 0, "".join(hj[:8]))
    step("콘솔 오류 0건", len(errors) == 0, json.dumps(errors[:4], ensure_ascii=False)[:300])

    print(json.dumps({"tag": TAG, "steps": steps, "errors": errors[:5]}, ensure_ascii=False))
    browser.close()

failed = [s for s in steps if not s["ok"]]
sys.exit(1 if failed else 0)
