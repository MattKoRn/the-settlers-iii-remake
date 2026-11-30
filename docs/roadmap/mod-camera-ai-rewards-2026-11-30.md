# Camera, AI and reward safety follow-up

Successful manual commands pause own AI for ten simulation seconds. Camera reselects targets four times per second, tracks in-between walking poses, and excludes medical transfers. AI waits for active barracks, avoids nearby defensive retarget resets and may construct a healer when two soldiers are wounded. Banked rewards are only consumed when an upgrade is actually awarded; random upper-bound samples select the final eligible upgrade.

Verification required: Bun unit suite, browser progression and original map setup acceptance, long AI-versus-AI run. Source-only implementation; no execution evidence claimed.
