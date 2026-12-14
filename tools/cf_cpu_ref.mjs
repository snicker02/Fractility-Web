// tools/cf_cpu_ref.mjs — Campfire's CPU output for every imported variation on a grid of points, the reference
// tools/cf_verify.py checks the WebGL1 ports against.   node tools/cf_cpu_ref.mjs /path/to/campfire > tools/cf_ref.json
// Same conditions as the GLSL test shader: the importer's default parameters (some JWildfire constructors randomize
// theirs), amount 1, the affine from the variation's Affine sliders (identity otherwise), and random() replaying the
// GLSL rnd() sequence for Seed 0.5 (call k -> fract(0.5 + k * golden ratio)), restarted for every point.
// A second run with every parameter moved tells "identity / constant at the defaults" from "always".
// The variations run in a worker thread: a CPU variation that loops forever on some parameters is stopped after
// TIMEOUT_MS and recorded as a timeout instead of hanging the build.
import path from 'path';
import { pathToFileURL, fileURLToPath } from 'url';
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';
import { CF_TABLE } from '../engine/cfmeta.js';
import { cfDefs, XF_COEF } from '../engine/cfspec.js';

const DEFS = CF_TABLE.map(cfDefs);
const CF_VARIATIONS = DEFS.map((D) => ({
  id: D.id, name: D.name, prio: D.prio,
  xf: Object.fromEntries(D.pdefs.filter((p) => p.xf).map((p) => [XF_COEF[p.xf], p.def])),
  pnames: Object.fromEntries(D.pdefs.filter((p) => p.pname !== undefined).map((p) => [p.key, p.pname])),
}));
const CF_PARAMS = Object.fromEntries(DEFS.flatMap((D) => D.pdefs.map((p) => [p.key, p])));

const TIMEOUT_MS = 4000;
export const GRID = 9;   // GRID x GRID points over [-1.37, 1.41] (offset so no point lands exactly on an axis)
const pts = [];
for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) pts.push([-1.37 + 2.78 * i / (GRID - 1), -1.37 + 2.78 * j / (GRID - 1)]);

if (isMainThread) {
  const CF = path.resolve(process.argv[2] || '../campfire');
  const out = { grid: GRID, points: pts, ref: {}, always: {}, timeout: [] };
  let next = 0;
  const runFrom = () => new Promise((resolve) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { CF, start: next } });
    let timer = null, settled = false;
    const finish = () => { if (!settled) { settled = true; clearTimeout(timer); resolve(); } };
    // the first variation also pays for loading Campfire's registry: give it longer
    const arm = (ms) => { clearTimeout(timer); timer = setTimeout(() => { // stuck: record it, carry on after it
      out.ref[CF_VARIATIONS[next].id] = { err: 'timeout' }; out.timeout.push(CF_VARIATIONS[next].name); next++;
      w.terminate().then(finish);
    }, ms); };
    arm(TIMEOUT_MS + 30000);
    w.on('message', (m) => {
      if (m.done) { next = CF_VARIATIONS.length; return; }
      out.ref[m.id] = m.ref; if (m.always) out.always[m.id] = m.always;
      next = m.index + 1; arm(TIMEOUT_MS);
    });
    w.on('exit', finish);
    w.on('error', (e) => { out.ref[CF_VARIATIONS[next].id] = { err: String(e.message || e).slice(0, 200) }; next++; finish(); });
  });
  while (next < CF_VARIATIONS.length) await runFrom();
  process.stderr.write(`references: ${Object.keys(out.ref).length}, timeouts: ${out.timeout.join(', ') || 'none'}\n`);
  process.stdout.write(JSON.stringify(out));
} else {
  const { CF, start } = workerData;
  const imp = (p) => import(pathToFileURL(path.join(CF, p)).href);
  const REG = await imp('engine/variations/registry.js');
  const { XYZPoint } = await imp('engine/variations/varbase.js');
  const G = 0.6180339887498949;
  let k = 0;
  const seq = () => { const v = (0.5 + k * G) % 1; k++; return v; };
  const ctx = {
    random: (n) => (n === undefined ? seq() : Math.floor(seq() * n)),
    isPreserveZCoordinate: () => false, isPreview: () => false, getFrame: () => 1, getThreadId: () => 0,
    getRandGen: () => ({ random: seq }),
  };
  function makeXf(c) {   // c: {c00: .., c21: ..} overrides of the XY coefficients
    const xf = { getColor: () => 0.5, getColorSymmetry: () => 0, getWeight: () => 0.5, getOpacity: () => 1, getOwner: () => null };
    for (const kk of ['XY', 'XYPost', 'YZ', 'YZPost', 'ZX', 'ZXPost']) {
      xf['isHas' + kk + 'Coeffs'] = () => false;
      ['00', '01', '10', '11', '20', '21'].forEach((q, i) => {
        const v = kk === 'XY' && c && c['c' + q] !== undefined ? c['c' + q] : [1, 0, 0, 1, 0, 0][i];
        xf['get' + kk + 'Coeff' + q] = () => v;
      });
    }
    return xf;
  }
  function run(v, moved) {
    const f = REG.createVariation(v.name);
    const xf = makeXf(v.xf && Object.fromEntries(Object.entries(v.xf).map(([c, d]) => [c, moved ? d + 0.37 : d])));
    const names = REG.variationInfo(v.name).params.map((p) => p.name);
    const byName = Object.fromEntries(Object.entries(v.pnames || {}).map(([key, pn]) => [pn, key]));
    for (const pn of names) {
      const key = byName[pn];
      if (!key) continue;
      const P = CF_PARAMS[key];
      let val = P.def;
      if (moved) val = P.int ? Math.round(val + Math.max(1, (P.max - P.min) * 0.2)) : val + (P.max - P.min) * 0.23;
      f.setParameter(pn, val);
    }
    k = 0; f.initOnce(ctx, { getPalette: () => [] }, xf, 1);
    k = 0; f.init(ctx, { getPalette: () => [] }, xf, 1);
    const res = [];
    for (const [x, y] of pts) {
      k = 0;
      const a = new XYZPoint(), q = new XYZPoint();
      a.x = x; a.y = y; a.z = 0; a.color = 0.5;
      if (v.prio > 0) { q.x = x; q.y = y; q.z = 0; q.color = 0.5; }
      f.transform(ctx, xf, a, q, 1);
      const o = v.prio < 0 ? a : q;
      res.push([o.x, o.y, (q.doHide || a.doHide) ? 1 : 0]);
    }
    return res;
  }
  const same = (r) => r.every(([x, y], i) => Math.abs(x - pts[i][0]) < 1e-9 && Math.abs(y - pts[i][1]) < 1e-9);
  const flat = (r) => new Set(r.map(([x, y, h]) => (h ? 'h' : `${Number(x).toFixed(6)},${Number(y).toFixed(6)}`))).size <= 1;
  for (let i = start; i < CF_VARIATIONS.length; i++) {
    const v = CF_VARIATIONS[i];
    let ref, always = null;
    try {
      ref = run(v, false);
      let r1 = ref; try { r1 = run(v, true); } catch (e) { /* moved parameters invalid: judge by the defaults */ }
      if (same(ref) && same(r1)) always = 'identity';
      else if (flat(ref) && flat(r1)) always = 'constant';
    } catch (e) { ref = { err: String(e.message || e).slice(0, 200) }; }
    // NaN / Infinity can't go into JSON: keep them as strings
    if (Array.isArray(ref)) ref = ref.map((p) => p.map((x) => (Number.isFinite(x) ? x : String(x))));
    parentPort.postMessage({ index: i, id: v.id, ref, always });
  }
  parentPort.postMessage({ done: true });
}
