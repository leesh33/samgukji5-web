"""삼국 한 턴 — 전투 2배속 · 위임 지휘(성향 3종) · ⏩ 자동 결판 검증 (390×844)

사용: python3 tests/verify_speed_delegate.py [URL] [TAG]
  · 전술 바(1×/2× · 위임 · 맹공/수비/계략 · 자동 결판)가 실제로 뜨는지
  · 2× 를 누르면 표시·localStorage 가 바뀌는지
  · 위임을 켜면 성향대로 아군이 움직이고, 끄면 직접 지휘로 돌아오는지
  · 자동 결판 확인 시트 → 결과 요약까지
  · 콘솔 오류 0건 · 가로 넘침 0건 · 한자 0자
"""
import json
import os
import re
import sys

from playwright.sync_api import sync_playwright

from _cmdmenu import open_group

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4174/index.html"
TAG = sys.argv[2] if len(sys.argv) > 2 else "local"
OUT = os.path.abspath(os.environ.get("SHOT_DIR", "/workspace/downloads/samguk-speed-ai"))
CHROME = os.path.abspath(os.environ.get("CHROME", "/workspace/.cache/ms-playwright/chromium-1134/chrome-linux/chrome"))
UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 "
      "(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
CJK = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]")
os.makedirs(OUT, exist_ok=True)

steps, errors = [], []


def step(label, ok, extra=""):
    steps.append({"step": label, "ok": bool(ok), "extra": str(extra)[:400]})
    print(("OK   " if ok else "FAIL ") + label + ("  -> " + str(extra)[:260] if extra != "" else ""), flush=True)


def shot(page, name):
    path = os.path.join(OUT, f"{TAG}-{name}.png")
    page.screenshot(path=path)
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


def clear_popups(page):
    """전투 중 뜨는 일기토 도발·돌발 이벤트 시트를 처리한다(검증은 배속·위임이 목적)."""
    for _ in range(3):
        dec = page.locator('[data-act="provoke-decline"]').first
        if dec.count() and dec.is_visible():
            dec.click(force=True)
            page.wait_for_timeout(600)
            continue
        back = page.locator('[data-act="battle-event-go"][data-id="back"]').first
        if back.count() and back.is_visible():
            back.click(force=True)
            page.wait_for_timeout(600)
            continue
        ev = page.locator('[data-act="battle-event-go"]').first
        if ev.count() and ev.is_visible():
            ev.click(force=True)
            page.wait_for_timeout(600)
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

    clear_popups(page)

    # 1) 전술 바 — 배속·위임·성향·자동 결판
    tac = page.locator("#bt-tactics")
    txt = tac.inner_text() if tac.count() else ""
    step("전술 바가 있다", tac.count() > 0 and tac.is_visible())
    step("배속 버튼 1×·2×", page.locator('[data-act="bt-speed"][data-speed="1"]').count() > 0
         and page.locator('[data-act="bt-speed"][data-speed="2"]').count() > 0, txt.replace("\n", " | ")[:120])
    step("위임 토글 버튼", page.locator('[data-act="bt-delegate"]').count() > 0)
    traits = [t for t in page.locator('[data-act="bt-trait"]').all_inner_texts()]
    step("성향 3종(맹공·수비·계략)", len(traits) == 3 and all(k in " ".join(traits) for k in ["맹공", "수비", "계략"]), " / ".join(traits))
    step("자동 결판 버튼", page.locator('[data-act="bt-auto"]').count() > 0)
    shot(page, "01-tactics-bar")

    # 2) 2배속 켜기 — 표시 + localStorage
    page.click('[data-act="bt-speed"][data-speed="2"]')
    page.wait_for_timeout(400)
    on_sp = page.locator(".bt-sp.on").inner_text() if page.locator(".bt-sp.on").count() else ""
    saved = page.evaluate("() => localStorage.getItem('samguk_battle_speed')")
    step("2× 를 누르면 2× 가 켜진다", "2×" in on_sp, on_sp)
    step("배속이 localStorage 에 남는다", saved == "2", str(saved))
    shot(page, "02-speed-2x")
    page.click('[data-act="bt-speed"][data-speed="1"]')
    page.wait_for_timeout(350)
    back = page.locator(".bt-sp.on").inner_text() if page.locator(".bt-sp.on").count() else ""
    saved1 = page.evaluate("() => localStorage.getItem('samguk_battle_speed')")
    step("1× 로 되돌릴 수 있다", "1×" in back and saved1 == "1", f"{back} / {saved1}")
    page.click('[data-act="bt-speed"][data-speed="2"]')
    page.wait_for_timeout(300)

    # 3) 성향 선택 — 위임을 켜기 전에 고른다(켤 때 그 성향으로 맡긴다)
    for name in ["맹공", "수비", "계략"]:
        page.click(f'[data-act="bt-trait"]:has-text("{name}")')
        page.wait_for_timeout(300)
        on = page.locator(".bt-trait.on").inner_text() if page.locator(".bt-trait.on").count() else ""
        step(f"성향 {name} 선택", name in on, on)
    saved_dg = page.evaluate("() => localStorage.getItem('samguk_battle_delegate')")
    step("성향 선택이 localStorage 에 남는다", bool(saved_dg) and '"trait":"scheme"' in saved_dg, str(saved_dg))

    # 4) 위임 켜기 → 아군 부대가 성향대로 스스로 움직인다
    page.click('[data-act="bt-delegate"]')
    page.wait_for_timeout(450)
    dg = page.locator('[data-act="bt-delegate"]')
    log = page.locator("#bt-log").inner_text()
    step("위임 켜짐 표시", "위임 중" in dg.inner_text() and dg.get_attribute("aria-pressed") == "true", dg.inner_text())
    step("위임 지휘 로그(고른 성향)", "[위임 지휘]" in log and "계략" in log, [l for l in log.split("\n") if "위임" in l][:2])
    saved_dg = page.evaluate("() => localStorage.getItem('samguk_battle_delegate')")
    step("위임 켜짐이 localStorage 에 남는다", bool(saved_dg) and '"on":true' in saved_dg, str(saved_dg))
    done = page.locator(".bt-card.done").count()
    attacks = log.count("의 공격!") + log.count("화계") + log.count("혼란")
    step("위임 중 아군이 스스로 행동", done > 0 or attacks > 0, f"행동 마친 부대 {done} · 행동 로그 {attacks}")
    shot(page, "03-delegate-scheme")
    page.wait_for_timeout(900)
    shot(page, "04-delegate-running")

    # 5) 위임 끄기 — 직접 지휘로
    if page.locator("#scr-battle.hidden").count() == 0:
        clear_popups(page)
        page.click('[data-act="bt-delegate"]')
        page.wait_for_timeout(500)
        dg2 = page.locator('[data-act="bt-delegate"]')
        log2 = page.locator("#bt-log").inner_text()
        step("위임을 끄면 직접 지휘로", dg2.get_attribute("aria-pressed") == "false" and "위임 해제" in log2, dg2.inner_text())
        shot(page, "05-delegate-off")

    # 6) ⏩ 자동 결판 — 확인 시트 → 결과 요약
    clear_popups(page)
    page.click('[data-act="bt-auto"]')
    page.wait_for_timeout(500)
    sheet = page.locator("#sheet")
    sheet_txt = sheet.inner_text() if sheet.count() else ""
    step("자동 결판 확인 시트", "자동 결판" in sheet_txt and "결판한다" in sheet_txt, sheet_txt.replace("\n", " | ")[:140])
    shot(page, "06-auto-finish-confirm")
    page.click('[data-act="bt-auto-go"]')
    page.wait_for_timeout(1600)
    res = page.locator("#sheet").inner_text() if page.locator("#sheet").count() else ""
    step("결판 뒤 결과 요약", ("승전" in res or "패전" in res) and "라운드" in res, res.replace("\n", " | ")[:160])
    step("전장이 끝났다", page.locator('[data-act="bt-auto"]').count() > 0
         and page.locator('[data-act="bt-auto"]').first.is_disabled(), "자동 결판 비활성")
    shot(page, "07-result-summary")

    ov = overflow(page)
    step("가로 넘침 없음", ov["docW"] <= ov["winW"] and not ov["bad"], json.dumps(ov, ensure_ascii=False)[:200])
    hj = hanja(page)
    step("화면에 한자 0자", len(hj) == 0, "".join(hj[:8]))
    step("콘솔 오류 0건", len(errors) == 0, json.dumps(errors[:4], ensure_ascii=False)[:300])

    print(json.dumps({"tag": TAG, "steps": steps, "errors": errors[:5]}, ensure_ascii=False))
    browser.close()

failed = [s for s in steps if not s["ok"]]
sys.exit(1 if failed else 0)
