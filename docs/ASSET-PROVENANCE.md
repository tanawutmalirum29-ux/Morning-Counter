# Asset provenance and reproducible preparation

## Project assets

The project owner supplied `Morning-Counter-Design-Kit.zip` for this repository's implementation. The runtime café, cookware, toast, egg, ticket, customer figures, server, original hand poses, and transfer animation derive from the actual Blender/GLB assets in that kit.

| Input | SHA-256 | Use |
| --- | --- | --- |
| `03-counter-contact-study.blend` | `64ddfa6dd818ebc0ebd885e02d200638f8e4193d8615c123e857243b948fb944` | Furnished café, camera/layout references, procedural materials and authored 132-frame transfer study |
| `04-breakfast-props.glb` | `3dd5f256bb7d845dce867de9861f16362c0bfb21875b08555f7b77c0dc863cb6` | Original six-prop pack, retained unchanged as `public/assets/breakfast-props.glb` |

The supplied archive contains no separate asset-license declaration. This repository records their origin and use in the owner's project; it does not relicense the supplied art as CC0, MIT, or public domain. The design reference photographs and the full `.blend` source are not copied into the public web package. Keep the original kit to edit or rebuild the derived assets.

### Derived runtime assets

- `public/assets/morning-counter-scene.glb`: source scene exported to glTF 2.0, retaining metric scale, interaction roots, named grip anchors, the three actor models, original hand groups, cameras and transfer animation. Static environment objects are merged by material. Repeated egg blisters, pepper pieces and toast crumbs are merged within their own food groups.
- Original procedural oak, walnut, carbon-steel and stainless-steel materials are baked into compact color/normal textures and embedded in the runtime GLB. The ticket front/back images are also embedded. Other material colors and physical parameters retain the source's PBR direction.
- The source study's hardcoded timer-digit geometry is replaced by named empty anchors. The game draws the current order's countdown dynamically.
- `public/assets/kitchen-portrait.webp`, `kitchen-landscape.webp` and `kitchen-square.webp`: clean renders of the same original café geometry and materials, for the live Canvas2D fallback when a browser cannot create a WebGL context. Hands, food, the moving plate, ticket and actors are removed from the backgrounds so that the fallback can animate them from the current simulation state. This avoids leaving a second static plate behind when the chef lifts the live plate. These renders are not the photographic art-direction PNGs and are not prerecorded gameplay.
- `public/assets/fallback-layout.json`: camera-specific, normalized projections of the real pan, plate, griddle, ticket, handoff, tables and actor locations. Coordinates use top-left image origin. Radius X is normalized by image width; radius Y is normalized by image height.
- Additional geometry, articulated fallback hand poses, food-state effects, live canvas displays and event-driven procedural Foley are implemented in project source. The current audio is synthesized; no physical Foley recordings or sampled commercial audio are included.

The baseline full-scene export used Blender 4.3.2. See `scene-layout.json` and `PRODUCTION-CHECKLIST.md` for geometry counts, scale, hierarchy, contact timing and the boundary between verified implementation and final production acceptance.

## Rebuild the GLB

Use Blender 4.3 or later with its glTF exporter and Cycles renderer. The script requires the owner's original ZIP, its unpacked directory, or the original `.blend` file. It performs no network downloads and never overwrites the source.

From the repository root:

```sh
blender --background --python scripts/export-scene.py -- \
  --design-kit /absolute/path/Morning-Counter-Design-Kit.zip
```

Default outputs are the two GLBs under `public/assets/` and `docs/scene-layout.json`. To inspect a disposable rebuild:

```sh
blender --background --python scripts/export-scene.py -- \
  --design-kit /absolute/path/Morning-Counter-Design-Kit.zip \
  --output-dir /absolute/path/asset-review \
  --metadata /absolute/path/asset-review/scene-layout.json
```

The exporter reads only the two named assets from a ZIP into a temporary directory, bakes material swatches, reloads the original scene, embeds those textures, converts curves to meshes, removes obsolete digit geometry, batches static meshes and exports the complete sampled animation. Embedded Blender scripts are not executed. Temporary extracted files and texture swatches are discarded after a successful export.

Exports may differ byte-for-byte between Blender versions or glTF-exporter revisions. Verify metric bounds, named nodes, image embeddings and contact-frame transforms after a tooling change. The shipped asset's intended geometric composition is 108 meshes / 151 nodes / 217,318 triangles; the exact count may change intentionally when authored geometry changes.

## Rebuild the browser fallback renders

```sh
blender --background --python scripts/render-fallback.py -- \
  --design-kit /absolute/path/Morning-Counter-Design-Kit.zip \
  --samples 64 --threads 8
```

The script renders 720×1280 portrait, 1280×720 landscape and 900×900 square views with their own camera composition, and writes the projection metadata used to align live overlays. Use `--only portrait`, `--only landscape` or `--only square` for a targeted update. `--output-dir` selects a separate review directory; `--metadata-only` recalculates the projected anchors without rendering. `--keep-plate` is available for an art-only still and should not be used for the live moving-plate backgrounds. Rendering uses CPU Cycles and does not require WebGL or OpenImageDenoise support.

The third table is a runtime addition at `[0, .747, -2.97]` in glTF coordinates. Its projected center and radius are included in the fallback metadata. The two source tables remain baked into the backgrounds; the runtime draws the additional table and all characters dynamically.

After changing assets, run `npm run build` so the built package and its offline manifest include the new files. Do not manually edit a hashed offline manifest to point at mixed asset versions.

## Third-party software and font notices

The versions below are verified from the installed packages matching the repository's lockfile. Complete upstream license texts are copied without modification.

| Package | Version | License | Preserved notice |
| --- | --- | --- | --- |
| Three.js, including GLTFLoader, RoomEnvironment and geometry helpers | 0.180.0 | MIT | [`public/licenses/three-MIT.txt`](../public/licenses/three-MIT.txt) |
| `@fontsource/noto-sans-thai` font files | 5.2.5 | SIL Open Font License 1.1 | [`public/licenses/noto-sans-thai-OFL.txt`](../public/licenses/noto-sans-thai-OFL.txt) |
| `@fontsource/cormorant-garamond` font files | 5.2.8 | SIL Open Font License 1.1 | [`public/licenses/cormorant-garamond-OFL.txt`](../public/licenses/cormorant-garamond-OFL.txt) |
| `@fix-webm-duration/fix` and `@fix-webm-duration/parser` | 1.0.1 | MIT | [`public/licenses/fix-webm-duration-MIT.txt`](../public/licenses/fix-webm-duration-MIT.txt) |
| `tslib`, used by the WebM metadata packages | 2.9.1 | 0BSD | [`public/licenses/tslib-LICENSE.txt`](../public/licenses/tslib-LICENSE.txt) |
| Vite build tooling | 6.3.6 | MIT plus notices reproduced in its license file | [`docs/licenses/vite-LICENSE.md`](licenses/vite-LICENSE.md) |

Runtime/font notices under `public/licenses/` are included in web builds and offline packages. This notice does not assign a new umbrella license to the owner's game or supplied art.

The WebM finalizer uses the maintained parser and duration writer from [yusitnikov/fix-webm-duration](https://github.com/yusitnikov/fix-webm-duration). The application examines at most a 1 MiB prefix, edits only the header before the first media Cluster, retains the recorder's original timecode scale, and supplies active recording time with paused intervals excluded. All original Cluster bytes are appended unchanged, including Chromium's unknown-size markers. This adds missing container duration metadata locally without transcoding. MP4 is left unchanged. An unexpected indexed, checksummed or incomplete header produces the original playable download with a visible metadata warning. The upstream MIT notice is copied from its `LICENSE`; the tslib notices are copied from the locked installed package.
