# Morning Counter 2.0 — verification results

Verified on 4 December 2026. This record refers to the final v2 source and packaged game, not the historical v1 measurements in this directory.

## Automated checks

- `npm test`: **68 tests passed, 0 failed**. Coverage includes simulation/deadline/retry behavior, contact-triggered Foley, real scene object identity, skinned hands, furniture-clear routes, seated contacts, plate continuity, English output, viewport fitting, fallback occlusion and cooking surfaces, recording lifecycle, audio readiness and WebM metadata repair.
- `npm run build`: successful Vite production build, offline manifest generation and package validation.
- Packaged runtime: **27 files, 1,356,152 bytes (1.29 MiB)** before transport compression. The previous runtime was 10,688,773 bytes; v2 is **87.3% smaller**. Bundled fonts retain the Thai creator panel and English game text, without unused font subsets or v1 GLBs.
- Offline snapshot: **25 assets**, each checked against its SHA-256 digest. Runtime modules, fonts and fallback images are local.
- `node scripts/run-seed-audit.mjs`: **26 complete shifts**, no duplicate scoring or delivery. All 12 standard seeds deliver all three dishes, scoring 282–290. Rush cases include both completed daily goals and honest expired-order failures.
- Default seed 29: **286/300**, three dishes delivered, **297.404495 simulation seconds**, three-second final hold. The audit tests elapsed simulation time; playback speed changes wall-clock duration.

Detailed simulation outputs: [JSON](v2-seed-audit.json) and [CSV](v2-seed-audit.csv).

## Browser viewport checks

The live browser harness measured both page scroll ranges and actual canvas bounds. All reported horizontal and vertical page overflow values were **0 px**; the canvas remained within the viewport.

| Viewport | Creator mode, portrait | Hosted portrait | Hosted square | Hosted landscape |
|---|---|---|---|---|
| 360 × 640 | Passed | Passed | Passed | Passed |
| 390 × 844 | Passed | Passed | Passed | Passed |
| 768 × 1024 | Passed | Passed | Passed | Passed |
| 844 × 390 | Passed | Passed | Passed | Passed |
| 1364 × 936 | Passed | Passed | Passed | Passed |

The game canvas, physical labels, recipes, host sound prompt and output statuses use English. Creator controls outside the game retain Thai. Ready and paused camera stability and empty ready cookware are also covered by the live-scene tests.

## Browser full-shift result

The final source completed a visible browser run at 4× speed through the local Studio contract fixture. The ending displayed **286/300**, with **93, 96 and 97** points for the three dishes and **3 dishes served**. The host reported **Current take requested stop after final hold**, verifying the finite-take completion callback. The sound stream registered successfully and was unlocked through its in-game button. This was a live playback/host-contract check, not a new encoded-video or GPU-performance measurement.

## Actual 3D geometry review

The review exporter imports `createKitchenStage()` and poses the same graph used by WebGL with actual simulation states. Reviewed poses include ready stock, oil pouring, supported egg transfer, customer delivery, cutting the sandwich, slicing tomato, basil plating and all three seated diners in the enlarged room.

The review caught and corrected floating support heights, a foreground sleeve occlusion, clipped mesh export, customer seating/route conflicts and the front ceiling gap. Pantry and utensils are persistent scene objects, not substitute meshes spawned during each action. Oil and butter are applied to the pan for egg and to the grill for the two toast dishes.

[Offline scene review image](v2-scene-review.jpg)

## Verification limits

This cloud browser cannot create a WebGL context, so browser playback checks use the identified Canvas2D fallback. The 3D renders validate the actual geometry, positions, support relationships and cameras with Blender; Blender lighting and color management differ from WebGL. This release has not been GPU-performance-certified on a physical iPhone, iPad or Android device, and the production SimVerse Studio host is distinct from the local contract fixture. The earlier v1 recording files and audio measurements are not claimed as new v2 recordings.
