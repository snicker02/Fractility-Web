# Fractility Web — v2.3.0

A browser version of the **2D fractal / video-feedback** part of [Fractility](https://github.com/snicker02/Fractility) (the Godot app). It leaves out the 3D part.

Each iteration, two flame-style **variations** (A and B) remap the previous frame. Their outputs are mixed, post-transformed and blended with a **start pattern**. The result then feeds back into the next iteration.

## Simple, My setup and Full

Three buttons at the top choose how much of Fractility you see. They never change the picture.

- **Simple** (the first visit starts here) always has the same few buttons: **Looks** (thirty ready-made pictures), **More like this** (eight variations to pick from), **Evolve** (a small change), **Surprise me** (a brand-new picture), **Pause**, **Reset view** once you have moved, **Save**, **Undo** and **Redo**, plus the theme, shelf, fullscreen and help buttons.
- **My setup** starts as a copy of Simple. Press **Add or remove** and tick the settings you want.
- **Full** has everything described below. **Looks as pictures** and the **Mutation grid** are under Video & presets.

## What's in it

- **46 variations** ported from `fractal_feedback.gdshader`:
  - classic flame variations: Sinusoidal, Spherical, Swirl, Julian2, Mobius, Clifford, DeJong and more
  - the 13 Rep-Tiles
  - Fractility's own variations: Lazy Mega, Glynn Sim, Nebula, Jigsaw, Chimera (gnarl), Constructivist, Frostbyte, Portal, Janus, Canvas
- **603 flame variations from [Campfire](https://github.com/snicker02/Campfire)** (the web JWildfire), under *Campfire (JWildfire)* in both variation lists, with a **Find variation** box to narrow the lists by name.
  - Each one has **Amount** and **Zoom** (how much of flame space the view covers), plus its own JWildfire parameters. Variations that read the transform's affine get **Affine c00…c21** sliders; those that use randomness get **Seed** and **Random**: *Smooth (seeded)* replays one fixed random sequence per pixel, so there's no grain, while *Grain (fixed / live)* draws per pixel.
  - The GLSL (about 0.5 MB) is only downloaded the first time a Campfire variation is picked.
  - Random picks them too, 40 % of the time per slot; turn that off under Random → *Campfire variations too*. Their parameters are randomized close to the defaults, since JWildfire variations are sensitive.
  - Every one was checked numerically: compiled in a real WebGL1 context and run on a 9 × 9 grid of points, with ≥ 90 % of points matching Campfire's own CPU version. Left out (391 of Campfire's 994): variations that need WebGL2 features, lookup tables or per-point state; those that do nothing as a 2D map (identity, constant, 3D-only); and those whose GPU result didn't match, mostly blurs and other random-driven ones.
- Every animatable parameter has its own **↻ speed** slider, with the same `base + sin(time·speed)` behaviour as the Godot app.
- **Start patterns:** Gradient + Grid, Circles, Image Input, Perlin Noise, Concentric Rings, Snowflake generator.
  - Image Input also takes **video files and a live camera**.
- **Combine modes:** set how A and B are combined.
  - **Blend coordinates** is the original: the two mapped positions are averaged.
  - **IFS average** and **IFS union (max)** map the image through A and B *separately* and combine the colours instead. This is the Hutchinson operator, so you get true attractor structure, like a flame. **IFS patchwork** splits the screen into stable regions (noise blobs or Voronoi cells); A applies in some regions and B in others, making a piecewise IFS. Its settings are patch scale, edge softness and drift.
- **Quality:**
  - **16-bit float feedback buffer**, with automatic fallback to 32-bit float, then to 8-bit. With the 8-bit buffer the image never fades below about 16/255 and gradients band; the float buffer fades smoothly to black.
  - **Bicubic (Catmull-Rom) resampling**, clamped so it can't ring, instead of bilinear. This keeps detail through many iterations.
  - An optional **loop sharpen** that runs inside the feedback loop.
- **Feed mode (no ghosting):** each iteration re-injects part of the start pattern. In the Godot app this happens at the fixed screen position, so (1 − feedback) of the image, circles or rings always shows through as a static overlay. **Warped** (the default) samples the pattern at the same fractal-mapped coordinate as the previous frame. The injection then follows the orbit, and nothing flat is left on top. **Overlay** keeps the original behaviour, and presets from the Godot app load with Overlay so they look the same. The optional **Fade out (s)** setting reduces the injection to zero after a reseed, leaving pure feedback.
- **Feedback controls:**
  - feedback amount, with an adjustable min/max range
  - pre and post scale, rotation and translate
  - per-variation translate
  - seamless and mirror tiling
  - escape-time / orbit-trap mask
- **Effects:**
  - output mirror and kaleidoscope
  - brightness, contrast, saturation, gamma, vibrance and sharpen
  - optional surface lighting. This is in the original shader but has no UI in the Godot app.
- **Randomize** uses Fractility's odds and options: variations, parameters, speeds, colours, and randomize on startup.
- **Presets** are JSON files that use Fractility's key names, so 2D presets saved from the Godot app load here. Save, load, copy and paste are all supported.
- **Shared image shelf:** works with the other [snicker02 apps](https://snicker02.github.io/#shelf) through the **⇄ Shelf** button.
  - **Save current** puts the current frame on the shelf, with its preset stored alongside it. You can also send the frame straight to another app.
  - **Load here**, or an image sent from another app, becomes the **Image Input** start pattern.
  - Images stay in your browser.
- **Export:**
  - PNG at view size or up to 8192 px wide, with a chosen aspect ratio
  - **MP4 (H.264)** and **WebM** video. MP4 uses the browser's native recorder where it has one. Otherwise it uses WebCodecs plus a built-in MP4 muxer.

## Controls

| | Desktop | Touch |
|---|---|---|
| Move (post / pre / A / B, chosen in Main) | drag | one finger |
| Post zoom | wheel | pinch |
| Post rotate | Shift + wheel | twist |
| Pre zoom / rotate | Ctrl + wheel / Ctrl + Shift + wheel | — |
| Pan | — | two-finger drag |
| Reseed | T, or double-click | double-tap |
| Reset / hide UI / freeze | R / U / Space | top-bar buttons |

**Reseed on release** is on by default, as in the original, so letting go after a drag restarts from the start pattern. Turn it off under Main → Drag moves.

**Iterations / s** defaults to 20 because the Godot project ran at `max_fps = 20`. Raise it to make the feedback evolve faster.

## Layout

On phones the view stays docked, with tabs underneath it:

- **Portrait:** the view is on top.
- **Landscape:** the view is on the left, with a 300 px control column on the right.

The last-used tab is remembered.

## Structure

```
index.html            UI markup
styles.css            desktop + phone (tabbed) layout
main.js               state, UI, input, loop, presets, randomize
engine/varlib.js      variation GLSL bodies + parameter metadata (ported from the .gdshader / .tscn)
engine/cfspec.js      how a Campfire variation becomes a Fractility one: parameter keys, ranges, uniform layout
engine/cflib.js       Campfire variation registry; loads cfglsl.js on first use; builds each slot's GLSL
engine/cfmeta.js      GENERATED: the 603 Campfire variations and their parameters (LGPL 2.1, see below)
engine/cfglsl.js      GENERATED: their GLSL ES 1.00 code (LGPL 2.1, see below)
tools/                import_campfire.mjs (Campfire -> cfmeta/cfglsl), cf_cpu_ref.mjs + cf_verify.py (numeric check)
engine/looks.js       changed copies and brand-new pictures; engine/looklist.js holds the ready-made ones
ui/                   the buttons on the picture, the gallery and the mutation grid
kit/                  snicker-kit, this app's own copy with the three setups
thumbs/               pictures of the looks (tools/thumbs.py makes them)
engine/shaders.js     specialised feedback shader builder, post-process, copy
engine/renderer.js    WebGL1 ping-pong renderer, PNG export
engine/recorder.js    WebM / MP4 recording, minimal MP4 muxer
tests/                glslangValidator sweep + headless-Chrome test
```

### Shader design

The Godot shader passes every parameter of every variation as a separate uniform, for both slots. That adds up to about 600 uniforms, which no mobile WebGL1 driver can hold.

This version builds a small shader for just the current A/B pair. Each slot's parameters are packed into a `vec4` array: 8 for the built-in variations, and only as many as needed (up to 16) for a Campfire one. Changing a variation recompiles that pair; the result is cached.

Campfire variations work in flame coordinates (y up): the slot scales the screen position by Zoom, flips y, runs the JWildfire code and maps the result back. A point the variation hides, or one that runs off to infinity or NaN, becomes "outside", like Jigsaw's lines, so **Black areas** can fill it.

To re-import after Campfire changes (needs a Campfire clone and headless Chrome):

```
node tools/import_campfire.mjs ../Campfire                     # all candidates
node tools/cf_cpu_ref.mjs ../Campfire > tools/cf_ref.json      # Campfire's CPU output on a point grid
python3 tools/cf_verify.py                                     # WebGL1 compile + numeric match -> tools/cf_keep.json
node tools/import_campfire.mjs ../Campfire --keep=tools/cf_keep.json   # the shipped set
```

Variation ids for Campfire variations start at 1000; presets also store the variation's name, so they still load if a re-import shifts ids.

All code is GLSL ES 1.00 / WebGL1 with no dependencies.

### Differences from the Godot version

- **Ring textures (Glynn Sim and Lazy Mega):** both variations use one shared library of 24 ring types.
  - **Originals:** Empty, Texture, Stripes, Checkers, Dots, Plasma, Spiral. At the default detail and fill they render exactly as in the Godot app.
  - **Cut patterns:** Honeycomb, Bricks, Waves, Zigzag, Scales, Cracks, Sunburst, Weave, Dashes, Noise, Moiré.
  - **Map types**, which remap the image into the band instead of cutting it: Mirror, Unwrap, Kaleido, Twist, Ripple, Tiles.
  - **Controls:** Ring detail (density), Ring fill (how much is cut), Ring segments (whole numbers, so patterns join up seamlessly around the ring).
  - **Lazy Mega edge fix:** with Edge Softness above 0, cut points used to turn into garbage coordinates in the soft band. They now fall back to the plain ring.
- **Filling black areas:**
  - **Black areas** (Main) sets what every "outside" point shows, including Jigsaw and Constructivist lines and ring cuts: Black (original), a Colour, or the Start pattern.
  - **Cut fill** (Glynn Sim and Lazy Mega) fills ring cuts with a map type instead: Texture, Mirror, Unwrap, Kaleido, Twist or Ripple.
  - **Cut shade** darkens filled cuts so the pattern stays readable.
- **Glynn Sim has a Tear style setting:**
  - **Smooth** (the default) blends between the pass-through and torn mappings, with no randomness.
  - **Clumps** tears in coherent noise patches, with a clump scale setting.
  - **Sand** is the original. It flips a coin per pixel (`rand(uv*500)`), so neighbouring pixels come from unrelated places, and fed back that turns into fuzzy speckled patches.

  Godot presets load with Sand.

- **Black "outside" regions now appear.** Variations mark a point as outside by sending its coordinate to 10000 (used by Jigsaw and Constructivist lines, and the Glynn / Lazy Mega "Empty" rings). The Godot shader wrapped that value with tiling before testing it, so with seamless tiling on (the default) those regions never turned black. The test now happens before tiling.
- Presets from the Godot app load with Overlay feed, Blend combine and Linear resampling, so they look as they did there.

- **Mobiq** has UI in the Godot app but no shader code, so it is not listed here.
- The A-panel default for Apollonian **C1 Y** was `5.0`. The B panel and the defaults resource both use `0.5`, so `0.5` is used here.
- **Pre rotation** uses a ±π range instead of 0–360. The shader treats the value as radians.

## Tests

```
node tests/validate-shaders.mjs   # every variation in both slots + post/copy, and every Campfire variation in A, B and A+B, via glslangValidator (GLSL ES 100)
python3 tests/campfire_test.py ../snicker02.github.io   # headless Chrome with the real kit: lazy loading, Find, panels, presets, every Campfire variation on WebGL1, layouts
python3 tests/browser_test.py     # headless Chrome: all variations on real WebGL, presets, PNG, WebM/MP4, phone layouts, touch
SITE=../snicker02.github.io python3 tests/shelf_test.py   # shelf: save, apps.json target, ?shelf= hand-off
```

## Changelog

- **2.3.0** — **Simple, My setup and Full**: three buttons at the top choose how much of the app you see, from a few big buttons to every setting.
  - **Looks** has thirty ready-made pictures, **More like this** and **Evolve** change what you have, and **Surprise me** makes a brand-new picture.
  - Undo and redo, for every setting.
  - Full gains the mutation grid (3 × 3 or 4 × 4, any strength).
- **2.2.0** — **603 Campfire variations.** Campfire's (web JWildfire) flame variations, ported to WebGL1 and numerically checked against Campfire's CPU versions, join both variation lists under *Campfire (JWildfire)*. Includes a *Find variation* box, Amount / Zoom / Affine / Seed controls, lazy loading of their GLSL, a *Campfire variations too* option for Random, and presets that store variation names. Uniform arrays are now sized per program.
- **2.1.0** — **Iris gradients.** Effects → *Gradient map (Iris)* recolours the picture through any gradient from the shared Iris library (Iris… / 🎲 Iris), with Amount, Cycles and Offset; presets remember the gradient. Pattern → *Corners from Iris…* fills the four gradient-corner colours from a gradient.
- **2.0.0** — Desktop runs on snicker-kit, the shared snicker02 control system loaded from snicker02.github.io: a section rail on the left, each panel section is a floating palette beside the view (compact scrub fields, starred settings, search), and a standard top bar (Theme, Open, Export, Undo/Redo, Random, Reset, app buttons, Shelf, Fullscreen, Help). Export saves any width × height or a size preset as PNG, JPG or WebP. Phones use the kit's docked view with tabs, which replaces the app's own phone tabs. Freeze, Reseed and Rec sit in the top bar; U now toggles the kit's fullscreen view. Export (top bar) renders the frame through the post pass at any size; video and presets stay in Video & presets.
- **1.4.1** — Connected the shared snicker02 image shelf.

- **1.4.0** — Added the global Black areas fill and the ring Cut fill and Cut shade controls. Filled cuts are flagged through a shader global, so their mapped coordinates lose no precision. Tested: black pixels drop from 25% to 0% in every fill mode, and from 64% to 0% on Jigsaw.

- **1.3.0**
  - Added a shared ring texture library with 24 types for Glynn Sim and Lazy Mega, and the Ring detail, Ring fill and Ring segments controls.
  - Checked the original 7 modes pixel-for-pixel against v1.2.2. They are identical except in Lazy Mega's soft edge, where the fix above changes them deliberately.

- **1.2.2** — Added the Glynn Sim tear style setting (Smooth / Clumps / Sand) to remove the fuzzy torn areas. Tested on Brad's preset: fine-detail noise score 781 with Sand, 114 with Clumps, 43 with Smooth.

- **1.2.1** — Replaced "IFS random pick" with **IFS patchwork**. The per-pixel random choice re-rolled every iteration, so the grain never averaged out. Added tests that check for grain and for stability between frames.

- **1.2.0**
  - Fixed the outside-region bug: black regions now show with tiling on.
  - Added a float feedback buffer, bicubic resampling and loop sharpen.
  - Added IFS combine modes: average, union and random.
  - The browser test now measures each of these: the outline pixel count, the precision decay, sharpness after 60 rotations, and every variation run in each IFS mode.

- **1.1.1** — Added the credit line.

- **1.1.0** — Added feed mode: Warped injection (new default, removes pattern/image ghosting) or Overlay (original). Added a Fade out time. The start pattern is now a function, so it can be sampled at any mapped coordinate. The browser test now measures ghosting for patterns 1, 2 and 4.

- **1.0.0** — First web release: 2D feedback engine, all 46 variations, start patterns, effects, presets, PNG/MP4/WebM export, and the mobile layout.

## License

MIT — see [LICENSE](LICENSE).

The Campfire variations are the exception: `engine/cfmeta.js` and `engine/cfglsl.js` are generated from [JWildfire](https://github.com/thargor6/JWildfire)'s variations (by Andreas Maschke and the JWildfire contributors) through [Campfire](https://github.com/snicker02/Campfire), and remain under the **GNU LGPL 2.1 or later** ([LICENSE-LGPL-2.1](LICENSE-LGPL-2.1)), like JWildfire and Campfire. They are separate modules the app loads; they can be replaced or regenerated with `tools/import_campfire.mjs`.

---

Created with help from Claude AI

## UI themes & export file names

- **Theme picker** (the ◐ button, bottom-left; a tab on the view edge on phones): Default, Dark, Grey, Midnight, Light, Sepia, Contrast. The choice is shared by every snicker02 app, so you only pick it once.
- **Image and video exports** are named `Fractility YYMMDDHHmm.<ext>` (png, jpg, webm, mp4…); a second export in the same minute gets ` 2` added.
- Both come from the shared `snicker-ui.js`.
