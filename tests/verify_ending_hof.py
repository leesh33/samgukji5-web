#!/usr/bin/env python3
"""삼국 한 턴 — 10번 엔딩 연표 · 명예의 전당 라이브 검증 (390×844 · iPhone UA · 실제 터치)

사용:
  node tests/make_ending_save.mjs      # 먼저 41개 성 세이브를 만든다
  LD_LIBRARY_PATH=/workspace/chromelibs python3 tests/verify_ending_hof.py [URL] [TAG]

검증하는 것
  · 41개 성을 가진 세이브를 불러와 '턴 종료'로 마지막 성을 남기고 실제 천하통일을 이룬다
  · 그 순간 엔딩 연표(거병 → 함락·대첩·천도·연의·멸망 → 종막)와 최종 통계·등급이 화면에 나온다
  · 명예의 전당에 자동 기록되고(localStorage), 엔딩 화면·타이틀·☰ 군의 어디서든 다시 열린다
  · 정렬·상세(그 판의 연표) 열람, 콘솔 오류 0건, 가로 넘침 0px, 한자 0자
"""
import json
import os
import re
import sys

from playwright.sync_api import sync_playwright

from _cmdmenu import march_locator, click_march

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4199/index.html"
TAG = sys.argv[2] if len(sys.argv) > 2 else "local"
OUT = os.path.abspath(os.environ.get("SHOT_DIR", "/workspace/downloads/samguk-ending-hof"))
SAVE = os.environ.get("SAVE_JSON", os.path.abspath(os.path.join(
    os.path.dirname(__file__), "..", "downloads", "samguk-ending-hof", "save-41.json")))
CHROME = os.path.abspath(os.environ.get(
    "CHROME", "/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell"))
UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 "
      "(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
CJK = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]")
os.makedirs(OUT, exist_ok=True)

steps, errors, warnings, shots = [], [], [], {}
save = json.load(open(SAVE, encoding="utf-8"))


def step(label, ok, extra=""):
    steps.append({"step": label, "ok": bool(ok), "extra": str(extra)[:300]})
    print(("OK   " if ok else "FAIL ") + label + ("  -> " + str(extra)[:200] if str(extra) else ""), flush=True)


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


def close_sheets(page):
    for _ in range(4):
        if not sheet_open(page):
            return
        page.keyboard.press("Escape")
        page.wait_for_timeout(400)


def hof_state(page):
    return page.evaluate("""() => {
      const raw = localStorage.getItem('samguk5.hof');
      return raw ? JSON.parse(raw) : null;
    }""")


def end_text(page):
    return page.locator("#end-wrap").inner_text()


def dismiss_popup(page):
    """관직 승급 시트가 지도 조작을 가로막으면 닫는다."""
    for _ in range(3):
        btn = page.locator('[data-act="promo-ok"]').first
        if not btn.count() or not btn.is_visible():
            return
        btn.click()
        page.wait_for_timeout(400)


def go_city(page, name):
    dismiss_popup(page)
    close_sheets(page)
    for _ in range(45):
        if page.locator("#citypanel").count() and name in page.locator("#citypanel").inner_text():
            return True
        page.click('[data-act="city-next"]')
        page.wait_for_timeout(320)
    return path_has_city(page, name)


def path_has_city(page, name):
    return page.locator("#citypanel").count() and name in page.locator("#citypanel").inner_text()


def finish_battle(page, max_wait=24):
    """⏩ 자동 결판으로 전투를 끝낸다(돌발 변수는 건너뛴다)."""
    page.wait_for_timeout(600)
    if page.locator('[data-act="bt-auto"]').count():
        page.click('[data-act="bt-auto"]')
        page.wait_for_timeout(400)
        if page.locator('[data-act="bt-auto-go"]').count():
            page.click('[data-act="bt-auto-go"]')
    for _ in range(max_wait):
        if page.locator('[data-act="bt-close"]').count() or not page.locator("#scr-battle").is_visible():
            break
        page.wait_for_timeout(700)
    return page.locator('[data-act="bt-close"]').count() > 0


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                              is_mobile=True, has_touch=True, user_agent=UA)
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(("console", m.text)) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(("pageerror", str(e))))
    page.on("requestfailed", lambda r: warnings.append(("reqfail", r.url[:90])))

    # ---------- 세이브 주입 + 타이틀 ----------
    page.goto(BASE, wait_until="networkidle")
    page.wait_for_timeout(700)
    page.evaluate("() => { try { localStorage.removeItem('samguk5.hof'); } catch (e) {} }")
    page.evaluate("""(json) => {
      localStorage.setItem('samguk5.auto', json);
      localStorage.removeItem('samguk5.slot1');
      localStorage.removeItem('samguk5.slot2');
      localStorage.removeItem('samguk5.slot3');
    }""", save["json"])
    page.reload(wait_until="networkidle")
    page.wait_for_timeout(900)
    step("타이틀 화면", page.locator(".title-mark h1").is_visible(), page.title())
    step("처음에는 명예의 전당이 비어 있다", hof_state(page) is None, hof_state(page))
    title_hof = page.locator('.title-menu [data-act="hof-open"]')
    step("타이틀 화면에 명예의 전당 입구", title_hof.count() == 1, title_hof.inner_text() if title_hof.count() else "없음")
    title_hof.click()
    page.wait_for_timeout(500)
    step("빈 전당 안내가 나온다", sheet_open(page) and sheet_title(page) == "명예의 전당"
         and "아직 기록이 없습니다" in page.locator("#sheet-body").inner_text(), sheet_title(page))
    shot(page, "00-title-hall-empty")
    close_sheets(page)

    # ---------- 이어하기 → 41개 성 ----------
    page.click('.title-menu [data-act="continue"]')
    page.wait_for_timeout(2200)
    close_sheets(page)
    step("41개 성 세이브를 불러왔다", page.locator("#scr-game").is_visible(), page.locator("#hud-faction").inner_text())
    date = page.locator("#hud-date").inner_text()
    step("197년 4월 · 황제", "197년" in date and "4월" in date, date)
    shot(page, "01-map-before-victory")

    # ---------- 마지막 성 출진 → 천하통일 ----------
    staging, target = save.get("fromCityKo", "남해"), save.get("leftCityKo", "교지")
    step("출진 기지 성을 고른다", go_city(page, staging), page.locator("#citypanel").inner_text()[:60].replace("\n", " / "))
    page.wait_for_timeout(250)
    close_sheets(page)
    clicked = False
    if march_locator(page).count():
        try:
            click_march(page)
            clicked = True
        except Exception:
            clicked = False
    page.wait_for_timeout(600)
    step("출진 시트가 열린다", clicked and page.locator('[data-act="march-go"]').count() > 0, sheet_title(page))
    tgt = page.locator(f'[data-act="march-target"][data-city="{save["leftCityId"]}"]')
    if tgt.count():
        tgt.first.click()
        page.wait_for_timeout(300)
    step(f"마지막 적 성({target})", page.locator('[data-act="march-go"]').count() > 0, sheet_title(page))
    shot(page, "01b-march-sheet")
    page.click('[data-act="march-go"]')
    page.wait_for_timeout(1400)
    step("전투 화면에 들어간다", page.locator("#scr-battle").is_visible(), page.locator("#bt-name").inner_text() if page.locator("#bt-name").count() else "")
    won = finish_battle(page)
    step("전투 승리(마지막 성 함락)", won, page.locator("#sheet-title").inner_text() if won else "결과 없음")
    if won:
        page.click('[data-act="bt-close"]')
        page.wait_for_timeout(900)
        # 포로 처분이 끼어들면 해방으로 정리하고 마무리한다(전투 흐름이 이어진다)
        for _ in range(8):
            rel = page.locator('[data-act="prisoner-release"]')
            if not rel.count():
                break
            rel.first.click()
            page.wait_for_timeout(420)
        if page.locator('[data-act="prisoner-done"]').count():
            page.locator('[data-act="prisoner-done"]').click()
            page.wait_for_timeout(1000)
        close_sheets(page)
    try:
        page.wait_for_function("""() => {
          const s = document.querySelector('#scr-end');
          return s && !s.classList.contains('hidden');
        }""", timeout=15000)
    except Exception:
        pass
    page.wait_for_timeout(800)
    close_sheets(page)
    step("마지막 성 함락으로 엔딩 화면이 열린다", page.locator("#scr-end").is_visible(), page.locator(".end-title").inner_text() if page.locator(".end-title").count() else "없음")
    txt = end_text(page)
    step("천하통일 엔딩", page.locator(".end-title").inner_text().strip() == "천하통일", page.locator(".end-title").inner_text())
    step("평가 등급이 있다", page.locator(".ec-grade").count() == 1 and "평가" in page.locator(".ec-grade").inner_text(),
         page.locator(".ec-grade").inner_text().replace("\n", " / ") if page.locator(".ec-grade").count() else "없음")
    stats_txt = page.locator(".end-stats").inner_text().replace("\n", " / ")
    step("최종 통계 — 걸린 턴·통일 연월·승률·명성/관직", all(k in stats_txt for k in ["걸린 턴", "40턴", "통일 연월", "197년", "4월", "전투 승률", "100%", "명성", "황제"]), stats_txt)
    top_n = page.locator(".ec-top-row").count()
    step("휘하 명장 TOP 3", top_n == 3, page.locator(".ec-top-row").first.inner_text().replace("\n", " ") if top_n else "없음")
    rows = page.locator(".ec-row").count()
    kinds = page.locator(".ec-row b").all_inner_texts()
    step("연표가 길게 담긴다", rows >= 20, f"{rows}줄")
    for need in ["거병", "함락", "대첩", "천도", "연의", "멸망", "종막"]:
        step(f"연표에 '{need}'", need in kinds, f"{kinds.count(need)}줄")
    years = page.locator(".ec-year").all_inner_texts()
    step("해마다 머리줄", len(years) >= 2, years[:4])
    troop_rows = page.locator(".ec-troops").count()
    step("성 함락에 아군·적 병력", troop_rows >= 5, f"{troop_rows}줄")
    step("명예의 전당 자동 기록 안내", "명예의 전당" in txt, [l for l in txt.split("\n") if "명예의 전당" in l][:1])
    o = overflow(page)
    step("엔딩 화면 가로 넘침 없음", len(o["bad"]) == 0, o["bad"])
    hit = CJK.search(txt)
    step("엔딩 화면 한자 0자", hit is None, hit.group(0) if hit else "한자 없음")
    shot(page, "02-ending-top")
    # 연표 가운데까지 스크롤
    page.evaluate("() => { const e = document.querySelector('#scr-end'); e.scrollTop = e.scrollHeight * 0.42; }")
    page.wait_for_timeout(500)
    shot(page, "03-ending-chronicle")
    page.evaluate("() => { const e = document.querySelector('#scr-end'); e.scrollTop = e.scrollHeight; }")
    page.wait_for_timeout(500)
    shot(page, "04-ending-bottom")

    # ---------- 명예의 전당 자동 기록 ----------
    hof = hof_state(page)
    rec = (hof or {}).get("records", [])
    step("localStorage 에 전당 기록", len(rec) == 1, f"{len(rec)}건")
    r0 = rec[0] if rec else {}
    step("기록 내용 — 천하통일·시나리오·군주·연월·턴·등급",
         r0.get("type") == "victory" and r0.get("badge") == "천하통일" and r0.get("scenarioId") == "s194"
         and r0.get("lordKo") == "조조" and r0.get("year") == 197 and r0.get("month") == 4 and r0.get("turns") == 40
         and bool(r0.get("gradeKo")) and bool(r0.get("top")),
         {k: r0.get(k) for k in ("type", "badge", "scenarioId", "lordKo", "year", "month", "turns", "gradeKo", "score", "top")})
    tl = (r0.get("chronicle") or {}).get("timeline") or []
    step("기록에 그 판의 연표를 통째로 보관", len(tl) >= 20, f"{len(tl)}칸")

    # ---------- 엔딩 화면 → 명예의 전당 ----------
    page.locator('#end-wrap [data-act="hof-open"]').click()
    page.wait_for_timeout(600)
    step("엔딩 화면에서 전당이 열린다", sheet_open(page) and sheet_title(page) == "명예의 전당", sheet_title(page))
    body = page.locator("#sheet-body").inner_text()
    step("기록 한 줄이 보인다", page.locator(".hof-row").count() == 1 and "천하통일" in body and "조조" in body,
         body.replace("\n", " / ")[:140])
    step("점수·빠른 통일 정렬 칩", page.locator(".hof-sorts .pick-chip").count() == 3, page.locator(".hof-sorts").inner_text().replace("\n", " "))
    o = overflow(page)
    step("전당 목록 가로 넘침 없음", len(o["bad"]) == 0, o["bad"])
    hit = CJK.search(body)
    step("전당 목록 한자 0자", hit is None, hit.group(0) if hit else "한자 없음")
    shot(page, "05-hall-list")

    page.locator(".hof-row").first.click()
    page.wait_for_timeout(550)
    step("전당에서 연표 상세가 열린다", sheet_open(page) and "연표" in sheet_title(page), sheet_title(page))
    detail = page.locator("#sheet-body").inner_text()
    step("상세 — 그 판의 통계·명장·연표", all(k in detail for k in ["걸린 턴", "전투 승률", "휘하 명장", "연표"])
         and page.locator(".ec-row").count() >= 20, f"{page.locator('.ec-row').count()}줄")
    o = overflow(page)
    step("상세 가로 넘침 없음", len(o["bad"]) == 0, o["bad"])
    hit = CJK.search(detail)
    step("상세 한자 0자", hit is None, hit.group(0) if hit else "한자 없음")
    shot(page, "06-hall-detail")
    page.click('[data-act="hof-back"]')
    page.wait_for_timeout(500)
    step("목록으로 돌아온다", sheet_title(page) == "명예의 전당" and page.locator(".hof-row").count() == 1, sheet_title(page))
    close_sheets(page)

    # ---------- 타이틀에서 다시 열람 ----------
    page.locator('#end-wrap [data-act="to-title"]').click()
    page.wait_for_timeout(900)
    step("타이틀로 돌아온다", page.locator("#scr-title").is_visible(), page.title())
    page.locator('.title-menu [data-act="hof-open"]').click()
    page.wait_for_timeout(550)
    step("타이틀에서 지난 기록을 다시 연다", sheet_open(page) and page.locator(".hof-row").count() == 1, sheet_title(page))
    page.locator(".hof-row").first.click()
    page.wait_for_timeout(500)
    step("타이틀에서도 연표 상세", "연표" in sheet_title(page) and page.locator(".ec-row").count() >= 20,
         f"{page.locator('.ec-row').count()}줄")
    shot(page, "07-title-hall-detail")
    close_sheets(page)

    # ---------- 새 판(은퇴) — 배지가 갈리는지 ----------
    page.click('.title-menu [data-act="new"]')
    page.wait_for_timeout(450)
    page.click('.sc-card[data-id="s194"]')
    page.wait_for_timeout(450)
    page.click('.lord-card[data-id="jojo"]')
    page.wait_for_timeout(1800)
    close_sheets(page)
    step("새 판을 시작해도 지난 기록이 남는다", page.locator("#scr-game").is_visible() and len((hof_state(page) or {}).get("records", [])) >= 1,
         page.locator("#hud-date").inner_text())
    page.click('[data-act="menu"]')
    page.wait_for_timeout(500)
    menu_hof = page.locator('#sheet-body [data-act="hof-open"]')
    step("☰ 군의 → 명예의 전당", menu_hof.count() == 1, menu_hof.inner_text() if menu_hof.count() else "없음")
    menu_hof.click()
    page.wait_for_timeout(550)
    step("군의에서도 같은 전당", sheet_open(page) and sheet_title(page) == "명예의 전당" and page.locator(".hof-row").count() == 1,
         sheet_title(page))
    shot(page, "08-menu-hall")
    close_sheets(page)

    # ---------- 화면 상태 ----------
    o = overflow(page)
    step("지도 화면 가로 넘침 없음", len(o["bad"]) == 0, o["bad"])
    step("콘솔 오류 0건", len(errors) == 0, errors[:4])
    shot(page, "09-map-new-run")

    result = {"base": BASE, "tag": TAG, "ok": all(s["ok"] for s in steps), "steps": steps,
              "errors": errors[:10], "warnings": warnings[:10], "shots": shots}
    print(json.dumps({k: result[k] for k in ("ok", "errors")}, ensure_ascii=False), flush=True)
    with open(os.path.join(OUT, f"{TAG}-report.json"), "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=1)
    ctx.close()
    browser.close()
    sys.exit(0 if result["ok"] else 1)
