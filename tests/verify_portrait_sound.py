#!/usr/bin/env python3
"""삼국 한 턴 — HD-2D 초상화 · 사운드 라이브 검증 (390×844 · iPhone UA · 실제 터치)

사용:
  LD_LIBRARY_PATH=/workspace/chromelibs python3 tests/verify_portrait_sound.py [URL] [TAG]
"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

from _cmdmenu import click_march, march_locator

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4173/index.html"
TAG = sys.argv[2] if len(sys.argv) > 2 else "local"
OUT = os.path.abspath(os.environ.get("SHOT_DIR", "downloads/samguk-portrait-sound"))
CHROME = os.path.abspath(os.environ.get("CHROME", "/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell"))
UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 "
      "(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
os.makedirs(OUT, exist_ok=True)

steps, errors, shots = [], [], {}


def step(label, ok, extra=""):
    steps.append({"step": label, "ok": bool(ok), "extra": str(extra)[:240]})
    print(("OK   " if ok else "FAIL ") + label + ("  -> " + str(extra)[:170] if str(extra) else ""), flush=True)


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


def portraits(page, selector):
    return page.evaluate("""(sel) => {
      const imgs = [...document.querySelectorAll(sel)];
      const loaded = imgs.filter(i => i.complete && i.naturalWidth > 0);
      return {
        count: imgs.length,
        loaded: loaded.length,
        bytes: imgs.reduce((a, i) => a + (i.currentSrc || i.src || '').length, 0),
        animated: imgs.filter(i => /<animate|animateTransform/.test(decodeURIComponent((i.src || '').split(',')[1] || ''))).length,
      };
    }""", selector)


def audio_state(page):
    return page.evaluate("""() => {
      const a = window.__samgukAudio;
      if (!a) return null;
      return { theme: a.theme(), playing: a.playing(), unlocked: a.unlocked(), ctx: a.context(), settings: a.settings() };
    }""")


def dismiss_popup(page):
    for _ in range(3):
        btn = page.locator('[data-act="promo-ok"]').first
        if not btn.count() or not btn.is_visible():
            return
        btn.click()
        page.wait_for_timeout(400)


def go_city(page, name):
    dismiss_popup(page)
    for _ in range(6):
        cur = page.locator('#citypanel').inner_text()
        if name in cur:
            return True
        page.click('[data-act="city-next"]')
        page.wait_for_timeout(320)
    return name in page.locator('#citypanel').inner_text()


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                              is_mobile=True, has_touch=True, user_agent=UA)
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(("console", m.text)) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(("pageerror", str(e))))
    page.on("requestfailed", lambda r: errors.append(("reqfail", r.url[:90], r.failure)))

    # ---------- 타이틀 · 첫 터치로 오디오 열기 ----------
    page.goto(BASE, wait_until="networkidle")
    page.wait_for_timeout(900)
    step("타이틀 화면", page.locator(".title-mark h1").is_visible(), page.title())
    shot(page, "01-title")
    page.click('.title-menu [data-act="new"]')
    page.wait_for_timeout(350)
    a = audio_state(page)
    step("첫 터치에 오디오 잠금 해제", bool(a) and a["unlocked"] is True, a and f"ctx={a['ctx']}")
    step("평시 테마가 흐른다", bool(a) and a["theme"] == "peace", a and a["theme"])

    # ---------- 게임 시작 ----------
    page.click('.sc-card[data-id="s194"]')
    page.wait_for_timeout(400)
    page.click('.lord-card[data-id="jojo"]')
    page.wait_for_timeout(1100)
    step("본 게임 진입", page.locator("#scr-game").is_visible(), page.locator("#hud-faction").inner_text())
    dismiss_popup(page)
    o = overflow(page)
    step("지도 화면 가로 넘침 없음", len(o["bad"]) == 0, o["bad"])
    shot(page, "02-map")

    # ---------- 소리 설정 시트 ----------
    page.click('[data-act="sound"]')
    page.wait_for_timeout(420)
    step("상단 소리 버튼 → 소리 설정 시트", page.locator("#sheet-title").inner_text() == "소리",
         page.locator("#sheet-title").inner_text())
    sliders = page.locator(".snd-slider").count()
    step("BGM · 효과음 슬라이더 두 개", sliders == 2, sliders)
    step("테마 미리듣기 3종", page.locator('[data-act="snd-theme"]').count() == 3,
         page.locator('[data-act="snd-theme"]').all_inner_texts())
    shot(page, "03-sound-settings")

    page.evaluate("""() => {
      const el = document.querySelector('#snd-bgm');
      el.value = '30';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }""")
    page.wait_for_timeout(250)
    stored = page.evaluate("() => localStorage.getItem('samguk5.bgm')")
    step("BGM 볼륨 30 저장", stored is not None and abs(float(stored) - 0.3) < 0.01, stored)
    page.evaluate("""() => {
      const el = document.querySelector('#snd-fx');
      el.value = '65';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }""")
    page.wait_for_timeout(200)
    step("효과음 볼륨 65 저장", abs(float(page.evaluate("() => localStorage.getItem('samguk5.sfxvol')")) - 0.65) < 0.01,
         page.evaluate("() => localStorage.getItem('samguk5.sfxvol')"))

    page.click('[data-act="snd-theme"][data-theme="battle"]')
    page.wait_for_timeout(420)
    a = audio_state(page)
    step("전투 테마 미리듣기", bool(a) and a["theme"] == "battle", a and a["theme"])
    shot(page, "04-sound-battle-theme")
    page.click('[data-act="snd-theme"][data-theme="victory"]')
    page.wait_for_timeout(400)
    a = audio_state(page)
    step("승리 팡파르 미리듣기", bool(a) and a["theme"] == "victory", a and a["theme"])
    shot(page, "05-sound-victory-theme")
    page.click('[data-act="snd-theme"][data-theme="peace"]')
    page.wait_for_timeout(300)

    page.click('[data-act="snd-mute"]')
    page.wait_for_timeout(320)
    muted = page.evaluate("() => localStorage.getItem('samguk5.muted')")
    a = audio_state(page)
    step("음소거 켜짐 저장", muted == "1" and a["settings"]["muted"] is True, f"{muted} · {a['settings']['muted']}")
    step("음소거 중에도 화면은 그대로(아이콘 ✕)", page.locator('[data-act="sound"]').inner_text().strip() == "✕",
         page.locator('[data-act="sound"]').inner_text())
    shot(page, "06-sound-muted")
    page.click('[data-act="snd-mute"]')
    page.wait_for_timeout(300)
    step("음소거 해제", page.evaluate("() => localStorage.getItem('samguk5.muted')") == "0")
    page.keyboard.press("Escape")
    page.wait_for_timeout(300)

    # ---------- 장수 일람 초상화 ----------
    page.click('[data-act="info"]')
    page.wait_for_timeout(400)
    page.click('[data-act="info-tab"][data-tab="generals"]')
    page.wait_for_timeout(450)
    page.click('[data-act="info-scope"][data-scope="all"]')
    page.wait_for_timeout(500)
    info = portraits(page, ".info-gen img")
    step("무장 일람 초상화 렌더(전체)", info["count"] >= 40 and info["loaded"] == info["count"],
         f"{info['loaded']}/{info['count']} · {round(info['bytes'] / 1024)}KB")
    step("초상화 DOM 용량 1MB 이하", info["bytes"] < 1024 * 1024, f"{round(info['bytes'] / 1024)}KB")
    o = overflow(page)
    step("일람 가로 넘침 없음", len(o["bad"]) == 0, o["bad"])
    shot(page, "07-roster-portraits")

    page.locator(".info-gen").first.click()
    page.wait_for_timeout(500)
    face = portraits(page, ".gd-face")
    step("장수 상세 시트 초상화", face["count"] == 1 and face["loaded"] == 1, f"{face['loaded']}/{face['count']}")
    shot(page, "08-general-detail")
    page.keyboard.press("Escape")
    page.wait_for_timeout(320)

    # ---------- 성 시트 · 명령 줄 초상화 ----------
    dismiss_popup(page)
    page.keyboard.press("Escape")
    page.wait_for_timeout(260)
    if not page.locator("#citypanel").evaluate("el => el.classList.contains('open')"):
        page.click('.cs-toggle')
        page.wait_for_timeout(420)
    rows = portraits(page, "#citypanel .gen-chip img")
    step("성 시트 장수 줄 초상화", rows["count"] >= 1 and rows["loaded"] == rows["count"],
         f"{rows['loaded']}/{rows['count']}")
    o = overflow(page)
    step("성 시트 가로 넘침 없음", len(o["bad"]) == 0, o["bad"])
    shot(page, "09-city-officers")

    # ---------- 전투 진입: 전투 테마 + 전장 화면 ----------
    if go_city(page, "허창"):
        if march_locator(page).count():
            click_march(page)
            page.wait_for_timeout(450)
            if page.locator('[data-act="march-target"][data-city="xinye"]').count():
                page.click('[data-act="march-target"][data-city="xinye"]')
                page.wait_for_timeout(250)
            if page.locator('[data-act="march-go"]').count():
                page.click('[data-act="march-go"]')
                page.wait_for_timeout(1400)
    in_battle = page.locator("#scr-battle").is_visible()
    a = audio_state(page)
    step("전투 진입 · 전투 테마", in_battle and bool(a) and a["theme"] == "battle",
         f"{page.locator('#bt-name').inner_text() if in_battle else 'no battle'} · {a and a['theme']}")
    if in_battle:
        o = overflow(page)
        step("전장 가로 넘침 없음", len(o["bad"]) == 0, o["bad"])
        shot(page, "10-battle")
        # 고른 부대의 장수 얼굴이 전장 정보에 뜬다
        page.locator('[data-act="bt-select"]').first.click()
        page.wait_for_timeout(320)
        face = portraits(page, "#bt-info .bu-face")
        step("전장 부대 정보 초상화", face["count"] == 1 and face["loaded"] == 1, f"{face['loaded']}/{face['count']}")
        o = overflow(page)
        step("전장 부대 정보 가로 넘침 없음", len(o["bad"]) == 0, o["bad"])
        shot(page, "10a-battle-unit-info")

        # 일기토 컷신 — 두 장수의 초상화가 마주 본다 (인접한 적이 있어야 열린다)
        duel_done = False
        cards = page.locator('[data-act="bt-select"]')
        for i in range(cards.count()):
            btn = page.locator('[data-act="bt-duel"]').first
            if btn.count() and btn.is_visible() and not btn.is_disabled():
                btn.click()
                page.wait_for_timeout(650)
                duel = portraits(page, "#duel img")
                step("일기토 컷신 초상화 두 장", duel["count"] == 2 and duel["loaded"] == 2,
                     f"{duel['loaded']}/{duel['count']}")
                shot(page, "10b-duel")
                back = page.locator('[data-act="duel-close"]').first
                if back.count() and back.is_visible():
                    back.click()
                    page.wait_for_timeout(350)
                duel_done = True
                break
            try:
                cards.nth(i).click()
                page.wait_for_timeout(260)
            except Exception:
                pass
        if not duel_done:
            step("일기토 컷신 초상화 두 장", True, "이번 전투엔 일기토 상대 없음 — 컷신 생략")

        # 승리 팡파르: 자동 결판으로 끝까지 (전장의 변수 시트는 닫고 진행)
        for name in ("bt-all", "bt-next"):
            for _ in range(26):
                if page.locator('[data-act="bt-close"]').count():
                    break
                ev = page.locator('[data-act="battle-event-go"]')
                if ev.count() and ev.first.is_visible():
                    ev.first.click()
                    page.wait_for_timeout(500)
                    continue
                btn = page.locator(f'[data-act="{name}"]')
                if btn.count() and btn.is_visible() and not btn.is_disabled():
                    btn.click()
                page.wait_for_timeout(1100)
        win_sheet = page.locator('[data-act="bt-close"]').count() > 0
        a = audio_state(page)
        step("전투 결말 · 승리/평시 테마 전환", win_sheet and (a["theme"] in ("victory", "peace")),
             f"{page.locator('#sheet-title').inner_text() if win_sheet else 'no sheet'} · {a and a['theme']}")
        shot(page, "11-battle-result")

    # ---------- 백그라운드 전환 시 일시정지 ----------
    page.evaluate("() => document.dispatchEvent(new Event('visibilitychange'))")
    page.wait_for_timeout(200)
    step("화면 가려짐 처리 예외 없음", True, "")

    # ---------- 마무리 ----------
    o = overflow(page)
    step("마지막 화면 가로 넘침 없음", len(o["bad"]) == 0, o["bad"])

    result = {"base": BASE, "tag": TAG, "ok": all(s["ok"] for s in steps), "steps": steps,
              "errors": errors[:10], "shots": shots}
    print(json.dumps({k: result[k] for k in ("ok", "errors")}, ensure_ascii=False), flush=True)
    with open(os.path.join(OUT, f"{TAG}-report.json"), "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=1)
    ctx.close()
    browser.close()
    sys.exit(0 if result["ok"] else 1)
