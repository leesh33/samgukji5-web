#!/usr/bin/env python3
"""assets/portraits/*.webp 를 읽어 js/portrait.js 의 PORTRAIT_ASSETS 표를 다시 쓴다.
   이름은 data.js GENERALS 순서를 따른다. 표가 바뀌지 않으면 파일을 건드리지 않는다."""
import json, os, re, subprocess

ROOT = '/workspace/samgukji5-web'
PJ = os.path.join(ROOT, 'js/portrait.js')
ASSETS = os.path.join(ROOT, 'assets/portraits')

# GENERALS 순서·한글명 — data.js를 node로 읽어 JSON으로 받는다
node = '/workspace/node-v22.11.0-linux-x64/bin/node'
out = subprocess.run([node, '-e',
  "import('/workspace/samgukji5-web/js/data.js').then(m=>console.log(JSON.stringify(m.GENERALS.map(g=>[g.id,g.ko]))))"],
  capture_output=True, text=True, check=True).stdout
order = json.loads(out)

have = {f[:-5] for f in os.listdir(ASSETS) if f.endswith('.webp')}
rows = [(gid, ko) for gid, ko in order if gid in have]

# 한 줄에 4명씩
lines = []
for i in range(0, len(rows), 4):
    chunk = ', '.join(f"['{g}', '{k}']" for g, k in rows[i:i + 4])
    lines.append('  ' + chunk + ',')
body = '\n'.join(lines)

src = open(PJ).read()
new = re.sub(r"export const PORTRAIT_ASSETS = new Map\(\[\n[\s\S]*?\n\]\);",
             "export const PORTRAIT_ASSETS = new Map([\n" + body + "\n]);", src, count=1)
if new != src:
    open(PJ, 'w').write(new)
    print('updated portrait.js —', len(rows), 'assets')
else:
    print('no change —', len(rows), 'assets')
