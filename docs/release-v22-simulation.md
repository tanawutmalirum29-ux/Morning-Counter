# Morning Counter 2.2 — recipe and simulation verification

Date: 2026-12-04. Machine-readable results: [audit-v22.json](audit-v22.json).

## Result

The deterministic audit completed **288 day simulations with 288 invariant passes and zero assertion failures**. It also verified **192 clean Next day resets** and **36 identical replays** using 1/60-second updates versus one 1,000-second update. Gameplay misses in Rush are valid outcomes, distinct from a failed verification.

An independent check sampled the actual Three.js food bounds at **15 cheese pickup, grill, flip, plate, stage and assembly contacts: all 15 passed**. It confirmed support by the named surfaces, the separation of both loose slices, disabled heat while carried, and continuous melted-cheese thickness at final assembly. A further **four basil contacts passed**, checking that the same three meshes move through one bundle pickup and three individual placements. The saved audit includes these per-contact results and source hashes.

| Difficulty | Days checked | Invariant passes / failures | Daily goals reached / missed | Score range | Mean score | Delivered / expired orders |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Calm | 96 | 96 / 0 | 96 / 0 | 288–289 | 288.51 | 288 / 0 |
| Standard | 96 | 96 / 0 | 96 / 0 | 280–289 | 284.24 | 288 / 0 |
| Rush | 96 | 96 / 0 | 6 / 90 | 84–282 | 161.69 | 169 / 119 |

Each difficulty used starting seeds 1–32 and three consecutive days. Next day increments both the displayed day and seed; the 1/60-second comparison repeats starting seeds 1–4 for all three days and difficulties. Day metadata is a validated positive integer, survives a normal reset, and is included in the audit configuration.


Final source check: all 19 actual food-contact samples were rerun after the final tongs geometry changes and passed. The simulation SHA-256 still matches the 288-day audit, so its 288 / 192 / 36 verification totals are unchanged. Exact final hashes for the simulation, chef kitchen and shared ingredient motion are recorded under `sourceProvenance` in the JSON audit.

## Held ticket before clipping

The sequence is **accept → read in the hands → turn the ticket frontward → clip → heat**. The customer's handoff contact remains at 55% of the 2.2-second acceptance phase. Reading lasts 6 seconds before pace scaling; the recipe back is held from 18% to 90%, or 4.32 seconds at exactly 1× pace. Clipping lasts 1.6 seconds and contacts the rail at 64%.

`ticket.visible` becomes true at acceptance. `ticket.clipped` stays false throughout reading, and `ticket.side` returns to `front` before the clip phase. Pausing freezes both the held ticket and the order deadline. The deadline starts at the original customer-to-chef contact, so reading consumes real order time.

WebGL and Canvas use `sampleTicketPose` and the same donor grip. The handoff donor pose is sampled at acceptance time, avoiding drift when the customer later walks to a chair. Canvas prints the three English recipe steps on the back of that paper and moves the camera toward it; it does not create a second recipe panel.

## Two independent cheese slices

`food.toasts` contains two records for cheese, and one for egg/tomato. Each record owns its location, active side, heat contact, accumulated heat dose and doneness on both sides. Legacy `toastSides` and `toastDose` remain averages for export compatibility. Cooking quality is calculated from each actual slice side, so averaging cannot hide one burned slice and one raw slice.

The left and right grill centers are `[-1.064, 1.005, -0.15]` and `[-0.936, 1.005, -0.15]`. The 111 mm-wide bread meshes have a measured **17 mm clear gap**. A 0.5 mm origin adjustment places the actual crust underside on the grill. The second toasted slice stages on the cutting board at `[0.725, 0.9755, -0.10]` until assembly.

| Cheese phase | Base duration | Physical contacts, as phase fractions |
| --- | ---: | --- |
| `toast_down` | 6.0 s | Pick slice 0 at .12; land at .34. Pick slice 1 at .56; land at .78. |
| `cook_front` | 9.0 s | Both separate slices remain on their own grill slots. |
| `flip_toast` | 5.8 s | Lift slice 0 at .16; land flipped at .32. Lift slice 1 at .62; land flipped at .78. |
| `add_cheese` | 2.8 s | Cheddar touches the open lower slice at .66. |
| `cook_back` | 8.4 s | Both back sides toast; cheddar melts on the lower slice. |
| `toast_plate` | 7.0 s | Slice 0 lifts at .18 and reaches the plate at .38. Slice 1 lifts at .62 and reaches the board at .84. |
| `assemble_cheese` | 3.4 s | The staged top slice lifts at .18 and stacks at .78. |
| `cut_cheese` | 5.0 s | Cut at .45; cheese stretch at .78. |

Durations above are multiplied by the seeded chef pace. Existing single-slice timing stays unchanged: pickup .16/placement .60, flip lift .30/landing .57, plate lift .34/landing .78. Egg transfer retains its fixed 5.5-second authored timeline and 24 fps contact frames.

`toast_picked` transfers ownership from basket to hand. `toast_lifted` removes heat contact during a flip or carry. `toast_flipped` restores heat only at landing. Cheddar begins melting only after `cheese_added` and only while the lower slice touches the grill. The sandwich becomes `plated` only at its assembly contact. Both renderers preserve the same physical food through pickup, grilling, staging, assembly and delivery.

## Other behavior preserved

Oil falls from the held spout during .46–.52, meets its cooking surface at .52 and sweeps across both axes through .66; the film finishes spreading through .72. The pan sweep stays inside the pan floor, while the grill film covers both toast slots. The bottle returns to its original counter position.

Tomato garnish lasts 8 seconds. The right hand finishes returning the pepper before collecting one bundle of the three real basil leaves at .65. Individual leaves then land at .75, .84 and .93, followed by the final garnish contact at .97. `basilPicked` records the whole bundle leaving the pot; `basilLeaves` still counts each leaf that has actually landed. This avoids simultaneous reaches across opposite ends of the counter and preserves all three physical leaves. Egg and cheese keep their 6.2-second seasoning sequence.

The chef and server still advance independently. The chef can accept the next ticket while the previous dish is being delivered. There is one occupied service pass at most, one earned score per successful handoff, persistent plate identity, no delivery after expiry, and immutable scored food snapshots. Closing starts after the final successful server return and retains the complete three-second hold. Expired guests still clear the entrance before the next customer approaches.

Moving the customer closer for a natural ticket handoff slightly lengthens the exit routes. The three expiry reservations are now 9.9, 11.2 and 13.7 seconds, above measured route requirements of 9.7714, 11.0412 and 13.4819 seconds. Physical dish cleanup remains 2.2 seconds; the remaining reservation protects the next arrival. Switching heat off at expiry preserves each slice's actual hand/grill location instead of restoring it to the basket.

Rush uses 44% of the standard menu deadline, adjusted from 40% for the longer held reading and separate bread actions. The audit confirms both successful and missed days without artificial scores or late deliveries. Calm and Standard retain their original menu deadlines.

## Focused checks

Run:

```sh
node --test tests/recipe-flow.test.js tests/fallback-language.test.js tests/simulation.test.js tests/concurrent-service.test.js
```

At this checkpoint, all **45 checks passed**, including held-ticket ordering, separate bread slots and stock ownership, airborne heat suspension, delayed cheese assembly, the one-hand basil bundle and individual leaves, oil coverage, English Canvas text, concurrent service, strict deadlines, pause/reset callbacks and closing behavior. The audit verifies simulation state and deterministic transforms; browser presentation, audio and recorded playback are reviewed separately by the integration pass.
