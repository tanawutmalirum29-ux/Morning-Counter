> Latest release evidence: [Morning Counter 2.4 results](V24-RESULTS.md). The records below are historical.

# Verification records

## Current v2 verification

The current architecture, release gates and evidence limits are documented in [Release v2](../RELEASE-V2.md). Run the full test/build suite against the final integrated source. The new procedural scene and café tests validate the live model graph and contacts; the English/fallback/viewport tests cover the capture presentation. Their results must be reported separately from GPU rendering and real-device performance.

The records below describe **v1**. Their 42-test count, 292/300 takes, audio measurements, earlier GLB checks and old fallback backgrounds are historical observations, not v2 acceptance results. Existing seed CSV/JSON snapshots also need regeneration before being cited as current v2 timings.

## Historical v1 simulation verification

Run `node --test tests/simulation.test.js` for the gameplay contract tests, and
`node scripts/run-seed-audit.mjs` to regenerate the adjacent CSV and JSON.

The audit completes 12 distinct seeds in standard mode, the same 12 seeds in rush
mode, one obstructed-grip/blocked-route shift, and one shift with every order
expired. The recorded scores and timings come from the live simulation. They are
not invented targets. The uneven frame sequence also crosses contact boundaries.

The machine-readable results retain customer/order/plate identity, individual
score components, acceptance/handoff/delivery times, food doneness, deadline
outcomes, retries, and the final hold. Successful orders stop their deadlines when
their plates touch the pass. They may reach the customer later; late handoff itself
earns zero. Both achieved and missed daily goals are represented in rush mode.

The automated tests additionally compare 60 fps stepping with a single 999-second
step, exercise pause/restart, check two-sided toast browning and six tomato cuts,
verify authored egg-support frames, and assert that the server touches a plate
only after the chef has released it onto the pass.

These artifacts verify game logic. Browser usability, contact appearance,
recording playback, audio perception, and physical-device performance require
separate checks. The engine's 3-second final hold uses simulation time. A host
which accelerates gameplay must leave the final hold at real-time speed or delay
capture termination for the remaining real-time hold.

## Observed standalone browser recording

During integration QA on 2026-12-04, a complete standalone shift at 4× gameplay
speed finished with **292/300 points** and **three delivered dishes**. Recording
stopped automatically after the closing hold. The resulting file reported a
duration of **51.2099 seconds** and dimensions of **720 × 1280**. It played in the
browser's HTML video element, whose media-error value was `null`.

Independent inspection identified VP9 video and stereo Opus audio in this first
MP4 file. Because that generic MP4 combination is less portable than explicit
H.264/AAC, the recorder now prefers explicit H.264/AAC MP4, then VP9/Opus WebM,
VP8/Opus WebM, generic WebM, and generic MP4 last.

A second complete shift after the final HUD and audio-gain adjustments again
delivered three dishes and scored **292/300**. Its actual export was **VP9 WebM**,
**720 × 1280**, with **48 kHz stereo Opus**. The file contained 1,491 video
packets and 846 audio packets; the last audio packet ended at **50.801 seconds**.
Playback advanced in the browser's unmuted HTML video element with
`readyState === 4`. FFmpeg measured **−30.9 dBFS mean** and **−10.4 dBFS peak**,
which confirms non-silent exported audio with no digital clipping in that take.
These figures do not measure perceived audio quality on physical speakers.

Chromium omitted the WebM Duration field, so the final exporter repairs only the
container header after recording. Repairing the full-shift file produced a
finite **50.801000-second** duration; all **37,409,131 encoded cluster bytes**
remained byte-identical. The repaired file decoded fully without FFmpeg warnings.
A fresh browser recording at **0.5×**, including pause/resume, then played with
a finite duration of **14.562099 seconds**, one seekable range ending at that
same time, unmuted playback, and no media error. Paused time and asynchronous
finalization are excluded from the recording duration. A bounded metadata repair
failure preserves the original playable download and reports the limitation.

The browser's WebGL renderer was disabled, so both complete browser shifts ran
in the explicitly labelled **Canvas2D fallback**, using backgrounds rendered
from the supplied Blender café. These observations do not verify the animated
WebGL scene or physical-device performance. Assets, mesh structure, contact
coordinates, and source animation timing were checked separately.

## Responsive and Studio contract checks

The 360 × 800 mobile viewport had no horizontal document overflow. The settings
drawer, start/pause/restart, sound unlock, record, and playback controls remained
usable. Portrait, landscape, and square canvas compositions were exercised;
15 HUD bounds checks across 360 × 640, 640 × 360, and 360 × 360 found no text
outside the frame or overlapping text bounds. These are layout checks, not
physical-device measurements.

The development-only `tests/browser-harness.html` supplied the documented Studio
registration contract. It observed the actual canvas, all nine creator controls,
the persistent AudioContext, and the capture stream. Hiding/restoring creator UI,
prepared launch, current-state launch, pause, and inside-game sound unlock were
exercised in the iframe. Production SimVerse Studio itself was not accessed for
this check. The harness is excluded from `dist/`.

## Automated gates

`npm test` passes **42/42 tests**; `npm run build` and `npm run check` also pass.
The package validator checks
local JavaScript/CSS references, bundled font and image resources, the enabled
root manifest, model anchors, the two embedded ticket faces, asset size limits,
and the SHA-256 precache manifest. GitHub Actions repeats these checks and
verifies that the committed `dist/` matches a fresh build.
