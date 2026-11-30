# Camera, recovery, reward and import polish

- Manual next-view now cycles through eligible idle and active settlers, even if only one is active. Automatic combat focus is unchanged.
- Automatic material recovery will not demolish suspended buildings, and a suspended/exhausted quarry no longer bypasses the stone reserve.
- Offline fractional rewards use exact integer-second remainders, retaining the existing 600-second rate and caps.
- Enhanced rendering isolates sprite frames at all non-native zoom levels and skips off-screen clothing-mask tint work. Original mode and native zoom remain unchanged.
- Empty additional Gold MAP files are catalogued as failed candidates; required DAT and T1 files remain strict. Failed map identity remains in the source snapshot; the empty file is not treated as a valid provenance input. No new proprietary content or campaign-fidelity claim.
- Added camera, progression and AI recovery regression cases. Source review only: full Bun/browser tests, measured performance and a real local Gold import are pending.
