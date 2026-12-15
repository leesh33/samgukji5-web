"""삼국 한 턴 — 12번 첫 3턴 온보딩 미션('첫걸음') 라이브 검증 (390×844)
사용: python3 tests/verify_onboarding.py [URL] [TAG]

새 게임을 실제 화면에서 시작해
  1) 첫걸음 배너가 상단 바·지도·하단 성 시트를 가리지 않는지(겹침 0, 가로 넘침 0)
  2) 접기/펼치기가 되는지
  3) 개발 → 탐색 → 출진으로 세 단계가 그 자리에서 채워지고 보상이 들어오는지
  4) 다 채우면 배너가 사라지고 플레이 화면이 깔끔한지
  5) 콘솔 오류 0건인지
를 확인하고 스크린샷을 downloads/samguk-onboarding-missions/ 에 남긴다.
"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "https://dotsamguk.vercel.app/index.html"
TAG = sys.argv[2] if len(sys.argv) > 2 else "live"
OUT = os.path.abspath("/workspace/downloads/samguk-onboarding-missions")
CHROME = os.path.abspath(os.environ.get("CHROME", "/workspace/.cache/ms-playwright/chromium-1134/chrome-linux/chrome"))
UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 "
      "(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
os.makedirs(OUT, exist_ok=True)

steps, errors = [], []
metrics = {}


def step(label, ok, extra=""):
    steps.append({"step": label, "ok": bool(ok), "extra": str(extra)[:400]})
    print(("OK   " if ok else "FAIL ") + label + ("  -> " + str(extra)[:260] if extra != "" else ""), flush=True)


def shot(page, name):
    path = os.path.join(OUT, f"{name}.png")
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


def box(page, sel):
    return page.evaluate("""(sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {x: r.x, y: r.y, w: r.width, h: r.height, display: cs.display, bottom: r.bottom, right: r.right};
    }""", sel)


def onboard_state(page):
    return page.evaluate("""() => {
      const box = document.querySelector('#onboard');
      const vis = !!box && !box.classList.contains('hidden') && getComputedStyle(box).display !== 'none';
      const rows = [...document.querySelectorAll('#onboard .ob-row')].map(r => ({
        ko: (r.querySelector('.ob-ko') || {}).textContent || '',
        done: r.classList.contains('done'),
        reward: (r.querySelector('.ob-reward') || {}).textContent || '',
      }));
      return {
        visible: vis,
        head: vis ? document.querySelector('#onboard .ob-title').innerText.replace(/\\n/g, ' ') : '',
        folded: !!box && box.classList.contains('folded'),
        listShown: !!document.querySelector('#onboard .ob-list') && getComputedStyle(document.querySelector('#onboard .ob-list')).display !== 'none',
        rows,
      };
    }""")


def close_sheets(page, tries=3):
    """새 게임 직후의 군사 브리핑·달의 소식 같은 시트를 닫아 둔다"""
    for _ in range(tries):
        if page.evaluate("() => document.querySelector('#sheet').classList.contains('hidden')"):
            return
        page.locator('[data-act="sheet-close"]').last.click()
        page.wait_for_timeout(400)


def toast_text(page):
    return page.evaluate("""() => {
      const t = document.querySelector('#toast');
      return t && !t.classList.contains('hidden') ? t.innerText.replace(/\\n/g, ' / ') : '';
    }""")


def city_gold(page, city_id):
    return page.evaluate("""(cid) => {
      const raw = localStorage.getItem('samguk5.auto');
      if (!raw) return null;
      const s = JSON.parse(raw);
      return s.cities[cid] ? {gold: s.cities[cid].gold, food: s.cities[cid].food} : null;
    }""", city_id)


def onboard_save(page):
    return page.evaluate("""() => {
      const raw = localStorage.getItem('samguk5.auto');
      if (!raw) return null;
      const s = JSON.parse(raw);
      if (!s.onboarding) return null;
      const lordCity = s.generals[s.factions[s.playerId].lord].city;
      return {o: s.onboarding, turn: s.turn, lordCity: lordCity, gold: s.cities[lordCity].gold};
    }""")


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME)
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                              is_mobile=True, has_touch=True, user_agent=UA)
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(("console", m.text)) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(("pageerror", str(e))))
    page.on("requestfailed", lambda r: errors.append(("reqfail", r.url[:120])))

    page.goto(BASE, wait_until="networkidle")
    page.wait_for_timeout(600)
    shot(page, f"samguk-onboard-{TAG}-00-title")

    # ---------- 새 게임 시작 ----------
    page.click('[data-act="new"]')
    page.wait_for_timeout(500)
    page.click('[data-act="pick-scenario"][data-id="s194"]')
    page.wait_for_timeout(500)
    page.click('[data-act="pick-lord"][data-id="jojo"]')
    page.wait_for_timeout(1500)
    step("새 게임 — 조조 194년으로 시작", page.locator("#scr-game").is_visible())
    page.wait_for_timeout(1200)
    close_sheets(page)
    st = onboard_state(page)
    step("첫걸음 배너가 떠 있다", st["visible"], st["head"])
    step("머리줄 0/3", "0/3" in st["head"], st["head"])
    step("세 단계가 한눈에", len(st["rows"]) == 3, [r["ko"] for r in st["rows"]])
    step("단계 이름·보상 표시", [r["ko"] for r in st["rows"]] == ["살림과 군비", "사람 얻기", "첫 출진"]
         and all(r["reward"] for r in st["rows"]), st["rows"])
    step("아직 채운 단계 없음", not any(r["done"] for r in st["rows"]))
    shot(page, f"samguk-onboard-{TAG}-01-banner")

    # ---------- 겹침·넘침 ----------
    b_ob, b_hud, b_re, b_map, b_cp = (box(page, "#onboard"), box(page, ".hud"), box(page, ".resbar"),
                                      box(page, ".mapwrap"), box(page, "#citypanel"))
    metrics["boxes"] = {"onboard": b_ob, "hud": b_hud, "resbar": b_re, "map": b_map, "citypanel": b_cp}
    step("배너는 자원 바 아래·지도 위에 끼어 있다",
         b_ob["y"] >= b_re["bottom"] - 0.5 and b_ob["bottom"] <= b_map["y"] + 0.5,
         f"resbar.bottom={b_re['bottom']:.1f} onboard={b_ob['y']:.1f}~{b_ob['bottom']:.1f} map.y={b_map['y']:.1f}")
    step("배너가 상단 바·지도를 덮지 않는다(겹침 0)",
         b_ob["y"] >= b_hud["bottom"] - 0.5 and b_ob["bottom"] <= b_cp["y"] + 0.5,
         f"hud.bottom={b_hud['bottom']:.1f} citypanel.y={b_cp['y']:.1f}")
    step("배너 높이가 지도를 크게 잡아먹지 않는다(<=96px)", b_ob["h"] <= 96, f"{b_ob['h']:.1f}px")
    step("배너가 화면 폭 안에 있다", b_ob["x"] >= -0.5 and b_ob["right"] <= 391, f"{b_ob['x']:.1f}~{b_ob['right']:.1f}")
    ov = overflow(page)
    metrics["overflow_open"] = ov
    step("390px 가로 넘침 없음(배너 펼침)", not ov["bad"], ov)

    # ---------- 접기 / 펼치기 ----------
    page.click('[data-act="ob-fold"]')
    page.wait_for_timeout(400)
    st = onboard_state(page)
    folded_box = box(page, "#onboard")
    step("접으면 목록이 숨는다", st["visible"] and st["folded"] and not st["listShown"], st)
    step("접으면 높이가 줄어든다", folded_box["h"] < b_ob["h"], f"{b_ob['h']:.1f} → {folded_box['h']:.1f}")
    shot(page, f"samguk-onboard-{TAG}-02-folded")
    page.click('[data-act="ob-fold"]')
    page.wait_for_timeout(400)
    st = onboard_state(page)
    step("다시 펼 수 있다", st["listShown"] and not st["folded"], st["head"])

    # ---------- 1단계: 개발 ----------
    save0 = onboard_save(page)
    page.click('[data-act="cmd-group"][data-group="civil"]')
    page.wait_for_timeout(320)
    page.click('[data-act="cmd"][data-cmd="agri"]')
    page.wait_for_timeout(420)
    page.locator('[data-act="do-command"]:not([disabled])').first.click()
    page.wait_for_timeout(1500)
    st = onboard_state(page)
    save1 = onboard_save(page)
    step("개발 한 번에 1/3 — 살림과 군비 완료", "1/3" in st["head"] and st["rows"][0]["done"], st["head"])
    step("완료 줄에 '완료' 표시", st["rows"][0]["reward"].strip() == "완료", st["rows"][0])
    step("보상이 곳간에 바로 들어갔다(금 +400 · 식량 +400)",
         save1 and save0 and save1["gold"] == save0["gold"] + 400,
         f"gold {save0['gold'] if save0 else '?'} → {save1['gold'] if save1 else '?'}")
    step("첫걸음 완료가 화면에 알려진다", "첫걸음" in toast_text(page) or "첫걸음" in page.inner_text("body"),
         toast_text(page))
    shot(page, f"samguk-onboard-{TAG}-03-step1")

    # ---------- 2단계: 탐색 ----------
    page.click('[data-act="cmd-group"][data-group="people"]')
    page.wait_for_timeout(320)
    page.click('[data-act="cmd"][data-cmd="search"]')
    page.wait_for_timeout(420)
    page.locator('[data-act="do-command"]:not([disabled])').first.click()
    page.wait_for_timeout(1400)
    st = onboard_state(page)
    save2 = onboard_save(page)
    step("탐색 한 번에 2/3 — 사람 얻기 완료", "2/3" in st["head"] and st["rows"][1]["done"], st["head"])
    step("2단계 보상 기록(금 300 · 명성 +2)",
         save2 and save2["o"]["reward"]["gold"] >= 700 and save2["o"]["reward"]["fame"] >= 2,
         save2["o"]["reward"] if save2 else None)
    shot(page, f"samguk-onboard-{TAG}-04-step2")

    # ---------- 3단계: 출진 ----------
    page.click('[data-act="cmd-group"][data-group="army"]')
    page.wait_for_timeout(320)
    page.click('[data-act="march"]')
    page.wait_for_timeout(700)
    tg = page.locator('[data-act="march-target"]')
    if tg.count():
        tg.first.click()
        page.wait_for_timeout(400)
    step("출진 시트에 대상·예상 전력", page.locator('[data-act="march-go"]').count() == 1)
    shot(page, f"samguk-onboard-{TAG}-05-march")
    go = page.locator('[data-act="march-go"]')
    if go.count() and go.first.is_enabled():
        go.first.click()
        page.wait_for_timeout(2200)
    step("전투 화면 진입", page.locator("#scr-battle").is_visible())
    shot(page, f"samguk-onboard-{TAG}-06-battle")
    if page.locator('[data-act="bt-auto"]').count():
        page.click('[data-act="bt-auto"]')
        page.wait_for_timeout(500)
        if page.locator('[data-act="bt-auto-go"]').count():
            page.click('[data-act="bt-auto-go"]')
            page.wait_for_timeout(2600)
            for _ in range(20):
                if page.locator("#sheet-body").count() and "첫걸음" in page.inner_text("#sheet-body"):
                    break
                if page.locator('[data-act="bt-next"]').count() and page.locator('[data-act="bt-next"]').is_enabled():
                    page.click('[data-act="bt-next"]')
                page.wait_for_timeout(700)
    res_txt = page.inner_text("#sheet-body") if page.locator("#sheet-body").count() else ""
    step("전투 결과 창에 첫 출진 완료가 보인다", "첫걸음" in res_txt, [l for l in res_txt.splitlines() if "첫걸음" in l][:2])
    shot(page, f"samguk-onboard-{TAG}-07-result")

    bt = page.locator('[data-act="bt-close"]')
    if bt.count():
        bt.first.click()
        page.wait_for_timeout(900)
    # 승전이면 포로 처분 창이 이어진다 — 모두 해방하고 마무리해 게임 화면으로 돌아온다
    for _ in range(10):
        if page.evaluate("() => document.querySelector('#sheet').classList.contains('hidden')"):
            break
        rel = page.locator('[data-act="prisoner-release"]:not([disabled])')
        if rel.count():
            rel.first.click()
            page.wait_for_timeout(700)
            continue
        done = page.locator('[data-act="prisoner-done"]')
        if done.count():
            done.first.click()
            page.wait_for_timeout(900)
            continue
        page.locator('[data-act="sheet-close"]').last.click()
        page.wait_for_timeout(700)
    for _ in range(6):
        if page.locator("#scr-game").is_visible():
            break
        if page.locator('[data-act="sheet-close"]').count():
            page.locator('[data-act="sheet-close"]').last.click()
            page.wait_for_timeout(600)
        else:
            page.wait_for_timeout(500)
    st = onboard_state(page)
    save3 = onboard_save(page)
    step("세 단계를 다 채우면 배너가 사라진다", not st["visible"], st)
    step("저장에도 '끝'으로 남는다", save3 and save3["o"]["finished"] and len(save3["o"]["done"]) == 3, save3["o"] if save3 else None)
    step("보상 합계 — 금 1,300 · 식량 400 · 명성 5",
         save3 and save3["o"]["reward"]["gold"] == 1300 and save3["o"]["reward"]["food"] == 400 and save3["o"]["reward"]["fame"] == 5,
         save3["o"]["reward"] if save3 else None)

    # ---------- 다 끝난 뒤 화면 ----------
    page.wait_for_timeout(600)
    shot(page, f"samguk-onboard-{TAG}-08-done")
    b_map2, b_cp2 = box(page, ".mapwrap"), box(page, "#citypanel")
    metrics["after"] = {"map": b_map2, "citypanel": b_cp2}
    step("배너가 사라진 만큼 지도가 넓어졌다", b_map2["y"] <= b_map["y"] + 0.5, f"map.y {b_map['y']:.1f} → {b_map2['y']:.1f}")
    ov2 = overflow(page)
    metrics["overflow_done"] = ov2
    step("390px 가로 넘침 없음(끝난 뒤)", not ov2["bad"], ov2)

    # ---------- 다시 열기(메뉴) ----------
    page.click('[data-act="menu"]')
    page.wait_for_timeout(500)
    step("다 끝났으면 메뉴에 첫걸음 줄이 없다", page.locator('[data-act="ob-open"]').count() == 0)
    page.locator('[data-act="sheet-close"]').last.click()
    page.wait_for_timeout(300)

    # ---------- 이어하기에서도 그대로 ----------
    page.goto(BASE, wait_until="networkidle")
    page.wait_for_timeout(800)
    step("이어하기 버튼 활성", page.locator("#btn-continue").is_enabled())
    page.click("#btn-continue")
    page.wait_for_timeout(1600)
    st = onboard_state(page)
    step("이어한 판에도 배너가 다시 뜨지 않는다", not st["visible"], st["head"])
    shot(page, f"samguk-onboard-{TAG}-09-continue")
    ov3 = overflow(page)
    step("이어하기 화면 가로 넘침 없음", not ov3["bad"], ov3)

    # ---------- 닫기(건너뛰기) → 군의 메뉴에서 다시 열기 ----------
    page.click('[data-act="menu"]')
    page.wait_for_timeout(400)
    page.click('[data-act="to-title"]')
    page.wait_for_timeout(800)
    page.click('[data-act="new"]')
    page.wait_for_timeout(500)
    page.click('[data-act="pick-scenario"][data-id="s194"]')
    page.wait_for_timeout(500)
    page.click('[data-act="pick-lord"][data-id="jojo"]')
    page.wait_for_timeout(1500)
    close_sheets(page)
    step("두 번째 새 게임에도 배너가 뜨다", onboard_state(page)["visible"], onboard_state(page)["head"])
    page.click('[data-act="ob-skip"]')
    page.wait_for_timeout(600)
    skipped = onboard_state(page)
    step("✕(닫기)로 배너를 닫는다", not skipped["visible"], skipped["head"])
    step("닫았다고 알려 준다", "닫았습니다" in toast_text(page), toast_text(page))
    shot(page, f"samguk-onboard-{TAG}-10-skipped")
    save4 = onboard_save(page)
    step("닫아도 미션은 끝나지 않는다", save4 and save4["o"]["skipped"] and not save4["o"]["finished"], save4["o"] if save4 else None)
    page.click('[data-act="menu"]')
    page.wait_for_timeout(500)
    btn = page.locator('[data-act="ob-open"]')
    step("군의 메뉴에 첫걸음 안내로 돌아갈 길이 있다", btn.count() == 1, btn.first.inner_text() if btn.count() else "없음")
    shot(page, f"samguk-onboard-{TAG}-11-menu")
    if btn.count():
        btn.first.click()
        page.wait_for_timeout(700)
    reopened = onboard_state(page)
    step("다시 열면 하던 자리에서 이어진다", reopened["visible"] and "0/3" in reopened["head"], reopened["head"])
    shot(page, f"samguk-onboard-{TAG}-12-reopened")
    ov4 = overflow(page)
    step("다시 연 화면 가로 넘침 없음", not ov4["bad"], ov4)

    step("JS 오류 없음", not errors, errors[:4])
    browser.close()

print("\nMETRICS " + json.dumps(metrics, ensure_ascii=False)[:1200], flush=True)
ok = all(s["ok"] for s in steps)
print("RESULT", "PASS" if ok else "FAIL", f"{sum(1 for s in steps if s['ok'])}/{len(steps)}", flush=True)
if errors:
    print("ERRORS", errors[:6], flush=True)
sys.exit(0 if ok else 1)
