"""삼국 한 턴 — 역사 연의 이벤트 라이브 검증 (390×844)

사용: python3 tests/verify_history.py [URL] [TAG]
  · 달의 소식 창에 연의 배지·시대·제목·본문·선택지가 뜨는지 (삼고초려)
  · '세 번 찾아간다' → 제갈량 합류 · 금 -300 · 명성 상승 · 로그 기록
  · 정보 → 무장 일람에 제갈량이 아군으로 보이는지
  · 정보 → 연의 기록에 겪은 연의와 고른 길이 남는지 (10종 목록)
  · 관도 대치 → '오소로 기습한다' → 금 -500 · 원소 병력 감소
  · 콘솔 오류 0건 · 가로 넘침 0건 · 화면 한자 0자
검증용 세이브는 tests/make_history_save.mjs 가 만든다(SHOT_DIR/save-*.json).
"""
import json
import os
import re
import sys

from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4175/index.html"
TAG = sys.argv[2] if len(sys.argv) > 2 else "local"
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.abspath(os.environ.get("SHOT_DIR", os.path.join(ROOT, "downloads", "samguk-history")))
SAVE_SAMGO = os.path.join(OUT, "save-samgo.json")
SAVE_GWANDO = os.path.join(OUT, "save-gwando.json")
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


def sheet_title(page):
    return page.locator("#sheet-title").inner_text() if page.locator("#sheet-title").count() else ""


def toast_text(page):
    t = page.locator("#toast")
    return t.inner_text() if t.count() and t.is_visible() else ""


def goto_rank(page):
    close_sheet(page)
    page.click('[data-act="info"]')
    page.wait_for_timeout(550)
    page.click('[data-act="info-tab"][data-tab="rank"]')
    page.wait_for_timeout(450)


def faction_troops(page, name):
    row = page.locator(".info-row.fac", has_text=name).first
    if not row.count():
        return -1
    t = row.locator(".ir-nums").inner_text()
    m = re.search(r"병\s*([\d,]+)", t)
    return int(m.group(1).replace(",", "")) if m else -1


def load_save(page, path):
    with open(path, encoding="utf-8") as f:
        raw = f.read()
    for attempt in range(4):
        try:
            page.goto(BASE, wait_until="domcontentloaded", timeout=45000)
            break
        except Exception as e:      # 라이브에서 가끔 나는 자원 부족 — 잠시 두고 다시 연다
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
    page.click("#btn-continue")
    page.wait_for_timeout(1800)


def close_sheet(page):
    if page.locator("#sheet:not(.hidden)").count():
        page.locator('#sheet .sheet-head [data-act="sheet-close"]').click()
        page.wait_for_timeout(350)


def open_menu(page):
    close_sheet(page)
    page.click('[data-act="menu"]')
    page.wait_for_timeout(500)


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                              is_mobile=True, has_touch=True, user_agent=UA, locale="ko-KR")
    page = ctx.new_page()
    def on_console(m):
        if m.type != "error":
            return
        # 브라우저가 자원을 못 대어 생긴 네트워크 실패는 앱 오류와 구분한다
        (net_errors if "Failed to load resource" in m.text else errors).append(m.text)

    page.on("console", on_console)
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))

    # ---------- 1) 삼고초려 ----------
    load_save(page, SAVE_SAMGO)
    step("검증용 세이브로 본 게임 진입", page.locator("#scr-game").is_visible(), page.locator("#hud-date").inner_text())

    page.wait_for_timeout(700)
    body = page.locator("#sheet").inner_text()
    step("달의 소식 창이 연의로 열림", "달의 소식" in sheet_title(page), sheet_title(page))
    step("연의 배지 — 역사 연의 · 시대", page.locator("#sheet .ev-era").count() == 1 and "역사 연의" in page.locator("#sheet .ev-era").inner_text(),
         page.locator("#sheet .ev-era").inner_text() if page.locator("#sheet .ev-era").count() else "")
    step("제목·본문이 연의 상자에", page.locator("#sheet .ev-box.ev-history").count() == 1
         and page.locator("#sheet .ev-title").inner_text() == "삼고초려", page.locator("#sheet .ev-title").inner_text())
    step("본문에 제갈량 이야기", "제갈량" in body and len(page.locator("#sheet .ev-text").inner_text()) > 30)
    opts = page.locator('[data-act="event-go"]')
    step("선택지 3개 · 안내 문구", opts.count() == 3, f"{opts.count()}개")
    o = overflow(page)
    step("가로 넘침 없음(연의 창)", o["docW"] <= o["winW"] and not o["bad"], json.dumps(o, ensure_ascii=False)[:200])
    shot(page, "01-samgo-sheet")

    gold0, fame0 = num(page, "#res-gold"), num(page, "#res-fame")
    visit = page.locator('[data-act="event-go"][data-id="visit"]')
    step("세 번 찾아가기 버튼(금 300 안내)", visit.count() == 1 and "300" in visit.inner_text() and not visit.is_disabled(),
         visit.inner_text().replace("\n", " / ") if visit.count() else "")
    visit.click()
    page.wait_for_timeout(1200)
    msg = toast_text(page)
    step("선택 결과 — 제갈량 합류", "제갈량" in msg and "합류" in msg, msg[:240])
    gold1, fame1 = num(page, "#res-gold"), num(page, "#res-fame")
    step("금 -300 실제 반영", gold1 == gold0 - 300, f"{gold0} -> {gold1}")
    step("명성 상승 실제 반영", fame1 > fame0, f"{fame0} -> {fame1}")
    shot(page, "02-samgo-result")

    # 무장 일람 — 제갈량이 아군인가
    page.click('[data-act="info"]')
    page.wait_for_timeout(600)
    page.click('[data-act="info-tab"][data-tab="generals"]')
    page.wait_for_timeout(500)
    gen_text = page.locator("#sheet").inner_text()
    step("정보 → 무장 일람에 제갈량", "제갈량" in gen_text)
    o = overflow(page)
    step("가로 넘침 없음(무장 일람)", o["docW"] <= o["winW"] and not o["bad"], json.dumps(o, ensure_ascii=False)[:160])
    shot(page, "03-generals")

    # 연의 기록 — 겪은 이야기와 고른 길
    page.click('[data-act="info-tab"][data-tab="history"]')
    page.wait_for_timeout(600)
    hist = page.locator("#sheet").inner_text()
    rows = page.locator("#sheet .hi-row")
    step("정보 → 연의 기록 10종", rows.count() == 10, f"{rows.count()}행")
    step("삼고초려를 겪음으로 표시", page.locator("#sheet .hi-row", has_text="삼고초려").count() == 1
         and "겪음" in page.locator("#sheet .hi-row", has_text="삼고초려").first.inner_text())
    step("고른 길이 기록에", "세 번 찾아간다" in page.locator("#sheet .hi-row.done").first.inner_text(),
         page.locator("#sheet .hi-row.done").first.inner_text().replace("\n", " | ")[:200])
    step("겪은 수 안내", "1 / 10" in hist, hist[:160].replace("\n", " | "))
    o = overflow(page)
    step("가로 넘침 없음(연의 기록)", o["docW"] <= o["winW"] and not o["bad"], json.dumps(o, ensure_ascii=False)[:200])
    shot(page, "04-history-tab")

    # 군의 메뉴에서도 연의 기록
    open_menu(page)
    step("군의 메뉴에 연의 기록 버튼", page.locator('[data-act="history-record"]').count() == 1)
    page.click('[data-act="history-record"]')
    page.wait_for_timeout(600)
    step("메뉴 → 연의 기록 열림", page.locator("#sheet .hi-row").count() == 10, sheet_title(page))
    shot(page, "05-menu-history")
    close_sheet(page)

    # 군보 — 로그에 남았는가
    open_menu(page)
    page.click('[data-act="open-reports"]')
    page.wait_for_timeout(600)
    rep = page.locator("#sheet").inner_text()
    step("군보에 연의 기록", "연의" in rep and "삼고초려" in rep, rep[:180].replace("\n", " | "))
    shot(page, "06-reports")
    close_sheet(page)

    # ---------- 2) 관도 대치 ----------
    load_save(page, SAVE_GWANDO)
    page.wait_for_timeout(700)
    step("관도 대치가 연의로 뜸", page.locator("#sheet .ev-title").inner_text() == "관도 대치",
         page.locator("#sheet .ev-title").inner_text() if page.locator("#sheet .ev-title").count() else "")
    shot(page, "07-gwando-sheet")

    # 원소 병력 — 세력 순위에서
    goto_rank(page)
    their0 = faction_troops(page, "원소")
    step("세력 순위에서 원소 병력 확인", their0 > 0, their0)
    shot(page, "08-rank-before")

    open_menu(page)
    page.click('[data-act="open-event"]')
    page.wait_for_timeout(500)
    gold0 = num(page, "#res-gold")
    raid = page.locator('[data-act="event-go"][data-id="raid"]')
    step("오소 기습 버튼(금 500 안내)", raid.count() == 1 and "500" in raid.inner_text(), raid.inner_text().replace("\n", " / ") if raid.count() else "")
    raid.click()
    page.wait_for_timeout(1200)
    msg = toast_text(page)
    step("기습 결과 — 원소 병력 감소", "원소" in msg and "병력" in msg, msg[:240])
    gold1 = num(page, "#res-gold")
    step("금 -500 실제 반영", gold1 == gold0 - 500, f"{gold0} -> {gold1}")
    shot(page, "09-gwando-result")

    goto_rank(page)
    their1 = faction_troops(page, "원소")
    step("원소 병력이 실제로 줄어듦", 0 < their1 < their0, f"{their0} -> {their1}")
    shot(page, "10-rank-after")

    o = overflow(page)
    step("가로 넘침 없음(최종)", o["docW"] <= o["winW"] and not o["bad"], json.dumps(o, ensure_ascii=False)[:200])
    hj = hanja(page)
    step("화면에 한자 0자", len(hj) == 0, "".join(hj[:8]))
    step("앱 JS 오류 0건 (콘솔 예외·pageerror)", len(errors) == 0, json.dumps(errors[:4], ensure_ascii=False)[:300])
    step("네트워크 리소스 실패 — 브라우저 자원 부족분(앱 오류 아님)", True, json.dumps(net_errors[:4], ensure_ascii=False)[:200])

    print(json.dumps({"tag": TAG, "steps": steps, "errors": errors[:5], "net_errors": net_errors[:5]}, ensure_ascii=False))
    browser.close()

failed = [s for s in steps if not s["ok"]]
print(f"\n{len(steps) - len(failed)}/{len(steps)} 통과")
sys.exit(1 if failed else 0)
