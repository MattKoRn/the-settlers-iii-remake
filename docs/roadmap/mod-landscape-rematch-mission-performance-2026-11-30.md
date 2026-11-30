# Landscape rematch and large-match polish

- Explicit landscape rematch allows decoded mixed-civilization maps to be reused with a chosen single faction, original terrain/start positions and normal remake starts. It ignores scenario units/buildings/stocks/scripts/teams and is not a faithful mixed-civilization port. Separate content identity preserves palette slots.
- Reuse player-defeated condition results within one mission pass; current actions cannot change military buildings. AI skips unaffordable construction placement/frontier checks and avoids max-rank promotion orders.
- Offline interval accounting uses integer milliseconds. Existing reward rates/caps unchanged. Difficulty invalid values normalize to Standard.
- Manual camera pin status displayed; running frames no longer serialize the static-scene cache key. Enhanced mode smooths terrain beyond cached raster scale. Mission-trigger count invalidates terrain inputs after reveals.
- Unit regression cases added; CI runs unavailable and local Bun/checkout unavailable. No FPS or original game fidelity claims.
