# Mod stability and performance follow-up

- Auto-camera prefers moving or working civilians over idle soldiers, but still prioritizes battles and marching troops.
- Autoplay and computer players use the same military policy: attack thresholds count deployable troops rather than indispensable guards and patients. Existing visible assaults can still receive reinforcements.
- AI map searches retain bounded top candidates and choose a reachable scout target without sorting all candidates. Distance and coordinate tie-breakers are unchanged.
- Progression records earned time before periodic profile persistence, handles floating-point boundary error and rejects invalid fractional reward samples. Existing caps and save format remain unchanged.
- The optional 2x xBRZ path fits the existing output pixel budget on large displays and avoids redundant backing-store allocations. This reduces input sampling resolution on oversized screens; it is not replacement HD artwork.
- Direct original-map imports reject inconsistent layer sizes and duplicate supported player slots. Mixed-civilization rules, unsupported mission triggers, ships, trade, missing content and redistribution evidence remain separate Gold roadmap work. No original binaries or assets are added.

Verification: source changes and regression cases only. Run Bun unit tests, typecheck, browser progression/graphics acceptance, benchmark and long AI-vs-AI sessions on an actual checkout. No runtime or performance claim is made.
