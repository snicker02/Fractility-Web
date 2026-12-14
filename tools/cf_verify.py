"""tools/cf_verify.py — keeps the Campfire variations whose WebGL1 port compiles and matches Campfire's CPU output.

    node tools/import_campfire.mjs /path/to/campfire                       # all candidates
    node tools/cf_cpu_ref.mjs /path/to/campfire > tools/cf_ref.json        # CPU reference
    python3 tools/cf_verify.py                                             # -> tools/cf_keep.json + cf_verify_report.json
    node tools/import_campfire.mjs /path/to/campfire --keep=tools/cf_keep.json   # final engine/cfmeta.js + cfglsl.js

A variation is kept when its test shader compiles and links in a WebGL1 context, and at least 90% of the grid points
match the CPU (|gpu - cpu| <= 2e-3 * max(1, |cpu|) on both axes, or both non-finite, or both hidden). It is dropped as
useless when its output equals its input everywhere (colour-only variations) or is the same point everywhere.
"""
import http.server, threading, functools, socketserver, json, math, os, sys
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REF = json.load(open(os.path.join(ROOT, 'tools', 'cf_ref.json')))
GRID = REF['grid']

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = socketserver.TCPServer(('127.0.0.1', 0), functools.partial(Q, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()

def num(x):
    if x is None or isinstance(x, str): return float("nan")
    return float(x)
def finite(x): return not (math.isnan(x) or math.isinf(x)) and abs(x) < 1e5

def compare(ref, gpu, pts):
    good = 0; same_as_input = 0; outs = []
    for (cx, cy, ch), (gx, gy, gh), (px, py) in zip(ref, gpu, pts):
        cx, cy, gx, gy = num(cx), num(cy), num(gx), num(gy)
        chid, ghid = ch > 0.5, gh > 0.5
        cbad = chid or not (finite(cx) and finite(cy)); gbad = ghid or not (finite(gx) and finite(gy))
        if cbad and gbad: good += 1; continue
        if cbad != gbad: continue
        tol = lambda c: 2e-3 * max(1.0, abs(c))
        if abs(gx - cx) <= tol(cx) and abs(gy - cy) <= tol(cy): good += 1
        if abs(cx - px) < 1e-9 and abs(cy - py) < 1e-9: same_as_input += 1
        outs.append((round(cx, 6), round(cy, 6)))
    n = len(ref)
    return good / n, same_as_input, len(set(outs))

ids = [int(k) for k, v in REF['ref'].items() if not isinstance(v, dict)]
cpu_err = {k: v['err'] for k, v in REF['ref'].items() if isinstance(v, dict)}
results = {}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = b.new_page()
    pg.goto(f'http://127.0.0.1:{srv.server_address[1]}/tools/cf_verify.html')
    pg.wait_for_function('window.ready === true', timeout=60000)
    B = 25
    for i in range(0, len(ids), B):
        chunk = ids[i:i + B]
        r = pg.evaluate('([ids, g]) => window.verify(ids, g)', [chunk, GRID])
        results.update(r)
        sys.stderr.write(f'\r{min(i + B, len(ids))}/{len(ids)}'); sys.stderr.flush()
    b.close()
srv.shutdown()
sys.stderr.write('\n')

keep, report = [], {'compile': {}, 'mismatch': {}, 'identity': [], 'constant': [], 'cpu': cpu_err}
meta = {}
src = open(os.path.join(ROOT, 'engine', 'cfmeta.js')).read()
start = src.index('export const CF_TABLE = ') + len('export const CF_TABLE = ')
for row in json.loads(src[start:src.index('];\n', start) + 1]): meta[row[0]] = row[1]
for sid, r in results.items():
    vid = int(sid); name = meta[vid]
    if 'err' in r: report['compile'][name] = r['err']; continue
    frac, ident, distinct = compare(REF['ref'][sid], r['res'], REF['points'])
    if frac < 0.9: report['mismatch'][name] = round(frac, 3); continue
    always = REF.get('always', {}).get(sid)
    if always == 'identity': report['identity'].append(name); continue
    if always == 'constant': report['constant'].append(name); continue
    keep.append(name)
keep.sort()
json.dump({'keep': keep}, open(os.path.join(ROOT, 'tools', 'cf_keep.json'), 'w'), indent=0)
json.dump(report, open(os.path.join(ROOT, 'tools', 'cf_verify_report.json'), 'w'), indent=1)
print(f"kept {len(keep)} of {len(ids)}; compile fail {len(report['compile'])}, mismatch {len(report['mismatch'])}, "
      f"identity {len(report['identity'])}, constant {len(report['constant'])}")
