// Fractility Web — Campfire (JWildfire) variations: the registry the app sees, and their GLSL, loaded on first use.
// cfmeta.js (small) is always loaded so the lists and presets know every variation; cfglsl.js (~0.5 MB) is fetched
// only when a Campfire variation is first picked.
import { CF_SOURCE, CF_TABLE } from './cfmeta.js?v=2.3.0';
import { CF_ID0, cfDefs, cfTok, cfCore, cfUnpack } from './cfspec.js?v=2.3.0';

export { CF_SOURCE, CF_ID0 };
export const isCF = (id) => id >= CF_ID0;

const VARS = new Map();      // id -> { id, name, cf, prio, rnd, params, speeds, vk }
const PARAMS = {};           // key -> { label, def, min, max, step, opts?, int? }
const BYNAME = new Map();    // Campfire name -> id
for (const row of CF_TABLE) {
    const D = cfDefs(row);
    VARS.set(D.id, { id: D.id, name: D.name, cf: true, prio: D.prio, rnd: D.rnd, vk: D.vk, params: D.pdefs.map((p) => p.key), speeds: D.speeds });
    BYNAME.set(D.name, D.id);
    for (const p of D.pdefs) {
        const e = { label: p.label, def: p.def, min: p.min, max: p.max, step: p.step };
        if (p.opts) e.opts = p.opts;
        if (p.int) e.int = true;
        PARAMS[p.key] = e;
    }
}
export const CF_VARS = [...VARS.values()];
export const cfVar = (id) => VARS.get(id);
export const cfParam = (key) => PARAMS[key];
export const cfIdByName = (name) => BYNAME.get(name);

let lib = null, libP = null;
/** Fetch the GLSL (once). Resolves when cfGlslReady() is true. */
export function loadCFGlsl() {
    if (!libP) libP = import('./cfglsl.js?v=2.3.0').then((m) => { lib = m; return m; }).catch((e) => { libP = null; throw e; });
    return libP;
}
export const cfGlslReady = () => lib !== null;

/** Global declarations every program using a Campfire variation needs. */
export function cfPrelude() {
    return lib.CF_PRELUDE + '\nvec2 cf_out;\nbool cf_hide;\n';
}

/**
 * The GLSL for one slot: `fn` (helper functions, global scope) and `body` (inside var_A / var_B, which receive
 * uv = screen position around the centre and return the sample position, or vec2(10000) for "outside").
 * Flame space is uv * Zoom with y up (Campfire / JWildfire), so y is flipped on the way in and out.
 * Helper names get the slot suffix, so the same variation can sit in A and B.
 */
export function cfSlotGlsl(id, slot) {
    const v = VARS.get(id);
    const [pbody, pfn] = lib.CF_GLSL[id];
    const suffix = (t) => t.replace(/\b(H_\w+)/g, `$1_${slot}`);
    const body = suffix(cfUnpack(v.vk, pbody));
    const fn = pfn ? suffix(cfUnpack(v.vk, pfn)) : '';
    const tok = (k) => cfTok(`${v.vk}${k}`, v.speeds);
    const rnd = v.rnd ? `cf_begin(${tok('___seed')}, $${v.vk}___rmode);\n    g_rnd_anim = frame_seed;` : '';
    return {
        fn,
        body: `float cf_zoom = ${tok('___zoom')};
    if (abs(cf_zoom) < 1e-4) cf_zoom = 1e-4;
    S_x = uv.x * cf_zoom; S_y = -uv.y * cf_zoom;
    ${rnd}
    ${cfCore(v.prio, body)}
    if (cf_hide || !(abs(cf_out.x) < 1e5) || !(abs(cf_out.y) < 1e5)) return vec2(10000.0);
    return vec2(cf_out.x, -cf_out.y) / cf_zoom;`,
    };
}
