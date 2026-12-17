#!/usr/bin/env python3
"""원본 PNG → 384×384 WebP(q85) 정사각 크롭.
   얼굴 위쪽 여유를 살리기 위해 위에서부터 정사각으로 자른다(기존 20장과 같은 규칙)."""
import os, sys
from PIL import Image

RAW = '/workspace/portraits_raw'
OUT = '/workspace/samgukji5-web/assets/portraits'
os.makedirs(OUT, exist_ok=True)

import json
PLAN = {p['gid'] for p in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'plan.json')))}
files = sorted(f for f in os.listdir(RAW) if f.endswith('.png') and f[:-4] in PLAN)
made = 0
for f in files:
    gid = f[:-4]
    dst = os.path.join(OUT, gid + '.webp')
    if os.path.exists(dst):
        continue
    try:
        im = Image.open(os.path.join(RAW, f)).convert('RGB')
    except Exception as e:
        print('SKIP', gid, e)
        continue
    w, h = im.size
    side = min(w, h)
    left = (w - side) // 2
    box = (left, 0, left + side, side)
    im = im.crop(box).resize((384, 384), Image.LANCZOS)
    im.save(dst, 'WEBP', quality=85, method=6)
    made += 1

total = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT) if f.endswith('.webp'))
n = len([f for f in os.listdir(OUT) if f.endswith('.webp')])
sizes = sorted(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT) if f.endswith('.webp'))
print(f'cropped {made} / webp {n} / total {total//1024}KB / min {sizes[0]//1024}KB max {sizes[-1]//1024}KB')
