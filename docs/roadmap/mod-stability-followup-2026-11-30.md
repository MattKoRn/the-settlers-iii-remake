# Mod stability follow-up and original-map sandbox

Implemented own-order-aware military decisions, bounded command groups, no further AI decisions after win/loss, a visible banked-drop counter, fractional offline credit, brief-absence modal suppression, stale-profile-write detection (not an atomic lock), and stable rival seeding from original content identity. Economic and military AI upgrade scaling use their own category averages. Camera recognizes melee/ranged cooldowns and avoids tracking medical transfers as marching targets.

The new-game dialog exposes locally converted maps as experimental sandboxes. Roman/free-choice starts only, one to four players, Roman engineering rules, computer opponents, no original mission or team scripts. Unplaceable starting entities are rejected before replacing the existing settlement. Converted data and catalog identities must match. Player slots are versioned in content identity for checkpoint restoration. The original installation remains local-only.

Validation pending: Bun unit tests, STX browser setup and actual installed Gold map tests. The conversion diagnostics are not fidelity evidence; further campaign and mixed-faction work remains open.

Follow-up: Gold map JSON retains unexecuted mission records, source ownership and accessibility layers; catalog civilization metadata filters known unsupported sandbox starts. The AI skips nonexistent buildings and invalid storage goods, can bootstrap water without fishing, and adds a late meat-production chain. Synthetic sandbox creation/restore and refusal tests were added.
