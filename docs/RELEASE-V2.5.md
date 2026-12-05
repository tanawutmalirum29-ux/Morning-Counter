# Morning Counter 2.5

This release addresses the visibly bent wrists when taking butter and bread. The change follows the supplied recording and a continuous replay of the real chef, camera and fixed-length arm rig.

## A grasp aligned with the incoming arm

The earlier butter and bread frames pointed the metacarpals almost sideways across the counter. Moving the elbow could not remove the bend while preserving the arm lengths and exact food contact. Their formed pinches reached about 71 degrees between the hand and forearm during the standard replay.

Butter is now pinched from the chef-facing side. The index and thumb retain their calibrated contact with the pat. During the longer move to the grill, the pat and its gripping hand turn together after pickup and settle before release, rather than holding a sideways wrist throughout the transfer.

Bread is taken at the near corner, with a contact fit shared by the two-slot toast sequence and sandwich assembly. The contact is adjusted to keep the thumb outside the actual rounded crust. The basket has a lower front lip so the lowest slice can be reached without passing the finger through the woven front wall. Its base, stock heights and rear wall remain physical supports.

## Approach and release are part of the action

The empty hand may settle into its grasp while approaching the ingredient. The exact loaded contact takes over before carrying. Once the ingredient is supported, the fingers slip clear before opening and the wrist relaxes on the return path.

The same review found a separate empty-hand issue during cheese pickup: the fingers were already shaped for an edge pinch while the body was still approaching. That unloaded interval now permits a relaxed wrist and blends to the existing exact contact before the pads enter the lifted edge.

The chef also looks more closely at the held butter during the long move to the grill. This focus eases in before pickup and out after release, keeping the grasp inside the portrait view while preserving the body and arm solve.

## A smoother wrist surface

The old skin bridge folded inward on the inside of a bent wrist. A continuous curve now starts within the palm and meets the same cuff endpoint without that short fold. Matching normals at the joined edge remove the moving lighting seam. The change adds 100 wrist vertices per arm while preserving the hand skeleton, contact positions and arm lengths.

A separate render-geometry regression follows the real wrist triangles through ingredient and tool actions, including their open approach and release. It checks outward-facing surfaces and a continuous seam, in addition to the existing collision and limb-length checks.

## Verification

The chronological motion regression now applies tighter posture envelopes to butter and bread across all three menus. Separate dense surface checks follow the real deformed skin, nails, ingredients and supports through approach, contact and release; a nearby object origin alone is not counted as a successful grasp.

See [V25-RESULTS.md](verification/V25-RESULTS.md) for final measurements, automated checks, source hashes, visual evidence and the limits of browser verification.
