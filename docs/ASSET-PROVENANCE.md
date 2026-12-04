# Asset provenance and reproducible preparation

## Current v2 runtime

Morning Counter 2 constructs its actual 3D scene from project source: `src/cafe-world.js`, `src/chef-kitchen.js` and `src/scene.js`, with the chef's skin and skeleton in `src/hand-rig.js` and `src/chef-arm.js`. Contact fits are shared through `src/hand-grips.js`. The café architecture, tables, chairs, characters, skinned chef hands, pantry, utensils and food are procedural Three.js geometry. Labels, order-ticket faces and wood detail use local Canvas textures. No external model service or runtime GLB download is required.

The same item objects are reused through preparation and service. The shared metric anchors in the café and kitchen modules, object identities, skin weights, route clearance and plate support are covered by the procedural scene and café tests. Model counts are derived from the current graph through `diagnostics()`; v1 GLB counts are not specifications for the new scene.

- `public/assets/kitchen-portrait.webp`, `kitchen-landscape.webp` and `kitchen-square.webp` provide the packaged Canvas2D fallback backgrounds. They are offline renders of the v2 live graph, not design-reference photographs or prerecorded gameplay.
- `public/assets/fallback-layout.json` records each camera's normalized projections of cookware, the preparation plate, ticket, pass and customer tables. Image origin is top-left; radius X is relative to image width and radius Y to image height. Some projected points may lie outside the image when a camera crops a location.
- The fallback adds live food, utensils, actors and HUD from the current simulation. It shares timers, scoring, audio and recording with WebGL, but is explicitly a 2D backup renderer.
- Audio is generated locally by the project's Web Audio Foley code. No physical Foley recordings or sampled commercial audio are included.

The three fallback backgrounds and their projected anchors were regenerated from the v2.4 scene together, including the solid ceramic bowls, raised order rail and reoriented utensil rests. They use the exporter's `--view fallback --background` camera, full output resolution and 32 CPU samples, then WebP quality 90. The supplied bug-recording video is a private review reference; it is not included in the game or its public assets.

The two unused v1 files, `public/assets/morning-counter-scene.glb` and `public/assets/breakfast-props.glb`, are removed from the v2 source assets and must not be copied into `dist/`. Review exports may use GLB as an intermediate format; those files are not game dependencies.

## Reproduce an offline v2 3D inspection

The review exporter advances the real simulation and serializes the same posed Three.js graph, camera, materials and skeleton used by the game. Blender imports that graph for CPU rendering. This requires Blender and `@napi-rs/canvas` in the review environment; they are not browser/runtime dependencies.

```sh
node scripts/export-review.mjs --output /absolute/path/review --ratio portrait
blender --background --python scripts/render-review.py -- \
  --input /absolute/path/review/shots.json --samples 24 --threads 8
```

`--ratio landscape` and `--ratio square` select the other compositions. The exporter accepts `--shots` for menu/phase/progress selections, `--view room` for a room inspection camera, and `--background` for the static background pass. Review outputs must be kept outside `public/`. Update all three fallback images and their projected anchors together when changing a fallback camera.

Cloud-browser WebGL was unavailable during this work. Offline renders therefore provide evidence about the actual 3D model and poses, while browser checks in that environment exercise the fallback. Blender lighting and color management are different from the WebGL renderer; these images are not browser screenshots or performance measurements.

After changing packaged assets, run `npm run build` so `dist/` and the offline manifest are generated from the same source. Never edit a hashed manifest to mix resources from different builds.

## Historical v1 design-kit sources

The project owner supplied `Morning-Counter-Design-Kit.zip` for the original implementation. It remains the project's art-direction and earlier contact-study reference. The following hashes describe those original inputs, not the new procedural runtime:

| Input | SHA-256 | Historical use |
| --- | --- | --- |
| `03-counter-contact-study.blend` | `64ddfa6dd818ebc0ebd885e02d200638f8e4193d8615c123e857243b948fb944` | V1 café, metric layout, materials and authored 132-frame transfer study |
| `04-breakfast-props.glb` | `3dd5f256bb7d845dce867de9861f16362c0bfb21875b08555f7b77c0dc863cb6` | V1 six-prop pack; no longer shipped as a runtime asset in v2 |

The supplied archive contains no separate asset-license declaration. This repository records its origin and use in the owner's project; it does not relicense the supplied art as CC0, MIT or public domain. Design-reference photographs and the original `.blend` are not included in the web package. Keep the original kit to reproduce the historical assets.

`scripts/export-scene.py`, `scripts/render-fallback.py` and `docs/scene-layout.json` are retained as **v1 tooling and metadata**. They are not part of the v2 build. Their default output locations would recreate the retired files or overwrite the new fallback; use explicit output paths outside this repository's `public/` when investigating that history. The v1 mesh/anchor counts and original Blender material bakes in older verification notes apply only to that earlier pipeline.

## Third-party software and font notices

The versions below are verified from the installed packages matching the repository's lockfile. Complete upstream license texts are copied without modification.

| Package | Version | License | Preserved notice |
| --- | --- | --- | --- |
| Three.js, including RoomEnvironment, geometry helpers and the offline GLTFExporter | 0.180.0 | MIT | [`public/licenses/three-MIT.txt`](../public/licenses/three-MIT.txt) |
| `@fontsource/noto-sans-thai` font files | 5.2.5 | SIL Open Font License 1.1 | [`public/licenses/noto-sans-thai-OFL.txt`](../public/licenses/noto-sans-thai-OFL.txt) |
| `@fontsource/cormorant-garamond` font files | 5.2.8 | SIL Open Font License 1.1 | [`public/licenses/cormorant-garamond-OFL.txt`](../public/licenses/cormorant-garamond-OFL.txt) |
| `@fix-webm-duration/fix` and `@fix-webm-duration/parser` | 1.0.1 | MIT | [`public/licenses/fix-webm-duration-MIT.txt`](../public/licenses/fix-webm-duration-MIT.txt) |
| `tslib`, used by the WebM metadata packages | 2.9.1 | 0BSD | [`public/licenses/tslib-LICENSE.txt`](../public/licenses/tslib-LICENSE.txt) |
| Vite build tooling | 6.3.6 | MIT plus notices reproduced in its license file | [`docs/licenses/vite-LICENSE.md`](licenses/vite-LICENSE.md) |

Runtime/font notices under `public/licenses/` are included in web builds and offline packages. This notice does not assign a new umbrella license to the owner's game or supplied art.

The WebM finalizer uses the maintained parser and duration writer from [yusitnikov/fix-webm-duration](https://github.com/yusitnikov/fix-webm-duration). The application examines at most a 1 MiB prefix, edits only the header before the first media Cluster, retains the recorder's original timecode scale, and supplies active recording time with paused intervals excluded. All original Cluster bytes are appended unchanged, including Chromium's unknown-size markers. This adds missing container duration metadata locally without transcoding. MP4 is left unchanged. An unexpected indexed, checksummed or incomplete header produces the original playable download with a visible metadata warning. The upstream MIT notice is copied from its `LICENSE`; the tslib notices are copied from the locked installed package.
