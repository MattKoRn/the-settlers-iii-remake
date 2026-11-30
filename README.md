# The Settlers III Remake

A browser settlement strategy game built with Stacks, stx and Craft, working
toward a faithful remake of The Settlers III Gold Edition.

The game runs on a deterministic simulation in which every settler, tool and good
is real. Carriers fetch each plank and stone from where it lies, diggers level
sites, builders build from delivered material, and a workplace opens only when a
settler has walked there with the right tool. Soldiers are recruited from
carriers with real weapons, garrison towers, fight and capture buildings. It does
not yet reproduce the original game's promotions, other civilizations, ships,
campaigns or measured timings. See the [fidelity audit](docs/fidelity-audit.md) for verified matches
and gaps.

The [Gold Edition roadmap](docs/roadmap/README.md) tracks the original game,
Mission CD and Amazons, true native rendering, multiplayer and automated store
delivery through 12 epics and 107 implementation issues. The
[master issue](https://github.com/stacksjs/the-settlers-iii-remake/issues/4)
links the work across the game and its owning framework repositories.

## Play locally

```sh
bun install
bun run assets:import
./buddy dev frontend
```

Open http://localhost:3000. A Roman settlement starts on a generated landscape:
a castle, 38 settlers and the goods they brought. Choose a building, then click
open ground inside your border; with the keyboard, choosing a building moves the
cursor to the nearest valid site and Enter places it. Hold Shift to keep placing.
Drag to pan, scroll to zoom. Space pauses, H centers on the castle, S saves and
Escape cancels.

Choose **New settlement**, enter an optional unsigned **Map seed**, and choose
**Computer rival** for a Roman skirmish. Seed `2` is a verified starting map.
The rival surveys, expands, builds an economy, makes weapons and attacks through
the same commands as the player. Capture every enemy castle and tower to win;
losing your last military building ends the match. The displayed seed and mission
outcome survive save/reload. Leave the seed empty for a random map.

## Permanent progression mod (single player)

On Windows, download and double-click [Setup-Mod.bat](Setup-Mod.bat).
It installs Git and Bun if needed through Windows Package Manager, clones or
fast-forwards this fork's main branch under `%LOCALAPPDATA%\SettlersIII-Mod`,
automatically locates the installed GOG Settlers III Ultimate Collection via
GOG/uninstall registry entries (both registry views) and common game libraries
on fixed drives, then imports its original graphics, sound bank, soundtrack and maps
locally using Gold Edition numbering instead of the demo mapping. Additional
installed MAP files are converted when the decoder supports them, and a local
`maps/gold-catalog.json` records source hashes, failures and diagnostic counts.
The new-game menu includes an experimental original-map sandbox for single-civilization maps (Romans, Egyptians, Asians or Amazons) with one to four players. Unsupported starts are refused;
original scripts and teams are not executed. An opt-in experimental objective
mode translates compatible decoded victory goals and rejects unsupported
or empty goal sets rather than awarding partial campaign victory. The local Gold map
JSON also retains decoded victory records, quest text, team metadata and
original owner/accessibility layers for later mission implementation. A map conversion is
not a complete mission or campaign.
If automatic discovery fails, enter the game folder when prompted, or set
`SETTLERS3_GOG_PATH` before running setup. The original installation is read-only;
no demo download or silent demo fallback occurs in this installer. Converted
GOG media remains local and is not approved for publication. The importer now inventories 118 sound groups and extracts valid PCM variants, copies installed MUSIC/Track02.ogg through Track14.ogg without re-encoding, and records unavailable clips/tracks in audio-catalog.json. Enable the existing Sound button to hear the faction soundtrack and original effects. Missing music does not prevent gameplay. Run Setup-Mod.bat again to refresh the offline build. The regular
`bun run assets:import` command without that environment variable still uses
the pinned demo. Setup then installs the matching STX 0.2.974 packages for the
Windows build without rewriting the tracked dependency lock, compiles only the
local game and credits into `dist-mod`, and creates a **Settlers III Mod** desktop
shortcut. The shortcut serves that static build on loopback port 3450 and opens
the generated local-game page in your browser. Internet access is needed
for initial installation; original assets are not redistributed. Keep the same
browser profile and local URL to preserve progression. The setup is not a native
Windows executable and the local game page is generated only in the local
checkout; the ordinary authenticated /play and online match routes are unchanged.

### GOG Gold Edition new-game setup

When the installed GOG asset bundle contains the original buildings for a
civilization, it unlocks that civilization in the New settlement dialog.
Romans, Egyptians, Asians and Amazons use their respective published engineering
profiles. On a clean GOG install the setup opens before starting a world;
existing saves still resume. Choose a 96, 128 or 192 tile square generated map,
leave the seed blank for a new random map or enter a repeatable seed, and choose
zero to three computer rivals. Rivals use the selected civilization's profile
(the engine does not yet support different rules per player), with a free-for-all
elimination mission. Unit graphics and some gameplay remain engineering
placeholders; this is not the full original Gold ruleset or campaign menu.
The demo retains its existing new-settlement options.

In a single-player settlement:

- **U** opens or closes the Upgrades menu, preserving the prior game speed.
- **A** toggles economy and army autoplay. **C** toggles the friendly camera.
- **xBRZ** in the map controls toggles real-time 2x edge-aware graphics upscaling.
  It is enabled by default in modded single-player, remembers your preference on
  this device, and falls back to original rendering if WebGL2 or the display size
  is unsupported. The filter covers the complete map, not the DOM UI or minimap.
  Vanilla play starts with the filter off. No simulation or save data changes.
- Skirmishes are always played in the live simulation. Your army and economy
  use AI only while autoplay is enabled. Successful manual orders pause the
  player's AI for ten simulation seconds; rivals continue normally. Camera tracking is independently
  optional; manual panning, zooming and centering suspend it for five seconds.
- 50 permanent upgrades span Military (three unit classes) and Economy (four
  production groups). Military levels are decimal big integers with no level
  cap; the mod bounds damage to one quarter through four times base damage. Production
  upgrades cap at 50 levels and halve work duration at most.
- Each ten minutes of active wall-clock play banks an upgrade drop, redeemed
  one at a time on kills. Earned time carries across kills and restarts. Offline
  time earns one upgrade per complete ten minutes and carries incomplete
  intervals across visits, with an explicitly dismissible report. Brief absences
  accumulate toward the next report, including across reloads. Offline
  progress awards upgrade levels, not simulated resources, battles, or goods.
- The local upgrade profile is separate from world checkpoints. It survives
  new settlements and logs each online drop and grouped offline awards in the
  in-game upgrade chat. Computer players receive temporary seeded profiles
  around the player's mean upgrade level when a world is adopted.

To play the original engineering rules without progression, add `?vanilla=1`
to the game URL. The existing fidelity browser checks use this mode, while
the mod has its own browser regression scenario.

These are intentionally non-fidelity mod mechanics. They do not affect online
matches, guest demos, or ordinary engine sessions that have no mod context.
The independent profile uses browser storage and is not account-synced or
safe for concurrent progression in multiple tabs (stale writes are detected
and refused where possible; this is not an atomic lock). Replays do not embed the
external upgrade profile; modded combat and production are not guaranteed to
replay identically. The simulation's internal numerical limits remain; large
number suffixes are a presentation feature, not an arbitrary-precision world
simulation.

## The settlement

- Sites are levelled by diggers and built by builders from materials carriers
  deliver one at a time. A new site waits for crossing settlers to clear its
  footprint. Construction deliveries come before storage.
- Workers need a tool: woodcutters an axe, stonecutters and miners a pick,
  sawyers a saw, farmers a scythe, fishermen a rod. A workplace without its tool
  says so instead of hiring a phantom worker.
- Woodcutters and stonecutters walk to the nearest tree or granite in their
  working area; foresters replant; farmers sow fields that ripen; fishermen
  empty their waters; miners dig finite deposits and work longer after their
  favourite meal.
- Eight goods at a doorstep stop production. Mark goods for storage and carriers
  take them to storage areas, six piles of eight.
- Residences add settlers one at a time. The carrier ratio keeps a share of the
  population as carriers. Pioneers push the border; geologists survey mountains.
- Tearing a building down puts its stored goods and half its construction
  material on the ground.

Settlements save on this device every 30 seconds and when the page is hidden.
Saves are versioned envelopes validated as untrusted input. Each save restores
with its exact published rule profile. Earlier profiles remain frozen in the
catalog; unknown or altered identities are refused rather than reinterpreted.
The earlier Riverlands prototype save is kept untouched under its own key.

## Implementation

`resources/game/engine` is a browser-independent simulation. It advances integer
ticks from ordered commands with seeded randomness, and offers a player view that
withholds what that player cannot see, versioned saves and replays that report the
first divergent tick. A goods ledger proves conservation: every good is always in a
pile or a carrier's hands. Rules are a versioned profile in which every value names
its evidence: manual candidates, reference-remake geometry, engineering decisions,
or unverified placeholders owned by a roadmap issue. The current profile cannot
qualify a release.

New engineering sessions also start growth timers for immature objects already
in their map. Scenario building sites are cleared first; saved growth deadlines
are retained on restore. This lifecycle behavior does not verify original Gold
growth timing or object classifications.

Building footprints, doors, pile positions and builder spots come from the pinned
reference remake's Roman definitions (`bun scripts/reference-geometry.ts`). Its
Egyptian, Asian and Amazon definitions are generated the same way
(`bun scripts/reference-factions.ts`, every definition for the four civilizations) and
are not read by the engine yet; like the Roman table they are reference evidence, not
original observation. The preserved manual's construction costs for all four
civilizations are generated beside them (`bun scripts/manual-construction.ts`), and
`docs/content/faction-construction-ledger.json` sets the two sources side by side,
building by building, without choosing between them. The Egyptian, Asian and Amazon engineering profiles
(`bun scripts/faction-profile.ts`, published as `egyptian-engineering`,
`asian-engineering` and `amazon-engineering` 0.1.0) are the Roman one with each
civilization's own buildings: the manual's costs, the reference's geometry and, in
place of the winery and charcoal maker, the Egyptian brewery and gem mine (kegs for
the Sphinx), the Asian rice farm, distillery and sulfur mine (liquor for the small
pagoda) and the Amazon beekeeper, mead maker, alchemist's den, gem and sulfur mines
(mead for the temple). Every timing and capacity in them is still a Roman engineering
placeholder and none has divine interventions yet, so they are engineering data,
never original-game claims. The Amazons can be played from the new-settlement dialog
("Play the Amazons"): the Amazons demo carries all of their building graphics, which
the importer converts under `building:amazon/<id>`. The demo cannot offer the Egyptians or Asians, because it has none of their
building graphics (0 of 36 and 0 of 37 buildings). The GOG setup can offer them
when their own original building graphics are present; nothing is substituted
for missing building artwork. The
Canvas 2D renderer draws the lattice terrain with elevation shading, fog of war,
borders and the actual settlers, cargo, piles and construction stages from the
session. stx's `useAnimationFrame` supplies the clock and Craft's browser platform
supplies storage and lifecycle events.

Framework defects are repaired in their owning source repositories, released and
installed as packages. Do not patch node_modules, duplicate platform runtimes or
add application shims for framework failures.

## Verify

```sh
./buddy lint
bun run typecheck
./buddy test --unit
./buddy build views
./buddy serve --port 3450
# In another terminal:
bun run test:browser http://127.0.0.1:3450/
bun tests/browser/rival-battle.ts http://127.0.0.1:3450/
```

The engine suites check conservation every tick through construction,
demolition in every phase, production, depletion and restore, and cover routing,
determinism, saves, replays and player views. The browser check places a building
with the keyboard, changes speed, pauses, saves, reloads and verifies the restored
settlement, activates audio and checks background saves. The rival battle check
uses ten real minutes at the ordinary 4x speed, then verifies defeat persists
through save/reload. It qualifies one passive-player battle, not all seeds or
original Gold Edition balance.

## Original material

The asset pipeline follows [paulwedeck/settlers-remake](https://github.com/paulwedeck/settlers-remake),
which reads graphics and sounds from the original game or its Amazons demo.
`bun run assets:import` downloads the public demo from the Internet Archive,
verifies a pinned SHA-256, extracts its data without running the installer, and
converts the DAT files into an RGBA PNG atlas, JSON frame metadata and mono PCM
WAV audio. Anchors and animation directions are retained. Player-color torso
layers are composited in settlement gold.

The conversion uses JSettlers' pinned Roman building and demo-version mappings.
Its MIT notice is in `third-party/settlers-remake-LICENSE.txt`. The original game
art and sound have their own ownership; downloads and converted original assets
are local, ignored files. GitHub contains the importer and source provenance.
Run the importer after cloning the project to create the browser assets.

Every converted file now has exact byte, input-file and conversion-selector
provenance. The [content inventory and evidence](docs/content/provenance.md)
separate source-code licensing from original media. Redistribution permission
for the demo artwork and sounds remains unverified, with no authorized public
channels recorded. `bun run content:verify` checks local conversion provenance;
`bun run publication:check --channel web` and the corresponding native/release
channels block bundled publication until reviewed evidence covers it. Local
builds and regression tests establish behavior and do not grant distribution
rights.

The importer converts all 24 Roman buildings with their construction stages,
goods piles, carriers walking in six directions with each good, saplings, crops,
seven tree types, stone deposits and landscape textures, plus optional bird
ambience and construction sound through Craft's browser audio API. Enable sound
with the header control. `bun run maps:inventory` decodes the demo's original maps
without converting or publishing them.
