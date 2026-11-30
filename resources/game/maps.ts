import type { OriginalMapInput } from './engine'

export interface GoldMapEntry { path: string, sha256: string, asset: string | null, size?: number, singlePlayer?: boolean, civilizations?: number[], diagnostics?: number, unsupportedParts?: number, error?: string }

/** Old local catalogs omit civilization metadata; they remain selectable and
 * must pass the full startup check. New catalogs can filter unsupported maps. */
export function sandboxCandidate(entry: GoldMapEntry): boolean {
  return entry.asset !== null && (!entry.civilizations || (entry.civilizations.length >= 1 && entry.civilizations.length <= 4 && entry.civilizations.every(civ => civ === 0 || civ === 255)))
}

const validMapAsset = (name: string): boolean => name === 't1' || /^gold-[1-9]\d*-[a-f0-9]{16}$/.test(name)

/** Local conversion catalog; a decoded map is not necessarily a playable mission. */
export async function loadGoldMapCatalog(): Promise<GoldMapEntry[]> {
  const response = await fetch('/assets/settlers-original/maps/gold-catalog.json', { cache: 'no-cache' })
  if (!response.ok) throw new Error('No local Gold map catalog. Run Setup-Mod.bat with your installed Gold Edition.')
  const raw = await response.json() as { version?: number, playableMissionsVerified?: boolean, maps?: GoldMapEntry[] }
  if (raw?.version !== 1 || raw.playableMissionsVerified !== false || !Array.isArray(raw.maps) || raw.maps.length > 100000
    || raw.maps.some(map => !map || typeof map.path !== 'string' || !/^[a-f0-9]{64}$/.test(map.sha256) || (map.asset !== null && (typeof map.asset !== 'string' || !validMapAsset(map.asset))) || (map.civilizations !== undefined && (!Array.isArray(map.civilizations) || map.civilizations.length > 20 || map.civilizations.some(civ => !Number.isInteger(civ) || civ < 0 || civ > 255))))) throw new Error('The Gold map catalog is invalid.')
  return raw.maps
}

export interface OriginalMapAsset { input: OriginalMapInput, source: { path: string, sha256: string } }

/** Loads a converted original map. The file is local converted media, still validated before use. */
export async function loadOriginalMap(name: string): Promise<OriginalMapAsset> {
  if (!validMapAsset(name)) throw new Error('Invalid original map asset identifier.')
  const response = await fetch(`/assets/settlers-original/maps/${name}.json`)
  if (!response.ok) throw new Error('The original map is missing. Run bun run assets:import before starting the game.')
  const raw = await response.json() as Record<string, any>
  const size = raw?.size
  if (raw?.version !== 1 || !Number.isInteger(size) || size < 8 || size > 1024 || typeof raw.source?.path !== 'string' || typeof raw.source?.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(raw.source.sha256)) throw new Error('The original map file is invalid.')
  const decode = (text: unknown): Uint8Array => {
    if (typeof text !== 'string') throw new Error('The original map file is invalid.')
    const binary = atob(text), bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    if (bytes.length !== size * size) throw new Error('The original map file is damaged.')
    return bytes
  }
  const list = <T>(value: unknown): T[] => { if (!Array.isArray(value) || value.length > 100_000) throw new Error('The original map file is invalid.'); return value as T[] }
  const layers = raw.layers ?? {}
  return {
    source: { path: String(raw.source.path), sha256: raw.source.sha256 },
    input: {
      area: { size, elevation: decode(layers.elevation), landscape: decode(layers.landscape), objects: decode(layers.objects), resourceType: decode(layers.resourceType), resourceAmount: decode(layers.resourceAmount) },
      players: list(raw.players), settlers: list(raw.settlers), buildings: list(raw.buildings), stacks: list(raw.stacks),
    },
  }
}
