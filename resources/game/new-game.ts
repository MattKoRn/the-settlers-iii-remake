import type { Condition, MissionDefinition, PlayerSetup, Session } from './engine'
import { AMAZON_ENGINEERING, ASIAN_ENGINEERING, EGYPTIAN_ENGINEERING, ROMAN_ENGINEERING, createSession, DEFAULT_START, findStart, generateMap } from './engine'
import { validateMapSeed } from './setup'
import { missionFromVictory, originalPlayerSlots, worldFromOriginal } from './engine'
import type { OriginalMapAsset } from './maps'
import { originalMapFaction } from './maps'

export const GOLD_FACTIONS = {
  roman: { name: 'Romans', profile: ROMAN_ENGINEERING },
  egyptian: { name: 'Egyptians', profile: EGYPTIAN_ENGINEERING },
  asian: { name: 'Asians', profile: ASIAN_ENGINEERING },
  amazon: { name: 'Amazons', profile: AMAZON_ENGINEERING },
} as const
export type GoldFaction = keyof typeof GOLD_FACTIONS
export const GOLD_SIZES = [96, 128, 192] as const
export type GoldSize = typeof GOLD_SIZES[number]
export interface GoldGameSetup { faction: GoldFaction, size: GoldSize, opponents: number, seed?: number }

/** Never offer a faction just because an edition label is present: require its own building images. */
export function availableGoldFactions(edition: unknown, hasImage: (key: string) => boolean): GoldFaction[] {
  if (edition !== 'GOG Gold Edition') return []
  return (Object.keys(GOLD_FACTIONS) as GoldFaction[]).filter(faction =>
    GOLD_FACTIONS[faction].profile.buildings.every(building => hasImage(`building:${faction === 'roman' ? '' : faction + '/'}${building.id}`)))
}

/** A free-for-all: a player wins only when every other player has lost their last completed military building. */
export function goldElimination(players: number): MissionDefinition {
  if (!Number.isInteger(players) || players < 2 || players > 20) throw new RangeError('A skirmish needs two to twenty players.')
  const ids = Array.from({ length: players }, (_, i) => i + 1)
  const defeated = (player: number): Condition => ({ kind: 'player-defeated', player })
  const triggers: MissionDefinition['triggers'] = []
  for (const player of ids) triggers.push({
    id: `defeat-${player}`, when: defeated(player),
    then: [{ kind: 'defeat', player }, ...(player === 1 ? [{ kind: 'fail-objective' as const, objective: 'eliminate-rivals' }] : [])],
  })
  for (const player of ids) triggers.push({
    id: `victory-${player}`, when: { kind: 'all', of: [{ kind: 'not', of: defeated(player) }, ...ids.filter(id => id !== player).map(defeated)] },
    then: [{ kind: 'victory', player }, ...(player === 1 ? [{ kind: 'complete-objective' as const, objective: 'eliminate-rivals' }] : [])],
  })
  return { id: 'gold-free-for-all-v1', version: 1, objectives: [{ id: 'eliminate-rivals', player: 1, text: 'Capture every enemy castle and tower. Keep at least one of your own.' }], triggers }
}

/** Current engine has one rules profile per session. Rivals use the same
 * civilization's complete profile, rather than pretending to use another. */
export function createGoldGame(setup: GoldGameSetup, seed: number): Session {
  if (!Object.hasOwn(GOLD_FACTIONS, setup.faction) || !GOLD_SIZES.includes(setup.size)
    || !Number.isInteger(setup.opponents) || setup.opponents < 0 || setup.opponents > 3) throw new RangeError('Invalid new-game setup.')
  validateMapSeed(seed)
  const { name, profile } = GOLD_FACTIONS[setup.faction]
  const { size, opponents } = setup
  const map = generateMap(profile, size, size, seed, true)
  const lo = Math.floor(size / 4), hi = size - lo, mid = Math.floor(size / 2)
  const targets = opponents === 0 ? [{ x: mid, y: mid }] : opponents === 1 ? [{ x: lo, y: mid }, { x: hi, y: mid }] : [{ x: lo, y: lo }, { x: hi, y: hi }, { x: hi, y: lo }, { x: lo, y: hi }].slice(0, opponents + 1)
  const players: PlayerSetup[] = []
  for (const [index, target] of targets.entries()) {
    const start = findStart(profile, map, target, 10)
    if (!start || players.some(p => Math.max(Math.abs(p.start.x - start.x), Math.abs(p.start.y - start.y)) < 30)) throw new Error('This seed has no room for all settlements. Try another seed or a larger map.')
    players.push({ name: index ? `Computer ${index}` : name, civilization: setup.faction, controller: index ? 'computer' : 'human', start,
      settlers: opponents ? { ...DEFAULT_START.settlers, swordsman: 4, bowman: 2 } : { ...DEFAULT_START.settlers } })
  }
  return createSession({ rules: profile, map, seed, players, ...(opponents ? { mission: goldElimination(players.length) } : {}),
    content: { id: opponents ? `rival-gold-${size}-${opponents}-elimination-v1` : `generated-gold-${size}`, digest: `seed:${seed}` } })
}

/** A random setup may retry unsuitable terrain; a supplied seed is exact. */
export function startGoldGame(setup: GoldGameSetup, random: () => number = Math.random): Session {
  if (setup.seed !== undefined) return createGoldGame(setup, validateMapSeed(setup.seed))
  for (let attempt = 0; attempt < 8; attempt++) {
    const seed = Math.floor(random() * 0x100000000)
    try { return createGoldGame(setup, seed) }
    catch (error) {
      if (!(error instanceof Error) || !error.message.startsWith('This seed has no room')) throw error
    }
  }
  throw new Error('Could not generate a map with room for every settlement. Choose a larger map or fewer opponents.')
}

/** Experimental original-map sandbox: never drop unsupported players silently.
 * Uses one matching civilization engineering profile, never the original mission script. */
export function createOriginalSandbox(asset: OriginalMapAsset, seed: number, objectives: boolean | 'conquest' | 'landscape' = false, preferredFaction: GoldFaction = 'roman', humanSeat = 0): { session: Session, warnings: number, generatedStarts: boolean, diagnostics: { description: string, count: number }[] } {
  validateMapSeed(seed)
  const landscapeOnly = objectives === 'landscape'
  const source = asset.input
  // A deliberately separate terrain rematch: no original scenario entities,
  // stocks, teams or scripts survive this opt-in adaptation.
  if (landscapeOnly && !source.players.every(player => [0, 1, 2, 3, 255].includes(player.civilization))) throw new Error('Unsupported original player civilization.')
  const input = landscapeOnly ? { ...source, players: source.players.map(player => ({ ...player, civilization: 255 })), buildings: [], settlers: [], stacks: [] } : source
  const faction = originalMapFaction(input.players.map(player => player.civilization), preferredFaction)
  if (!faction) throw new Error('This sandbox supports one to twenty players of a single civilization or free choice. Mixed-civilization maps are not ready.')
  const fixed = ['roman', 'egyptian', 'asian', 'amazon'].indexOf(faction)
  const profile = GOLD_FACTIONS[faction].profile
  const slots = originalPlayerSlots(input.players, fixed)
  const world = worldFromOriginal(profile, input, true, fixed)
  // The local controller always uses engine player 1. Reorder the original
  // slots and their complete starts together, retaining source palette IDs.
  // Translated campaign goals are for the original first seat only.
  if (!Number.isInteger(humanSeat) || humanSeat < 0 || humanSeat >= slots.length || (objectives === true && humanSeat !== 0)) throw new RangeError('Choose a valid original player seat for this mode.')
  const order = [humanSeat, ...slots.map((_, index) => index).filter(index => index !== humanSeat)]
  const selectedSlots = order.map(index => slots[index]!)
  // Only truly empty maps get remake starts; never substitute for unsupported scenarios.
  const generatedStarts = input.buildings.length === 0 && input.settlers.length === 0 && input.stacks.every(stack => stack.amount === 0)
  if (!generatedStarts && world.players.some(player => !player.scenario?.buildings.length)) throw new Error('An original scenario has an incomplete or unsupported starting settlement; no replacement settlement was generated.')
  const players: PlayerSetup[] = order.map((index, position) => {
    const source = world.players[index]!
    if (!generatedStarts) return { ...source, controller: position ? 'computer' : 'human' }
    // Translated objectives must keep exact coordinates. Sandbox/conquest may
    // move a start slightly inland, but reject starts on the map edge.
    const start = objectives === true ? source.start : findStart(profile, world.map, source.start, 10)
    if (!start || source.start.x < 1 || source.start.y < 1 || source.start.x >= world.map.width - 1 || source.start.y >= world.map.height - 1) throw new Error('Original player start does not fit on open land.')
    return { name: source.name, civilization: source.civilization, start, controller: position ? 'computer' : 'human',
      settlers: slots.length > 1 ? { ...DEFAULT_START.settlers, swordsman: 4, bowman: 2 } : { ...DEFAULT_START.settlers } }
  })
  if (generatedStarts && objectives !== true && players.some((player, i) => players.slice(0, i).some(other => Math.max(Math.abs(player.start.x - other.start.x), Math.abs(player.start.y - other.start.y)) < 30))) throw new Error('Original starting seats are too close for remake settlements.')
  let mission: MissionDefinition | undefined
  if (objectives === 'conquest' || (landscapeOnly && players.length > 1)) mission = goldElimination(players.length)
  else if (objectives === true) {
    if (asset.victoryError) throw new Error(asset.victoryError + ' Choose sandbox mode instead.')
    if (!asset.victory) throw new Error('No decoded victory records are available for this map. Choose sandbox mode instead.')
    // Numeric IDs follow the pinned original stack enumeration.
    const goods = ['', 'plank', 'stone', 'log', 'bread', 'coal', 'goldore', 'ironore', 'fish', 'grain', 'gold', 'iron', 'shovel', 'hammer', 'axe', 'pickaxe', 'saw', 'fishingrod', 'sword', 'bow', 'spear', 'wine', 'flour', 'pig', 'meat', 'sulfur', 'water', 'rice', 'gems', 'keg', '', '', 'scythe', 'liquor', 'mead', 'honey']
    const translated = missionFromVictory(asset.victory, 1, new Map(slots.map((slot, index) => [slot, index + 1])), code => {
      const good = goods[code]
      return good && profile.goods.includes(good) ? good : null
    })
    if (translated.unsupported.length || !translated.definition.objectives.length) throw new Error('Original objectives are not fully translatable: ' + (translated.unsupported.join('; ') || 'no supported goals') + '. Choose sandbox mode instead.')
    mission = translated.definition
  }
  const mode = landscapeOnly ? 'landscape' : objectives === 'conquest' ? 'conquest' : objectives ? 'objectives' : 'sandbox'
  const id = faction === 'roman' ? `gold-map-${mode}-v1:${selectedSlots.join('-')}` : `gold-map-${mode}-v2:${faction}:${selectedSlots.join('-')}`
  const session = createSession({ rules: profile, map: world.map, seed, players, piles: world.piles, ...(mission ? { mission } : {}),
    content: { id, digest: asset.source.sha256 } })
  if (Object.keys(session.skipped).length || players.some((_, index) => ![...session.state.buildings.values()].some(b => b.owner === index + 1))) {
    session.dispose()
    throw new Error('This original map has starting entities that cannot be placed by the current engine. The previous settlement has not been replaced.')
  }
  if ((objectives === 'conquest' || landscapeOnly) && players.some((_, index) => ![...session.state.buildings.values()].some(b => b.owner === index + 1 && b.phase === 'active' && session.context.building.get(b.type)?.military))) {
    session.dispose()
    throw new Error('Conquest requires every player to start with a completed military building. Choose sandbox mode instead.')
  }
  if (asset.victoryError) world.diagnostics['invalid original victory records ignored in non-objective mode'] = 1
  const diagnostics = Object.entries(world.diagnostics).map(([description, count]) => ({ description, count })).sort((a, b) => b.count - a.count || (a.description < b.description ? -1 : a.description > b.description ? 1 : 0))
  return { session, generatedStarts, diagnostics, warnings: diagnostics.reduce((sum, row) => sum + row.count, 0) }
}
