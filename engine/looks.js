// Fractility Web — changed copies (Evolve, More like this, the mutation grid) and brand-new pictures (Surprise me).
// Both work on plain states (main.js) and never touch the screen. MIT © 2026 Brad Stefanov (snicker02)
import { VARIATIONS, CF_VARS, getVar, getParam } from './shaders.js?v=2.3.0';

const R = Math.random, rand = (a, b) => a + (b - a) * R(), chance = (p) => R() < p, any = (a) => a[Math.floor(R() * a.length)], clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const g = () => R() + R() + R() - 1.5;   // roughly -1.5 .. 1.5, mostly small
export const keyOf = (base, slot, speed) => (base.startsWith('mirror_') || base.startsWith('kaleidoscope_') ? `var_${slot}_${base}` : `${base}_${slot}`) + (speed ? '_speed' : '');
const rgb = (h) => ({ r: parseInt(h.slice(1, 3), 16) / 255, g: parseInt(h.slice(3, 5), 16) / 255, b: parseInt(h.slice(5, 7), 16) / 255, a: 1 });
const CORNERS = ['grad_col_tl', 'grad_col_tr', 'grad_col_bl', 'grad_col_br'];
const PALETTES = [['#0b132b', '#1c7293', '#f4d58d', '#bf0603'], ['#240046', '#7b2cbf', '#ff9e00', '#ff5400'], ['#03045e', '#00b4d8', '#caf0f8', '#ff6b6b'], ['#081c15', '#40916c', '#d8f3dc', '#ffb703'], ['#10002b', '#c77dff', '#4cc9f0', '#f72585'],
  ['#1a0b02', '#bb4d00', '#ffd166', '#fff3d6'], ['#001219', '#0a9396', '#ee9b00', '#9b2226'], ['#2b2d42', '#8d99ae', '#edf2f4', '#ef233c'], ['#0d1b2a', '#415a77', '#e0e1dd', '#ffba49'], ['#140152', '#22007c', '#04e762', '#f5b700']];
// Variations that build something on their own when fed back; the rest join in as partners
const LEAD = [0, 1, 2, 3, 4, 5, 9, 13, 14, 32, 33, 35, 36, 37, 40, 45, 10, 19, 21, 22, 24, 27, 29, 30, 31];
const OUT = new Set([11, 38, 43]);   // blur, a picture of its own, a plain shift: dull on their own
const MAIN = VARIATIONS.filter((v) => !OUT.has(v.id)).map((v) => v.id);
const cfPool = CF_VARS.filter((v) => !/crop|blur|^dc_|3D|post_|pre_|mask|erode|deltaA|_js$/.test(v.name)).map((v) => v.id);

function rollParams(S, slot, wild) {
  const v = getVar(S[`variation_mode_${slot}_id`]);
  for (const base of v.params) {
    const p = getParam(base); let x;
    if (v.cf) {
      const s = base.slice(v.vk.length);   // JWildfire parameters are sensitive: stay near the defaults
      x = s === '___amount' ? rand(0.7, 1.3) : s === '___zoom' ? rand(1.8, 4) : s === '___rmode' ? 0 : s === '___seed' ? R() : p.int ? clamp(p.def + Math.round(rand(-1.4, 1.4)), p.min, p.max) : p.def + (p.max - p.min) * rand(-0.1, 0.1);
    } else x = p.opts ? Math.floor(R() * p.opts.length) : clamp(p.def + (p.max - p.min) * g() * 0.3 * wild, p.min, p.max);
    S[keyOf(base, slot)] = p.opts || p.int ? Math.round(x) : +x.toFixed(4);
    if (v.speeds.includes(base)) S[keyOf(base, slot, true)] = chance(0.3) ? +rand(-0.12, 0.12).toFixed(3) : 0;
  }
}
const shade = (c, k) => { const o = { a: 1 }; for (const ch of ['r', 'g', 'b']) o[ch] = +clamp(c[ch] + g() * 0.3 * k, 0, 1).toFixed(3); return o; };

/** A copy of state S changed by about k (0.1 a touch, 1 a lot) */
export function breed(S0, k) {
  const S = structuredClone(S0); let n = 0;
  const swap = chance(0.22 * k) ? any(['a', 'b']) : '';
  for (const slot of ['a', 'b']) {
    if (slot === swap) { S[`variation_mode_${slot}_id`] = any(MAIN); rollParams(S, slot, 0.6); n++; continue; }
    const v = getVar(S[`variation_mode_${slot}_id`]);
    for (const base of v.params) {
      const p = getParam(base), key = keyOf(base, slot), was = S[key] === undefined ? p.def : +S[key];
      if (/___(rmode|seed)$/.test(base) || !chance(0.6)) continue;
      if (p.opts) { if (chance(0.2 * k)) { S[key] = Math.floor(R() * p.opts.length); n++; } continue; }
      const size = v.cf ? 0.12 : 0.22; let x = was + g() * (p.max - p.min) * size * k; if (p.int || p.step >= 1) x = Math.round(x);
      S[key] = +clamp(x, Math.min(was, p.min), Math.max(was, p.max)).toFixed(4); if (S[key] !== was) n++;
    }
  }
  if (chance(0.7) || !n) S.variation_mix = +clamp(S.variation_mix + g() * 0.3 * k, 0.05, 0.95).toFixed(3);
  if (chance(0.5)) S.post_scale = +clamp(S.post_scale + g() * 0.05 * k, 0.85, 1.12).toFixed(4);
  if (chance(0.4)) S.post_rotation = +(S.post_rotation + g() * 0.25 * k).toFixed(4);
  if (chance(0.3)) S.pre_scale = +clamp(S.pre_scale * Math.exp(g() * 0.25 * k), 0.3, 3).toFixed(4);
  if (chance(0.5)) S.feedback_amount = +clamp(S.feedback_amount + g() * 0.08 * k, 0.6, Math.min(0.94, S.feedback_max)).toFixed(3);
  if (S.start_pattern_mode !== 2 && chance(0.12 * k)) S.start_pattern_mode = any([0, 1, 4]);
  if (chance(0.15 * k)) S.combine_mode = any([0, 0, 1, 2, 3]);
  if (S.post_kaleidoscope_on && chance(0.4 * k)) S.post_kaleidoscope_slices = clamp(S.post_kaleidoscope_slices + any([-2, -1, 1, 2]), 3, 14); else if (chance(0.1 * k)) S.post_kaleidoscope_on = !S.post_kaleidoscope_on;
  if (chance(0.25 * k)) { const p = any(PALETTES); CORNERS.forEach((c, i) => { S[c] = rgb(p[i]); }); } else for (const c of CORNERS) S[c] = shade(S[c], k);
  return S;
}

/** A brand-new state, from the defaults given */
export function surprise(base, photo) {
  const S = structuredClone(base), p = any(PALETTES).slice().sort(() => R() - 0.5);
  CORNERS.forEach((c, i) => { S[c] = rgb(p[i]); });
  const a = any(LEAD), b = chance(0.2) ? any(cfPool) : any(MAIN), flip = chance(0.5);
  S.variation_mode_a_id = flip ? b : a; S.variation_mode_b_id = flip ? a : b;
  rollParams(S, 'a', 1); rollParams(S, 'b', 1);
  S.variation_mix = +rand(0.15, 0.85).toFixed(3); S.combine_mode = any([0, 0, 0, 1, 2, 2, 3]);
  S.feedback_amount = +rand(0.78, 0.92).toFixed(3);
  S.post_scale = +rand(0.96, 1.03).toFixed(4); if (chance(0.35)) S.post_rotation = +rand(-0.4, 0.4).toFixed(3);
  S.start_pattern_mode = photo ? 2 : any([0, 0, 0, 1, 4]); S.show_start_grid = chance(0.3);
  if (S.start_pattern_mode === 1) { S.circle_count = Math.round(rand(2, 9)); S.circle_radius = +rand(0.1, 0.35).toFixed(2); }
  if (S.start_pattern_mode === 4) { S.circle_grid_scale = +rand(2, 9).toFixed(2); S.circle_grid_radius = +rand(0.2, 0.5).toFixed(2); }
  S.mirror_tiling = chance(0.6); S.escape_limit = 4;
  if (chance(0.28)) { S.post_kaleidoscope_on = true; S.post_kaleidoscope_slices = any([4, 5, 6, 8, 10, 12]); } else if (chance(0.25)) { S.post_mirror_x = true; S.post_mirror_y = chance(0.4); }
  S.loop_sharpen = chance(0.4) ? +rand(0.1, 0.4).toFixed(2) : 0;
  if (chance(0.15)) S.lighting_enabled = true, S.lighting_strength = +rand(1, 3).toFixed(2);
  return S;
}
