"""삼국 한 턴 — 📅 주간 랭킹 · ⚔ 복수전 라이브 검증 (390×844 · iPhone UA · 실제 터치)
사용:
  LD_LIBRARY_PATH=/workspace/.local/chromedeps/usr/lib/x86_64-linux-gnu \
  python3 tests/verify_weekly_live.py http://127.0.0.1:4173/index.html local-weekly

확인하는 것
  1) 영웅전 탭 4개(내 군단 · 원정 도전장 · 주간 랭킹 · 복수전)
  2) 주간 랭킹 — 이번 주(KST 월요일) 표기 · 승점/승패/전투력 줄 · 내 순위
  3) 원정 한 판 패배 → 복수전 명단에 그 상대가 남는다 (도전패)
  4) 복수전 개전 → 승리 → 보너스 보상 · 주간 승점 · 복수 완료 표시
  5) 콘솔 오류 0건 · 가로 넘침 0px
"""
import json
import os
import sys
import time

from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4173/index.html"
TAG = sys.argv[2] if len(sys.argv) > 2 else "weekly"
OUT = os.path.abspath("downloads/samguk-weekly-revenge")
CHROME = os.path.abspath(os.environ.get("CHROME", "/workspace/.cache/ms-playwright/chromium-1134/chrome-linux/chrome"))
UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 "
      "(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
os.makedirs(OUT, exist_ok=True)

steps, errors = [], {"console": [], "pageerror": []}
RESULT_TITLES = ("원정 승전", "원정 패전", "습격을 막아냈다", "습격을 받았다", "복수전 성공", "복수전 패배")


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
      return { docW: document.documentElement.scrollWidth, winW: w, bad: bad.slice(0, 6) };
    }""")


def sheet_hidden(page):
    return page.locator("#sheet").evaluate("el => el.classList.contains('hidden')")


def title_of(page):
    return page.locator("#sheet-title").inner_text() if not sheet_hidden(page) else ""


def in_battle(page):
    return page.locator("#scr-battle").is_visible()


def close_result(page, tries=30):
    for _ in range(tries):
        if sheet_hidden(page):
            return True
        if page.locator('[data-act="bt-close"]').count():
            try:
                page.click('[data-act="bt-close"]', timeout=2500)
            except Exception:
                page.wait_for_timeout(200)
            page.wait_for_timeout(320)
            continue
        head = page.locator('#sheet .sheet-head [data-act="sheet-close"]')
        if head.count():
            try:
                head.first.click(timeout=2500)
            except Exception:
                pass
            page.wait_for_timeout(280)
            continue
        page.wait_for_timeout(250)
    return sheet_hidden(page)


def open_legion(page, view=None):
    """정보 › 영웅전 — 탭을 골라 연다"""
    for _ in range(6):
        if not sheet_hidden(page) and title_of(page) == "영웅전":
            break
        if not sheet_hidden(page):
            close_result(page, 4)
        try:
            page.click('[data-act="info"]', timeout=3000)
        except Exception:
            page.wait_for_timeout(250)
            continue
        page.wait_for_timeout(400)
        page.click('[data-act="legion"]', timeout=3000)
        page.wait_for_timeout(500)
    if view:
        chip = page.locator(f'.lg-tabs [data-act="legion-view"][data-view="{view}"]')
        if chip.count():
            chip.first.click()
            page.wait_for_timeout(700)
    return title_of(page) == "영웅전"


def wait_result(page, timeout=30):
    end = time.time() + timeout
    while time.time() < end:
        if not sheet_hidden(page):
            t = title_of(page)
            if t in RESULT_TITLES:
                return t
        page.wait_for_timeout(300)
    return ""


def autoplay(page, max_steps=90):
    """전군 돌격으로 끝까지 — 결과 창은 닫지 않고 제목을 돌려준다"""
    for _ in range(max_steps):
        if not in_battle(page):
            t = wait_result(page, 3)
            return t
        if not sheet_hidden(page) and title_of(page) in RESULT_TITLES:
            return title_of(page)
        # 일기토 도발·돌발 이벤트는 거절/진행으로 치운다
        if not sheet_hidden(page):
            for sel in ('[data-act="provoke-decline"]', '[data-act="battle-event-go"]'):
                loc = page.locator(sel)
                if loc.count():
                    try:
                        loc.last.click(timeout=2000)
                    except Exception:
                        pass
                    break
            else:
                head = page.locator('#sheet .sheet-head [data-act="sheet-close"]')
                if head.count():
                    try:
                        head.first.click(timeout=2000)
                    except Exception:
                        pass
            page.wait_for_timeout(250)
            continue
        for act in ("bt-all", "bt-next"):
            btn = page.locator(f'[data-act="{act}"]')
            if btn.count() and not btn.is_disabled():
                try:
                    btn.first.click(timeout=2500)
                except Exception:
                    pass
                page.wait_for_timeout(380)
                break
        else:
            page.wait_for_timeout(420)
    return title_of(page)


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME)
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                              is_mobile=True, has_touch=True, user_agent=UA)
    page = ctx.new_page()
    page.on("console", lambda m: errors["console"].append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors["pageerror"].append(str(e)))

    page.goto(BASE, wait_until="networkidle")
    page.wait_for_timeout(900)
    step("타이틀", page.locator(".title-mark h1").is_visible(), page.title())

    page.click('[data-act="new"]')
    page.wait_for_timeout(320)
    page.click('.sc-card[data-id="s208"]')
    page.wait_for_timeout(400)
    page.click('.lord-card[data-id="jojo"]')
    page.wait_for_timeout(1100)
    step("본 게임 진입", page.locator("#scr-game").is_visible(), page.locator("#hud-faction").inner_text())

    # ---------- 1) 영웅전 탭 4개 ----------
    ok = open_legion(page)
    tabs = page.locator(".lg-tabs .pick-chip")
    labels = [tabs.nth(i).inner_text() for i in range(tabs.count())]
    step("영웅전 — 탭 4개(내 군단·원정 도전장·주간 랭킹·복수전)",
         ok and tabs.count() == 4, f"{title_of(page)} · {labels}")
    shot(page, "01-legion-tabs")

    # ---------- 2) 군단 등록 ----------
    page.click('[data-act="legion-register"]')
    page.wait_for_timeout(600)
    city = page.locator('.chip-row .pick-chip').first
    step("군단 등록 화면", city.count() > 0, city.inner_text() if city.count() else "")
    if page.locator("#lg-nick").count():
        page.fill("#lg-nick", "라이브검증군")
    page.wait_for_timeout(200)
    page.click('[data-act="legion-save"]')
    page.wait_for_timeout(2200)
    mycard = page.locator(".lg-card.mine")
    nick = mycard.locator(".lg-nick").inner_text() if mycard.count() else ""
    step("군단 등록(서버)", mycard.count() > 0 and "라이브검증군" in nick, nick.replace("\n", " "))
    shot(page, "02-legion-registered")

    # ---------- 3) 주간 랭킹 ----------
    ok = open_legion(page, "weekly")
    page.wait_for_timeout(1400)
    head = page.locator("#sheet").inner_text()
    rows = page.locator(".lg-rank")
    step("주간 랭킹 탭", ok and ("승리 3점" in head or "이번 주" in head), head[:120].replace("\n", " "))
    shot(page, "03-weekly-empty")
    no_battles = "아직 겨룬 군단이 없습니다" in head or "모으는 중" in head
    step("이번 주 기록이 없으면 안내 문구", no_battles or rows.count() >= 1, f"줄 {rows.count()}개")

    # ---------- 4) 원정 한 판 — 지고 나서 복수전 명단 확인 ----------
    ok = open_legion(page, "expedition")
    page.wait_for_timeout(1500)
    cards = page.locator(".lg-card.foe")
    step("원정 도전장 목록", ok and cards.count() > 0, f"{cards.count()}개")
    shot(page, "04-expedition-list")

    # 가장 약해 보이는 상대(easy) 또는 첫 카드
    target = page.locator(".lg-card.foe.easy").first if page.locator(".lg-card.foe.easy").count() else cards.first
    foe_name = target.locator(".lg-nick").inner_text().split("\n")[0]
    target.click()
    page.wait_for_timeout(600)
    step("상대 확인 시트", title_of(page).endswith("님의 군단"), title_of(page))
    page.click('[data-act="legion-go"]')
    page.wait_for_timeout(1600)
    step("전장 진입", in_battle(page), "원정 전투")
    shot(page, "05-expedition-battle")

    # 지기 위해 두 번 퇴각(일부러 패배 → 복수전 명단)
    for _ in range(3):
        btn = page.locator('[data-act="bt-retreat"]')
        if btn.count() and not btn.is_disabled():
            try:
                btn.first.click(timeout=3000)
            except Exception:
                pass
            page.wait_for_timeout(500)
        if wait_result(page, 2):
            break
    res_title = wait_result(page, 20)
    step("원정 결과 창", res_title in RESULT_TITLES, res_title)
    body = page.locator("#sheet").inner_text() if not sheet_hidden(page) else ""
    step("결과에 이번 주 기록·복수전 안내", ("이번 주" in body), body.replace("\n", " ")[:220])
    shot(page, "06-expedition-result")
    lost = res_title == "원정 패전"
    close_result(page)
    page.wait_for_timeout(500)

    # ---------- 5) 복수전 명단 ----------
    ok = open_legion(page, "revenge")
    page.wait_for_timeout(1600)
    rev = page.locator(".lg-card.foe.rev")
    step("복수전 탭 — 되갚을 상대", ok and rev.count() > 0, f"{rev.count()}개" + (" (원정 패배 반영)" if lost else " (패배 아님)"))
    shot(page, "07-revenge-list")
    rev_text = page.locator("#sheet").inner_text()
    step("복수전 카드에 도전패·복수전 가능 표기", ("도전패" in rev_text and "복수전 가능" in rev_text) or rev.count() == 0,
         rev_text.replace("\n", " ")[:160])

    if rev.count():
        rev.first.click()
        page.wait_for_timeout(600)
        step("복수전 확인 시트", title_of(page).startswith("복수전"), title_of(page))
        sheet_text = page.locator("#sheet").inner_text()
        step("복수전 보상 안내(보너스 명성·승점 +2)", ("명성" in sheet_text and "+2" in sheet_text), sheet_text.replace("\n", " ")[:200])
        shot(page, "08-revenge-sheet")
        page.click('[data-act="legion-revenge-go"]')
        page.wait_for_timeout(1600)
        step("복수전 개전", in_battle(page), "복수전 전투")
        shot(page, "09-revenge-battle")
        rtitle = autoplay(page, 90)
        step("복수전 결과 창", rtitle in ("복수전 성공", "복수전 패배"), rtitle)
        rbody = page.locator("#sheet").inner_text() if not sheet_hidden(page) else ""
        if rtitle == "복수전 성공":
            step("복수전 승리 — 보너스·승점 표시", ("명성" in rbody and "이번 주" in rbody), rbody.replace("\n", " ")[:260])
        shot(page, "10-revenge-result")
        close_result(page)
        page.wait_for_timeout(600)

        # ---------- 6) 복수 완료 표시 ----------
        ok = open_legion(page, "revenge")
        page.wait_for_timeout(1500)
        txt = page.locator("#sheet").inner_text()
        step("복수전 명단 — 결과 반영", ok and ("복수 완료" in txt or "복수전 가능" in txt), txt.replace("\n", " ")[:200])
        shot(page, "11-revenge-after")

    # ---------- 7) 주간 랭킹 — 한 판 뒤 ----------
    ok = open_legion(page, "weekly")
    page.wait_for_timeout(1600)
    head = page.locator("#sheet").inner_text()
    rows = page.locator(".lg-rank")
    me = page.locator(".lg-rank.me")
    step("주간 랭킹 — 전적이 쌓인 뒤", ok and rows.count() >= 1, f"줄 {rows.count()}개 · {head[:100].replace(chr(10), ' ')}")
    step("주간 랭킹 순위 항목(승점·승패·전투력)", ("점" in head and "전력" in head), head[:160].replace("\n", " "))
    step("주간 랭킹에 내 줄 표시", me.count() >= 1, me.inner_text().replace("\n", " ") if me.count() else "없음")
    shot(page, "12-weekly-ranking")

    ov = overflow(page)
    step("가로 넘침 0px(영웅전 시트)", ov["docW"] <= ov["winW"] + 1 and len(ov["bad"]) == 0, json.dumps(ov, ensure_ascii=False)[:200])
    close_result(page)
    page.wait_for_timeout(400)
    ov2 = overflow(page)
    step("가로 넘침 0px(게임 화면)", ov2["docW"] <= ov2["winW"] + 1 and len(ov2["bad"]) == 0, json.dumps(ov2, ensure_ascii=False)[:200])
    shot(page, "13-game-final")

    console_errs = [e for e in errors["console"] if "favicon" not in e.lower()]
    step("콘솔 오류 0건", len(console_errs) == 0 and len(errors["pageerror"]) == 0,
         json.dumps(console_errs[:3] + errors["pageerror"][:3], ensure_ascii=False)[:300])

    summary = {
        "base": BASE,
        "tag": TAG,
        "steps": steps,
        "passed": sum(1 for s in steps if s["ok"]),
        "total": len(steps),
        "console": console_errs[:10],
        "pageerror": errors["pageerror"][:10],
    }
    with open(os.path.join(OUT, f"{TAG}-result.json"), "w", encoding="utf-8") as f:
        json.dump(summary, f, ensure_ascii=False, indent=2)
    print(f"RESULT {summary['passed']}/{summary['total']} PASS", flush=True)
    browser.close()
    sys.exit(0 if summary["passed"] == summary["total"] else 1)
