#!/usr/bin/env python3
"""삼국 한 턴 — 나머지 장수 유화 초상화 생성 드라이버 (이어하기 지원)

사용: python3 gen.py [초예산=240] [최대신규수=무제한]
 - plan.json 순서(2순위 잔여 → 3순위)대로 생성
 - portraits_raw/{gid}.png 가 이미 있으면 건너뛴다
 - credit_balance_exhausted(429) / energy_exhausted → EXHAUSTED 파일 남기고 즉시 중단
 - 최대신규수에 도달하면 일일 한도를 남기고 정상 종료(예: 하루 한도 90장이면 78장)
"""
import json, os, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = '/workspace/portraits_raw'
os.makedirs(RAW, exist_ok=True)
plan = json.load(open(os.path.join(HERE, 'plan.json')))
budget = float(sys.argv[1]) if len(sys.argv) > 1 else 240.0
max_new = int(sys.argv[2]) if len(sys.argv) > 2 else 10 ** 9

done = {f[:-4] for f in os.listdir(RAW) if f.endswith('.png')}
todo = [p for p in plan if p['gid'] not in done]
print(f'plan {len(plan)} / done {len(plan) - len(todo)} / todo {len(todo)} / max_new {max_new}', flush=True)

start = time.time()
made = 0
for item in todo:
    if made >= max_new:
        print(f'count budget reached ({made} new)', flush=True)
        break
    if time.time() - start > budget:
        print('time budget reached', flush=True)
        break
    gid, prompt = item['gid'], item['prompt']
    out = os.path.join(RAW, gid + '.png')
    try:
        r = subprocess.run(['images', prompt, '--out', out], capture_output=True, text=True, timeout=150)
    except subprocess.TimeoutExpired:
        print('TIMEOUT', gid, flush=True)
        continue
    blob = (r.stdout or '') + (r.stderr or '')
    if ('credit_balance_exhausted' in blob) or ('energy_exhausted' in blob) or ('credits are used up' in blob) or ('429' in blob):
        open(os.path.join(HERE, 'EXHAUSTED'), 'w').write(gid)
        print('CREDIT EXHAUSTED at', gid, flush=True)
        break
    if r.returncode != 0 or not os.path.exists(out):
        print('FAIL', gid, r.returncode, blob.strip()[-300:], flush=True)
        continue
    made += 1
    print(f'[{made}] {gid} {item["ko"]}', flush=True)

print(f'generated {made} this run / total raw {len([f for f in os.listdir(RAW) if f.endswith(".png")])}', flush=True)
