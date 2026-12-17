#!/usr/bin/env python3
"""삼국 한 턴 — 나머지 장수 유화 초상화 생성 드라이버 (이어하기 지원)

사용: python3 gen.py [초예산=240]
 - plan.json 순서(1순위 SIGN 34 → 2순위 군주·중견 → 3순위 나머지)대로 생성
 - portraits_raw/{gid}.png 가 이미 있으면 건너뛴다
 - credit_balance_exhausted(429) → EXHAUSTED 파일 남기고 즉시 중단
"""
import json, os, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = '/workspace/portraits_raw'
os.makedirs(RAW, exist_ok=True)
plan = json.load(open(os.path.join(HERE, 'plan.json')))
budget = float(sys.argv[1]) if len(sys.argv) > 1 else 240.0

done = {f[:-4] for f in os.listdir(RAW) if f.endswith('.png')}
todo = [p for p in plan if p['gid'] not in done]
print(f'plan {len(plan)} / done {len(plan) - len(todo)} / todo {len(todo)}', flush=True)

start = time.time()
made = 0
for item in todo:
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
    if ('credit_balance_exhausted' in blob) or ('energy_exhausted' in blob) or ('credits are used up' in blob):
        open(os.path.join(HERE, 'EXHAUSTED'), 'w').write(gid)
        print('CREDIT EXHAUSTED at', gid, flush=True)
        break
    if r.returncode != 0 or not os.path.exists(out):
        print('FAIL', gid, r.returncode, blob.strip()[-300:], flush=True)
        continue
    made += 1
    print(f'[{made}] {gid} {item["ko"]}', flush=True)

print(f'generated {made} this run / total raw {len([f for f in os.listdir(RAW) if f.endswith(".png")])}', flush=True)
