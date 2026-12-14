"""삼국 한 턴 — 장수 고유 특기 라이브 검증 (390×844)

사용: python3 tests/verify_specialties.py [URL] [TAG]
  · 장수 상세·내정 카드·부대 편성·전장에서 특기 칩과 [특기 발동! ...] 표시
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
OUT = os.path.abspath(os.environ.get("SHOT_DIR", "/workspace/downloads/samguk-skills"))
CHROME = os.path.abspath(os.environ.get("CHROME", "/workspace/.cache/ms-playwright/chromium-1134/chrome-linux/chrome"))
UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 "
      "(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
CJK = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]")
os.makedirs(OUT, exist_ok=True)

steps, errors = [], []


def step(label, ok, extra=""):
    steps.append({"step": label, "ok": bool(ok), "extra": str(extra)[:300]})
    print(("OK   " if ok else "FAIL ") + label + ("  -> " + str(extra)[:220] if extra != "" else ""), flush=True)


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
    # 시트는 Esc 로 닫는다(긴 시트에서 닫기 버튼이 화면 밖으로 밀릴 수 있다)
    page.keyboard.press("Escape")
    page.wait_for_timeout(280)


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
    page.wait_for_timeout(1400)
    step("새 게임 시작(194년 조조)", page.locator('[data-act="cmd-group"]').count() > 0)

    if not page.locator('.cp-gens').count() or not page.locator('.cp-gens .gen-chip').count():
        if page.locator('[data-act="city-toggle"]').count():
            page.locator('[data-act="city-toggle"]').first.click()
            page.wait_for_timeout(500)

    # 1) 장수 상세 — 특기 칩 + 역할 + 설명
    page.locator('.cp-gens .gen-chip').first.click()
    page.wait_for_timeout(500)
    detail = page.locator('.gd-spec-line .sp-chip').count()
    descs = page.locator('.gd-specdesc > div').count()
    step("장수 상세에 특기 칩", detail > 0, f"{detail}개")
    step("장수 상세에 특기 설명", descs > 0, f"{descs}줄")
    if detail:
        tips = page.eval_on_selector_all('.gd-spec-line .sp-chip', "els => els.map(e => e.getAttribute('title'))")
        step("특기 칩에 짧은 툴팁", all(t and len(t) > 8 for t in tips), json.dumps(tips, ensure_ascii=False)[:160])
    ov = overflow(page)
    step("장수 상세 가로 넘침 없음", ov["docW"] <= ov["winW"] and not ov["bad"], json.dumps(ov, ensure_ascii=False)[:200])
    shot(page, "01-general-detail")
    close_sheet(page)

    # 2) 내정 장수 카드 — 병과·특기 칩
    open_group(page, "civil")
    page.wait_for_timeout(250)
    if page.locator('[data-act="cmd"][data-cmd="agri"]').count():
        page.locator('[data-act="cmd"][data-cmd="agri"]').first.click()
        page.wait_for_timeout(600)
        chips = page.locator('.officer-row .sp-chip').count()
        step("내정 장수 카드에 특기 칩", chips > 0, f"{chips}개")
        ov2 = overflow(page)
        step("장수 카드 가로 넘침 없음", ov2["docW"] <= ov2["winW"] and not ov2["bad"], json.dumps(ov2, ensure_ascii=False)[:200])
        shot(page, "02-officer-cards")
        close_sheet(page)

    # 3) 부대 편성 — 특기 칩
    open_group(page, "army")
    page.wait_for_timeout(250)
    if page.locator('[data-act="army-reorg"]').count():
        page.locator('[data-act="army-reorg"]').first.click()
        page.wait_for_timeout(650)
        rg = page.locator('.rg-card .sp-chip').count()
        step("부대 편성 카드에 특기 칩", rg > 0, f"{rg}개")
        ov3 = overflow(page)
        step("부대 편성 가로 넘침 없음", ov3["docW"] <= ov3["winW"] and not ov3["bad"], json.dumps(ov3, ensure_ascii=False)[:200])
        shot(page, "03-army-sheet")
        close_sheet(page)

    # 4) 전투 — 부대 정보의 특기 칩, 공격 로그/토스트의 [특기 발동!]
    open_group(page, "army")
    page.wait_for_timeout(250)
    march = page.locator('[data-act="march"]')
    if march.count():
        march.first.click()
        page.wait_for_timeout(800)
        if page.locator('[data-act="march-target"]').count():
            page.locator('[data-act="march-target"]').first.click()
            page.wait_for_timeout(550)
        for _ in range(3):
            if page.locator('[data-act="march-gen"]:not(.on)').count():
                page.locator('[data-act="march-gen"]:not(.on)').first.click()
                page.wait_for_timeout(180)
        if page.locator('[data-act="march-go"]').count():
            page.locator('[data-act="march-go"]').first.click()
            page.wait_for_timeout(1800)
    inbattle = page.locator("#scr-battle:not(.hidden)").count() > 0
    step("전장 진입", inbattle)
    if inbattle:
        shot(page, "04a-battle-enter")
        print("DEBUG bt-select", page.locator('[data-act="bt-select"]').count(),
              "bt-all", page.locator('[data-act="bt-all"]').count(), flush=True)
        if page.locator('[data-act="bt-all"]').count():
            page.locator('[data-act="bt-all"]').first.click()
            page.wait_for_timeout(500)
        page.locator('[data-act="bt-select"]').first.click(force=True)
        page.wait_for_timeout(450)
        bu = page.locator('.bu-spec .sp-chip').count()
        step("전장 부대 정보에 특기 칩", bu > 0, f"{bu}개")
        shot(page, "04-battle-unit")

        # 전군 돌격으로 붙여 싸우게 하고, 라운드를 넘겨 가며 특기 발동을 확인한다
        for round_i in range(10):
            if page.locator('[data-act="bt-all"]').count() and not page.locator('[data-act="bt-all"]').first.is_disabled():
                page.locator('[data-act="bt-all"]').first.click()
                page.wait_for_timeout(1200)
            log = page.locator("#bt-log").inner_text()
            if "[특기 발동!" in log or page.locator("#scr-battle.hidden").count():
                break
            nxt = page.locator('[data-act="bt-next"]')
            if nxt.count() and not nxt.first.is_disabled():
                nxt.first.click()
                page.wait_for_timeout(900)
            else:
                break
        body = page.locator("body").inner_text()
        log = page.locator("#bt-log").inner_text()
        marked = "[특기 발동!" in log or "[특기 발동!" in body
        step("전투 로그·토스트에 특기 표시", marked, log[-200:].replace("\n", " | "))
        ov4 = overflow(page)
        step("전장 가로 넘침 없음", ov4["docW"] <= ov4["winW"] and not ov4["bad"], json.dumps(ov4, ensure_ascii=False)[:200])
        shot(page, "05-battle-log")

    hj = hanja(page)
    step("화면에 한자 0자", len(hj) == 0, "".join(hj[:8]))
    step("콘솔 오류 0건", len(errors) == 0, json.dumps(errors[:4], ensure_ascii=False)[:300])

    print(json.dumps({"tag": TAG, "steps": steps, "errors": errors[:5]}, ensure_ascii=False))
    browser.close()

failed = [s for s in steps if not s["ok"]]
sys.exit(1 if failed else 0)
