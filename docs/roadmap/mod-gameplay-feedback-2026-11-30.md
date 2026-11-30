# Mod gameplay feedback and original map choice

- Camera shows its current subject and preserves a full tour dwell interval after manual camera movement. Interior and treatment subjects are excluded.
- Computer and autoplay recruitment use a hysteresis buffer of five/two carriers above the engine reserve. This is an engineering balance choice, not original AI fidelity; tune after long-run tests. Sites already scheduled for demolition do not occupy the AI construction quota.
- Peaceful claims can redeem up to fifty banked intervals per click, with one persistence write. Combat claims remain one per kill. HUD shows ready rewards and active/offline progress bars. Existing profile schema and award frequency remain unchanged.
- Free-choice original maps can use any selected available faction; fixed and mixed slots preserve prior restrictions. Empty stack records no longer reject otherwise valid maps. Direct importer rejects malformed garrison records. No original assets or scripts added.
- Minimap palette lookup is cached per raster, preserving pixel semantics. No measured speedup claimed.
- Source regression tests added; run Bun and browser acceptance, particularly AI recovery and recruitment, before release. No runtime evidence in the connector environment.
