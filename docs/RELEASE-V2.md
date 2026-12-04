# Morning Counter 2.0.0

Release changes prepared on 4 December 2026. This release rebuilds the café and cooking presentation while preserving the autonomous shift, scoring, recording and SimVerse integration contracts.

## A new procedural 3D café

The live scene now comes from `src/cafe-world.js`, `src/chef-kitchen.js` and `src/scene.js`. Three.js constructs the room, furniture, actors, utensils, food, hand rigs and materials locally. The runtime no longer loads the two v1 GLBs. Those unused files are removed from `public/assets/` and must not remain in the built v2 package.

The room has a wider working area and separate routes for customer arrival, walking to a seat, serving, and returning to the counter. Tables, seats, actor poses and plate destinations use the same metric coordinates. Customers lower into their own chairs, move the chairs into position, and use the same coffee cup when taking a sip. The server keeps the assigned order and plate through pickup, a route retry, delivery and the return walk.

This is a stylized café built from project code. It is not a photographic scene or a motion-capture asset pack.

## Visible stock and persistent objects

The counter contains usable ingredients and tools: bread, eggs, butter, cheddar, tomato, basil, oil, salt, pepper, a spatula, a knife and tongs. The same tool object leaves its resting position, follows a grip during use and returns to its home. Pantry items move out of their containers. Each order keeps its own plate through the counter, the pass, the server and the customer's table; finished dishes remain at the table.

The cooking sequence includes pouring oil before butter, cracking the raw egg, browning both sides of bread, turning and transferring food with utensils, cutting a grilled sandwich, slicing six tomato rounds, and seasoning with the real counter containers. The tomato cuts occur at six simulation contacts; three basil leaves have their own placement contacts. The ready frame starts with empty cookware and stocked ingredients.

The two chef hands are actual Three.js `SkinnedMesh` rigs. Their skin weights bind a wrist, four fingers with three joints each, and an opposed thumb. Grip, pinch, support and release poses are driven by the same action phases as the food. Automated rig checks establish the structure and normalized weights; they do not certify anatomical realism or every visual contact on every device.

## English game, Thai creator controls

The shared `src/game-copy.js` provides English menu names, ingredients, recipe steps, phase labels, guest names and game status. Captured HUD, physical tickets, shop signs, pause/end screens and accessibility labels use English. The external creator panel remains Thai.

Recipe cards have three concise steps and layouts for portrait, landscape and square captures. The main cooking view keeps a quiet order/timer header and a compact action footer.

## Viewport behavior

The loading screen, ready frame and active game are contained within the available viewport. Canvas dimensions are fitted to the measured parent without rounding above its bounds. The layout responds to the visual viewport, resize and fullscreen events, including short landscape phone screens and Studio iframes.

The document does not scroll horizontally or vertically. A small-screen creator settings drawer can scroll inside its own bounds. Cameras move according to the current action; dragging the game does not move the camera or page.

## Contracts retained

- SimVerse imports the built `dist/index.html` directory through the enabled root manifest.
- Hosted UI v7 hides or restores external controls without replacing the game canvas or simulation.
- Audio Readiness v9 uses one persistent AudioContext and capture stream.
- Finite-take lifecycle v10 keeps prepared restart, current-state launch and completion callbacks separate. Capture stops only after the final delivery and closing hold.
- Standalone recording retains explicit H.264/AAC preference, WebM alternatives, local duration finalization, pause/resume and playback preview.
- Deterministic scoring, deadlines, failed orders, grip retries and route retries remain in the simulation.
- The offline package keeps complete-build installation and SHA-256 verification. It contains local JavaScript, styles, fonts and fallback resources and does not depend on a CDN.

Audio remains procedural Web Audio Foley. This release does not claim new studio-recorded physical sound samples.

## Verification and evidence

The implementation includes distinct checks with distinct limits:

| Check | What it establishes | What it does not establish |
| --- | --- | --- |
| Simulation tests and regenerated seed audit | Contact ordering, scoring, deadlines, identity and completion | Visual contact quality or perceived sound |
| Procedural scene tests | Local graph construction, shared anchors, skinned hand weights and persistent item/plate identities | GPU rendering or frame rate |
| Café geometry/contact tests | Sampled route clearance, seating geometry and server support against the actual model | Every possible browser/device behavior |
| English/HUD and viewport tests | English copy and bounded Canvas/layout calculations | Physical-device usability by themselves |
| Package validator | Local references, matching versions, fallback resources, size limits and complete offline digests | Artwork quality or production Studio import |
| Browser harness | Standalone/hosted controls and visible viewport bounds in the tested browser | Production SimVerse host certification |
| Offline 3D review | The live graph's geometry, poses and cameras rendered in Blender | Browser WebGL appearance or GPU performance |

The cloud browser available for this work cannot create a WebGL context. Browser play and recording in that environment use the explicitly identified Canvas2D fallback. Actual 3D review therefore exports the **same live Three.js graph and simulation poses** through `scripts/export-review.mjs` and renders them in Blender with `scripts/render-review.py`. It does not substitute the original design photos or the retired v1 model. Blender's renderer and color management differ from WebGL, so these images must be described as offline 3D renders.

The three fallback WebP images and their projection metadata are generated separately for the packaged backup renderer. The fallback shares simulation, timers, English HUD, audio and recording with the 3D renderer, but it is still a 2D renderer.

Final integrated release results are recorded in [V2-RESULTS.md](verification/V2-RESULTS.md). The v1 **42-test** count, **292/300** browser take and earlier audio measurements remain historical evidence. Historical results remain in `docs/verification/README.md` and `docs/PRODUCTION-CHECKLIST.md`, labelled as v1 records. Production SimVerse Studio and physical phone/tablet performance have not been certified here.

### Reproduce the release gates

```sh
npm ci
npm test
node scripts/run-seed-audit.mjs
npm run build
npm run check
```

Use `tests/browser-harness.html` in the development server for **360×640**, **390×844**, **768×1024**, **844×390** and **1364×936** checks. Verify ready, running, paused and ending states; check all three capture ratios and hosted mode. Its **Check viewport fit** action reports document overflow and canvas bounds. The harness is not shipped in `dist/`.

Offline review additionally needs Blender and `@napi-rs/canvas` in the review environment; neither is a runtime game dependency:

```sh
node scripts/export-review.mjs --output /absolute/path/review --ratio portrait
blender --background --python scripts/render-review.py -- \
  --input /absolute/path/review/shots.json --samples 24 --threads 8
```

Repeat with `--ratio landscape` or `--ratio square`. The exporter accepts `--shots` to select exact menu/phase/progress poses and `--view room` for room inspection. Keep exported review GLBs outside `public/`; they are review artifacts, not runtime dependencies.

## Legacy tooling

`scripts/export-scene.py`, `scripts/render-fallback.py` and `docs/scene-layout.json` are retained for the original design-kit/v1 history. They describe the retired asset pipeline. Do not run their default output commands as the v2 release build; doing so would reintroduce the unused v1 files. See [asset provenance](ASSET-PROVENANCE.md) for the original source records and retained software/font notices.
