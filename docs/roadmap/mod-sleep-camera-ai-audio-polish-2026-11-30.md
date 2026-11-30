# Mod camera, sleep, AI and audio polish

- Remove the looping ambient bird playback (preceding commit); original assets remain catalogued locally.
- Camera respects manual clicks for the existing five-second hold, eases to manually selected subjects while running, and tours marching units without interrupting active battle focus.
- Economy-only automation no longer pauses for manually issued thief orders. Suspended workplaces do not reserve a specialist's hammer. Per-decision placement/harvest checks are cached and pioneer frontier selection uses a stable nearest scan rather than allocating and sorting candidates.
- Long visible-tab frame gaps (60 seconds or longer) are treated as offline time, with the existing high-water mark and 600-second reward interval, preserving earned active credit. No simulation catch-up is performed.
- Enhanced terrain smoothing applies to fractional zooms, while native 100% and original mode are unchanged. Validated atlas frames are indexed directly for clothing and shadow layers.
- Gold audio uses the bounded sound-bank reader for all samples, including previously mandatory aliases. Corrupt optional clips are reported without blocking the rest of a valid bank; the required bank header and demo clip checks remain strict.
- Added camera and progression regression tests. Source review only: no Bun/browser runtime or original Gold installation available; playback, FPS, long-running AI balance, and real import remain unverified. No original game parity or redistribution claim.
