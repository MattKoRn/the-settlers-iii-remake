# Mod gameplay and import follow-up

- Auto-camera tours equally active civilian subjects every twelve seconds, retains battles and marching subjects, respects manual hold and reduced-motion preference. Camera remains presentation-only.
- Peaceful autoplay uses the economic policy without military construction. Banked active intervals may be redeemed one at a time in the upgrade menu when no computer rival is present; battle rewards remain kill-gated, offline intervals remain separate. No new profile schema or reward frequency change.
- AI large resource-anchor searches use one deterministic sort rather than quadratic insertion; small searches retain bounded candidates. Defence sends additional available troops when outnumbered and avoids work-area orders for buildings already scheduled for demolition.
- Renderer skips vertically offscreen chunk rows before scanning columns, and smooths terrain minification only in enhanced xBRZ mode. Original mode remains unchanged.
- Homogeneous original sandbox/objective map selection now accepts up to twenty players, matching the engine and palette limits. Mixed civilizations, original teams/scripts, full campaign behavior, missing assets and performance qualification remain open. Synthetic five-player restore coverage is provided; no real Gold map playback claimed.
- Regression tests added. No Bun/browser execution or FPS measurement in this connector-only environment. Validate before release; larger maps may have substantial CPU and memory requirements.
