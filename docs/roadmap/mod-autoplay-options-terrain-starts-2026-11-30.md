# Autoplay options, terrain-only starts and safe smoothing

- Economy-only automation is opt-in and preserves existing full-autoplay default. It issues no military policy orders; existing recruitment settings and orders are not cancelled. Resume auto ends the existing manual grace period.
- Auto-claim is opt-in and persists with the existing profile. Settlement/victory claims use existing earned time, 50 per batch, without changing combat or offline reward rules.
- AI ignores shortages on suspended buildings, counts only unsuspended future births and recognizes exhausted gems/sulfur mines.
- Terrain-only original maps with no entity/stack records can use normal remake starts near original coordinates, with minimum separation. Translated objectives are refused. Original starting-resource fidelity is not implied.
- Enhanced mode enlarges isolated cached atlas frames at zoom >= 1.5, avoiding adjacent-frame sampling. Cache limited to 8 MiB and released on disabling enhancement or replacing assets. Original mode unchanged. Visual testing required.
- Tests added; no local Bun/browser execution or real Gold validation. This is not a full original game import.

- Camera Tour/Follow preference is persisted (Tour remains default). Follow retains the subject until a higher-priority event or invalid subject; manual Next view remains available. Enhanced player-color masks use the same filtering as their body frames.
