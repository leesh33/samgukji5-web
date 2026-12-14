#!/usr/bin/env python3
"""삼국 한 턴 — 장수·보물 열전 도감 라이브 검증 (390×844 · iPhone UA · 실제 터치)

사용:
  LD_LIBRARY_PATH=/workspace/chromelibs python3 tests/verify_codex.py [URL] [TAG]
"""
import json
import os
import re
import sys

from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4199/index.html"
TAG = sys.argv[2] if len(sys.argv) > 2 else "local"
OUT = os.path.abspath(os.environ.get("SHOT_DIR", "downloads/samguk-codex"))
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


def close_sheets(page):
    for _ in range(4):
        if not sheet_open(page):
            return
        page.keyboard.press("Escape")
        page.wait_for_timeout(450)


def codex_state(page):
    return page.evaluate("""() => {
      const raw = localStorage.getItem('samguk5.codex');
      return raw ? JSON.parse(raw) : null;
    }""")


def open_codex(page, via="info"):
    close_sheets(page)
    if via == "info":
        page.click('[data-act="info"]')
        page.wait_for_timeout(420)
        page.click('#sheet-body [data-act="codex"]')
    else:
        page.click('[data-act="menu"]')
        page.wait_for_timeout(380)
        page.click('#sheet-body [data-act="codex"]')
    page.wait_for_timeout(500)
    return sheet_open(page) and sheet_title(page) == "열전 도감"


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                              is_mobile=True, has_touch=True, user_agent=UA)
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(("console", m.text)) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(("pageerror", str(e))))
    page.on("requestfailed", lambda r: warnings.append(("reqfail", r.url[:90])))

    # ---------- 새 게임 (194년 조조) ----------
    page.goto(BASE, wait_until="networkidle")
    page.wait_for_timeout(800)
    page.evaluate("() => { try { localStorage.removeItem('samguk5.codex'); } catch (e) {} }")
    page.reload(wait_until="networkidle")
    page.wait_for_timeout(600)
    step("타이틀 화면", page.locator(".title-mark h1").is_visible(), page.title())
    step("처음에는 도감이 비어 있다", codex_state(page) is None, codex_state(page))
    page.click('.title-menu [data-act="new"]')
    page.wait_for_timeout(350)
    page.click('.sc-card[data-id="s194"]')
    page.wait_for_timeout(400)
    page.click('.lord-card[data-id="jojo"]')
    page.wait_for_timeout(1600)
    close_sheets(page)
    step("본 게임 진입", page.locator("#scr-game").is_visible(), page.locator("#hud-faction").inner_text())

    # ---------- 정보 → 열전 도감 ----------
    page.click('[data-act="info"]')
    page.wait_for_timeout(450)
    entry = page.locator('#sheet-body [data-act="codex"]')
    step("정보 패널에 열전 도감 입구", entry.count() == 1, entry.inner_text().replace("\n", " / ") if entry.count() else "없음")
    step("입구에 수집률이 보인다", entry.count() == 1 and "%" in entry.inner_text(), entry.inner_text() if entry.count() else "")
    shot(page, "00-info-entry")
    entry.click()
    page.wait_for_timeout(500)
    step("열전 도감이 열린다", sheet_open(page) and sheet_title(page) == "열전 도감", sheet_title(page))
    sum_txt = page.locator(".cx-sum").inner_text().replace("\n", " / ")
    step("장수·보물 수집률이 보인다", "장수" in sum_txt and "/ 384" in sum_txt and "보물" in sum_txt and "/ 14" in sum_txt, sum_txt)
    got_n = page.locator(".cx-card.got").count()
    locked_n = page.locator(".cx-card.locked").count()
    step("수집한 장수 카드가 있다", got_n > 0, f"수집 {got_n} · 미수집 {locked_n}")
    step("미수집은 이름을 가린다", locked_n > 0 and page.locator(".cx-card.locked b").first.inner_text().strip() == "???",
         page.locator(".cx-card.locked b").first.inner_text() if locked_n else "없음")
    step("카드마다 초상화가 있다", page.locator(".cx-card img").count() >= got_n > 0, page.locator(".cx-card img").count())
    o = overflow(page)
    step("도감 목록 가로 넘침 없음", len(o["bad"]) == 0, o["bad"])
    hit = CJK.search(page.locator("#sheet-body").inner_text())
    step("도감에 한자 0자", hit is None, hit.group(0) if hit else "한자 없음")
    shot(page, "01-codex-generals")

    # ---------- 필터 · 검색 ----------
    page.click('.cx-frow [data-act="codex-fac"][data-fac="mine"]')
    page.wait_for_timeout(420)
    names = page.locator(".cx-card b").all_inner_texts()
    step("세력 필터 — 아군만 남는다", len(names) > 0 and all(n != "???" for n in names), f"{len(names)}명 · {names[:4]}")
    shot(page, "02-codex-mine")
    page.click('.cx-frow [data-act="codex-fac"][data-fac="all"]')
    page.wait_for_timeout(350)
    page.click('.cx-frow [data-act="codex-got"][data-got="no"]')
    page.wait_for_timeout(420)
    locked_only = page.locator(".cx-card.locked").count()
    total_cards = page.locator(".cx-card").count()
    step("수집 필터 — 미수집만 남는다", locked_only == total_cards and total_cards > 0, f"{locked_only}/{total_cards}")
    page.click('.cx-frow [data-act="codex-got"][data-got="all"]')
    page.wait_for_timeout(350)
    page.click('.cx-frow [data-act="codex-arms"][data-arms="기병"]')
    page.wait_for_timeout(420)
    subs = page.locator(".cx-card.got span").all_inner_texts()
    step("병과 필터 — 기병만 남는다", len(subs) > 0 and all("기병" in s for s in subs), subs[:4])
    shot(page, "03-codex-arms")
    page.click('.cx-frow [data-act="codex-arms"][data-arms="all"]')
    page.wait_for_timeout(350)
    page.fill("#cx-search", "조조")
    page.wait_for_timeout(500)
    found = page.locator(".cx-card b").all_inner_texts()
    step("이름 검색 — 조조만 남는다", found == ["조조"], found)
    shot(page, "04-codex-search")
    page.fill("#cx-search", "")
    page.wait_for_timeout(400)
    step("검색을 지우면 다시 전체", page.locator(".cx-card").count() > 5, page.locator(".cx-card").count())

    # ---------- 장수 상세 ----------
    page.locator('.cx-card.got[data-gid="cao_cao"]').click() if page.locator('.cx-card.got[data-gid="cao_cao"]').count() else page.locator(".cx-card.got").first.click()
    page.wait_for_timeout(500)
    step("장수 상세가 열린다", sheet_open(page) and "열전" in sheet_title(page), sheet_title(page))
    detail = page.locator("#sheet-body").inner_text()
    step("초상화·한 줄 열전·능력치·만난 기록", page.locator(".cx-face").count() == 1 and page.locator(".cx-bio").count() == 1
         and page.locator(".cx-stat").count() == 5 and "만난 기록" in detail,
         page.locator(".cx-bio").inner_text()[:70])
    step("특기 설명이 함께 나온다", page.locator(".cx-spec").count() >= 1, page.locator(".cx-spec b").first.inner_text() if page.locator(".cx-spec").count() else "없음")
    o = overflow(page)
    step("장수 상세 가로 넘침 없음", len(o["bad"]) == 0, o["bad"])
    shot(page, "05-codex-general-detail")
    page.click('[data-act="codex-back"]')
    page.wait_for_timeout(450)
    step("목록으로 돌아온다", sheet_title(page) == "열전 도감" and page.locator(".cx-card").count() > 0, sheet_title(page))

    # ---------- 보물 도감 ----------
    page.click('.cx-tabs [data-act="codex-tab"][data-tab="treasures"]')
    page.wait_for_timeout(450)
    t_cards = page.locator(".cx-card.treasure").count()
    t_got = page.locator(".cx-card.treasure.got").count()
    step("보물 도감 — 14종이 보인다", t_cards == 14, f"{t_cards}종")
    step("손에 넣은 보물이 표시된다", t_got > 0, f"수집 {t_got}종")
    t_names = page.locator(".cx-card.treasure.got b").all_inner_texts()
    step("보물 이름·종류가 보인다", len(t_names) > 0 and all(x != "???" for x in t_names), t_names)
    step("미수집 보물은 이름을 가린다", page.locator(".cx-card.treasure.locked b").first.inner_text().strip() == "???",
         page.locator(".cx-card.treasure.locked b").first.inner_text())
    o = overflow(page)
    step("보물 도감 가로 넘침 없음", len(o["bad"]) == 0, o["bad"])
    shot(page, "06-codex-treasures")
    page.locator(".cx-card.treasure.got").first.click()
    page.wait_for_timeout(450)
    tdet = page.locator("#sheet-body").inner_text()
    step("보물 상세 — 효과·설명·얻은 기록", "손에 넣은 기록" in tdet and ("통솔" in tdet or "무력" in tdet or "지력" in tdet or "매력" in tdet or "충성" in tdet),
         tdet.replace("\n", " / ")[:110])
    shot(page, "07-codex-treasure-detail")
    page.click('[data-act="codex-back"]')
    page.wait_for_timeout(400)

    # ---------- ☰ 군의 메뉴 입구 ----------
    page.keyboard.press("Escape")
    page.wait_for_timeout(450)
    step("☰ 군의 → 열전 도감도 같은 화면을 연다", open_codex(page, via="menu"), sheet_title(page))
    page.keyboard.press("Escape")
    page.wait_for_timeout(450)

    # ---------- 자동 갱신 — 턴을 넘기면 세이브를 따라 도감이 맞춰진다 ----------
    before = codex_state(page)
    before_g = len((before or {}).get("generals", {}))
    page.click('[data-act="endturn"]')
    page.wait_for_timeout(500)
    page.click('[data-act="endturn"]')
    page.wait_for_timeout(2600)
    close_sheets(page)
    after = codex_state(page)
    after_g = len((after or {}).get("generals", {}))
    step("새 달에도 도감이 세이브를 따라간다", after is not None and after_g >= before_g, f"{before_g} → {after_g}명")
    month = page.locator("#hud-date").inner_text()
    step("턴이 넘어갔다", "2월" in month, month)

    # ---------- 새 게임을 시작해도 도감이 남는다 ----------
    kept = after_g
    qued = page.evaluate("""() => {
      const raw = localStorage.getItem('samguk5.codex');
      const c = raw ? JSON.parse(raw) : {};
      return { n: Object.keys(c.generals || {}).length, hasCao: !!(c.generals || {}).cao_cao, runs: c.runs || 0 };
    }""")
    page.click('[data-act="menu"]')
    page.wait_for_timeout(400)
    page.click('#sheet-body [data-act="to-title"]')
    page.wait_for_timeout(700)
    page.click('.title-menu [data-act="new"]')
    page.wait_for_timeout(400)
    page.click('.sc-card[data-id="s184"]')
    page.wait_for_timeout(450)
    page.locator(".lord-card").first.click()
    page.wait_for_timeout(1700)
    close_sheets(page)
    step("새 게임 시작 (184년)", page.locator("#scr-game").is_visible(), page.locator("#hud-faction").inner_text())
    opened = open_codex(page, via="info")
    step("새 회차에서도 열전 도감이 열린다", opened, sheet_title(page))
    now = page.evaluate("""() => {
      const raw = localStorage.getItem('samguk5.codex');
      const c = raw ? JSON.parse(raw) : {};
      return { n: Object.keys(c.generals || {}).length, hasCao: !!(c.generals || {}).cao_cao, runs: c.runs || 0,
               treasures: Object.keys(c.treasures || {}).length };
    }""")
    step("지난 회차 장수가 그대로 남는다", now["hasCao"] and now["n"] >= qued["n"],
         f"이전 {qued['n']}명 → 지금 {now['n']}명 · 조조 {now['hasCao']}")
    step("회차 수가 쌓인다", now["runs"] >= 2, f"runs {now['runs']}")
    step("보물 기록도 남는다", now["treasures"] >= 1, f"{now['treasures']}종")
    sum2 = page.locator(".cx-sum").inner_text().replace("\n", " / ")
    step("수집률이 새 회차에도 유지된다", "/ 384" in sum2 and "보물" in sum2, sum2)
    o = overflow(page)
    step("새 회차 도감 가로 넘침 없음", len(o["bad"]) == 0, o["bad"])
    hit = CJK.search(page.locator("#sheet-body").inner_text())
    step("새 회차 도감 한자 0자", hit is None, hit.group(0) if hit else "한자 없음")
    shot(page, "08-codex-new-run")

    # ---------- 마무리 ----------
    page.keyboard.press("Escape")
    page.wait_for_timeout(400)
    o = overflow(page)
    step("지도 화면 가로 넘침 없음", len(o["bad"]) == 0, o["bad"])
    step("콘솔 오류 0건", len(errors) == 0, errors[:4])
    shot(page, "09-map")

    result = {"base": BASE, "tag": TAG, "ok": all(s["ok"] for s in steps), "steps": steps,
              "errors": errors[:10], "warnings": warnings[:10], "shots": shots}
    print(json.dumps({k: result[k] for k in ("ok", "errors")}, ensure_ascii=False), flush=True)
    with open(os.path.join(OUT, f"{TAG}-report.json"), "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=1)
    ctx.close()
    browser.close()
    sys.exit(0 if result["ok"] else 1)
