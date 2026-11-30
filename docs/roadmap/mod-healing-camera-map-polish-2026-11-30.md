# Camera, healer tactics, large-map and Gold conversion polish

- Auto-camera distinguishes marching toward an enemy building from recent combat; combat remains a priority.
- Auto-play and rivals may work on other sites while a manually suspended site is paused. A staffed healer receives a reachable seriously wounded troop when no invasion is occurring; troops already recovering are excluded from further attack/scout orders. No free health, troops or resources.
- Bound observation-local caches to 8192 entries each and select only the nearest resource when a pioneer needs a frontier; deterministic tie order is retained. Skip off-screen leveling outlines and use indexed building rules.
- Enhanced-mode isolated sprite resampling uses high quality at non-native zoom. No replacement HD artwork.
- Visible-tab sleep recovery avoids duplicate storage writes and ignores an already-recorded interval; invalid or huge animation deltas cannot produce runaway simulation credit. The 600-second reward rate, upgrade catalog and caps are unchanged.
- Local Gold MAP exports now retain the decoded part inventory and diagnostic records in addition to existing mission metadata; base64 conversion avoids copying byte layers. No original scripts are executed and no new commercial media is published.
- Original ambient bird playback remains disabled. Added targeted regression cases for combat camera, offline recovery and healer orders; Bun, browser performance, actual Gold imports and long-running balance still require runtime validation.
