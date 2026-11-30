# Rival difficulty, progression summary and import regressions

- Three device-local difficulty preferences apply on next new/loaded settlement, not mid-match. Standard retains prior 80-tick/2-site/8-soldier policy and 100% seeded level scaling; Relaxed 120/1/12/70%, Challenging 60/3/6/130%. Own autoplay is unchanged. These are engineering balance choices, not original difficulty settings.
- Permanent upgrade panel shows aggregate levels and capped production count. Existing reward rates, caps and profile key unchanged.
- Restore translated-objective support for terrain-only maps at exact coordinates, allow padded zero stacks, refuse partial scenarios which would previously silently get replacement starts. This deliberately does not infer original start goods.
- Keep nearby fighting soldiers engaged during defensive recall; remote assaults can still be recalled. Minimap reuses raster for repeated same-tick camera changes. Animation clock resets when adopting a new session.
- Increase terrain staging tile size where safe (max 384 CSS pixels, 726 samples including gutter) to reduce clip/composite overhead. Expose isolated sprite memory counters. Existing xBRZ filter retained; no new HD assets.
- Regression tests added, no Bun/browser execution or actual Gold validation.
