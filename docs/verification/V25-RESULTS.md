# Morning Counter 2.5 verification

Verification session: **5 December 2026, Asia/Bangkok**. Starting revision: `3b80e21e80d7bb8c9afabb5834c73844cc7857e5`.

This release addresses the bent wrists during butter and bread pickup. Verification covers the actual hand surfaces and food contacts, chronological camera/arm motion, the continuous wrist skin, game packaging and browser behavior. The offline images are geometry evidence, not WebGL screenshots or mobile frame-rate measurements.

## Final integration

The final offline build is **`5a5855976e4a500d9b4a`**.

| Check | Result |
| --- | --- |
| Final `npm test` | **167 passed, 0 failed, 0 skipped** |
| `npm run build` | Vite build, offline generation and package validation passed |
| Offline snapshot | **25 assets**, all SHA-256 digests matched; **1,807,409 bytes** |
| Complete Studio runtime | **27 files**, approximately **1.73 MiB** |
| Deterministic seed/fault audit | **28 completed shifts**, all invariants passed |
| Standard chronological anatomy | **16,056 frames** at 60 Hz |
| Rush chronological anatomy | **7,933 frames** at 30 Hz |
| Continuous final visual capture | **118 scene frames**, 12 captures/second from a 60 Hz replay |
| Full-hand butter framing | **226 held frames per screen ratio**, all three menus |

The seed/fault audit retains its expected challenge outcomes: 22 scenarios reach the score target and 6 miss it. Completion, expiry, delivery, retry and duplicate-scoring invariants all pass. The release does not change action durations or simulation timing. Results: [JSON](v25-seed-audit.json) and [CSV](v25-seed-audit.csv).

## Wrist posture

The previous butter and bread contact frames pointed almost sideways across the counter. Their worst formed pinches approached 71 degrees even though they passed the former global no-backwards guard. An independent fixed-length-arm calculation found that even an unrestricted elbow placement could only reduce those two worst poses to roughly 69 degrees. The contact direction needed to change.

The new butter grasp approaches from the chef-facing side. During the longer transfer to the grill, the real pat and its contact frame turn together. Bread is pinched at the near corner; a 2 mm contact adjustment clears its real rounded crust, including the flipped slice used for sandwich assembly.

The following angles are between the hand's metacarpal direction and the elbow-to-wrist direction. They describe this rig's posture; they are not medical joint-limit claims.

| Formed pinch, all three menus | Previous standard replay | Final standard, 60 Hz | Final rush, 30 Hz |
| --- | ---: | ---: | ---: |
| Butter | 71.044° | **34.494°** | **34.409°** |
| Bread, including assembly | 70.719° | **39.768°** | **38.334°** |

The final complete butter motion, including open approach and release, stays at or below **50.000°**. Bread stays at or below **54.329°** in the standard replay and **54.279°** in rush. The regression now uses a 45-degree envelope for formed butter/bread pinches and a 60-degree envelope across their complete visible motions. This is more demanding than merely avoiding a backwards wrist.

The same replay found:

- No sampled wrist or sleeve intrusion into the worktop, board, grill or pan rim.
- No shoulder reach deficit.
- No low working hand compensated by an elbow raised above its shoulder.
- Maximum numerical error in the fixed 28 cm / 25 cm arm lengths: **3.33 × 10⁻¹⁶ m**.

The reports retain per-phase maxima, actual poses and SHA-256 hashes of every runtime JavaScript source. Both sets of hashes match the final source: [standard](v25-anatomy-standard-60.json) and [rush](v25-anatomy-rush-30.json).

## Actual contacts through pickup and release

`tests/ingredient-grasps.test.js` advances the real body, camera and arm scene at 60 Hz and inspects the deformed skin and nails at 30 Hz. It covers all seven butter, toast-loading and sandwich-assembly actions, all four bread slices, remaining stock, source supports and the open approach/release intervals.

The test checks real ingredient geometry rather than hand/object origins. It requires the loaded thumb and index to remain within 0.8 mm of their supporting contacts, limits soft skin contact to the existing 0.7 mm tolerance, checks the source basket/dish separately, and requires the thumbnail to face away from the contact. These small geometric tolerances are regression allowances, not acceptance of visible crossings.

The lower chef-facing basket lip gives the final slice an accessible edge. The rear wall and base still support the stock. Both toast loading and sandwich assembly use the corrected contact fit. On release, the hand slips outward from the supported corner before lifting and opening.

Cheese pickup receives a separate small correction: its empty, pre-shaped hand may relax while the body approaches. Exact contact orientation is restored before the fingers enter the lifted edge. Its existing dense slice and source-dish contact test continues to pass.

## Wrist surface and camera framing

`tests/wrist-surface.test.js` follows the actual render triangles through ingredient and tool grasps. The new skin bridge remains outward-facing through the sampled approaches, holds and releases. Duplicate ring endpoints have identical normals. The old short inner fold is replaced by a continuous curve joining the palm and the same cuff position.

Final visual review also found that the long butter carry could leave the portrait frame. The chef's gaze now eases closer to the active butter contact before pickup and returns to broader station framing after release. This changes the view direction without changing the arm's body or contact solve.

`tests/ingredient-framing.test.js` projects every distinct real hand, nail and carried-butter render vertex across portrait, square and landscape views. It verifies 226 held frames in each ratio across all three menus. A controlled comparison restoring only the old gaze allowance fails the observed bug: the intermediate cheese carry reaches normalized X **−1.17762**, outside the −1 screen boundary. The final version reaches **−0.63668**, leaving approximately **18.2% of the viewport width** to the nearest edge. The final tomato carry also stays inside. The largest camera rotation step is identical in that controlled before/after comparison.

Framing evidence: [v25-framing-review.json](v25-framing-review.json).

## Continuous visual proof

The final review follows the complete cheese-menu butter and two-slice toast sequence with its actual scene history. It captures the real object transforms, hand bones, thumbnails and deforming wrist mesh. All 118 captured frames pass import validation before rendering; 59 evenly spaced frames are rendered.

Validation checks 114 visible hand transforms, 342 finger-joint probes, 114 thumbnail frames and 342 wrist-surface probes. Maximum world-space import error is **0.000269 mm**, with zero recorded thumbnail normal-angle error. The final gallery shows pickup, carry, release and two separate toast slots using that same sequence.

![Continuous butter and bread grasp review](v25-grasp-review.webp)

Source hashes, selected frames and validation results: [v25-motion-review.json](v25-motion-review.json).

## Browser verification and practical limits

The packaged game registered a 720 × 1280 canvas, all nine Studio controls and its audio context/stream. Hosted portrait at **360 × 640** and landscape at **844 × 390** both reported zero page overflow and a canvas fitting its stage. A browser shift served all three dishes and completed with a score of **283**. The recording contract requested stop after its final hold; the visible Next day control then started **Day 2** with score and served-dish counters reset to zero.

The cloud browser cannot create a WebGL context, so these browser interactions exercise the game's Canvas fallback. The 3D animation review uses the actual shared Three.js scene rendered offline. This verification does not measure 3D frame rate on the user's phone or tablet, and audio registration is not an audio-quality measurement. The full browser lifecycle exercise preceded the final camera-only adjustment. A subsequent reload confirmed the final `index-EW3e-lAM.js` bundle, all nine Studio controls, the ready screen and zero portrait overflow. The final source's gaze change is covered by the three-ratio geometry regression and final continuous 3D render.
