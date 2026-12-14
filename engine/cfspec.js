// Fractility Web — how a Campfire (JWildfire) variation becomes a Fractility variation.
// Shared by tools/import_campfire.mjs (which writes cfmeta.js / cfglsl.js) and the app (engine/cflib.js), so the
// parameter keys, slider ranges and uniform layout are derived the same way on both sides. No imports.
//
// A table row (cfmeta.js) is  [id, name, prio, rnd, xfLetters, [[paramName, isInt, default], ...]]
//   prio: -1 pre (rewrites the point), 0 normal, 1 post;  rnd: 1 if the code calls rnd();
//   xfLetters: the affine coefficients the code reads (Campfire letters a..f).

export const CF_ID0 = 1000;
export const MAX_FLOATS = 64;   // per-slot uniform floats (SLOT_VEC4 * 4 in engine/shaders.js)
// Campfire's affine letters -> JWildfire coefficient names, and non-degenerate defaults for the Affine sliders
export const XF_COEF = { a: 'c00', d: 'c01', b: 'c10', e: 'c11', c: 'c20', f: 'c21' };
export const XF_DEF = { a: 1, d: 0.2, b: 0.3, e: 0.9, c: 0.5, f: 0.6 };
export const RMODES = ['Smooth (seeded)', 'Grain (fixed)', 'Grain (live)'];

export const safe = (s) => String(s).replace(/[^A-Za-z0-9_]/g, '_');
export const cfKey = (name) => `cf_${safe(name)}`;

/** Slider range for a JWildfire parameter (JWildfire defines none): around the default. */
export function rangeFor(def, isInt) {
  const v = Number(def) || 0;
  if (isInt) {
    if (v === 0 || v === 1) return { min: 0, max: Math.max(10, v * 4), step: 1 };
    const lo = v > 0 ? 0 : v * 3, hi = v > 0 ? Math.max(v * 3, v + 10) : -v;
    return { min: Math.round(lo), max: Math.round(hi), step: 1 };
  }
  if (v === 0) return { min: -1, max: 1, step: 0.001 };
  const span = Math.max(1, Math.abs(v) * 2);
  const lo = v - span, hi = v + span;
  const step = span >= 50 ? 0.1 : span >= 5 ? 0.01 : 0.001;
  return { min: +lo.toFixed(4), max: +hi.toFixed(4), step };
}

/** Everything about one variation's controls: parameter definitions (in slider order) and the animated ones. */
export function cfDefs(row) {
  const [id, name, prio, rnd, xf, ups] = row;
  const vk = cfKey(name);
  const pdefs = [];
  pdefs.push({ key: `${vk}___amount`, label: 'Amount', def: 1, min: -2, max: 3, step: 0.001, anim: true });
  pdefs.push({ key: `${vk}___zoom`, label: 'Zoom', def: 3, min: 0.1, max: 12, step: 0.01, anim: true });
  if (rnd) {
    pdefs.push({ key: `${vk}___seed`, label: 'Seed', def: 0.5, min: 0, max: 1, step: 0.001, anim: true });
    pdefs.push({ key: `${vk}___rmode`, label: 'Random', def: 0, min: 0, max: 2, step: 1, opts: RMODES });
  }
  for (const l of xf) pdefs.push({ key: `${vk}___xf${l}`, label: `Affine ${XF_COEF[l]}`, def: XF_DEF[l], min: -2, max: 2, step: 0.001, anim: true, xf: l });
  for (const [pn, isInt, def] of ups) {
    pdefs.push({ key: `${vk}__${safe(pn)}`, label: pn, def: Number(def) || 0, ...rangeFor(def, isInt), anim: !isInt, pname: pn, int: !!isInt });
  }
  // uniform budget: values first, then speeds for the animatable ones while they fit
  let room = MAX_FLOATS - pdefs.length;
  const speeds = [];
  for (const p of pdefs) if (p.anim && room > 0) { speeds.push(p.key); room--; }
  return { id, name, prio, rnd: !!rnd, vk, pdefs, speeds };
}

/** $token for a parameter as the GLSL reads it: animated ones add sin(time * speed), like the built-in variations. */
export const cfTok = (key, speeds) => (speeds.includes(key) ? `($${key} + sin(time * $${key}_speed))` : `$${key}`);

/** The variation body: flame-space S_x, S_y in, cf_out / cf_hide out. */
export function cfCore(prio, body) {
  return `S_z = 0.0; S_x0 = S_x; S_y0 = S_y; S_z0 = 0.0; S_pal = 0.5; S_doHide = false; S_useRgb = false; S_cR = 0.0; S_cG = 0.0; S_cB = 0.0; S_cA = 1.0;
precalc();
${prio > 0 ? 'S_px = S_x; S_py = S_y; S_pz = 0.0;' : 'S_px = 0.0; S_py = 0.0; S_pz = 0.0;'}
{
${body}
}
${prio < 0 ? 'cf_out = vec2(S_x, S_y);' : 'cf_out = vec2(S_px, S_py);'}
cf_hide = S_doHide;`;
}

// cfglsl.js stores the GLSL packed: the variation's key prefix as ` and animated tokens as §key§.
export function cfPack(vk, text) {
  return text.replace(/\(\$(\w+) \+ sin\(time \* \$\1_speed\)\)/g, '§$1§').split(vk + '_').join('`');
}
export function cfUnpack(vk, text) {
  return text.split('`').join(vk + '_').replace(/§(\w+)§/g, '($$$1 + sin(time * $$$1_speed))');
}
