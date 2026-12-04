# Morning Counter 2.3 verification

Verification session: 4–5 December 2026 (Asia/Bangkok). Starting revision: `b4ef446613fc3687f8c8ddb6353a832bdc4e7666`.

The final runtime has offline build ID **`131050e730fac14fb7b4`**. This release focuses on the chef's physical grips and the order-paper handoff. Verification covers the simulation, actual Three.js meshes and skeletons, the offline package, and the browser controls. Physical-device WebGL performance is outside this verification environment.

## Final integration checks

| Check | Result |
| --- | --- |
| `npm test` on the final runtime source | **146 passed, 0 failed, 0 skipped** |
| Chef contact and motion regressions | **22 passed**, included in the total |
| Hand-rig regressions | **7 passed**, included in the total |
| Elbow and reach regressions | **3 passed**, included in the total |
| `npm run build` | Vite, offline generation and package validation passed |
| Offline snapshot | **25 assets**, matching SHA-256 digests; **1,395,917 bytes** |
| Complete Studio runtime | **27 files**, approximately **1.34 MiB** |
| `git diff --check` | Passed |
| Seed and fault audit | **28 complete shifts**, all invariants passed |

The seed audit includes normal shifts, blocked grips/routes, slow service, pass congestion and all-order expiry. Twenty-two runs reached their target and six missed it under the intended difficulty/fault conditions. It found no duplicate scoring or delivery. Expired dishes did not earn points, and the final closing waited for service completion. See [the JSON](v23-seed-audit.json) and [the CSV](v23-seed-audit.csv). Historical v2.2 audit counts are not presented as new v2.3 runs.

## What the physical checks exercise

### Paper and contact direction

The order, ingredients and short English method are on the same printed front. Reading lasts **3 base seconds**, reduced from 6, before chef pacing is applied. The sheet remains continuous through acceptance, reading and clipping. Both hands pinch its lower corners with nearly neutral wrist frames; the local index bend provides the hook around the paper edge.

The donor keeps the sheet until the chef has secured it, moves the pinch sideways out of the edge, then opens the fingers. Whole skin/nail triangles are checked against the **166 × 234 × 2.2 mm** paper volume. Both chef contacts hit thumb skin before the nail. Ticket ownership and visibility reset for subsequent orders and a new run.

The oil bottle, salt shaker, pepper mill, butter and egg have an explicit thumb-pad/nail-direction regression. This is necessary because an object can avoid penetrating a finger while still being held with the thumbnail on the wrong side. Their thumb preparation was also checked at **41 samples per corrected profile**, with no distal-thumb crossing through the palm or other finger capsules.

### Reach, support and release

A complete shift samples more than 1,000 distinct approaches, held poses, transfers and withdrawals using the actual deformed hand, sleeve and cuff meshes. These samples clear the worktop, board, grill and pan; plate contact stays within the 0.7 mm skin-compression tolerance. Arms retain **0.28 m upper segments and 0.25 m forearms**.

The independent 60 Hz full-shift regression keeps closed held wrists below **90 degrees** relative to their forearms. The elbow solver constrains both the safe sleeve path and the working wrist, rather than allowing a smooth guide to lag into a backwards bend. A minimum shoulder-to-wrist clearance prevents an advancing body from overtaking a reaching hand. Reframing twice within a frame cannot advance the elbow guide twice.

The focused contacts include all five fingertips around real container profiles, the turning stove cylinder and marker, the pepper cap and bolt, whole egg skin/nail triangles against the shell, the supported plate rim, and the actual knife, spatula and spring-tongs handle volumes. A dense cheese regression follows more than 390 actual poses through the lifted-edge entry, carry and edge-first release, checking the thin slice, dish and counter together. Bread, tomato slices and basil have separate fitted contacts and controlled release paths.

Egg pickup, rim tap, shell split and disposal retain continuous position, orientation and object identity. Single-toast tongs pickup and spatula pickup have more time to form a grip; their food-contact events remain unchanged. Returning tongs use the full available return arc instead of a short central burst.

A separate final-source replay advances **16,366 poses at a 0.016-second step**. Its sampled sleeve/cuff vertices have no worktop intrusion. Per-phase held-wrist measurements and exact final-source hashes are recorded in [v23-geometry-review.json](v23-geometry-review.json).

## Visual review

The contact sheet uses **12 final-source poses exported from the game's Three.js graph**, including its real skeletons and camera. CPU Blender renders were inspected for the paper, knob, oil, butter, egg, bread, cheese, pepper cap, spatula, tomato and plate grips. Lighting differs from the browser renderer; these are geometry/framing renders, not browser screenshots.

![Final-source grip and contact review](v23-contact-review.webp)

During development, a continuous 253-frame review replayed the live scene at 60 Hz and sampled it at 12 fps. Import validation checked 344 hand transforms and 1,032 finger joints, with maximum world-position error below 0.001 mm. That sequence preceded the last thumb-facing and secondary-grip refinements; the final-source stills and regression tests cover those refinements. The exporter and CPU renderer are included in `scripts/` for repeatable follow-up inspection.

## Browser checks

The supported cloud browser reported that it could not create WebGL and used the game's **Canvas fallback**. Browser results therefore cover the shared simulation, HUD, controls, layout and Studio contract; they do not certify the appearance or frame rate of live WebGL.

- **11 layout checks passed**, with zero horizontal or vertical page overflow. Hosted UI covers portrait, landscape and square capture ratios at 360 × 640, 844 × 390 and 1280 × 800. Creator UI adds portrait checks at 360 × 640 and 1280 × 800.
- The browser loaded the final runtime module `index-Bgj3VtnT.js`, belonging to build `131050e730fac14fb7b4`.
- The complete browser shift reached **283/300**, delivered all three dishes and issued the Hosted stop request after the final hold.
- Clicking the actual **Next day** button started **Day 2**, reset score and delivered dishes to **0**, and hid the ending button. Pause then changed the accessible state to “Taking a little break.” The enabled ending button measured **165.59 × 44 CSS px** and fit entirely within the 360 × 640 stage.

The fixture retained its earlier settings during an unconfirmed seed-field edit, so this browser run is not used to assert a particular seed increment. The deterministic seed audit is separate. Exact observed bounds and before/after state are in [v23-browser-results.json](v23-browser-results.json).

## Practical limits

No mobile-GPU FPS measurement or production SimVerse import/capture was performed. The Studio check uses the repository's authored registration/capture-contract fixture; recorder behavior is covered by integration tests. Contact tests provide sampled regression evidence, not a proof for every possible future asset, animation, device or parameter combination.
