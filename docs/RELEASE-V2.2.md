# Morning Counter 2.2

This release addresses the physical interactions and presentation in the supplied gameplay recording: held tickets, hands crossing cookware, overextended arms, stacked bread on the grill, facial geometry, intrusive overlays and the missing next-day action.

## Receive, read, then clip

One physical paper starts between the customer's thumb and index finger. The chef takes the opposite edge, the customer releases at the acceptance event, and the second chef hand joins afterward. The chef turns the paper to its English recipe, reads while holding it, turns it frontward and clips it to the rail. The paper does not teleport between those phases. The reading pose places fingertips beside the heading so the method remains visible.

The recipe panel that previously covered the center of the screen is removed. The closer reading camera and larger physical print provide the instructions. The order clock still starts at handoff and continues while reading. The same paper trajectory drives WebGL and Canvas fallback.

## Arms, tools and surfaces

The chef uses a 28 cm upper arm and 25 cm forearm. The previous implementation solved one shoulder position but stretched the visible upper sleeve to a more distant camera shoulder. The new arm segments retain their actual lengths. A camera reach constraint keeps the viewpoint and shoulders near the current chef contacts; it moves neither the held object nor the server's camera target.

Pickup and release paths lift clear of the worktop before traveling. Grip geometry is specific to the oil bottle, salt shaker, pepper mill, paper, bread and utensils. Tool handles sit above their working blades. Butter releases above the hot surface; the ingredient falls the final short distance while the hand withdraws. Egg pickup, cracking, separation and shell disposal share the same continuous physical objects.

Finished plates are pinched at their outer rims above the board, pass and table. The actual plate undersides keep the original support heights. New plates come from the visible stack. Ingredients sit within their bowls and dishes instead of crossing the inner surface.

The chef looks toward ingredient pickup and tool return locations, including the plate stack, shell bowl and tongs. The server's independent movement cannot pan, zoom or retarget that viewpoint. Ready and paused scenes remain still.

## Two grill slots, two slices

Grilled cheese starts as two loose slices in separate grill slots. The chef places and flips each slice independently, adds cheddar to the open lower slice, finishes toasting, and lifts the slices off the heat. The second slice rests on the board before the chef assembles and cuts the sandwich.

Each slice has its own location, current side, heat contact and accumulated doneness. Airborne slices stop cooking. Cheese begins melting only after its contact with the hot lower slice. Scoring checks every actual side rather than hiding an uneven slice inside an average. The oil spout sweeps across the usable cooking surface and the film spreads across both grill slots.

Tomato garnish picks up the three real basil leaves as a bundle after returning the pepper mill. It carries them together and places them one by one. The pot does not regain already-picked leaves if an order expires during that action.

Exact durations, contacts, balance changes and deterministic results are in [the simulation report](release-v22-simulation.md).

## Customers and service

All four characters have revised heads, jaw shapes, eyes, eyelids, brows and hairlines. The forehead stays exposed and the eyes follow the face surface instead of intersecting the hair cap. Subtle blinks and distinct hairstyles add variation. Closed cloth shoulders replace skin bulges at the shirt seams.

The waiting customer steps closer to the counter and leans forward to offer the ticket within both people's reach. The withdrawing hand rises above the counter edge before lowering. The server curls its fingers around the plate rim, approaches each table above its surface and withdraws clear of it. Existing shared routes, seating and concurrent service remain in use.

## A quieter screen and the next morning

The active task now appears in one compact upper-right cue. The duplicate on-screen timer, order fraction, live score, cooking bar, background-service line and bottom slogan are removed. The real desk clock remains. The compact ending shows the day and result.

A real, keyboard-accessible **Next day** button is available inside the game in standalone and Hosted UI. It advances the day and seed, resets food ownership and audio activity, and starts the next shift. Ordinary restart preserves the current day and seed. Next day waits for the three-second ending hold and for the current recording to finish; completed-shift restart shortcuts use the same guard. A smaller displayed stage reserves sufficient space for the actual touch control.

Game, physical labels, recipe, status and next-day text remain English. The creator panel outside the game remains Thai.

## Validation and limits

See [V22-RESULTS.md](verification/V22-RESULTS.md) for final integration measurements, browser checks and their exact scope. The procedural scene is inspected from exported live Three.js geometry, contacts, skeletons and camera poses. CPU Blender renders verify geometry and framing; their lighting and timing do not stand in for browser WebGL.

The review browser cannot create a WebGL context, so its full-shift, layout, capture-contract and next-day checks use the actual Canvas fallback. Real mobile GPU performance and production SimVerse import/capture remain separate environments. No physical-device FPS claim is made.
