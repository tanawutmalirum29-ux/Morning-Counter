# Morning Counter 2.1

This release addresses the recorded gameplay review: the camera must remain with the chef, the next order should begin during service, and egg cracking should feel continuous. It builds on the procedural café, real counter objects, English game and fitted viewport introduced in [v2](RELEASE-V2.md).

## A working counter while service continues

The chef and the single server now have independent schedules. After the chef places and releases a plate on the pass, the chef clears the working area and accepts the next guest. The server picks up that same plate, carries it to the assigned table, places it, and returns. The camera uses only the chef's current task; server movement cannot change its position, target or field of view. A small English service line identifies the outgoing table without replacing the chef's instruction.

Each order owns its live food state, persistent plate and service job. The renderer positions every plate independently, including the original egg/toast and the two cut sandwich halves. Moving on to the next order no longer implies that an earlier plate has already arrived at a table.

The pass has room for one plate. A delayed server can leave one dish queued on the pass while the chef prepares another. If the pass is still occupied, the next finished dish waits on the preparation board; its deadline continues. Scoring occurs once at the pass. The scored food snapshot stays unchanged through cooling and delivery. No successful dish can disappear or be counted twice.

Closing waits for the final service return and then holds the ending for three seconds. Studio completion remains tied to the current take. Ready, pause and restart freeze or reset both schedules together.

## Continuous egg cracking

The supplied recording exposed authored holds and abrupt grip changes, not enough evidence to attribute every hesitation to device frame rate. The previous fall also took too long for the short distance above the pan. The new action uses one continuous wrist-to-object grip and a shorter accelerating fall:

| Action | Fraction of the cracking phase |
|---|---|
| Reach and lift the real egg | 0–0.32 |
| Tap the actual pan rim | 0.32–0.38 |
| Lift and separate the two shell halves | 0.38–0.68 |
| Release the egg and accelerate toward the pan | 0.57–0.62 |
| Spread while remaining supported by the pan | 0.62–0.75 |
| Carry the shells to their disposal bowl | 0.68–0.86 |
| Release and withdraw | 0.86–1 |

The phase lasts 4.4 seconds multiplied by the order's working pace. The simulation crack and pan-contact events occur at 0.38 and 0.62 respectively. The whole shell and its two halves meet at the same boundary, and the existing egg mesh keeps a continuous position and scale at landing. Inner thumb orientation is corrected, and thumb closure follows the reach instead of switching abruptly to a closed grip. The hands and ingredients retain their existing identities.

## Rendering work before and during the shift

Before the ready screen, WebGL asynchronously compiles materials and warms hidden food, hands and geometry. Original visibility and culling flags are restored even if warmup fails. The instance-color buffer for seasoning exists before compilation, so salt does not introduce a new colored-instance shader variant on first use.

During play, raw or paused eggs do not repeatedly upload unchanged vertex colors. Bread no longer alternates between raw and cooked material updates every frame. Salt and pepper colors update only when their type changes; particle transforms continue to animate. Inventory diagnostics are assembled when requested rather than on every animation update. Resizing retains a shadow target unless its resolution actually changes.

These changes remove identifiable first-use and per-frame work. They are not a measured physical-device FPS guarantee.

## Route and recovery details

Guest and server routes use separate central lanes and forward return bends. Sampled complete shifts check person-to-person clearance in addition to tables, chairs, walls and the counter. A guest whose order expires now has time to leave before the next guest enters.

Physical failure cleanup still takes 2.2 seconds even when the departure reservation lasts longer. Its ticket clears at the actual cleanup event, and its discarded plate and food remain absent while other service finishes. The English HUD says "Served" at real table contact and uses "Finishing service" while waiting for remaining work. Creator controls and accessibility status refresh at completion even if the final event lands in the same clock second as the preceding frame.

## Verification and reproduction

Final measurements, browser results and their limits are in [V21-RESULTS.md](verification/V21-RESULTS.md). Previous v2 and v1 records remain historical; they are not presented as new recordings.

```sh
npm ci
npm test
node scripts/run-seed-audit.mjs
npm run build
```

`tests/browser-harness.html` exercises standalone and hosted layouts and the current-take completion contract. Add `?build=1` to exercise the built `dist/` package through the same controls. The review exporter accepts both chef phases and background service phases without replacing the current chef state:

```sh
node scripts/export-review.mjs --output /absolute/path/review \
  --shots 'egg:crack_egg:0.38,egg:crack_egg:0.62,cheese:accept_order:0.55'
```

Optional `--service-scale` and `--seed` arguments reproduce service-pressure cases. Offline review exports the live Three.js graph and uses Blender on CPU. Its lighting differs from browser WebGL. The cloud browser used for this release exposes the Canvas2D fallback; physical phone/tablet GPU performance and production SimVerse Studio import/capture are separate verification environments.
