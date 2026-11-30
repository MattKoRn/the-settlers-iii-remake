# Mod stability and local Gold Edition map inventory

This pass is an implementation change, not an executed fidelity receipt. Camera and autoplay are independent opt-in controls; manual camera navigation temporarily suspends tracking. Active play earns banked upgrade intervals, redeemed by kills, while offline claims carry incomplete intervals across restarts. Combat modifiers are bounded to one quarter through four times base damage; permanent levels remain unbounded. Scout selection avoids interrupting walking troops.

For a legally acquired installation, run `bun scripts/maps.ts --gold-maps "<path to installed Map directory>"` to inventory map identities, decode results, unsupported parts and diagnostics. This is read-only and emits local JSON to stdout. A decode or checksum failure gives a nonzero exit status. It does not establish mission fidelity or convert additional maps into playable browser campaigns. Continue S3-003 through S3-005 and the campaign issues using original edition-specific evidence; do not commit proprietary media or generated local inventories.

Validation required: Bun unit tests (progression, military/scouting, controller), progression browser acceptance, and a real Gold installation inventory. No original execution evidence is claimed.
