# Visibility, faction upgrades and original briefings

- Partition visibility sources by owner once per pass; preserve per-owner iteration and existing fog rules. Retain tick-level terrain bounds invalidation because scripted reveals can update remembered elevation outside normal fog cadence.
- AI avoids dispatching a new surveyor below idle-carrier reserves, excludes planned demolitions from hammer demand and construction counts.
- Auto-camera settles subpixel motion, adds a return-to-home control and avoids building array copies when choosing fallback.
- Permanent upgrade aliases apply existing production levels to equivalent faction workshops; no extra roll entries, no cap or profile migration. Gold/gems, coal/sulfur, grain/rice/honey and offering chains share levels as engineering balance choices.
- Local Gold import retains quest briefing/tip text in catalog, with bounded plain-text rendering and search by original path. Re-import needed for catalog previews and briefing recovery after reload on older catalogs. No original scripts run, no original media committed.
- Keep enlarged packed atlas sprites unfiltered before xBRZ to avoid neighboring-frame bleed. This reverses the previous prefilter; enhanced output remains edge-aware. No visual or FPS measurements.
- Source regressions added; Bun/browser tests still pending.
