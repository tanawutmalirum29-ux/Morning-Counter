# Morning Counter 2.4 verification

Verification session: **5 December 2026, Asia/Bangkok**. Starting revision: `00477c8cf09e289621cff170cf02e59b2ca350cd`.

This release addresses the supplied recording of the reversed bottle thumb, abrupt elbows, inverted egg halves and bowls exposing the counter. The verification distinguishes contact geometry, chronological scene motion, offline visual review and browser behavior. CPU renders are not WebGL screenshots or mobile frame-rate measurements.

## Final integration checks

The final offline build is **`5ff05a0a52125d90229a`**.

| Check | Result |
| --- | --- |
| Final `npm test` | **164 passed, 0 failed, 0 skipped** |
| `npm run build` | Vite, offline generation and package validation passed |
| Offline snapshot | **25 assets**, matching SHA-256 digests; **1,791,105 bytes** |
| Complete Studio runtime | **27 files**, approximately **1.72 MiB** |
| `git diff --check` | Passed |
| Deterministic seed/fault audit | **28 complete shifts**, all invariants passed |
| Chronological anatomy | **23,989 frames** across standard 60 Hz and rush 30 Hz |

## What changed and what the checks measure

### Paper and the new hand skeleton

Reading lasts **1.4 base seconds**, down from 3, before the existing chef pace is applied. The same paper moves from the customer's pinch to the chef's two hands, then to the rail. The offer is 10 cm higher and the rail 7 cm higher to improve wrist alignment. The existing actual-surface paper tests follow the complete handover and clipping sequence.

The thumb now has a metacarpal, MCP and IP chain with an oblique anatomical bind frame. Opposition and the two pad-side flexion joints have separate bounded coordinates. The tests check bone lengths, intermediate configurations, thumb-to-finger clearance, real pad contact and nail direction. They do not merely check that an object origin lies near a hand.

`tests/grasp-transitions.test.js` follows oil, salt and pepper before ownership, during closure, through transfer and after release. The test samples actual deformed skin and nails against the bottle profiles. It also checks the real tongs steel through pickup, spring squeeze and final release, with dense samples at the short entry and exit intervals. Its 0.7 mm soft-contact tolerance is a geometric regression allowance, not permission for visible crossings.

Utensil rests face their handles toward the chef. Bottle entry and release follow an outside route, plate entry comes from outside its rim, and the tongs release ends nearby instead of racing back to the torso. Tomato placement and knife pickup are sequential. These are changes to the authored motion and physical objects, rather than collision checks that hide a hand or replace a held object.

### Arms, wrists and the moving shoulder frame

The upper arm remains **28 cm** and the forearm **25 cm**. Head direction no longer reverses the shoulder frame. Forearm axial rotation does not select the elbow bend side. Profiled sleeves, rounded cuffs and a changing wrist surface connect the rig to the hand.

The chronological audit in `scripts/audit-chef-anatomy.mjs` advances the real simulation, camera, reach fitter and arm solver. It records fixed-length error, body reach, worktop clearance, low-hand elbow height, held-wrist angles and motion between consecutive frames. Reframing within a single frame cannot advance the solver twice. Explicit wrist freedom is granted only before contact or after release; a closed contact keeps its authored quaternion.

The final solver transports the previous bend plane with the moving shoulder–wrist axis, so body translation does not consume the elbow's swivel-speed budget. A consistent **1.60 m working eye height** leaves room for the elbow below the shoulder. The earlier low working posture created disconnected feasible bend branches during raised tool carries. Paper framing and the service-independent camera behavior are preserved.

The empty knob approach keeps explicit wrist freedom until its contact orientation settles. The final regression checks this open approach as well as loaded grips; a held-only gate had missed the original backward open wrist.

| Final-source measurement | Standard, seed 29, 60 Hz | Rush, seed 29, 30 Hz |
| --- | ---: | ---: |
| Chronological frames | 16,056 | 7,933 |
| Held-hand samples | 9,219 | 4,553 |
| Maximum held wrist angle | 83.621° | 82.772° |
| Maximum open-knob approach angle | 76.288° | 74.653° |
| Maximum over all unheld poses | 86.852° | 86.761° |
| Elbow motion beyond wrist/shoulder movement | 1.330 m/s | 1.292 m/s |
| Shoulder reach deficit | 0 | 0 |
| Sampled sleeve/wrist worktop intrusion | 0 | 0 |
| Low-hand elbows above the shoulder | 0 | 0 |
| Maximum numerical limb-length error | 3.33 × 10⁻¹⁶ m | 3.33 × 10⁻¹⁶ m |
| Completed shift; audit failures | Yes; none | Yes; none |

Both reports retain all per-phase held/unheld maxima and their actual frames, the largest camera/wrist/elbow changes, and SHA-256 hashes of every runtime source file. Those hashes match the final source: [standard 60 Hz](v24-anatomy-standard-60.json) and [rush 30 Hz](v24-anatomy-rush-30.json). The guard is not a claim that every held pose is neutral: for example, the maximum recorded oil grip is 48.561°, while the highest held angle is a brief stove-control closure.

### Egg halves, bowl support and release

The shell halves are clipped from the intact egg mesh, retain the correct convex poles, and have inward membrane normals and a real rim. Their openings face each other and tip downward during separation. This corrects the reversed `)(` silhouette.

The egg, shell and tomato bowls have correctly wound walls, solid floors and a real supporting foot. The foot minimum is **0.9504 m**, above the **0.9500 m** countertop. The former apparent sinking included inside-out ceramic faces, which let the wood show through when the viewpoint changed.

The egg prep bowl is **17.85 cm** across. A **13.8-degree pickup tilt** levels once the egg clears the bowl, before the second hand joins. The new cup grip exposes approximately **54.9% of each shell's front-facing surface** at full opening. Whole-skin tests and triangle-edge raycasts check the pickup against the ceramic; a thin bowl wall cannot evade the test just by falling between sampled vertices.

Disposal holds each half above the bowl, releases it under gravity onto measured ceramic support, then withdraws the hands outward. Final live-scene samples at progress .38, .50, .58, .68, .85, .86, .87, .88, .90 and .96 found no hand-to-hand, hand-to-bowl, shell-to-bowl or own-hand shell intersections. Continuous release and speed regressions cover the intervening path.

Both appliance knobs now sit **28 mm beyond their housing front**, with visible mounting bezels and spindles. The original grip contacts and dial rotation are retained. This gives the wrapped thumb room behind the dial instead of asking it to pass into the appliance.

## Simulation and difficulty

The final deterministic audit completes **28 shifts** with no invariant failures: **22 reach their target and 6 miss** under the intended difficulty/fault conditions. Normal seeds all finish and reach their targets. Expired orders earn zero; scoring and delivery are not duplicated; the closing hold waits for service completion. Results are in [JSON](v24-seed-audit.json) and [CSV](v24-seed-audit.csv).

The new seasoning and knife paths add authored handling time. Rush receives only the net added duration after the shorter reading action: 1.2 base seconds for egg/cheese and 3.4 for tomato, scaled by chef pace. A separate comparison against the starting revision used 12 fixed rush seeds and reproduced their previous scores and outcomes. Heat, placement variation and expiry remain active. This prevents the hand fixes from silently making the existing challenge harder.

## Visual review

The contact sheet contains **18 inspected poses** from the actual scene: reading, clipping, stove control, oil, butter, whole egg, shell opening/disposal, bread, tongs, turner, plate, cheese, knife, tomato, pepper, basil and salt. These are CPU renders of the real graph at the real camera, with 24 samples and 65% output resolution.

![Hand, arm and prop contact review](v24-contact-review.webp)

[The visual metadata](v24-visual-review.json) retains each selection, actual progress, camera, image hash and source hashes. Early batches preceded the final empty-knob wrist-freedom timing correction; later batches followed it. That change affects only the approach, while the selected knob still is held contact at progress .60. The record identifies this distinction instead of assigning a later hash to an earlier export.

The continuous review separately replays the **final source at 60 Hz**, exports **234 samples at 12 fps**, and renders **117 of them at a stride of two** for consecutive-frame inspection. It covers the complete paper-to-egg sequence. The importer validated **304 visible hand transforms, 912 finger-joint positions, 304 thumbnail frames and 912 changing wrist-surface probes** across all 234 samples. Maximum imported world-position error was **0.000239 mm**, with no thumbnail-normal angular difference detected.

The inspected stove/oil, paper, butter and egg sequences show coherent object ownership and no visible backward wrist, inverted shell, crossed hand or contact discontinuity in the reviewed frames. [The continuous-review record](v24-motion-review.json) preserves sampling rates, validation counts, source hashes and findings. The offline sample rate does not measure the game's playback frame rate.

The three packaged Canvas fallback backgrounds and projected anchors were regenerated together from the final static scene, including the corrected bowls, control mounts, order rail and utensil rests.

## Browser checks

The supported cloud browser used the **Canvas fallback** because WebGL was unavailable. It loaded the final packaged runtime module **`index-CV5k9Edl.js`**, belonging to build `5ff05a0a52125d90229a`. These checks exercise the shared simulation, controls, layout and Studio contract, not live 3D appearance or GPU speed.

- Hosted portrait at **360 × 640** and landscape at **844 × 390** both fit with **zero horizontal and vertical page overflow**.
- Seed **29**, normal difficulty, completed with **285/300** and **three of three dishes served**. The fixture observed the current take's stop request after the final hold.
- The enabled **Next day** button measured **165.59 × 44 CSS px**, entirely inside the 360 × 640 stage.
- Activating the real button started **Day 2**, changed the visible Seed from **29 to 30**, reset score and served dishes to **0**, and hid/disabled the ending button. Pause changed the accessible status to “Taking a little break.”
- Pause/resume also worked during the first shift, preserving its earned score and delivered dishes.

The exact observed labels, control values and layout rectangles are saved in [the browser results](v24-browser-results.json). This final run uses the explicitly confirmed seed; it does not inherit the earlier release's unconfirmed field edit.

## Practical limits

Contact and motion checks provide sampled regression evidence for the authored scene; they are not a proof for every future asset or parameter change. No physical phone GPU frame-rate measurement or production SimVerse import/capture is claimed. The Studio browser fixture exercises the repository's registration and capture contract, while recording behavior also has integration tests.
