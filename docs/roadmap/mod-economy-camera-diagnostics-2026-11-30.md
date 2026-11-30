# Economy-only military supply, diagnostics and bounded caches

- Economy-only battle autoplay builds the same weapons, housing and offering chains as full autoplay but issues no military policy orders. Existing recruitment settings and queued orders remain intact. Waterworks no longer wait for a fisher; inland or inaccessible coast starts can develop bread.
- Ignore suspended smiths when determining viable recovery routes.
- Camera interpolation uses bounded, frame-independent easing and rejects invalid frame deltas; original motion preferences unchanged.
- Keep active-time rounding within safe integer limits. No reward-rate or saved-profile changes.
- Original-map startup returns detailed conversion diagnostics, shown for the newly imported session, and map selection shows catalog counts. Detailed diagnostics are not persisted; catalog counts remain available after reload.
- Bound player-color sprite cache to 512 entries and 8 MiB; skip fully offscreen atlas draws. Enhanced xBRZ remains available. No new HD art.
- Tests added; actual browser/Bun validation unavailable. Not full original game integration.
