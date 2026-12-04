# Morning Counter 2.3

This release rebuilds the chef's physical grips in response to the supplied gameplay recording. It covers receiving a paper, reading, turning a stove knob, lifting and pouring containers, pinching ingredients, cracking an egg, using utensils, and supporting a plate.

## A real pinch for the order

The order, ingredients and short English method are printed on one face of the same physical sheet. The chef takes its lower edge, brings it up to read and clips it to the rail. Reading has a **3-second base duration**, reduced from 6 seconds. The paper no longer makes a half-turn merely to reveal the method.

The customer's thumb and index finger hold the edge. At handoff, the chef secures the sheet before the customer moves the pinch sideways clear of the paper and opens the fingers. The chef uses opposed thumb/index pads, with the other fingers relaxed outside the printed method. The same paper pose drives the Canvas fallback.

## Hands shaped for the object

The new hand rig uses a shaped palm and continuous tapered finger skin across each joint. The fingers have separate joint bends, rounded contact pads and nails. Left and right hands share a mirrored anatomical convention: fingers point forward from the palm, nails face the back of the hand, and thumbs remain on their appropriate sides.

Container and utensil grips are fitted to their real geometry. The oil bottle, salt shaker and pepper mill keep the thumb toward the neck during pickup. The same hand rotates with the object during pouring or seasoning. Knife, turner and tongs poses place the thumb toward the working end and curl the fingers around the handle.

Small ingredients use precision poses appropriate to their widths. The egg uses a cupped hand around its shell, followed by two matching cups for the split halves. A plate is supported at its outer rim. Contact checks use the posed skin and nails, including whole triangles where a point-only check could miss a curved finger crossing a thin surface.

## Reach, close, use, release

The wrist turns toward the required grip during the approach; fingers close near contact. On release, thumb and index pads separate while the wrist is still controlled, and the hand withdraws before returning to its resting orientation. Spare fingers can remain gathered during release so they do not open through a plate, board or appliance.

The stove has a physically turning knob with a matching marker. The heat event occurs during that turn. Egg pickup, rim contact, shell separation, falling contents and disposal retain the same objects throughout the action. Ingredient placement includes a short final settle after the pads release.

The arm solver retains a **28 cm upper arm and 25 cm forearm**. Its elbow guide respects the side of the body and the working wrist, checks the full tapered sleeves against the worktop and cookware, and preserves continuity when the hand-forward direction approaches an IK singularity. Reframing the camera in the same frame cannot advance the elbow twice. Free-hand path endpoints are retained during a contact cycle so camera motion does not drag their control points.

## Verification

Final commands, measurements, browser checks and visual-review scope are recorded in [V23-RESULTS.md](verification/V23-RESULTS.md). The repository includes a continuous motion exporter and CPU renderer for inspecting the actual scene transforms and skeleton poses. That geometry review is separate from a measurement of real-device WebGL performance.
