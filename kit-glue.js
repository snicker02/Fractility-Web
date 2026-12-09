/* Fractility on snicker-kit, the shared snicker02 desktop controls (loaded from the site root). Each panel section
   becomes a kit section (a floating palette on desktop, a tab on phones); the kit turns its sliders, toggles, lists
   and colours into compact fields that drive the original inputs, so main.js keeps working as it is.
   MIT License, Copyright (c) 2026 Brad Stefanov (snicker02) */
const $ = (id) => document.getElementById(id);
// shared by the kit glue files: fit a rendered canvas to the size picked in the kit's Export panel and save it
function skFit(src, w, h, smooth) {
  if (src.width === w && src.height === h) return src;
  let cur = src, cw = src.width, ch = src.height;
  if (smooth !== false) {
    while (cw / 2 >= w && ch / 2 >= h) {
      const t = document.createElement('canvas'); t.width = Math.round(cw / 2); t.height = Math.round(ch / 2);
      const g = t.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(cur, 0, 0, t.width, t.height);
      cur = t; cw = t.width; ch = t.height;
    }
  }
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const g = out.getContext('2d'); g.imageSmoothingEnabled = smooth !== false; g.imageSmoothingQuality = 'high';
  g.drawImage(cur, 0, 0, w, h);
  return out;
}
function skSave(canvas, o, base) {
  return new Promise((res, rej) => canvas.toBlob((b) => {
    if (!b) { rej(new Error('encode failed')); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = base + '.' + o.ext;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); res();
  }, o.mime, o.quality));
}

function start() {
  if (!window.SnickerKit) {
    document.body.insertAdjacentHTML('afterbegin', '<p style="padding:30px;font:15px system-ui;color:#ddd;background:#111;margin:0">The shared controls (snicker-kit.js) did not load from snicker02.github.io.</p>');
    return;
  }
  const F = window.fractilityKit;
  // the kit's Export menu replaces the "Still image" size, aspect and Save PNG
  const park = document.createElement('div'); park.hidden = true; document.body.append(park);
  park.append($('btnSave2').closest('.sub'));
  const secs = [...document.querySelectorAll('#panel > .sec')];
  secs[secs.length - 1].append(document.querySelector('#panel > .credit'));
  const ICONS = { main: 'layers', pattern: 'shape', vara: 'warp', varb: 'warp', escape: 'lens', effects: 'post', random: 'random', file: 'anim' };
  const sections = secs.map((s) => ({ id: s.dataset.tab, title: s.querySelector(':scope > h2').textContent.trim(), icon: ICONS[s.dataset.tab] || 'dot', el: s }));
  const file = sections.find((s) => s.id === 'file'); if (file) file.title = 'Video & presets';
  const kit = window.SnickerKit.create({
    app: 'Fractility', version: '2.1.0',
    viewer: $('view'),
    sections,
    presets: false,
    actions: {
      open: () => { const f = $('fileImg'); if (f) f.click(); },
      random: () => $('btnRandom').click(),
      reset: () => $('btnReset').click(),
      shelf: window.SnickerShelf ? () => $('btnShelf').click() : null
    },
    export: {
      formats: ['png', 'jpg', 'webp'], maxSize: 8192,
      source: () => F.size(),
      run: async (o) => {
        try {
          const { blob } = await F.renderPNG(o.w, o.h);
          const bmp = await createImageBitmap(blob);
          const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0);
          await skSave(skFit(c, o.w, o.h), o, 'fractility'); kit.toast('Saved ' + o.w + ' × ' + o.h);
        } catch (e) { kit.toast('Export failed: ' + e.message); }
      }
    },
    keys: [['Space', 'Freeze / resume the feedback'], ['T / double-click', 'Reseed'], ['R', 'Reset everything'], ['U', 'Fullscreen view'],
      ['Drag', 'Move'], ['Wheel / Shift+wheel', 'Post zoom / rotate'], ['Ctrl+wheel', 'Pre zoom']],
    about: 'Fractal video feedback: each frame is folded back into itself through two variations, building fractals that grow and drift. Pick the variations under Main, shape them under Var A / Var B, and try Random. The web version of Fractility’s 2D part. Created with help from Claude AI.'
  });
  window.__kit = kit;
  ['btnFreeze', 'btnReseed', 'btnRec'].forEach((id) => kit.addTop($(id)));
  $('topbar').hidden = true; $('main').hidden = true;
}
(function wait(n) { if (window.fractilityKit || n > 400) start(); else setTimeout(() => wait(n + 1), 25); })(0);
