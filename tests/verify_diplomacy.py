"""삼국 한 턴 — 외교 강화(항복 권고·연합군·공물·동맹 파기) 라이브 검증 (390×844)

사용: python3 tests/verify_diplomacy.py [URL] [TAG]
  · 외교 시트에 항복 권고·연합군·공물 요구 버튼이 있고, 예상 성공률과 조건이 보이는지
  · 사신의 한 줄 대사가 조건 미달 이유를 전하는지
  · 항복 권고 → 성·장수 흡수, 공물 요구 → 금·식량 획득, 연합군 → 12개월 연합 표시
  · 동맹 파기 1차 누름 → 명성/우호도 경고, 2차 누름 → 실제 파기
  · 콘솔 오류 0건 · 가로 넘침 0건 · 화면 한자 0자
검증용 세이브는 tests/make_diplomacy_save.mjs 가 만든다.
"""
import json
import os
import re
import sys

from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4175/index.html"
TAG = sys.argv[2] if len(sys.argv) > 2 else "local"
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.abspath(os.environ.get("SHOT_DIR", os.path.join(ROOT, "downloads", "samguk-diplomacy")))
SAVE = os.path.join(OUT, "save.json")
CHROME = os.path.abspath(os.environ.get("CHROME", "/workspace/.cache/ms-playwright/chromium-1134/chrome-linux/chrome"))
UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 "
      "(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
CJK = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]")
os.makedirs(OUT, exist_ok=True)

steps, errors = [], []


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


def sheet_title(page):
    return page.locator("#sheet-title").inner_text() if page.locator("#sheet-title").count() else ""


def toast_text(page):
    t = page.locator("#toast")
    return t.inner_text() if t.count() and t.is_visible() else ""


def open_row(page, name):
    row = page.locator(".dp-row", has_text=name).first
    if row.locator(".dp-power").count() == 0:
        row.locator(".dp-top").click()
        page.wait_for_timeout(450)
    return row


with open(SAVE, encoding="utf-8") as f:
    save_json = f.read()

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                              is_mobile=True, has_touch=True, user_agent=UA, locale="ko-KR")
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))

    page.goto(BASE, wait_until="networkidle")
    page.evaluate("(j) => localStorage.setItem('samguk5.auto', j)", save_json)
    page.reload(wait_until="networkidle")
    page.wait_for_timeout(700)
    page.click("#btn-continue")
    page.wait_for_timeout(1800)
    step("검증용 세이브로 본 게임 진입", page.locator("#scr-game").is_visible(), page.locator("#hud-faction").inner_text())

    page.click('[data-act="diplomacy"]')
    page.wait_for_timeout(700)
    rows = page.locator(".dp-row").count()
    head = page.locator("#sheet").inner_text()
    step("외교 시트 열림", sheet_title(page) == "외교" and rows >= 10, f"{rows}세력")
    step("새 외교 안내(연합군 600·공물) 표시", "연합군 600" in head and "공물" in head)
    shot(page, "01-diplomacy-list")

    # 1) 조건이 모자란 강대 세력 — 왜 안 되는지 사신 대사와 조건 줄로
    strong = open_row(page, "유표군")
    why = strong.locator(".dp-why").inner_text() if strong.locator(".dp-why").count() else ""
    envoy = strong.locator(".dp-envoy").inner_text() if strong.locator(".dp-envoy").count() else ""
    step("힘 비교(성·병력·배수) 표시", strong.locator(".dp-power").count() == 1 and "배" in strong.locator(".dp-power").inner_text(),
         strong.locator(".dp-power").inner_text().replace("\n", " | "))
    step("항복·공물·연합 예상 성공률/조건 한눈에", strong.locator(".dp-cond").count() == 1 and "항복" in strong.locator(".dp-cond").inner_text(),
         strong.locator(".dp-cond").inner_text().replace("\n", " | "))
    step("조건 미달 이유를 문장으로", "2.5배" in why or "공동의 적" in why, why.replace("\n", " | ")[:180])
    step("사신의 한 줄 대사", "사신" in envoy and len(envoy) > 20, envoy.replace("\n", " | ")[:180])
    o = overflow(page)
    step("가로 넘침 없음(펼친 외교 행)", o["docW"] <= o["winW"] and not o["bad"], json.dumps(o, ensure_ascii=False)[:200])
    shot(page, "02-strong-conditions")

    # 2) 항복 권고 — 여포 1성, 병력 1,200
    weak = open_row(page, "여포군")
    sur = weak.locator('[data-kind="surrender"]')
    sur_txt = sur.inner_text() if sur.count() else ""
    step("항복 권고 버튼 + 예상 성공률", sur.count() == 1 and "%" in sur_txt and not sur.is_disabled(), sur_txt.replace("\n", " / "))
    step("항복 권고 성공률이 조건 줄에도", "항복" in weak.locator(".dp-cond").inner_text() and "%" in weak.locator(".dp-cond").inner_text(),
         weak.locator(".dp-cond").inner_text().replace("\n", " | "))
    shot(page, "03-surrender-panel")
    sur.click()
    page.wait_for_timeout(900)
    msg = toast_text(page)
    step("항복 권고 실행 → 무혈 흡수 결과", "항복 권고를 받아들였습니다" in msg, msg[:240])
    step("흡수 뒤 세력 목록에서 사라짐", page.locator(".dp-row", has_text="여포군").count() == 0)
    shot(page, "04-surrender-result")

    # 3) 공물 요구 — 유비 1성, 금 4,000 · 식량 9,000
    trib = open_row(page, "유비군")
    tbtn = trib.locator('[data-kind="tribute"]')
    ttxt = tbtn.inner_text() if tbtn.count() else ""
    step("공물 요구 버튼 + 받아낼 금·성공률", tbtn.count() == 1 and "금" in ttxt and "%" in ttxt, ttxt.replace("\n", " / "))
    shot(page, "05-tribute-panel")
    tbtn.click()
    page.wait_for_timeout(900)
    msg = toast_text(page)
    step("공물 요구 실행 → 금·식량 획득", "공물을 바쳤습니다" in msg and "금" in msg, msg[:240])
    shot(page, "06-tribute-result")

    # 4) 연합군 결성 — 원술과 함께 유표를 친다
    coal = open_row(page, "원술군")
    cbtn = coal.locator('[data-act="coalition-open"]')
    ctxt = cbtn.inner_text() if cbtn.count() else ""
    step("연합군 버튼 + 공동의 적·승낙률", cbtn.count() == 1 and "유표" in ctxt and "%" in ctxt, ctxt.replace("\n", " / "))
    cbtn.click()
    page.wait_for_timeout(700)
    step("연합군 결성 시트", "연합군 결성" in sheet_title(page), sheet_title(page))
    targets = page.locator('[data-act="coalition-do"]')
    step("공동의 적 후보 목록", targets.count() >= 1, f"{targets.count()}곳")
    if targets.count():
        step("후보에 승낙률·금 600", "%" in targets.first.inner_text() and "600" in targets.first.inner_text(),
             targets.first.inner_text().replace("\n", " / ")[:160])
    o = overflow(page)
    step("가로 넘침 없음(연합군 시트)", o["docW"] <= o["winW"] and not o["bad"], json.dumps(o, ensure_ascii=False)[:160])
    shot(page, "07-coalition-targets")
    if targets.count():
        targets.first.click()
        page.wait_for_timeout(1000)
        msg = toast_text(page)
        step("연합군 결성 실행 → 12개월 연합", "연합했습니다" in msg and "12개월" in msg, msg[:240])
        row2 = page.locator(".dp-row", has_text="원술군").first
        step("세력 행에 연합 기한·공동의 적 표시", "연합" in row2.inner_text() and "유표" in row2.inner_text(),
             row2.inner_text().replace("\n", " | ")[:200])
        shot(page, "08-coalition-result")

    # 5) 동맹 파기 — 도겸과 12개월 동맹, 두 번 눌러 확정
    ally = open_row(page, "도겸군")
    bbtn = ally.locator('[data-kind="break"]')
    step("동맹 파기 버튼", bbtn.count() == 1, bbtn.inner_text().replace("\n", " / ") if bbtn.count() else "")
    bbtn.click()
    page.wait_for_timeout(500)
    ally = page.locator(".dp-row", has_text="도겸군").first
    warn = ally.locator(".warn-box").inner_text() if ally.locator(".warn-box").count() else ""
    step("1차 누름 → 명성·우호도 경고", "명성 -15" in warn and "우호도 -30" in warn, warn.replace("\n", " | ")[:220])
    shot(page, "09-break-warning")
    ally.locator('[data-kind="break"]').click()
    page.wait_for_timeout(900)
    msg = toast_text(page)
    step("2차 누름 → 동맹 파기 실행", "동맹을 깨뜨렸습니다" in msg, msg[:240])
    row3 = page.locator(".dp-row", has_text="도겸군").first
    step("파기 뒤 관계가 동맹이 아님", "동맹" not in row3.locator(".dp-rel").inner_text(), row3.locator(".dp-rel").inner_text().replace("\n", " | "))
    shot(page, "10-break-result")

    o = overflow(page)
    step("가로 넘침 없음(최종)", o["docW"] <= o["winW"] and not o["bad"], json.dumps(o, ensure_ascii=False)[:200])
    hj = hanja(page)
    step("화면에 한자 0자", len(hj) == 0, "".join(hj[:8]))
    step("콘솔 오류 0건", len(errors) == 0, json.dumps(errors[:4], ensure_ascii=False)[:300])

    print(json.dumps({"tag": TAG, "steps": steps, "errors": errors[:5]}, ensure_ascii=False))
    browser.close()

failed = [s for s in steps if not s["ok"]]
sys.exit(1 if failed else 0)
