# Morning Counter 2.1 — verification results

Verified on 4 December 2026. This record concerns release **2.1.0**, following the supplied gameplay-video review. Earlier v2/v1 records remain unchanged as historical evidence.

## Automated release gates

- **94 tests passed, 0 failed** with `npm test`.
- Production build and package validation passed with `npm run build`.
- **27 runtime files, 1,365,410 bytes (1.30 MiB)** before transport compression.
- Offline snapshot: **25 local assets** with matching SHA-256 digests; build ID `0d8855e3b4f9f1e0bfff`.
- **28 complete audited shifts** cover twelve standard seeds, twelve rush seeds, blocked grips/routes, all-order expiry, a slow server with queued dishes, and expiry while the pass remains occupied. Scoring and delivery occur once per successful order, and closing waits for service completion.

New tests establish independent chef/service timelines, persistent food and plate identity, one-server/one-pass capacity, correct service event ownership, pause/reset safety, camera independence, body clearance during overlap, expired-guest departure reservation, English service copy, startup visibility restoration, egg contact continuity, stable color buffers, and permanent removal of discarded dishes.

Detailed simulation evidence: [JSON](v21-seed-audit.json) and [CSV](v21-seed-audit.csv).

## Default shift and overlap

All twelve standard seeds deliver three dishes and reach the target, scoring **282–290**. Each accepts both later orders before the preceding dish has reached its table.

For default seed 29:

| Event | Simulation time |
|---|---:|
| First dish reaches the pass | 73.04 s |
| Second order accepted | 82.11 s |
| First dish delivered | 85.62 s |
| Third order accepted | 159.28 s |
| Second dish delivered | 162.41 s |
| Last dish delivered | 243.10 s |
| Final server return; closing starts | 250.76 s |
| Ending hold completes | 253.76 s |

The score remains **286/300**: 93, 96 and 97 points. The equivalent v2 default shift took 297.404495 simulation seconds; concurrency and the revised egg action remove about **43.64 seconds** from that shift. Playback speed changes wall-clock time, and simulation duration is not a device performance measurement.

## Browser layout and playthrough

The source browser harness checked five viewports in creator portrait and all three hosted ratios. Every check reported **0 px horizontal and vertical page overflow**, and the canvas stayed within the viewport.

| Viewport | Creator portrait | Hosted portrait | Hosted square | Hosted landscape |
|---|---|---|---|---|
| 360 × 640 | Passed | Passed | Passed | Passed |
| 390 × 844 | Passed | Passed | Passed | Passed |
| 844 × 390 | Passed | Passed | Passed | Passed |
| 768 × 1024 | Passed | Passed | Passed | Passed |
| 1364 × 936 | Passed | Passed | Passed | Passed |

The source run completed all three dishes at 4× speed, displayed 286/300, and returned **Current take requested stop after final hold** through the Studio contract fixture. The in-game sound gesture was accepted and the persistent audio stream registered.

The final **built `dist/` package** was then opened through `tests/browser-harness.html?build=1`. Its loaded game script was `assets/index-CLEq8AES.js`. This separate full three-order run also displayed **286/300**, reported **Current take requested stop after final hold**, and updated the canvas accessibility label to **Daily goal reached. Thank you!**. Restoring creator controls showed **เริ่มเช้าใหม่** (start a new morning), confirming that completion refreshes controls immediately. This is a playback and host-lifecycle check; it is not a new encoded-video test.

## Live scene and motion review

The exporter posed the exact Three.js scene used by the runtime. Reviewed crack fractions include 0.25, 0.38, 0.48, 0.58, 0.62, 0.75 and 0.90. Additional views show the chef receiving the second order while the first original plate travels through the room, and the equivalent overlap on the third order.

[Offline live-scene review](v21-scene-review.jpg)

Motion tests sample every authored egg boundary and establish position/scale/rotation continuity. They check the real shell-to-rim contact, accelerating fall, pan-supported spreading, opposing thumbs and hand-to-shell grips. Repeated raw or paused egg renders retain the same color-buffer version. Salt and pepper keep the same instance-color attribute across startup and use.

World tests sample successful, calm, rush, rerouted and expired shifts. Guest/server center separation remains above 0.60 metres in the tested shifts; the measured minimum during the route review was approximately 0.67 metres. Expired guests leave before the next arrival, with more than 0.60 metres between sampled guest centers. These checks supplement the existing furniture, seat, floor, mug and plate-support geometry tests.

## Verification limits

The cloud browser cannot create a WebGL context and explicitly uses Canvas2D fallback. Actual 3D geometry, posed skins, plate support and cameras were inspected through the live graph exported to Blender on CPU. Blender lighting differs from WebGL. Shader warmup and reduced repeated uploads are code and graph checks, not a physical phone/tablet FPS benchmark.

The browser playthrough verifies the built game and local Studio contract fixture, not the production SimVerse host. No new encoded-video quality certification or physical-device GPU certification is claimed. The provided user recording was used to diagnose the original visible animation issue.
