#!/usr/bin/env python3
"""삼국 한 턴 — 군사 브리핑 · 자동 내정 라이브 검증 (390×844 · iPhone UA · 실제 터치)

사용:
  LD_LIBRARY_PATH=/workspace/chromelibs python3 tests/verify_briefing_autodev.py [URL] [TAG]
"""
import json
import os
import re
import sys

from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4199/index.html"
TAG = sys.argv[2] if len(sys.argv) > 2 else "local"
OUT = os.path.abspath(os.environ.get("SHOT_DIR", "downloads/samguk-briefing-autodev"))
CHROME = os.path.abspath(os.environ.get(
    "CHROME", "/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell"))
UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 "
      "(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
CJK = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]")
os.makedirs(OUT, exist_ok=True)

steps, errors, warnings, shots = [], [], [], {}


def step(label, ok, extra=""):
    steps.append({"step": label, "ok": bool(ok), "extra": str(extra)[:300]})
    print(("OK   " if ok else "FAIL ") + label + ("  -> " + str(extra)[:180] if str(extra) else ""), flush=True)


def shot(page, name, full=False):
    path = os.path.join(OUT, f"{TAG}-{name}.png")
    page.screenshot(path=path, full_page=full)
    shots[name] = path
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


def sheet_title(page):
    return page.locator("#sheet-title").inner_text().strip()


def sheet_open(page):
    return not page.locator("#sheet").evaluate("el => el.classList.contains('hidden')")


def wait_sheet(page, title, timeout=3000):
    try:
        page.wait_for_function("""(t) => {
          const s = document.querySelector('#sheet');
          return s && !s.classList.contains('hidden') && document.querySelector('#sheet-title').textContent.trim() === t;
        }""", arg=title, timeout=timeout)
        return True
    except Exception:
        return False


def ap(page):
    return page.locator("#res-ap").inner_text().strip()


def dismiss_popup(page):
    for _ in range(3):
        btn = page.locator('[data-act="promo-ok"]').first
        if not btn.count() or not btn.is_visible():
            return
        btn.click()
        page.wait_for_timeout(400)


def text_has_cjk(page, sel="#sheet-body"):
    txt = page.locator(sel).inner_text()
    m = CJK.search(txt)
    return (m.group(0) if m else ""), txt


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                              is_mobile=True, has_touch=True, user_agent=UA)
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(("console", m.text)) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(("pageerror", str(e))))
    page.on("requestfailed", lambda r: warnings.append(("reqfail", r.url[:90])))

    # ---------- 게임 시작 ----------
    page.goto(BASE, wait_until="networkidle")
    page.wait_for_timeout(800)
    step("타이틀 화면", page.locator(".title-mark h1").is_visible(), page.title())
    page.click('.title-menu [data-act="new"]')
    page.wait_for_timeout(350)
    page.click('.sc-card[data-id="s194"]')
    page.wait_for_timeout(400)
    page.click('.lord-card[data-id="jojo"]')
    page.wait_for_timeout(1400)
    step("본 게임 진입", page.locator("#scr-game").is_visible(), page.locator("#hud-faction").inner_text())
    dismiss_popup(page)

    # ---------- 군사 브리핑 (새 달 자동 / ☰ 군의) ----------
    opened = wait_sheet(page, "군사 브리핑", 2500)
    if not opened:                      # 조용한 달이면 저절로 뜨지 않는다 — 메뉴에서 연다
        page.click('[data-act="menu"]')
        page.wait_for_timeout(350)
        page.click('#sheet-body [data-act="briefing"]')
        page.wait_for_timeout(450)
    opened = sheet_open(page) and sheet_title(page) == "군사 브리핑"
    step("군사 브리핑 시트가 열린다", opened, sheet_title(page))
    step("참모가 말한다", page.locator(".bfr-who b").count() == 1 and "지력" in page.locator(".bfr-who span").inner_text(),
         page.locator(".bfr-who").inner_text().replace("\n", " / "))
    rows = page.locator(".bfr-row").count()
    step("위험·기회를 2~3줄로 짚는다", 1 <= rows <= 3, f"{rows}줄")
    texts = page.locator(".bfr-text").all_inner_texts()
    step("줄마다 문장이 있다", all(len(t.strip()) >= 8 for t in texts), texts)
    btns = page.locator(".bfr-go").all_inner_texts()
    step("줄마다 바로 실행 버튼", len(btns) == rows and all(b.strip() for b in btns), btns)
    hit, txt = text_has_cjk(page)
    step("브리핑에 한자 0자", hit == "", hit or "한자 없음")
    o = overflow(page)
    step("브리핑 시트 가로 넘침 없음", len(o["bad"]) == 0, o["bad"])
    shot(page, "01-briefing")

    # ---------- 한 줄 바로 실행 ----------
    ap_before = ap(page)
    log_before = page.evaluate("() => JSON.parse(localStorage.getItem('samguk5.auto') || '{}').log?.length || 0")
    go = page.locator('[data-act="brief-go"][data-id^="cmd:"]:not([disabled]), '
                      '[data-act="brief-go"][data-id^="trade:"]:not([disabled]), '
                      '[data-act="brief-go"][data-id^="special:"]:not([disabled])')
    if go.count():
        first_btn = go.first
        cmd_id = first_btn.get_attribute("data-id")
        first_btn.click()
        page.wait_for_timeout(900)
        ap_after = ap(page)
        step("추천 행동을 원탭으로 실행 — 행동력이 줄었다", ap_before != ap_after, f"{ap_before} → {ap_after} · {cmd_id}")
        step("실행 뒤에도 브리핑 시트가 갱신된다", sheet_open(page) and sheet_title(page) == "군사 브리핑", sheet_title(page))
        shot(page, "02-briefing-run")
    else:
        step("추천 행동을 원탭으로 실행", False, "실행 가능한 줄이 없음")

    # 출진 줄 — 전장 준비 화면이 그 성·그 적 성으로 열린다
    march = page.locator('[data-act="brief-go"][data-id^="march:"]:not([disabled])')
    if march.count():
        target_city = march.first.get_attribute("data-id").split(":")[-1]
        march.first.click()
        page.wait_for_timeout(800)
        step("출진 줄은 전장 준비 화면으로 이어진다", sheet_open(page) and sheet_title(page).endswith("출진"), sheet_title(page))
        page.evaluate("() => window.scrollTo(0,0)")
        shot(page, "02a-briefing-march")
        page.keyboard.press("Escape")
        page.wait_for_timeout(500)
    else:
        step("출진 줄은 전장 준비 화면으로 이어진다", True, "이번 달엔 출진 줄 없음(생략)")

    page.keyboard.press("Escape")
    page.wait_for_timeout(450)

    # ---------- 자동 내정 설정 ----------
    page.click('[data-act="menu"]')
    page.wait_for_timeout(350)
    page.click('#sheet-body [data-act="autodev"]')
    page.wait_for_timeout(450)
    step("☰ 군의 → 자동 내정 시트", sheet_open(page) and sheet_title(page) == "자동 내정", sheet_title(page))
    chips = page.locator(".ad-all .pick-chip").count()
    step("세력 전체 방침 6가지(끔·균형·금·식량·치안·징병)", chips == 6, chips)
    page.click('.ad-all .pick-chip[data-policy="gold"]')
    page.wait_for_timeout(450)
    on_txt = page.locator(".ad-all .pick-chip.on").inner_text().strip()
    step("세력 전체 '금' 방침이 켜짐", on_txt == "금", on_txt)
    city_rows = page.locator(".ad-city").count()
    step("성마다 방침을 따로 정할 수 있다", city_rows >= 2, f"{city_rows}성")
    page.locator('.ad-city').nth(1).locator('.pick-chip[data-policy="food"]').click()
    page.wait_for_timeout(450)
    head1 = page.locator(".ad-city").nth(1).locator(".ad-city-head span").inner_text()
    step("성별 방침이 전체 방침을 덮는다", "이 성만" in head1 and "식량" in head1, head1)
    turn_label = page.locator('[data-act="autodev-turnend"]').inner_text()
    page.click('[data-act="autodev-turnend"]')
    page.wait_for_timeout(400)
    turn_label2 = page.locator('[data-act="autodev-turnend"]').inner_text()
    step("턴 종료 자동 실행을 껐다 켤 수 있다", turn_label != turn_label2, f"{turn_label.strip()} → {turn_label2.strip()}")
    if "꺼짐" in turn_label2:
        page.click('[data-act="autodev-turnend"]')
        page.wait_for_timeout(400)
    o = overflow(page)
    step("자동 내정 시트 가로 넘침 없음", len(o["bad"]) == 0, o["bad"])
    hit, txt = text_has_cjk(page)
    step("자동 내정 시트에 한자 0자", hit == "", hit or "한자 없음")
    shot(page, "03-autodev-settings")
    page.keyboard.press("Escape")
    page.wait_for_timeout(450)

    # ---------- 성 시트의 자동 칩 ----------
    if not page.locator("#citypanel").evaluate("el => el.classList.contains('open')"):
        page.click('.cs-toggle')
        page.wait_for_timeout(420)
    auto_chip = page.locator(".dlg-chip.auto")
    step("성 시트 담당 줄에 자동 내정 칩", auto_chip.count() == 1 and auto_chip.inner_text().strip().startswith("자동"),
         auto_chip.inner_text().strip() if auto_chip.count() else "없음")
    shot(page, "05-city-auto-chip")
    page.click(".dlg-chip.auto")
    page.wait_for_timeout(600)
    step("그 칩이 그 성의 자동 내정 시트를 연다", sheet_open(page) and sheet_title(page) == "자동 내정", sheet_title(page))
    page.keyboard.press("Escape")
    page.wait_for_timeout(450)

    # ---------- 턴 종료 연동 — 새 달에 저절로 돌고 브리핑이 뜬다 ----------
    page.click('[data-act="endturn"]')
    page.wait_for_timeout(500)
    page.click('[data-act="endturn"]')
    page.wait_for_timeout(2400)
    dismiss_popup(page)
    month = page.locator("#hud-date").inner_text()
    step("턴이 넘어가 새 달이 밝았다", "2월" in month, month)
    # 달의 소식이 먼저 떴으면 닫고, 그 뒤에 참모 브리핑이 이어서 뜬다
    if sheet_open(page) and sheet_title(page) != "군사 브리핑":
        step("새 달 소식 창", True, sheet_title(page))
        page.keyboard.press("Escape")
        page.wait_for_timeout(1400)
    auto_sheet = wait_sheet(page, "군사 브리핑", 6000)
    step("새 달에 군사 브리핑이 이어서 뜬다", auto_sheet, sheet_title(page) if sheet_open(page) else "시트 없음")
    if auto_sheet:
        mini = page.locator(".ad-mini span").count()
        step("브리핑에 턴 종료 자동 내정 결과가 함께 온다", mini >= 1,
             page.locator(".ad-mini").inner_text().replace("\n", " / ")[:160] if mini else "결과 없음")
        o = overflow(page)
        step("새 달 브리핑 가로 넘침 없음", len(o["bad"]) == 0, o["bad"])
        shot(page, "06-month-briefing")
        page.keyboard.press("Escape")
        page.wait_for_timeout(600)

    # ---------- 지금 자동 내정 실행 (남은 행동력으로 직접) ----------
    page.click('[data-act="menu"]')
    page.wait_for_timeout(350)
    page.click('#sheet-body [data-act="autodev"]')
    page.wait_for_timeout(500)
    prev_items = page.locator(".ad-result .ad-item").count()
    step("자동 내정 시트에 지난 실행 결과가 남아 있다", prev_items >= 1,
         page.locator(".ad-result").inner_text().replace("\n", " / ")[:160] if prev_items else "결과 없음")
    ap_before = ap(page)
    page.click('[data-act="autodev-run"]')
    page.wait_for_timeout(1000)
    items = page.locator(".ad-result .ad-item").count()
    step("지금 자동 내정 실행 — 어느 성에서 무엇을 올렸는지", items >= 1,
         page.locator(".ad-result").inner_text().replace("\n", " / ")[:160] if items else "결과 없음")
    ap_after = ap(page)
    step("자동 내정이 행동력을 썼다", ap_before != ap_after, f"{ap_before} → {ap_after}")
    o = overflow(page)
    step("실행 결과 화면 가로 넘침 없음", len(o["bad"]) == 0, o["bad"])
    shot(page, "04-autodev-result")
    page.keyboard.press("Escape")
    page.wait_for_timeout(450)

    # ---------- 마무리 ----------
    o = overflow(page)
    step("지도 화면 가로 넘침 없음", len(o["bad"]) == 0, o["bad"])
    step("콘솔 오류 0건", len(errors) == 0, errors[:4])
    shot(page, "07-map")

    result = {"base": BASE, "tag": TAG, "ok": all(s["ok"] for s in steps), "steps": steps,
              "errors": errors[:10], "warnings": warnings[:10], "shots": shots}
    print(json.dumps({k: result[k] for k in ("ok", "errors")}, ensure_ascii=False), flush=True)
    with open(os.path.join(OUT, f"{TAG}-report.json"), "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=1)
    ctx.close()
    browser.close()
    sys.exit(0 if result["ok"] else 1)
