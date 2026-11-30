import type { OriginalMapInput } from './engine'
import type { OriginalVictory } from './engine/mission'
import type { GoldFaction } from './new-game'

export interface GoldMapEntry { path: string, sha256: string, asset: string | null, size?: number, singlePlayer?: boolean, civilizations?: number[], diagnostics?: number, unsupportedParts?: number, error?: string, preview?: boolean, briefing?: OriginalBriefing }

/** A single session still has a single rules profile. All fixed civilization
 * slots must agree; free-choice slots adopt that faction (all-free uses the selected faction, default Roman).
 * Catalogs predating civilization metadata still pass the full startup check. */
export function originalMapFaction(civilizations?: readonly number[], preferred: GoldFaction = 'roman'): GoldFaction | null {
  if (civilizations === undefined) return 'roman'
  if (civilizations.length < 1 || civilizations.length > 20 || civilizations.some(civ => ![0, 1, 2, 3, 255].includes(civ))) return null
  const fixed = [...new Set(civilizations.filter(civ => civ !== 255))]
  if (fixed.length > 1) return null
  const factions = ['roman', 'egyptian', 'asian', 'amazon'] as const
  return fixed.length ? factions[fixed[0]!] ?? null : factions.includes(preferred) ? preferred : null
}

export function landscapeCandidate(entry: GoldMapEntry): boolean {
  const civs = entry.civilizations
  return entry.asset !== null && !!civs && civs.length >= 1 && civs.length <= 20 && civs.every(civ => [0, 1, 2, 3, 255].includes(civ))
}

export function sandboxCandidate(entry: GoldMapEntry): boolean {
  return entry.asset !== null && originalMapFaction(entry.civilizations) !== null
}

const validMapAsset = (name: string): boolean => name === 't1' || /^gold-[1-9]\d*-[a-f0-9]{16}$/.test(name)

/** Only catalogued original previews may be loaded from the local asset tree. */
export function originalPreviewUrl(entry: GoldMapEntry | undefined): string | null {
  return entry?.preview === true && entry.asset && validMapAsset(entry.asset) ? `/assets/settlers-original/maps/${entry.asset}-preview.png` : null
}

/** Local conversion catalog; a decoded map is not necessarily a playable mission. */
export async function loadGoldMapCatalog(): Promise<GoldMapEntry[]> {
  const response = await fetch('/assets/settlers-original/maps/gold-catalog.json', { cache: 'no-cache' })
  if (!response.ok) throw new Error('No local Gold map catalog. Run Setup-Mod.bat with your installed Gold Edition.')
  const raw = await response.json() as { version?: number, playableMissionsVerified?: boolean, maps?: GoldMapEntry[] }
  if (raw?.version !== 1 || raw.playableMissionsVerified !== false || !Array.isArray(raw.maps) || raw.maps.length > 100000
    || raw.maps.some(map => !map || typeof map.path !== 'string' || !/^[a-f0-9]{64}$/.test(map.sha256) || (map.asset !== null && (typeof map.asset !== 'string' || !validMapAsset(map.asset))) || (map.civilizations !== undefined && (!Array.isArray(map.civilizations) || map.civilizations.length > 20 || map.civilizations.some(civ => !Number.isInteger(civ) || civ < 0 || civ > 255))))) throw new Error('The Gold map catalog is invalid.')
  return raw.maps.map(({ briefing: original, ...entry }) => {
    const briefing = readOriginalBriefing(original?.text, original?.tip)
    return { ...entry, ...(briefing ? { briefing } : {}) }
  })
}

export interface OriginalBriefing { text: string, tip: string }
/** Original quest text is displayed as plain text, never executed as markup or a script. */
export function readOriginalBriefing(text: unknown, tip: unknown): OriginalBriefing | undefined {
  const clean = (value: unknown): string => typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, 4096) : ''
  const result = { text: clean(text), tip: clean(tip) }
  return result.text || result.tip ? result : undefined
}
export interface OriginalMapAsset { input: OriginalMapInput, source: { path: string, sha256: string }, victory?: OriginalVictory, victoryError?: string, briefing?: OriginalBriefing }

/** Validate decoded victory data before translating it into engine objectives. */
export function readOriginalVictory(value: unknown): OriginalVictory | undefined {
  if (value == null) return undefined
  const bad = (): never => { throw new Error('Invalid original victory records. Re-import your Gold Edition maps.') }
  const object = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : bad()
  const bool = (v: unknown): boolean => typeof v === 'boolean' ? v : bad()
  const uint = (v: unknown): number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= 0xffffffff ? v : bad()
  const list = <T>(v: unknown, read: (v: unknown) => T): T[] => Array.isArray(v) && v.length <= 64 ? v.map(read) : bad()
  const root = object(value), kill = object(root.killPlayers), destroy = object(root.destroyBuildings), conquer = object(root.conquerPositions), survive = object(root.survive), produce = object(root.produceGoods)
  return {
    killPlayers: { enabled: bool(kill.enabled), players: list(kill.players, bool) },
    destroyBuildings: { enabled: bool(destroy.enabled), targets: list(destroy.targets, v => { const t = object(v); return { player: uint(t.player), building: uint(t.building) } }) },
    conquerPositions: { enabled: bool(conquer.enabled), positions: list(conquer.positions, v => { const t = object(v); return { enabled: bool(t.enabled), x: uint(t.x), y: uint(t.y) } }) },
    survive: { enabled: bool(survive.enabled), durations: list(survive.durations, uint) },
    produceGoods: { enabled: bool(produce.enabled), goals: list(produce.goals, v => { const t = object(v); return { amount: uint(t.amount), good: uint(t.good) } }) },
  }
}

/** Validate record sizes and the original binary field ranges before a world is
 * constructed. In particular garrison nibbles must never create unbounded loops. */
export function readOriginalMapRecords(raw: Record<string, unknown>, size: number): Pick<OriginalMapInput, 'players' | 'settlers' | 'buildings' | 'stacks'> {
  const invalid = (): never => { throw new Error('The original map records are invalid. Re-import the original assets.') }
  const integer = (value: unknown, max: number): boolean => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max
  const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : invalid()
  const list = (value: unknown, max = 100000): Record<string, unknown>[] => Array.isArray(value) && value.length <= max ? value.map(object) : invalid()
  const position = (row: Record<string, unknown>): boolean => integer(row.x, size - 1) && integer(row.y, size - 1)
  const name = (value: unknown): boolean => value === null || typeof value === 'string' && value.length <= 128
  const players = list(raw.players, 20), settlers = list(raw.settlers), buildings = list(raw.buildings), stacks = list(raw.stacks)
  if (!players.length || players.some(row => !integer(row.index, 31) || !integer(row.civilization, 255) || !integer(row.startX, size - 1) || !integer(row.startY, size - 1) || typeof row.name !== 'string' || row.name.length > 128) || new Set(players.map(row => row.index)).size !== players.length) invalid()
  if ([...settlers, ...buildings].some(row => !position(row) || !integer(row.player, 255) || !name(row.referenceName))) invalid()
  if (stacks.some(row => !position(row) || !name(row.referenceName) || !integer(row.amount, 255))) invalid()
  let people = settlers.length
  for (const row of buildings) if (row.soldiers !== undefined) for (const [key, count] of Object.entries(object(row.soldiers))) {
    if (!/^(sword|archer|spear)[1-3]$/.test(key) || !integer(count, 15)) invalid()
    people += count as number
    if (people > 100000) invalid()
  }
  return { players, settlers, buildings, stacks } as unknown as Pick<OriginalMapInput, 'players' | 'settlers' | 'buildings' | 'stacks'>
}

/** Loads a converted original map. The file is local converted media, still validated before use. */
export async function loadOriginalMap(name: string): Promise<OriginalMapAsset> {
  if (!validMapAsset(name)) throw new Error('Invalid original map asset identifier.')
  const response = await fetch(`/assets/settlers-original/maps/${name}.json`)
  if (!response.ok) throw new Error('The original map is missing. Run bun run assets:import before starting the game.')
  const raw = await response.json() as Record<string, any>
  const size = raw?.size
  if (raw?.version !== 1 || !Number.isInteger(size) || size < 8 || size > 1024 || typeof raw.source?.path !== 'string' || typeof raw.source?.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(raw.source.sha256)) throw new Error('The original map file is invalid.')
  const decode = (text: unknown): Uint8Array => {
    if (typeof text !== 'string' || text.length !== 4 * Math.ceil(size * size / 3)) throw new Error('The original map file is invalid.')
    const binary = atob(text), bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    if (bytes.length !== size * size) throw new Error('The original map file is damaged.')
    return bytes
  }
  const records = readOriginalMapRecords(raw, size)
  const layers = raw.layers ?? {}
  // Malformed victory records must not prevent playing an otherwise valid
  // landscape. Objective mode explicitly refuses these records below.
  let victory: OriginalVictory | undefined, victoryError: string | undefined
  try { victory = readOriginalVictory(raw.originalMission?.victory) }
  catch (error) { victoryError = error instanceof Error ? error.message : 'Invalid original victory records.' }
  const briefing = readOriginalBriefing(raw.originalMission?.questText, raw.originalMission?.questTip)
  return {
    source: { path: String(raw.source.path), sha256: raw.source.sha256 },
    ...(victory ? { victory } : {}),
    ...(victoryError ? { victoryError } : {}),
    ...(briefing ? { briefing } : {}),
    input: {
      area: { size, elevation: decode(layers.elevation), landscape: decode(layers.landscape), objects: decode(layers.objects), resourceType: decode(layers.resourceType), resourceAmount: decode(layers.resourceAmount) },
      ...records,
    },
  }
}
