"""Headless Chrome checks for the Campfire (JWildfire) variations in Fractility Web.
Run from the repo root:  python3 tests/campfire_test.py [path/to/snicker02.github.io]   (CF_SWEEP=0: sweep 40 only)
snicker02.github.io is served from a local clone when given (the real snicker-kit), otherwise stubbed.
  * the Campfire GLSL is not fetched until a Campfire variation is picked
  * every Campfire variation compiles in the app's real WebGL1 program, in slot A, slot B and both, and renders finite
  * Find variation filters both lists; picking one builds its panel; presets keep only live Campfire keys and
    resolve variations by name
  * layouts at 1440x900, 390x844 and 844x390 (touch) with the kit, and one export with a Campfire variation
"""
import http.server, threading, functools, json, os, sys, socketserver, mimetypes
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = sys.argv[1] if len(sys.argv) > 1 else None
OUT = os.environ.get('SHOTS', os.path.join(ROOT, 'tests', 'shots'))
os.makedirs(OUT, exist_ok=True)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{port}/index.html'

fails = []
def ok(cond, msg):
    print(('PASS ' if cond else 'FAIL ') + msg)
    if not cond: fails.append(msg)

def site(route):
    path = route.request.url.split('snicker02.github.io/', 1)[1].split('?')[0] or 'index.html'
    f = os.path.join(SITE, path) if SITE else None
    if f and os.path.isfile(f):
        route.fulfill(status=200, body=open(f, 'rb').read(), headers={'content-type': mimetypes.guess_type(f)[0] or 'text/plain'})
    else:
        route.fulfill(status=200 if path.endswith('.js') else 404, body='', headers={'content-type': 'text/javascript'})

ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']

def open_page(b, vw, vh, touch=False):
    kw = dict(viewport={'width': vw, 'height': vh}, accept_downloads=True)
    if touch: kw.update(has_touch=True, is_mobile=True, device_scale_factor=2)
    ctx = b.new_context(**kw)
    ctx.route('https://snicker02.github.io/**', site)
    ctx.route('**/gc.zgo.at/**', lambda r: r.fulfill(status=200, body='', headers={'content-type': 'text/javascript'}))
    pg = ctx.new_page()
    errs, reqs = [], []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.on('request', lambda r: reqs.append(r.url))
    pg.goto(URL)
    pg.wait_for_function('window.__fractility && window.__fractility.R.w > 0 && (!window.SnickerKit || window.__kit)', timeout=30000)
    pg.wait_for_timeout(800)
    return ctx, pg, errs, reqs

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)

    # ---------------- desktop ----------------
    ctx, pg, errs, reqs = open_page(b, 1440, 900)
    pg.evaluate('() => { const F = window.__fractility; const d = F.gatherPreset(); d.variation_mode_a_id = 0; d.variation_mode_b_id = 1; delete d.variation_mode_b_cf; F.applyPreset(d, true); }')
    ok(not errs, 'desktop loads without errors ' + ' | '.join(errs[:3]))
    ok(not any('cfglsl.js' in u for u in reqs), 'Campfire GLSL not fetched at startup')
    nopt = pg.evaluate('() => document.getElementById("varA").options.length')
    ok(nopt >= 46 + 600, f'variation list has the Campfire set ({nopt} entries)')

    # Find variation
    pg.fill('#varFind', 'julia')
    found = pg.evaluate('() => [...document.getElementById("varA").options].map(o => o.textContent)')
    ok(5 < len(found) < 60 and all('julia' in t.lower() for t in found if t not in ('Sinusoidal',)), f'Find "julia" narrows the list ({len(found)}: {found[:6]}...)')
    pg.fill('#varFind', '')

    # pick one through the UI: the panel is built, the GLSL loads, the program switches
    jid = pg.evaluate('() => window.__fractility.CF_VARS.find(v => v.name === "julian").id')
    pg.evaluate('(id) => { const s = document.getElementById("varA"); s.value = String(id); s.dispatchEvent(new Event("change", { bubbles: true })); }', jid)
    pg.wait_for_function(f'() => window.__fractility.R.varIds && window.__fractility.R.varIds[0] === {jid}', timeout=20000)
    ok(any('cfglsl.js' in u for u in reqs), 'Campfire GLSL fetched on first use')
    panel = pg.evaluate('''() => ({ head: document.getElementById("varAName").textContent,
        n: document.querySelectorAll("#ctlVarA input[type=range]").length, labels: [...document.querySelectorAll("#ctlVarA label, #ctlVarA .lab")].map(e => e.textContent.trim()).slice(0, 12) })''')
    ok('julian' in panel['head'] and 'Campfire' in panel['head'] and panel['n'] >= 4, f'Var A panel for julian: {panel}')
    for i in range(20): pg.evaluate('() => window.__fractility.step()')
    m = pg.evaluate('() => window.__fractility.R.sampleMean()')
    ok(all(x == x and x >= 0 for x in m), f'julian renders finite {m}')
    pg.wait_for_timeout(600)
    pg.screenshot(path=os.path.join(OUT, 'cf_desktop_julian.png'))

    # presets: only live Campfire keys, name recorded, ids resolved by name
    pr = pg.evaluate('''() => {
        const F = window.__fractility;
        // touch another Campfire variation in slot B, then switch B away: its keys must not reach the preset
        const sp = F.CF_VARS.find(v => v.name === "spherical");
        let d = F.gatherPreset(); d.variation_mode_b_id = sp.id; F.applyPreset(d, true);
        F.S[sp.params[0] + '_b'] = 0.77;
        d = F.gatherPreset(); const hadB = Object.keys(d).some(k => k.startsWith(sp.vk) && k.endsWith('_b'));
        d.variation_mode_b_id = 1; delete d.variation_mode_b_cf; F.applyPreset(d, true);
        F.S['cf_julian__power_a'] = 7;
        const p = F.gatherPreset();
        const cfKeys = Object.keys(p).filter(k => k.startsWith('cf_'));
        // a preset whose id is stale but name is right
        const q = JSON.parse(JSON.stringify(p)); q.variation_mode_a_id = 1999; q.variation_mode_a = 1999;
        F.applyPreset(q, true);
        return { name: p.variation_mode_a_cf, hadB, cfKeys, stray: cfKeys.filter(k => !k.startsWith('cf_julian_')), back: F.S.variation_mode_a_id, power: F.S['cf_julian__power_a'] };
    }''')
    ok(pr['name'] == 'julian' and pr['hadB'] and not pr['stray'] and pr['back'] == jid and pr['power'] == 7,
       f"preset: name {pr['name']}, {len(pr['cfKeys'])} live keys, stray {pr['stray']}, resolved id {pr['back']}, power {pr['power']}")

    # every Campfire variation in the real app program: slot A, slot B, and the same one in both
    pg.evaluate('() => window.__fractility.loadCF()')
    allv = pg.evaluate('() => window.__fractility.CF_VARS.map(v => [v.id, v.name])')
    bad, done = [], 0
    if os.environ.get('CF_SWEEP') == '0': allv = allv[:40]   # quick run
    for i in range(0, len(allv), 40):
        chunk = [v[0] for v in allv[i:i + 40]]
        r = pg.evaluate('''(ids) => {
            const F = window.__fractility, R = F.R, out = [];
            const keepW = R.w, keepH = R.h; R.resize(96, 96);
            for (const id of ids) for (const [a, b2] of [[id, 1], [0, id], [id, id]]) {
                const d = F.gatherPreset(); d.variation_mode_a_id = a; d.variation_mode_b_id = b2; d.variation_mix = 0.5; d.start_pattern_mode = 1;
                F.applyPreset(d, true);
                let err = null;
                try { R.setVariations(a, b2); } catch (e) { err = String(e.message).slice(0, 300); }
                if (!err) { F.reseed(); for (let i = 0; i < 4; i++) F.step(); const m = R.sampleMean(); if (m.some(x => !(x >= 0))) err = 'non-finite ' + m; }
                if (err) out.push([a, b2, err]);
            }
            R.resize(keepW, keepH);
            return out;
        }''', chunk)
        bad += r; done += len(chunk)
        sys.stderr.write(f'\r{done}/{len(allv)}'); sys.stderr.flush()
    sys.stderr.write('\n')
    ok(not bad, f'all {len(allv)} Campfire variations compile and run in A, B and A+B ' + json.dumps(bad[:4]))
    gl = [e for e in errs if 'WebGL' in e or 'GL_' in e or 'Shader' in e]
    ok(not gl, 'no WebGL errors during the sweep ' + ' | '.join(gl[:3]))

    # randomize with Campfire on keeps working
    rr = pg.evaluate('''() => { const F = window.__fractility, out = [];
        for (let i = 0; i < 12; i++) { F.randomize(); for (let k = 0; k < 3; k++) F.step(); out.push([F.S.variation_mode_a_id, F.S.variation_mode_b_id, F.R.sampleMean().every(x => x >= 0)]); }
        return out; }''')
    pg.wait_for_timeout(1500)
    rr2 = pg.evaluate('() => { const F = window.__fractility; for (let k = 0; k < 3; k++) F.step(); return F.R.varIds; }')
    ok(any(a >= 1000 or b2 >= 1000 for a, b2, _ in rr) and all(f for _, _, f in rr), f'randomize picks Campfire variations too and stays finite {rr[:5]}')

    # export with a Campfire variation through the app's renderer at a picked size
    ex = pg.evaluate('''async () => { const F = window.__fractility; const d = F.gatherPreset(); d.variation_mode_a_id = F.CF_VARS.find(v => v.name === "julian").id; d.variation_mode_b_id = 1; delete d.variation_mode_b_cf; F.applyPreset(d, true);
        for (let k = 0; k < 10; k++) F.step();
        const r = await F.renderPNG(1200, 800); return [r.width, r.height, r.blob.size]; }''')
    ok(ex[0] == 1200 and ex[1] == 800 and ex[2] > 5000, f'PNG render with Campfire variation {ex}')
    if SITE:
        secs = pg.evaluate('() => window.__kit ? document.querySelectorAll(".sk-rail button, .sk-rail [data-sec]").length : -1')
        ok(secs >= 6, f'kit rail present ({secs} entries)')
    ok(not [e for e in errs if 'favicon' not in e], 'desktop: no console errors overall ' + ' | '.join(errs[:3]))
    ctx.close()

    # ---------------- layouts with the find box ----------------
    for (vw, vh, touch, name) in [(1440, 900, False, 'cf_desktop_main'), (390, 844, True, 'cf_phone_portrait'), (844, 390, True, 'cf_phone_landscape')]:
        ctx, pg, errs, reqs = open_page(b, vw, vh, touch)
        # open the Main section (kit palette on desktop, tab on phones) and look at the find row
        pg.evaluate('''() => { const k = window.__kit; if (k && k.open) try { k.open('main'); } catch (e) {} }''')
        pg.wait_for_timeout(500)
        lay = pg.evaluate('''() => { const f = document.getElementById('varFind'), r = f.getBoundingClientRect(), s = getComputedStyle(f);
            return { w: Math.round(r.width), h: Math.round(r.height), vis: r.width > 0 && s.visibility !== 'hidden', docW: document.documentElement.scrollWidth, vw: innerWidth }; }''')
        print(name, lay)
        ok(lay['docW'] <= vw, f'{name}: no horizontal overflow')
        if lay['vis']: ok(lay['w'] >= 120 and lay['h'] >= (34 if touch else 20), f'{name}: find box usable {lay["w"]}x{lay["h"]}')
        pg.screenshot(path=os.path.join(OUT, name + '.png'))
        ok(not [e for e in errs if 'favicon' not in e], f'{name}: no errors ' + ' | '.join(errs[:2]))
        ctx.close()
    b.close()

srv.shutdown()
print('\n' + ('ALL PASSED' if not fails else f'{len(fails)} FAILED'))
sys.exit(1 if fails else 0)
