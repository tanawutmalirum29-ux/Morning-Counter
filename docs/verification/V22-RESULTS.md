# Morning Counter 2.2 verification

Date: 4 December 2026. Starting revision: `1a77634f21392e37553377ee5e3802748e94f410`.

The final runtime package has offline build ID **`39c84cbd085299fdf83f`**. Verification covers the deterministic simulation, actual Three.js scene geometry, the package, and a completed browser shift followed by the real Next day button. It does not certify physical-device GPU performance or production SimVerse capture.

## Integration and packaging

| Check | Result |
| --- | --- |
| `npm test` on frozen final source | **123 passed, 0 failed, 0 skipped** |
| `npm run build` | Passed Vite build, offline snapshot generation and package validation |
| Offline asset snapshot | **25 assets**, matching SHA-256 digests; 1,380,051 bytes |
| Complete Studio runtime package | **27 files**, approximately 1.33 MiB |
| `git diff --check` | Passed |
| `node scripts/run-seed-audit.mjs` | **28 complete shifts**, all invariants passed |

The 28-shift audit includes blocked grips/routes, all-order expiry, slow service and pass congestion. Fifteen runs reached the target and thirteen missed it under the intended difficulty/fault conditions. There was no duplicate scoring or delivery; expired orders did not earn points, and closing waited for the server to return. Results are in [JSON](v22-seed-audit.json) and [CSV](v22-seed-audit.csv).

The broader [day audit](../audit-v22.json) independently covers **288/288 day simulations**, **192/192 next-day resets**, and **36/36 fine/coarse frame replays**. Its final simulation and ingredient source hashes match the release. Standard mode reached the goal in all 96 sampled days; Rush remains deliberately difficult. See [the simulation report](../release-v22-simulation.md) for timings and balance details.

## Physical interactions

`tests/chef-contacts.test.js` and `tests/chef-motion.test.js` pass **12/12 focused tests**, already included in the integration total. The checks exercise actual transformed meshes and skeletons, including:

- More than 1,000 live-stage motion poses across pickup, travel, contact and withdrawal. The sampled hand, cuff and sleeve vertices stay clear of the counter, board, pan and grill. Plate-profile contact stays within the 0.7 mm tolerance.
- Fixed 0.28 m upper arms and 0.25 m forearms; no segment scaling to reach a distant target. The live camera keeps the solved shoulder reach deficit below 2 mm.
- Oil, salt and pepper grips at 180 samples per action, requiring actual fingertip contact and less than 1 mm permitted skin compression.
- Turner and knife handle volumes, and solid finger capsules against both curved spring-steel arms of the tongs. This catches a thin tool embedded entirely inside a finger.
- Whole egg, tomato and discarded shells seated inside the actual bowl profiles.
- One continuous three-leaf basil bundle, followed by three individual leaf placements.

The final food audit separately passed **15/15 cheese contacts** and **4/4 basil contacts**. The two loose slices have a measured 17 mm gap in their grill slots, remain supported by their intended surfaces, and stop accumulating heat while airborne. These mesh results are recorded in the day audit with the final chef source hash.

World and ticket regressions cover the customer's donor pinch, the chef's sequential handoff, continuous paper transforms, uncrossed paper-edge grips, readable recipe placement, serving fingers at the plate rim, table/counter clearance, facial/hair separation, and independent service/camera behavior. Ready and paused scene updates remain stable.

### Visual inspection

The contact sheet below uses **the game's exported Three.js graph, skeleton poses and camera**, rendered with CPU Blender. It is a geometry/framing review, not a browser screenshot or an FPS measurement. It includes held recipe reading, butter and egg above the pan, oil pouring, two grill slots, tongs, pepper, basil and rim-based serving. The tongs image was re-exported after its last contact correction.

![Actual scene contact review](v22-contact-review.webp)

Additional receipt/clipping and customer-face poses were inspected during implementation. CPU render lighting differs from the live WebGL renderer.

## Browser checks

The supported browser could not create WebGL and showed the game's English fallback notice. Its working **Canvas fallback** was used for these checks; it shares the live simulation, HUD, controls and Studio contract.

- **32 layout checks passed** with zero horizontal or vertical page overflow: all three capture ratios in Hosted UI at eight viewport sizes, plus portrait creator UI at the same sizes. The tested viewports range from 360 × 640 and 667 × 320 to 1364 × 936.
- The complete Day 1 reached **285/300**, delivered all three dishes and issued the Hosted stop request after the final hold.
- Clicking the actual **Next day** button on the final runtime build started **Day 2**, changed seed **29 → 30**, reset score and delivery count to **0**, and hid the ending button while the new shift ran.
- Pause then changed the Day 2 accessible state to “Taking a little break.”
- The Next day control remained enabled and fully within both a 360 × 640 Hosted stage and a **123.17 × 219** creator stage. The small-stage button measured **96.22 × 44 CSS px**, with no page overflow.

The layout checks used build `6f1781e6c19e3116acf5`; the final full-shift/Next day replay used `39c84cbd085299fdf83f`. The only runtime change between them was the tongs grip correction. UI and simulation source hashes remained unchanged. Exact observed bounds, build provenance and before/after state are saved in [v22-browser-results.json](v22-browser-results.json).

## Remaining verification limits

No claim is made about mobile GPU FPS, browser WebGL appearance on a specific device, or successful import and audio/video capture inside the production SimVerse host. The Studio check uses the repository's registration/capture-contract fixture, and recorder behavior is covered by integration tests. Physical contact results are sampled regression evidence, not a proof about every possible future animation or external model.
