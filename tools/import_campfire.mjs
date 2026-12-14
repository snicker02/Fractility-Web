// tools/import_campfire.mjs — imports Campfire's flame variations into Fractility Web.
//
//   node tools/import_campfire.mjs /path/to/campfire [--only=name,name] [--keep=tools/cf_keep.json]
//
// Campfire (github.com/snicker02/Campfire) carries ~1000 JWildfire variations, ~995 of them with WebGL2 GPU code
// (engine/gpu/gpuvars.js) that Campfire checked against its CPU versions. Each is a point map: it reads S_x, S_y
// and writes S_px, S_py (pre variations rewrite S_x, S_y; post ones S_px, S_py) — exactly a Fractility variation.
// This script turns that code into GLSL ES 1.00 (WebGL1) bodies in Fractility's $token format:
//   * placeholders: @AMT@ -> amount, @P:name@ -> a parameter (floats animate as value + sin(time * speed)),
//     @XF:x@ -> the identity affine (a = e = 1)
//   * rnd() -> a deterministic per-call sequence from a Seed slider (or per-pixel grain, the Random mode)
//   * switch -> if-chain, while / do-while / non-constant for -> bounded for loops (WebGL1 needs constant bounds)
//   * a WebGL1 prelude: Campfire's helpers minus the uint / bit-cast ones, plus trunc, round, roundEven, isnan,
//     isinf and the hyperbolic functions, which GLSL ES 1.00 lacks
// Skipped here: variations needing a lookup table or per-walker state, pre/post-inverse ones (they run in two
// groups), the 3D mesh ones, and code that is WebGL2-only (uint, bit operations, integer %, arrays, texture reads).
// Everything else is written to engine/cfmeta.js + engine/cfglsl.js; tools/cf_verify.py then keeps only the ones
// that compile in a real WebGL1 context AND match Campfire's CPU output point for point (it writes cf_keep.json and
// this script is re-run with --keep to emit the final files).
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { CF_ID0, MAX_FLOATS, cfDefs, cfTok, cfPack, cfUnpack } from '../engine/cfspec.js';

const CF = path.resolve(process.argv[2] || '../campfire');
const args = Object.fromEntries(process.argv.slice(3).map((a) => a.replace(/^--/, '').split('=')));
const OUT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'engine');
const imp = (p) => import(pathToFileURL(path.join(CF, p)).href);

const { GPU_VARS } = await imp('engine/gpu/gpuvars.js');
const { GLSL_PRELUDE } = await imp('engine/gpu/prelude.js');
const REG = await imp('engine/variations/registry.js');
let cfCommit = '';
try { cfCommit = fs.readFileSync(path.join(CF, '.git', 'HEAD'), 'utf8').trim(); if (cfCommit.startsWith('ref:')) cfCommit = fs.readFileSync(path.join(CF, '.git', cfCommit.slice(5).trim()), 'utf8').trim(); } catch (e) { /* no git */ }

const LOOP_CAP = 2048;
// Campfire packs a transform's coefficients as P(b + {a:0, d:1, b:2, e:3, c:4, f:5}[letter]) = JWildfire coeff00, 01, 10, 11, 20, 21
const XF_ID = { a: '1.0', b: '0.0', c: '0.0', d: '0.0', e: '1.0', f: '0.0' };
// slider defaults: a non-degenerate transform (an identity one zeroes waves' / popcorn's terms or divides by zero)
const MESH = /mesh|obj_|ply_|stl_|knots3D|sattractor3D|bbox3D/i;

// ---------------------------------------------------------------- WebGL1 prelude
function es1Prelude() {
  let p = GLSL_PRELUDE;
  // drop functions that need uint / bit casts (the double-float hash helpers, the space_group hash) and the uDfZ uniform
  const dropFn = (name) => {
    const re = new RegExp(`^[\\w ]+\\b${name}\\([^)]*\\)\\s*\\{`, 'm');
    for (;;) {
      const m = re.exec(p); if (!m) break;
      let i = p.indexOf('{', m.index), d = 0, j = i;
      for (; j < p.length; j++) { if (p[j] === '{') d++; else if (p[j] === '}') { d--; if (d === 0) break; } }
      p = p.slice(0, m.index) + p.slice(j + 1);
    }
  };
  for (const n of ['c_dfo', 'c_df', 'c_dfquick', 'c_dftwosum', 'c_dfsplit', 'c_dftwoprod', 'c_dfmul', 'c_dfadd', 'c_dfsub', 'c_dfsin', 'c_dffract', 'c_dftfrac', 'c_dfk', 'c_jhash3', 'c_dc8', 'c_dbl2int', 'c_distance_color']) dropFn(n);
  p = p.replace(/^uniform uint uDfZ;\s*$/m, '');
  p = p.replace(/^\/\/ (space_group's cell hash|double-float|plain IEEE|terms away|the hash would|two parts|sin: quadrant|fractional part as v|the dc_ variations|findKey).*$/gm, '');
  // Fractility #defines PI; Campfire declares it as a const
  p = p.replace(/^const float PI = [^;]+;\s*$/m, '');
  p = p.replace(/intBitsToFloat\(0x7fc00000\)/g, 'c_nan()');
  // GLSL ES 1.00 has no integer abs(): Java's truncating int division through floats instead
  p = p.replace(/^int j_idiv\(int a, int b\) \{[^\n]*\}$/m,
    'int j_idiv(int a, int b) { int q = int(floor(abs(float(a)) / abs(float(b)))); return (a < 0) != (b < 0) ? -q : q; }');
  const extra = `
// ---- GLSL ES 1.00 stand-ins for ES 3.00 built-ins (Fractility Web) ----
float g_cf_zero = 0.0;
float c_nan() { return sqrt(-1.0 + g_cf_zero); }
float trunc(float x) { return x < 0.0 ? -floor(-x) : floor(x); }
vec2 trunc(vec2 x) { return vec2(trunc(x.x), trunc(x.y)); }
vec3 trunc(vec3 x) { return vec3(trunc(x.x), trunc(x.y), trunc(x.z)); }
float round(float x) { return floor(x + 0.5); }
vec2 round(vec2 x) { return floor(x + 0.5); }
vec3 round(vec3 x) { return floor(x + 0.5); }
float roundEven(float x) { float f = floor(x), d = x - f; if (d > 0.5) return f + 1.0; if (d < 0.5) return f; return mod(f, 2.0) == 0.0 ? f : f + 1.0; }
bool isnan(float x) { return !(x < 0.0 || x > 0.0 || x == 0.0); }
bool isinf(float x) { return abs(x) > 3.0e38; }
float sinh(float x) { float e = exp(clamp(x, -80.0, 80.0)); return 0.5 * (e - 1.0 / e); }
float cosh(float x) { float e = exp(clamp(x, -80.0, 80.0)); return 0.5 * (e + 1.0 / e); }
float tanh(float x) { if (abs(x) > 15.0) return sign(x); float e = exp(2.0 * x); return (e - 1.0) / (e + 1.0); }
float asinh(float x) { return sign(x) * log(abs(x) + sqrt(x * x + 1.0)); }
float acosh(float x) { return log(x + sqrt(x * x - 1.0)); }
float atanh(float x) { return 0.5 * log((1.0 + x) / (1.0 - x)); }
`;
  const state = `
// ---- the point a Campfire variation works on (names as in Campfire's iterate shader) ----
float S_x, S_y, S_z, S_px, S_py, S_pz, S_pal, S_r2, S_r, S_rinv, S_phi, S_theta, S_x0, S_y0, S_z0;
bool S_doHide, S_useRgb;
float S_cR, S_cG, S_cB, S_cA;
void precalc() {
  S_r2 = S_x * S_x + S_y * S_y; S_r = sqrt(S_r2); S_rinv = 1.0 / S_r;
  S_phi = atan(S_x, S_y); S_theta = 0.5 * PI - S_phi; if (S_theta > PI) S_theta -= 2.0 * PI;
}
// rnd(): mode 0 = a smooth deterministic sequence from the variation's Seed (call k gets fract(seed + k * golden));
// mode 1 = per-pixel grain, fixed; mode 2 = per-pixel grain, new every iteration
float g_rnd_seed, g_rnd_mode, g_rnd_n;
vec2 g_rnd_anim;
float cf_hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float rnd() {
  float k = g_rnd_n; g_rnd_n += 1.0;
  if (g_rnd_mode < 0.5) return fract(g_rnd_seed + k * 0.6180339887498949);
  vec2 q = gl_FragCoord.xy + vec2(k * 17.31, k * 9.73) + g_rnd_seed * 131.0;
  if (g_rnd_mode > 1.5) q += g_rnd_anim;
  return cf_hash(q);
}
void cf_begin(float seed, float mode) { g_rnd_seed = seed; g_rnd_mode = mode; g_rnd_n = 0.0; }
`;
  return extra + p + state;
}

// ---------------------------------------------------------------- source rewriting
function matchClose(s, i, open, close) { // s[i] === open; index of its partner
  let d = 0;
  for (let j = i; j < s.length; j++) { if (s[j] === open) d++; else if (s[j] === close) { d--; if (d === 0) return j; } }
  return -1;
}
let uniq = 0;

// switch (E) { case 0: ... break; case 1: ... break; default: ... } -> if-chain. Gives up (returns null) on fall-through.
function rewriteSwitch(code) {
  for (;;) {
    const m = /\bswitch\s*\(/.exec(code); if (!m) return code;
    const p0 = code.indexOf('(', m.index), p1 = matchClose(code, p0, '(', ')');
    const b0 = code.indexOf('{', p1), b1 = matchClose(code, b0, '{', '}');
    if (p1 < 0 || b0 < 0 || b1 < 0) return null;
    const expr = code.slice(p0 + 1, p1), body = code.slice(b0 + 1, b1);
    // split the body into top-level case segments
    const segs = []; let depth = 0, last = 0, labels = [];
    const re = /\b(case\s+(-?\s*[\w.]+)\s*:|default\s*:)/g; let mm;
    const tops = [];
    for (let i = 0; i < body.length; i++) { if (body[i] === '{') depth++; else if (body[i] === '}') depth--; tops[i] = depth; }
    while ((mm = re.exec(body))) {
      if (tops[mm.index] !== 0) continue;
      if (labels.length || segs.length) segs.push({ labels, text: body.slice(last, mm.index) });
      labels = [mm[2] !== undefined ? mm[2].replace(/\s/g, '') : 'default'];
      // consecutive labels share a segment
      last = mm.index + mm[0].length;
      const rest = body.slice(last);
      const more = /^\s*(case\s+(-?\s*[\w.]+)\s*:|default\s*:)/;
      let mx;
      while ((mx = more.exec(body.slice(last)))) { labels.push(mx[2] !== undefined ? mx[2].replace(/\s/g, '') : 'default'); last += mx[0].length; re.lastIndex = last; }
      void rest;
    }
    segs.push({ labels, text: body.slice(last) });
    const real = segs.filter((s) => s.labels.length);
    const v = `_sw${uniq++}`;
    let out = `{ int ${v} = int(${expr});\n`, first = true, def = null;
    for (const s of real) {
      let t = s.text.trim();
      // the segment must end in a top-level break (or return / be the last one); no other top-level break
      const endsBreak = /\bbreak\s*;\s*$/.test(t);
      if (endsBreak) t = t.replace(/\bbreak\s*;\s*$/, '');
      else if (s !== real[real.length - 1] && !/\breturn\b[^;]*;\s*$/.test(t) && t !== '') return null;
      // any other top-level break would now break an enclosing loop: give up
      { let d = 0; for (let i = 0; i < t.length; i++) { if (t[i] === '{') d++; else if (t[i] === '}') d--; else if (d === 0 && t.startsWith('break', i) && /\W/.test(t[i + 5] || ' ') && /\W/.test(t[i - 1] || ' ')) return null; } }
      const conds = s.labels.filter((l) => l !== 'default').map((l) => `${v} == int(${l})`);
      if (s.labels.includes('default')) { def = t; continue; }
      out += `${first ? '' : 'else '}if (${conds.join(' || ')}) {\n${t}\n}\n`; first = false;
    }
    if (def !== null) out += first ? `{\n${def}\n}\n` : `else {\n${def}\n}\n`;
    out += '}';
    code = code.slice(0, m.index) + out + code.slice(b1 + 1);
  }
}

// while (C) { B } -> for (int _wN = 0; _wN < CAP; _wN++) { if (!(C)) break; B }
function rewriteWhile(code) {
  for (;;) {
    const m = /(^|[^\w])while\s*\(/m.exec(code); if (!m) return code;
    const at = m.index + m[1].length;
    // a do { } while (C); is handled by rewriteDo first; a while here must be followed by a block
    const p0 = code.indexOf('(', at), p1 = matchClose(code, p0, '(', ')');
    const after = code.slice(p1 + 1).match(/^\s*\{/);
    if (!after) return null;
    const b0 = code.indexOf('{', p1);
    const v = `_w${uniq++}`;
    code = code.slice(0, at) + `for (int ${v} = 0; ${v} < ${LOOP_CAP}; ${v}++) { if (!(${code.slice(p0 + 1, p1)})) break;` + code.slice(b0 + 1);
  }
}
// do { B } while (C); -> for (int _dN = 0; _dN < CAP; _dN++) { B if (!(C)) break; }   (no 'continue' allowed in B)
function rewriteDo(code) {
  for (;;) {
    const m = /(^|[^\w])do\s*\{/m.exec(code); if (!m) return code;
    const b0 = code.indexOf('{', m.index + m[1].length), b1 = matchClose(code, b0, '{', '}');
    const tail = code.slice(b1 + 1).match(/^\s*while\s*\(/);
    if (!tail) return null;
    const p0 = code.indexOf('(', b1 + 1), p1 = matchClose(code, p0, '(', ')');
    const semi = code.slice(p1 + 1).match(/^\s*;/); if (!semi) return null;
    const body = code.slice(b0 + 1, b1);
    if (/\bcontinue\b/.test(body)) return null;
    const v = `_d${uniq++}`;
    code = code.slice(0, m.index + m[1].length) + `for (int ${v} = 0; ${v} < ${LOOP_CAP}; ${v}++) {${body}\nif (!(${code.slice(p0 + 1, p1)})) break; }` + code.slice(p1 + 1 + semi[0].length);
  }
}
// for (T i = A; C; INC) B  ->  constant-bound form when needed (WebGL1 Appendix A: literal bounds, index untouched)
const NUM = /^\s*-?\d+(\.\d+)?([eE][-+]?\d+)?\s*$/;
function rewriteFor(code) {
  let pos = 0;
  for (;;) {
    const re = /\bfor\s*\(/g; re.lastIndex = pos;
    const m = re.exec(code); if (!m) return code;
    const p0 = code.indexOf('(', m.index), p1 = matchClose(code, p0, '(', ')');
    const head = code.slice(p0 + 1, p1);
    const parts = head.split(';');
    if (parts.length !== 3) return null;
    const [init, cond, inc] = parts.map((s) => s.trim());
    const im = init.match(/^(int|float)\s+(\w+)\s*=\s*(.+)$/);
    const cm = im && cond.match(new RegExp(`^${im[2]}\\s*(<=|<|>=|>|!=)\\s*(.+)$`));
    const okInc = im && new RegExp(`^(${im[2]}\\s*(\\+\\+|--|\\+=\\s*[\\d.]+|-=\\s*[\\d.]+)|(\\+\\+|--)${im[2]})$`).test(inc);
    // the body: a block or a single statement
    let bEnd, bodyStart = p1 + 1;
    const bs = code.slice(bodyStart).match(/^\s*\{/);
    if (bs) { const b0 = code.indexOf('{', bodyStart); bEnd = matchClose(code, b0, '{', '}'); }
    else bEnd = code.indexOf(';', bodyStart);
    const body = bs ? code.slice(code.indexOf('{', bodyStart) + 1, bEnd) : code.slice(bodyStart, bEnd + 1);
    const indexWritten = im && new RegExp(`\\b${im[2]}\\s*(=[^=]|\\+=|-=|\\*=|/=|\\+\\+|--)|(\\+\\+|--)\\s*${im[2]}\\b`).test(body);
    if (im && cm && okInc && NUM.test(im[3]) && NUM.test(cm[2]) && !indexWritten) { pos = p1; continue; } // already legal
    if (/\bcontinue\b/.test(body)) return null;
    // literal start, constant step, index untouched: keep it as the loop index (WebGL1 only allows array indexing by
    // loop indices) and bound it by start +- CAP steps; the real condition becomes a break
    const st = im && inc.match(new RegExp(`^(?:${im[2]}\\s*(\\+\\+|--)|(\\+\\+|--)\\s*${im[2]}|${im[2]}\\s*(\\+=|-=)\\s*([\\d.]+))$`));
    if (im && st && NUM.test(im[3]) && !indexWritten) {
      const isF = im[1] === 'float', lit = (x) => (isF ? (Number.isInteger(x) ? x + '.0' : String(x)) : String(Math.round(x)));
      const step = st[4] ? Number(st[4]) : 1, down = st[1] === '--' || st[2] === '--' || st[3] === '-=';
      const start = Number(im[3]), bound = down ? start - LOOP_CAP * step : start + LOOP_CAP * step;
      const rep = `for (${im[1]} ${im[2]} = ${lit(start)}; ${im[2]} ${down ? '>' : '<'} ${lit(bound)}; ${inc}) { if (!(${cond || 'true'})) break; {${body}} }`;
      code = code.slice(0, m.index) + rep + code.slice(bEnd + 1);
      pos = m.index + rep.indexOf('{ if');
      continue;
    }
    const v = `_f${uniq++}`;
    const rep = `{ ${init}; for (int ${v} = 0; ${v} < ${LOOP_CAP}; ${v}++) { if (!(${cond || 'true'})) break; {${body}} ${inc}; } }`;
    code = code.slice(0, m.index) + rep + code.slice(bEnd + 1);
    pos = m.index + rep.length;
  }
}

const ES3 = /\buint\b|\b\d+u\b|texelFetch|texture\s*\(|textureSize|intBitsToFloat|floatBitsToUint|floatBitsToInt|uintBitsTo|<<|>>|[^\^]\^[^\^]|\b(c_df\w*|c_jhash3|c_dc8|c_dbl2int|c_distance_color|c_palrgb|PAR|PART|TABLE)\s*\(|\w\s*\[\s*\]|\b(float|int|vec[234])\s*\[|uPal|S_tex|\binverse\s*\(|\btranspose\s*\(|\bdeterminant\s*\(|\bmodf\s*\(|\bouterProduct\s*\(|\bdFdx|\bfwidth/;
const INTMOD = /%/;   // integer % (GLSL ES 1.00 has none); float code never uses % (it uses mod / c_fmod)

function convert(code) {
  let c = code;
  c = rewriteSwitch(c); if (c === null) return { err: 'switch fall-through' };
  c = rewriteDo(c); if (c === null) return { err: 'do-while form' };
  c = rewriteWhile(c); if (c === null) return { err: 'while form' };
  c = rewriteFor(c); if (c === null) return { err: 'for form' };
  return { code: c };
}


// ---------------------------------------------------------------- slider ranges (JWildfire defines none)

// ---------------------------------------------------------------- main
const only = args.only ? new Set(args.only.split(',')) : null;
const keep = args.keep ? new Set(JSON.parse(fs.readFileSync(args.keep, 'utf8')).keep) : null;
const skipped = {};
const skip = (n, why) => { (skipped[why] = skipped[why] || []).push(n); };
const rows = [], glsl = {};
const names = Object.keys(GPU_VARS).sort((a, b) => a.localeCompare(b));
const ID0 = CF_ID0;
const idOf = new Map();
// stable ids: the order of the full candidate list (sorted names), so an id survives re-imports unless names are added
for (const n of names) idOf.set(n, ID0 + idOf.size);

for (const name of names) {
  if (only && !only.has(name)) continue;
  if (keep && !keep.has(name)) { skip(name, 'failed verification'); continue; }
  const g = GPU_VARS[name];
  const code0 = g.code || '';
  const all = code0 + '\n' + (g.fn || '');
  if (g.table || g.tableFields || /@TB@|TABLE\(/.test(all)) { skip(name, 'lookup table'); continue; }
  if (g.state || /@ST\d/.test(all)) { skip(name, 'per-walker state'); continue; }
  if (Math.abs(g.prio) === 2) { skip(name, 'pre/post inverse'); continue; }
  if (MESH.test(name)) { skip(name, '3D mesh'); continue; }
  if (ES3.test(all)) { skip(name, 'WebGL2-only code'); continue; }
  if (INTMOD.test(all)) { skip(name, 'integer %'); continue; }
  let info = null;
  try { info = REG.variationInfo(name); } catch (e) { /* none */ }
  if (!info) { skip(name, 'no CPU version'); continue; }
  const cv = convert(code0); if (cv.err) { skip(name, cv.err); continue; }
  let fn = '';
  if (g.fn) { const f = convert(g.fn); if (f.err) { skip(name, 'helper ' + f.err); continue; } fn = f.code; }

  const id = idOf.get(name);
  const usesRnd = /\brnd\(\)/.test(cv.code + fn);
  const xfLetters = [...new Set([...(cv.code + '\n' + fn).matchAll(/@XF:p?([a-f])@/g)].map((m) => m[1]))].sort().join('');
  const used = new Set([...(cv.code + '\n' + fn).matchAll(/@P:([^@]+)@/g)].map((m) => m[1]));
  const known = new Set(info.params.map((p) => p.name));
  const hidden = [...used].filter((pn) => !known.has(pn) && !pn.endsWith('__lo'));
  if (hidden.length) { skip(name, 'hidden parameters'); continue; }
  // a parameter the GPU code never reads (CPU-only setting) isn't shown
  const ups = info.params.filter((p) => used.has(p.name)).map((p) => [p.name, p.kind === 'i' ? 1 : 0, Number(p.value) || 0]);
  const row = [id, name, g.prio | 0, usesRnd ? 1 : 0, xfLetters, ups];
  const D = cfDefs(row);
  if (D.pdefs.length > MAX_FLOATS) { skip(name, `too many parameters (${D.pdefs.length})`); continue; }
  const P = (pn) => { const d = D.pdefs.find((x) => x.pname === pn); return d ? cfTok(d.key, D.speeds) : '0.0'; };
  const XF = {};
  for (const l of 'abcdef') XF[l] = D.pdefs.find((x) => x.xf === l) ? cfTok(`${D.vk}___xf${l}`, D.speeds) : XF_ID[l];
  const fill = (t) => t.replace(/@XF:p?([a-f])@/g, (m, l) => XF[l]).replace(/@AMT@/g, cfTok(`${D.vk}___amount`, D.speeds)).replace(/@P:([^@]+)@/g, (m, pn) => P(pn));
  const body = fill(cv.code);
  const fnFilled = fn ? fill(fn) : '';
  if (/@[A-Z]/.test(body + fnFilled)) { skip(name, 'unknown placeholder'); continue; }
  if ([body, fnFilled].some((t) => cfUnpack(D.vk, cfPack(D.vk, t)) !== t || /[`§]/.test(t))) { skip(name, 'packing'); continue; }
  rows.push(row);
  glsl[id] = fnFilled ? [cfPack(D.vk, body), cfPack(D.vk, fnFilled)] : [cfPack(D.vk, body)];
}

const meta = `// GENERATED by tools/import_campfire.mjs from Campfire ${cfCommit.slice(0, 12)} — do not edit.
// Campfire's JWildfire flame variations, as Fractility variations (ids from ${CF_ID0}); engine/cfspec.js expands the
// rows into parameters. The GLSL is in cfglsl.js (loaded when one is first used).
// Ported from JWildfire (LGPL-2.1-or-later) via Campfire.
export const CF_SOURCE = ${JSON.stringify({ campfire: cfCommit, count: rows.length })};
export const CF_TABLE = [
${rows.map((r) => JSON.stringify(r)).join(',\n')}
];
`;
const lib = `// GENERATED by tools/import_campfire.mjs from Campfire ${cfCommit.slice(0, 12)} — do not edit.
// GLSL ES 1.00 versions of Campfire's GPU variation code (JWildfire, LGPL-2.1-or-later), with Fractility $tokens,
// packed (engine/cfspec.js cfUnpack): id -> [body, helper functions?].
export const CF_PRELUDE = ${JSON.stringify(es1Prelude())};
export const CF_GLSL = ${JSON.stringify(glsl)};
`;
fs.writeFileSync(path.join(OUT, 'cfmeta.js'), meta);
fs.writeFileSync(path.join(OUT, 'cfglsl.js'), lib);
const sk = Object.fromEntries(Object.entries(skipped).map(([k, v]) => [k, v.length]));
fs.writeFileSync(path.join(path.dirname(OUT), 'tools', 'cf_import_report.json'), JSON.stringify({ campfire: cfCommit, emitted: rows.length, skipped: sk, skippedNames: skipped }, null, 1));
console.log(`emitted ${rows.length}; skipped`, sk);
console.log(`cfmeta.js ${(meta.length / 1024).toFixed(0)} KB, cfglsl.js ${(lib.length / 1024).toFixed(0)} KB`);
