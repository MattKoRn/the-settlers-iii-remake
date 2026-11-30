import type { Point } from './geometry'
import type { PlayerView, Session } from './session'
import type { RulesProfile } from './rules'
import type { Command, CommandResult, PlayerSettings } from './state'
import { suppliesWater, terrainIs } from './landscapes'
import { area, DIRECTIONS, distance, indexOf, neighbours } from './geometry'
import { footprint } from './context'
import { harvestableSite } from './production'
import { surveyedMineForecast } from './placement'
import { reachableTiles } from './routing'
import { perceivedHeight, perceivedObject, perceivedRouting, perceivedTerrain } from './perception'
import type { RoutingSurface } from './routing'

function terrainPredicate(o: Observation, group: 'sea' | 'river' | 'mountain'): (tile: number) => boolean {
  const ids = new Set(o.rules.terrain.filter(t => group === 'sea' ? t.water : group === 'river' ? suppliesWater(t) : terrainIs(t, group)).map(t => t.id))
  return tile => ids.has(o.terrain(tile) ?? '')
}

// A computer player is a client like any other: it reads what its player may
// know and submits ordinary commands. It never touches simulation state, so it
// cannot conjure workers or goods, and its orders replay like a person's.

/** What a computer player may know: its view plus explored terrain and objects. Deposits come only from its own survey signs. */
export interface Observation {
  view: PlayerView, player: number, width: number, height: number
  /** Ticks between this player's decisions, when a computer player observes. */
  interval?: number
  /** The player's own settings, which any player can read in their menus. */
  settings: PlayerSettings
  /** The rules every player plays by. */
  rules: RulesProfile
  explored: (tile: number) => boolean
  terrain: (tile: number) => string | null
  elevation: (tile: number) => number | null
  object: (tile: number) => string | null
  placement: (type: string, x: number, y: number) => string | null
  /** Whether a worker at a legal proposed site can reach a known own or neutral harvest target. */
  harvestable: (type: string, x: number, y: number) => boolean
  /** Known tiles reachable by an own soldier through ordinary movement rules. */
  reachable: (soldier: number) => ReadonlySet<number>
  /** Current own military orders; never expose another player's intentions. */
  soldierOrders?: ReadonlyMap<number, { attack: number, order: number, treatment: boolean }>
}

export function observe(session: Session, player: number): Observation {
  const view = session.view(player), { map } = session.state, rules = session.rules
  const explored = (t: number): boolean => view.explored[t] === 1
  const viewer = session.state.players[player - 1]!
  let surface: RoutingSurface | null | undefined
  const knownSurface = (): RoutingSurface | undefined => { if (surface === undefined) surface = perceivedRouting(session.context, viewer) ?? null; return surface ?? undefined }
  return {
    view, player, width: map.width, height: map.height, explored, settings: structuredClone(session.state.players[player - 1]!.settings), rules,
    terrain: t => (explored(t) ? rules.terrain[perceivedTerrain(map, viewer, t)]!.id : null),
    elevation: t => (explored(t) ? perceivedHeight(map, viewer, t) : null),
    object: t => { const object = explored(t) ? perceivedObject(map, viewer, t) : 0; return object ? rules.objects[object - 1]!.id : null },
    placement: (type, x, y) => session.placement(player, type, x, y),
    harvestable: (type, x, y) => harvestableSite(session.context, player, type, x, y, explored, knownSurface()),
    soldierOrders: new Map([...session.state.settlers.values()].filter(s => s.owner === player && s.soldier).map(s => [s.id, { attack: s.soldier!.attack, order: s.soldier!.order, treatment: !!s.soldier!.treatment }])),
    reachable: id => {
      const soldier = view.settlers.find(s => s.id === id && s.owner === player && s.rank !== undefined)
      return soldier ? reachableTiles(session.context, indexOf(map, soldier.x, soldier.y), { allowed: explored, surface: knownSurface() }) : new Set<number>()
    },
  }
}

type Order = Pick<Command, 'type'> & Record<string, unknown>
interface Want { building: string, count: number, near: (o: Observation) => Point[], when?: (o: Observation, have: (type: string) => number) => boolean }

const own = (o: Observation, type: string): number => o.view.buildings.filter(b => b.owner === o.player && b.type === type).length
const home = (o: Observation): Point[] => {
  const b = o.view.buildings.find(b => b.owner === o.player && (b.type === 'castle' || b.type === 'small-tower')) ?? o.view.buildings.find(b => b.owner === o.player && b.type === 'large-tower') ?? o.view.buildings.find(b => b.owner === o.player)
  return b ? [{ x: b.x, y: b.y }] : []
}
/** Every owned military building, castle first: large buildings search for room around each. */
const holdings = (o: Observation): Point[] => { const sites = o.view.buildings.filter(b => b.owner === o.player && ['castle', 'small-tower', 'large-tower'].includes(b.type)).map(b => ({ x: b.x, y: b.y })); return sites.length ? sites : home(o) }
/** Known matching tiles, nearest the worker or settlement first. Neutral land is opt-in. */
function find(o: Observation, test: (t: number) => boolean, limit = 6, options: { near?: Point, neutral?: boolean, preferOwned?: boolean } = {}): Point[] {
  const center = options.near ?? home(o)[0]
  if (!center) return []
  if (limit <= 0) return []
  const found: Point[] = []
  // Resource placement sometimes requests every tree or stone. Inserting
  // into a sorted array for those searches is quadratic on dense maps.
  const bounded = limit <= 64
  const ownership = (p: Point): number => Number(o.view.owner[indexOf(o, p.x, p.y)] !== o.player)
  const compare = (a: Point, b: Point): number => (options.preferOwned ? ownership(a) - ownership(b) : 0) || distance(a, center) - distance(b, center) || a.y - b.y || a.x - b.x
  // The frequent single-nearest queries need no candidate array or sort.
  let nearest: Point | undefined
  for (let t = 0; t < o.width * o.height; t++) {
    if (!o.explored(t) || (o.view.owner[t] !== o.player && !(options.neutral && o.view.owner[t] === 0)) || !test(t)) continue
    const point = { x: t % o.width, y: Math.floor(t / o.width) }
    if (limit === 1) { if (!nearest || compare(point, nearest) < 0) nearest = point }
    else if (!bounded) found.push(point)
    else {
      // Keep only the requested best candidates, in the same deterministic order.
      if (found.length === limit && compare(point, found[found.length - 1]!) >= 0) continue
      let i = found.length
      while (i > 0 && compare(point, found[i - 1]!) < 0) i--
      found.splice(i, 0, point)
      if (found.length > limit) found.pop()
    }
  }
  return limit === 1 ? nearest ? [nearest] : [] : bounded ? found : found.sort(compare).slice(0, limit)
}
const signs = (o: Observation, good: string): Point[] => o.view.signs.filter(s => s.good === good && s.amount > 0 && o.view.owner[s.tile] === o.player).map(s => ({ x: s.tile % o.width, y: Math.floor(s.tile / o.width) }))

/** Existing and planned producers can supply a chain without naming one building type. */
const hasProducer = (o: Observation, good: string, phase?: 'active'): boolean => o.view.buildings.some(b => b.owner === o.player && !b.suspended && (!phase || b.phase === phase)
  && !['no-resources', 'exhausted'].includes(b.shortage ?? '') && (o.rules.buildings.find(rule => rule.id === b.type)?.outputs[good] ?? 0) > 0)

/** The declared build policy, in priority order. Engineering choice, not the original AI. */
const POLICY: Want[] = [
  { building: 'woodcutter', count: 2, near: o => find(o, t => o.object(t) === 'tree', o.width * o.height, { neutral: true, preferOwned: true }) },
  { building: 'stonecutter', count: 1, near: o => find(o, t => o.object(t) === 'stone', o.width * o.height, { neutral: true, preferOwned: true }) },
  { building: 'sawmill', count: 1, near: home },
  { building: 'forester', count: 1, near: o => find(o, t => o.object(t) === 'tree'), when: (_o, have) => have('woodcutter') > 0 },
  { building: 'small-residence', count: 1, near: home, when: (o, have) => have('sawmill') > 0 && (o.view.professions.carrier ?? 0) < 20 },
  { building: 'fisher', count: 1, near: o => find(o, terrainPredicate(o, 'sea')), when: (_o, have) => have('sawmill') > 0 },
  { building: 'waterworks', count: 1, near: o => find(o, terrainPredicate(o, 'river')), when: (_o, have) => have('sawmill') > 0 },
  { building: 'grain-farm', count: 1, near: holdings, when: (_o, have) => have('waterworks') > 0 },
  { building: 'mill', count: 1, near: holdings, when: (_o, have) => have('grain-farm') > 0 },
  { building: 'bakery', count: 1, near: holdings, when: (_o, have) => have('mill') > 0 },
  { building: 'coal-mine', count: 1, near: o => signs(o, 'coal'), when: o => !hasProducer(o, 'coal') },
  { building: 'charcoal-maker', count: 1, near: holdings, when: o => !hasProducer(o, 'coal')
    && o.rules.buildings.some(b => b.id === 'charcoal-maker')
    // Burning the bootstrap planks before ore or a coal consumer exists can
    // prevent that mine from ever finishing. Build this route on actual demand.
    && (hasProducer(o, 'ironore', 'active') || o.view.buildings.some(b => b.owner === o.player && !b.suspended && (o.rules.buildings.find(rule => rule.id === b.type)?.inputs.coal ?? 0) > 0))
    && ['sawmill', 'forester'].every(type => o.view.buildings.some(b => b.owner === o.player && b.type === type && b.phase === 'active' && !b.suspended)) },
  { building: 'iron-mine', count: 1, near: o => signs(o, 'ironore') },
  { building: 'iron-smelter', count: 1, near: holdings, when: (o, have) => hasProducer(o, 'coal') && have('iron-mine') > 0 },
  { building: 'toolsmith', count: 1, near: holdings, when: (_o, have) => have('iron-smelter') > 0 },
  { building: 'storage', count: 1, near: holdings, when: o => o.view.buildings.some(b => b.owner === o.player && b.shortage === 'output-full') },
  { building: 'small-residence', count: 3, near: holdings, when: (o, have) => have('bakery') > 0 && (o.view.professions.carrier ?? 0) < 25 },
  { building: 'pig-farm', count: 1, near: holdings, when: (o, have) => have('bakery') > 0 && hasProducer(o, 'grain', 'active') && hasProducer(o, 'water', 'active') && o.rules.foods.includes('meat') },
  { building: 'slaughterhouse', count: 1, near: holdings, when: (o, have) => have('pig-farm') > 0 && o.rules.foods.includes('meat') },
]

export interface EconomicAI {
  player: number, interval: number, decide: (o: Observation) => Order[], results: CommandResult[]
  /** What held the economy back at the last decision, and whether a legal action can still free it. For display and tests only. */
  diagnosis: Diagnosis[]
}

/**
 * One reason the computer's economy is held back, read from its own view. Kinds
 * follow the issue's shortages: tools, food, population, delivery, exhausted
 * working areas, and building materials. A recovery is the ordinary command the
 * computer gives for it; an unrecoverable state is one no legal action can free.
 */
export interface Diagnosis {
  kind: 'tool' | 'food' | 'population' | 'delivery' | 'exhausted' | 'materials'
  material?: 'plank' | 'stone'
  building: number, detail: string
  recovery: { type: 'demolish', building: number } | { type: 'urgent-tool', tool: string } | { type: 'dismiss', profession: string, count: number } | null
  recoverable: boolean
}

const HARVESTERS = new Set(['woodcutter', 'stonecutter', 'fisher', 'coal-mine', 'iron-mine', 'gold-mine', 'gem-mine', 'sulfur-mine'])
/** Goods any player can hand out: loose piles, doorsteps and storage, not what sites and inputs already hold. */
const free = (o: Observation, good: string): number => o.view.stacks.filter(st => st.owner === o.player && st.good === good && (st.role === 'ground' || st.role === 'output' || st.role === 'storage')).reduce((n, st) => n + st.amount, 0)

/** Own unreserved tools can be offered to a new job; committed tools cannot be taken by a survey. */
const offered = (o: Observation, good: string): number => o.view.stacks.filter(st => st.owner === o.player && st.good === good && ['ground', 'output', 'storage'].includes(st.role)).reduce((n, st) => n + (st.available ?? st.amount), 0)

/** Bootstrap checks use only owned people, available goods and known residence capacity. */
function recoveryCapacity(o: Observation) {
  const mine = o.view.buildings.filter(b => b.owner === o.player)
  const people = o.view.settlers.filter(s => s.owner === o.player)
  const births = mine.some(b => b.phase === 'active' && !b.suspended && (b.residentsRemaining ?? 0) > 0)
  const staffedSmith = mine.some(b => b.phase === 'active' && !b.suspended && b.worker && o.rules.buildings.find(r => r.id === b.type)?.workflow.kind === 'craft'
    && (o.rules.buildings.find(r => r.id === b.type)!.workflow as { choices: string[] }).choices.includes('hammer'))
  const smithProfessions = o.rules.buildings.filter(b => b.workflow.kind === 'craft' && b.workflow.choices.includes('hammer') && mine.some(m => m.type === b.id && m.phase === 'active' && !m.suspended)).map(b => b.worker)
  const equippedSmith = people.some(s => smithProfessions.includes(s.profession) && s.tool === 'hammer')
  const specialists = people.filter(s => ['geologist', 'pioneer'].includes(s.profession))
  const idle = specialists.filter(s => !s.inside && !s.cargo && s.action !== 'walking' && (!s.busy || s.diagnostic === 'duty complete'))
  const reclaim = idle.find(s => s.tool === 'hammer')
  const carriers = people.filter(s => s.profession === 'carrier').length
  const carry = carriers > 0 || births || specialists.length > 0
  const hammer = free(o, 'hammer') > 0 || people.some(s => s.profession === 'geologist' && s.tool === 'hammer')
  const forge = staffedSmith || equippedSmith || hammer
  const workforce = people.length > 0 || births
  const builder = people.some(s => s.profession === 'builder')
  const build = workforce && carry && (builder || forge)
  const food = o.rules.foods.some(g => free(o, g) > 0) || o.rules.buildings.some(rule => Object.keys(rule.outputs).some(g => o.rules.foods.includes(g))
    && (mine.some(b => b.type === rule.id && b.phase === 'active' && b.worker && !b.suspended && !['exhausted', 'no-resources'].includes(b.shortage ?? ''))
      || (build && (rule.worker === null || people.some(s => s.profession === rule.worker) || forge || free(o, o.rules.professions.find(p => p.id === rule.worker)?.tool ?? '') > 0))))
  // Preserve the surveyor while the metal chain still needs deposits. Once a
  // smith has its inputs, its hammer can create replacements for the surveyor.
  const smithReady = mine.some(b => {
    const work = o.rules.buildings.find(r => r.id === b.type)?.workflow
    return b.phase === 'active' && !b.suspended && work?.kind === 'craft' && work.choices.includes('hammer')
      && Object.entries(work.inputs).every(([good, amount]) => o.view.stacks.some(st => st.building === b.id && st.role === 'input' && st.good === good && st.amount >= amount))
  })
  const releaseHammer = !free(o, 'hammer') && !staffedSmith && !equippedSmith && (!builder || smithReady)
  // Do not recruit another construction crew with the smith's only bootstrap
  // hammer while it is being returned and carried to the existing workshop.
  const awaitingSmith = builder && !staffedSmith && !equippedSmith && smithProfessions.length > 0 && hammer
  return { people, workforce, carry, build, forge, food, awaitingSmith, reclaim: !carriers ? idle[0] : releaseHammer ? reclaim : undefined }
}

/**
 * Reads the computer's view for deadlocks and chooses one legal recovery for each:
 * an urgent order for a missing tool, a fisher for hungry mines, residences for
 * missing workers, storage for full doorsteps, demolition of a building whose
 * working area is used up, and demolition of idle buildings when their refund is
 * the only way left to pay for a sawmill or woodcutter. With no planks, logs or
 * refunds left to build those, the economy is recognised as unrecoverable.
 */
export function diagnose(o: Observation): Diagnosis[] {
  const found: Diagnosis[] = [], mine = o.view.buildings.filter(b => b.owner === o.player)
  const rules = new Map(o.rules.buildings.map(b => [b.id, b])), active = (type: string): boolean => mine.some(b => b.type === type && b.phase === 'active')
  const capacity = recoveryCapacity(o), hasPeople = capacity.workforce && capacity.carry
  if (!hasPeople) found.push({ kind: 'population', building: 0, detail: 'no carriers, returning specialists or future residents can deliver construction materials', recovery: null, recoverable: false })
  if (hasPeople && !capacity.build) found.push({ kind: 'tool', building: 0, detail: 'no builder, available hammer or equipped tool smith can bootstrap construction', recovery: null, recoverable: false })
  if (capacity.reclaim) found.push({ kind: 'tool', building: 0, detail: 'return an idle specialist and its equipment to bootstrap construction', recovery: { type: 'dismiss', profession: capacity.reclaim.profession, count: 1 }, recoverable: true })
  const urgent = new Set(o.settings.urgentTools)
  for (const b of mine) {
    const shortage = b.shortage
    if (!shortage || b.suspended) continue
    if (shortage.startsWith('tool:')) {
      // A tool lying free will be fetched; otherwise only a working smith can make one. A smith that lacks
      // its own tool cannot, so with no other smith and none lying free that building can never be staffed.
      const tool = shortage.slice(5), spare = free(o, tool) > 0
      const makers = mine.filter(m => m.phase === 'active' && !m.suspended && m.id !== b.id && rules.get(m.type)?.workflow.kind === 'craft' && (rules.get(m.type)!.workflow as { choices: string[] }).choices.includes(tool))
      // A known smith, a loose hammer, or a reusable worker is a bootstrap route; an absent smith alone is not.
      const later = capacity.forge || capacity.people.some(s => s.profession === (b.phase === 'active' ? rules.get(b.type)?.worker : b.phase === 'leveling' ? 'digger' : 'builder'))
      found.push({ kind: 'tool', building: b.id, detail: `needs ${tool}`, recovery: !spare && capacity.forge && makers.length && !urgent.has(tool) ? { type: 'urgent-tool', tool } : null, recoverable: hasPeople && (spare || makers.some(m => m.worker) || later) })
      urgent.add(tool)
    }
    else if (shortage === 'food') found.push({ kind: 'food', building: b.id, detail: capacity.food ? 'miners have no food' : 'no food or staffed producer can bootstrap food production', recovery: null, recoverable: capacity.food && hasPeople })
    else if (shortage === 'carriers' || shortage === 'settlers') found.push({ kind: 'population', building: b.id, detail: shortage === 'carriers' ? 'too few carriers to spare' : 'no free settlers', recovery: null, recoverable: hasPeople })
    else if (shortage === 'output-full') found.push({ kind: 'delivery', building: b.id, detail: 'doorstep full', recovery: null, recoverable: capacity.carry })
    else if ((shortage === 'no-resources' || shortage === 'exhausted') && HARVESTERS.has(b.type)) {
      // Keep the cleared hut while a nearby forester finishes construction and
      // replants. Demolishing it can let saplings occupy its rebuilding site.
      const harvest = rules.get(b.type)?.workflow
      const waits = b.type === 'woodcutter' && harvest?.kind === 'harvest' && mine.some(f => {
        const planting = rules.get(f.type)?.workflow
        return f.type === 'forester' && !f.suspended && planting?.kind === 'plant'
          && distance(b.workArea, f.workArea) <= harvest.radius + planting.radius
      })
      found.push({ kind: 'exhausted', building: b.id, detail: `${rules.get(b.type)?.name ?? b.type} has nothing left to work`, recovery: waits ? null : { type: 'demolish', building: b.id }, recoverable: true })
    }
  }
  // Building materials: planks come only from a sawmill fed by woodcutters, and both cost planks to build.
  const planks = free(o, 'plank'), logs = free(o, 'log'), [num, den] = o.rules.demolition.refundFraction
  const wood = active('sawmill') && (logs > 0 || active('woodcutter'))
  if (!wood) {
    const missing = ['sawmill', ...(logs > 0 ? [] : ['woodcutter'])].filter(t => !active(t))
    const need = missing.reduce((n, t) => n + Math.max(0, (rules.get(t)?.cost.plank ?? 0) - stocked(o, t)), 0)
    // Refunds: half the cost of active buildings, everything already delivered to unfinished sites.
    // The wood chain itself, the castle and military buildings are never torn down for planks.
    const spare = mine.filter(b => !b.suspended && !['castle', 'woodcutter', 'forester', 'sawmill'].includes(b.type) && !rules.get(b.type)?.military)
      .map(b => ({ id: b.id, planks: b.phase === 'active' ? Math.floor((rules.get(b.type)?.cost.plank ?? 0) * num / den) : constructionPlanks(o, b.id) }))
      .filter(b => b.planks > 0).sort((a, b) => b.planks - a.planks || a.id - b.id)
    if (planks >= need) { /* Enough planks: the build policy places the missing producer. */ }
    else if (planks + spare.reduce((n, b) => n + b.planks, 0) >= need) found.push({ kind: 'materials', building: spare[0]!.id, detail: `${need} planks needed for ${missing.join(' and ')}; tearing down for its refund`, recovery: { type: 'demolish', building: spare[0]!.id }, recoverable: true })
    else found.push({ kind: 'materials', building: 0, detail: `${need} planks needed for ${missing.join(' and ')} and no planks, logs or refunds remain`, recovery: null, recoverable: false })
  }
  // A finite granite patch can run out while the site limit is occupied by
  // buildings waiting for stone. Recover a real bootstrap budget before
  // ordering more sites. Only observed own or neutral granite establishes this route.
  const stoneCost = rules.get('stonecutter')?.cost.stone ?? 0
  if (!own(o, 'stonecutter') && find(o, t => o.object(t) === 'stone', 1, { neutral: true }).length && free(o, 'stone') < stoneCost) {
    const spare = mine.filter(b => b.phase === 'active' && !b.suspended && !['castle', 'woodcutter', 'forester', 'sawmill'].includes(b.type) && !rules.get(b.type)?.military)
      .map(b => ({ id: b.id, stone: Math.floor((rules.get(b.type)?.cost.stone ?? 0) * num / den) }))
      .filter(b => b.stone > 0).sort((a, b) => b.stone - a.stone || a.id - b.id)
    const recoverable = free(o, 'stone') + spare.reduce((n, b) => n + b.stone, 0) >= stoneCost
    found.push({ kind: 'materials', material: 'stone', building: recoverable ? spare[0]!.id : 0,
      detail: `${stoneCost} stone needed to restore stone production from known granite`,
      recovery: recoverable ? { type: 'demolish', building: spare[0]!.id } : null, recoverable })
  }
  return found
}
/** Planks already delivered to the computer's own unfinished sites of a type. */
const stocked = (o: Observation, type: string): number => o.view.buildings.filter(b => b.owner === o.player && b.type === type && b.phase !== 'active').reduce((n, b) => n + constructionPlanks(o, b.id), 0)
const constructionPlanks = (o: Observation, building: number): number => o.view.stacks.filter(st => st.building === building && st.role === 'construction' && st.good === 'plank').reduce((n, st) => n + st.amount, 0)

/**
 * Declared military difficulty: how many soldiers the computer gathers before it
 * attacks a military building it can see, and how often it sends a scout toward
 * land it has not explored. Engineering choices, not the original AI (S3-072).
 */
export interface MilitaryPolicy { attackAt: number, scoutEvery: number, scoutParty?: number }

/** Weapons, a barracks and storage for the new goods, after the economy that feeds them. */
const ARMS: Want[] = [
  { building: 'weaponsmith', count: 1, near: holdings, when: (_o, have) => have('iron-smelter') > 0 && have('toolsmith') > 0 },
  { building: 'barracks', count: 1, near: holdings, when: (_o, have) => have('weaponsmith') > 0 },
  { building: 'healers-hut', count: 1, near: holdings, when: (o, have) => have('barracks') > 0 && o.view.settlers.filter(s => s.owner === o.player && s.rank !== undefined && s.health !== undefined && s.health < (o.rules.professions.find(p => p.id === s.profession)?.soldier?.health[s.rank - 1] ?? 0)).length >= 2 },
]
// Late military economy: actual offering chains differ by civilization.
const OFFERINGS: Want[] = [
  { building: 'winery', count: 1, near: holdings, when: (o, have) => o.rules.religion?.offering === 'wine' && have('barracks') > 0 },
  { building: 'brewery', count: 1, near: holdings, when: (o, have) => o.rules.religion?.offering === 'keg' && have('barracks') > 0 && hasProducer(o, 'grain', 'active') && hasProducer(o, 'water', 'active') },
  { building: 'rice-farm', count: 1, near: holdings, when: (o, have) => o.rules.religion?.offering === 'liquor' && have('barracks') > 0 },
  { building: 'distillery', count: 1, near: holdings, when: (o, have) => o.rules.religion?.offering === 'liquor' && have('barracks') > 0 && hasProducer(o, 'rice', 'active') && hasProducer(o, 'coal', 'active') },
  { building: 'beekeeper', count: 1, near: holdings, when: (o, have) => o.rules.religion?.offering === 'mead' && have('barracks') > 0 },
  { building: 'mead-brewery', count: 1, near: holdings, when: (o, have) => o.rules.religion?.offering === 'mead' && have('barracks') > 0 && hasProducer(o, 'honey', 'active') && hasProducer(o, 'water', 'active') },
  { building: 'small-temple', count: 1, near: holdings, when: (o, have) => !!o.rules.religion && have('barracks') > 0 && (hasProducer(o, o.rules.religion.offering, 'active') || free(o, o.rules.religion.offering) > 0) },
]
const MILITARY_STORED = ['spear', 'bow']

/**
 * Military decisions from the observation alone: recruit automatically once a
 * barracks stands, meet visible enemy soldiers on its own land, scout toward
 * unexplored land, and attack the nearest enemy military building it can see
 * once its army is large enough. Every decision is an ordinary command.
 */
export function militaryOrders(o: Observation, policy: MilitaryPolicy): Order[] {
  const orders: Order[] = [], { view } = o
  const at = (p: Point): number => indexOf(o, p.x, p.y)
  // Keep a buffer above the engine's minimum carrier ratio. Recruitment
  // can resume once residences or returning workers replenish the workforce.
  const reserve = Math.ceil(view.population * o.settings.carrierRatio / 100)
  const carriers = view.professions.carrier ?? 0
  const barracks = view.buildings.some(b => b.owner === o.player && b.type === 'barracks' && b.phase === 'active' && !b.suspended)
  if (barracks && carriers >= reserve + 5 && !o.settings.recruit?.automatic) orders.push({ type: 'settings', settings: { recruitAutomatic: true } })
  else if (o.settings.recruit?.automatic && (!barracks || carriers <= reserve + 2)) orders.push({ type: 'settings', settings: { recruitAutomatic: false } })
  // Promotions spend only observed manna and affect subsequent recruits.
  // Select the lowest rank, with a stable profession order for equal ranks.
  const faith = view.religion
  if (faith && faith.next !== null && faith.manna >= faith.next) {
    const classes = Object.entries(faith.ranks).filter(([, rank]) => rank < 3).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    if (classes.length) orders.push({ type: 'promote', profession: classes[0]![0] })
  }
  const mine = view.settlers.filter(s => s.owner === o.player && s.rank !== undefined)
  if (!mine.length) return orders
  // Leave the same last troop that an ID-ordered group command would keep.
  // A soldier inside another workplace, such as a healer's hut, cannot leave
  // through the military garrison command either.
  const garrisons = new Set(view.buildings.filter(b => b.owner === o.player && b.garrison !== undefined).map(b => b.id))
  const guards = new Map<number, number>()
  for (const s of mine) if (s.inside && garrisons.has(s.inside)) guards.set(s.inside, Math.max(guards.get(s.inside) ?? 0, s.id))
  let movable = mine.filter(s => !o.soldierOrders?.get(s.id)?.treatment && (!s.inside || (guards.has(s.inside) && guards.get(s.inside) !== s.id)))
  if (!movable.length) return orders
  const outside = movable.filter(s => !s.inside); let ready = outside.filter(s => s.action !== 'walking' && !o.soldierOrders?.get(s.id)?.attack && (o.soldierOrders?.get(s.id)?.order ?? -1) < 0)
  const center = home(o)[0] ?? { x: mine[0]!.x, y: mine[0]!.y }
  // Defence: enemy soldiers seen on its own land are met where they stand.
  const intruders = view.settlers.filter(s => s.owner !== o.player && s.rank !== undefined && !s.inside && view.owner[at(s)] === o.player)
    .sort((a, b) => distance(a, center) - distance(b, center) || a.id - b.id)
  // Soldiers standing ready go first; otherwise garrisons send all but their last soldier.
  const groups = (ids: number[], order: Omit<Order, 'soldiers'>): void => {
    for (let i = 0; i < ids.length; i += 500) orders.push({ ...order, soldiers: ids.slice(i, i + 500) } as Order)
  }
  if (intruders.length) {
    const target = intruders[0]!
    // A lone idle defender should not prevent reinforcements when a larger
    // force enters our territory. Preserve existing nearby defensive orders.
    const responders = (ready.length >= intruders.length * 2 ? ready : movable).filter(s => {
      const current = o.soldierOrders?.get(s.id)
      // Do not interrupt soldiers already fighting nearby, even if a new
      // intruder has appeared. Remote assaults can still be recalled.
      if (current?.attack && distance(s, target) <= 4) return false
      if (current?.order === -2 && !current.attack && distance(s, target) <= 2) return false
      return !current || current.attack > 0 || current.order < 0 || distance({ x: current.order % o.width, y: Math.floor(current.order / o.width) }, target) > 2
    })
    groups(responders.map(s => s.id), { type: 'move-soldiers', x: target.x, y: target.y })
    return orders
  }
  const rules = new Map(o.rules.buildings.map(b => [b.id, b]))
  // Preserve troops when possible. Outside an immediate territorial defence,
  // allow seriously wounded soldiers to recover at an actual staffed healer.
  const healers = view.buildings.filter(b => b.owner === o.player && b.phase === 'active' && !b.suspended && !!b.worker && !!rules.get(b.type)?.heal)
    .map(b => { const heal = rules.get(b.type)!.heal!; return { x: b.x + heal.spot[0], y: b.y + heal.spot[1] } })
    .filter(q => q.x >= 0 && q.y >= 0 && q.x < o.width && q.y < o.height && o.explored(at(q)) && view.owner[at(q)] === o.player)
  if (healers.length) {
    const recovering = new Set<number>()
    const health = new Map(o.rules.professions.filter(p => p.soldier).map(p => [p.id, p.soldier!.health]))
    const wounded = outside.filter(s => s.health !== undefined && s.rank !== undefined && s.health * 2 <= (health.get(s.profession)?.[s.rank - 1] ?? 0))
      .sort((a, b) => a.health! - b.health! || a.id - b.id)
    let dispatched = false
    for (const soldier of wounded) {
      const current = o.soldierOrders?.get(soldier.id)
      if (healers.some(h => distance(h, soldier) <= 1 || (current?.order === at(h) && !current.attack))) { recovering.add(soldier.id); continue }
      // Limit routing work to one new patient per decision, and only check
      // destinations known to be reachable. Other wounded troops retain orders.
      if (dispatched) continue
      dispatched = true
      const region = o.reachable(soldier.id)
      const target = healers.filter(h => region.has(at(h))).sort((a, b) => distance(a, soldier) - distance(b, soldier) || at(a) - at(b))[0]
      if (target) {
        recovering.add(soldier.id)
        groups([soldier.id], { type: 'move-soldiers', x: target.x, y: target.y, mode: 'forced' })
      }
    }
    movable = movable.filter(s => !recovering.has(s.id))
    ready = ready.filter(s => !recovering.has(s.id))
  }
  if (!movable.length) return orders
  // Attack: only buildings the player currently sees are in its view at all.
  const targets = view.buildings.filter(b => b.owner !== o.player && b.phase === 'active' && rules.get(b.type)?.garrison)
    .sort((a, b) => distance(a, center) - distance(b, center) || a.id - b.id)
  const targetIds = new Set(targets.map(b => b.id))
  // Count deployable troops, not indispensable guards or patients. Reinforce an
  // existing assault even if casualties have reduced the army below the threshold.
  if (targets.length && (movable.length >= policy.attackAt || movable.some(s => targetIds.has(o.soldierOrders?.get(s.id)?.attack ?? 0)))) {
    // Keep an existing visible assault; resetting an order every decision
    // discards the soldier's path and can prevent a long march from completing.
    const already = movable.filter(s => targetIds.has(o.soldierOrders?.get(s.id)?.attack ?? 0))
    const target = targets.find(b => b.id === o.soldierOrders?.get(already[0]?.id ?? -1)?.attack) ?? targets[0]!
    groups(movable.filter(s => !targetIds.has(o.soldierOrders?.get(s.id)?.attack ?? 0)).map(s => s.id), { type: 'attack', building: target.id })
    return orders
  }
  // Scouting: the declared party approaches reachable explored frontier in a direction that turns with time.
  if (!targets.length && view.tick % policy.scoutEvery < (o.interval ?? 1)) {
    const readyIds = new Set(ready.map(s => s.id))
    const available = movable.filter(s => s.inside || readyIds.has(s.id)).sort((a, b) => Number(!readyIds.has(a.id)) - Number(!readyIds.has(b.id)) || a.id - b.id)
    if (!available.length) return orders
    const party = available.slice(0, movable.length >= policy.attackAt ? Math.max(1, Math.min(available.length, policy.scoutParty ?? 1)) : 1)
    const unknownOnRay = ([dx, dy]: readonly [number, number]): Point | null => {
      for (let step = 1; step < Math.max(o.width, o.height); step++) {
        const x = center.x + dx * step, y = center.y + dy * step
        if (x < 0 || y < 0 || x >= o.width || y >= o.height) break
        if (!o.explored(indexOf(o, x, y))) return { x, y }
      }
      return null
    }
    const ray = unknownOnRay(DIRECTIONS[Math.floor(view.tick / policy.scoutEvery) % 6]!)
    // A ray supplies direction only. Its first unseen tile may lie inside a
    // building or beyond impassable ground. March to a known reachable edge
    // so exploration never depends on the hidden destination being usable.
    const frontier: (Point & { tile: number })[] = []
    for (let tile = 0; tile < o.width * o.height; tile++) if (o.explored(tile) && neighbours(o, tile).some(next => !o.explored(next))) frontier.push({ tile, x: tile % o.width, y: Math.floor(tile / o.width) })
    const checked: ReadonlySet<number>[] = []
    for (const candidate of available) {
      if (!frontier.length || checked.some(region => region.has(at(candidate)))) continue
      const region = o.reachable(candidate.id)
      const origin = at(candidate), direction = ray ?? center
      let target: typeof frontier[number] | undefined
      for (const p of frontier) {
        if (p.tile === origin || !region.has(p.tile)) continue
        if (!target || (distance(p, direction) - distance(target, direction) || distance(p, candidate) - distance(target, candidate) || p.tile - target.tile) < 0) target = p
      }
      if (target) {
        // Select reachable escorts even if earlier IDs are on another island.
        const escort = available.filter(s => s.id !== candidate.id && region.has(at(s))).slice(0, party.length - 1)
        const soldiers = [candidate.id, ...escort.map(s => s.id)]
        orders.push({ type: 'move-soldiers', soldiers, x: target.x, y: target.y }); break
      }
      checked.push(region)
    }
  }
  return orders
}

/**
 * An economic computer player: at most two construction sites at a time, built
 * in policy order near the resources it has seen, plus one geologist sent to
 * known mountains and unexplored frontiers. Difficulty is this declared policy and cadence.
 */
export function economicAI(player: number, options: { interval?: number, maxSites?: number, military?: MilitaryPolicy, commandArmy?: boolean } = {}): EconomicAI {
  const interval = options.interval ?? 80, maxSites = options.maxSites ?? 2
  if (!Number.isSafeInteger(interval) || interval < 1 || !Number.isSafeInteger(maxSites) || maxSites < 0) throw new RangeError('Invalid AI decision cadence or construction quota')
  const policy = options.military ? [...POLICY, ...ARMS, ...OFFERINGS] : POLICY, stored = options.military ? [...STORED, ...MILITARY_STORED] : STORED
  // Decisions derive only from the observation, never from memory, so a restored game decides the same way.
  const ai: EconomicAI = {
    player, interval, results: [], diagnosis: [],
    decide(observation) {
      // Frontier expansion and ordinary construction may query the same
      // site in one decision. Cache only within this immutable observation;
      // nothing survives to the next tick or needs serialization.
      const placements = new Map<string, string | null>(), harvests = new Map<string, boolean>()
      const cacheLimit = 8192
      const o: Observation = {
        ...observation,
        placement(type, x, y) {
          const key = type + ':' + x + ':' + y
          if (placements.has(key)) return placements.get(key)!
          const value = observation.placement(type, x, y)
          if (placements.size < cacheLimit) placements.set(key, value)
          return value
        },
        harvestable(type, x, y) {
          const key = type + ':' + x + ':' + y
          if (harvests.has(key)) return harvests.get(key)!
          const value = observation.harvestable(type, x, y)
          if (harvests.size < cacheLimit) harvests.set(key, value)
          return value
        },
      }
      const orders: Order[] = []
      // Deadlock recovery comes first: each diagnosis gives at most one ordinary command.
      const diagnosis = diagnose(o)
      ai.diagnosis = diagnosis
      const demolishing = new Set<number>()
      for (const d of diagnosis) {
        const recovery = d.recovery
        if (!recovery) continue
        // Multiple shortages can be solved by the same real refund. Keep
        // every diagnosis, but tear each building down only once per batch.
        if (recovery.type === 'demolish') {
          if (demolishing.has(recovery.building)) continue
          demolishing.add(recovery.building)
        }
        orders.push(recovery)
      }
      // Extraction may use a shifted working area, just as the player's
      // ordinary control allows. A legal site need not sit on the river bank.
      for (const b of o.view.buildings.filter(b => b.owner === o.player && !b.suspended && !demolishing.has(b.id))) {
        const work = o.rules.buildings.find(rule => rule.id === b.type)?.workflow, resource = NEEDS[b.type]
        if (work?.kind !== 'extract' || work.food || !resource) continue
        const matches = resource(o)
        if (area(o, b.workArea, work.radius).some(matches)) continue
        const target = find(o, t => matches(t) && distance({ x: t % o.width, y: Math.floor(t / o.width) }, b) <= work.radius * 3, 1, { near: b, neutral: true })[0]
        if (target) orders.push({ type: 'work-area', building: b.id, ...target })
      }
      const hungry = diagnosis.some(d => d.kind === 'food'), shortHanded = diagnosis.some(d => d.kind === 'population'), blockedDelivery = diagnosis.some(d => d.kind === 'delivery')
      const sites = o.view.buildings.filter(b => b.owner === o.player && b.phase !== 'active' && !b.suspended && !demolishing.has(b.id)).length
      // Survey known own and neutral mountains until coal and iron are known: the first geologist uses a hammer,
      // later surveys reuse a geologist whose duty is done.
      const geologists = o.view.settlers.filter(s => s.owner === o.player && s.profession === 'geologist')
      const readyGeologist = geologists.find(s => !s.inside && !s.cargo && s.action !== 'walking' && (!s.busy || s.diagnostic === 'duty complete'))
      const idle = readyGeologist !== undefined
      const surveyedTiles = new Set(o.view.signs.map(sign => sign.tile))
      const missing = ['coal', 'ironore'].some(good => !o.view.signs.some(sign => sign.good === good && sign.amount > 0 && (o.view.owner[sign.tile] === 0 || o.view.owner[sign.tile] === o.player)))
      // A hammer a building is waiting for is not taken for a geologist: count unstaffed buildings whose worker uses one.
      const tools = new Map(o.rules.professions.map(p => [p.id, p.tool])), workers = new Map(o.rules.buildings.map(b => [b.id, b.worker]))
      const awaited = o.view.buildings.filter(b => b.owner === o.player && !b.suspended && !b.worker && !demolishing.has(b.id) && (b.phase !== 'active' || tools.get(workers.get(b.type) ?? '') === 'hammer')).length
      const idleCarriers = o.view.settlers.filter(s => s.owner === o.player && s.profession === 'carrier' && !s.inside && !s.cargo && !s.busy).length
      const surveyReserve = Math.ceil(o.view.population * o.settings.carrierRatio / 100)
      if (!diagnosis.some(d => d.recovery?.type === 'dismiss') && missing && own(o, 'sawmill') > 0 && o.view.buildings.some(b => b.owner === o.player && b.type === 'sawmill' && b.phase === 'active') && (geologists.length === 0 ? offered(o, 'hammer') > awaited && idleCarriers > surveyReserve : idle)) {
        const occupied = new Set(o.view.buildings.flatMap(b => footprint(o.rules.buildings.find(rule => rule.id === b.type)!, b).map(p => indexOf(o, p.x, p.y))))
        const blocked = new Set(o.rules.objects.filter(object => object.blocks).map(object => object.id))
        const mountainTerrain = terrainPredicate(o, 'mountain')
        const mountain = find(o, t => mountainTerrain(t) && !surveyedTiles.has(t) && !occupied.has(t) && !blocked.has(o.object(t) ?? ''), 1, { near: readyGeologist, neutral: true })[0]
        const walkable = new Set(o.rules.terrain.filter(t => t.walkable).map(t => t.id))
        const edge = find(o, t => walkable.has(o.terrain(t) ?? '') && !occupied.has(t) && !blocked.has(o.object(t) ?? '') && neighbours(o, t).some(next => !o.explored(next)), 1, { near: readyGeologist, neutral: true })[0]
        // Survey nearby mountains first, then reveal new land instead of cycling through distant expired signs.
        const target = mountain && (!readyGeologist || !edge || o.view.signs.length === 0 || distance(mountain, readyGeologist) <= o.rules.visibility.settler) ? mountain : edge
        if (target) orders.push({ type: 'specialists', profession: 'geologist', ...target, count: 1 })
      }
      // Recovery: once goods can be stored, store materials and tools so full doorsteps do not stop production.
      const validStored = stored.filter(g => o.rules.goods.includes(g))
      if (own(o, 'storage') > 0 && validStored.some(g => !o.settings.stored.includes(g))) orders.push({ type: 'settings', settings: { stored: [...new Set([...o.settings.stored, ...validStored])] } })
      if (options.military && options.commandArmy !== false) orders.push(...militaryOrders({ ...o, interval }, options.military))
      // Nothing can be built once materials are unrecoverable, so the computer orders no sites it cannot pay for.
      const capacity = recoveryCapacity(o)
      const stoneRule = o.rules.buildings.find(b => b.id === 'stonecutter')!
      const stoneWant = POLICY.find(w => w.building === 'stonecutter')!
      const deliveredStone = new Map<number, number>()
      for (const st of o.view.stacks) if (st.owner === o.player && st.role === 'construction' && st.good === 'stone')
        deliveredStone.set(st.building, (deliveredStone.get(st.building) ?? 0) + st.amount)
      const stoneBudget = (stoneRule.cost.stone ?? 0) + o.view.buildings.filter(b => b.owner === o.player && b.phase !== 'active' && !b.suspended && !demolishing.has(b.id)).reduce((n, b) => {
        const cost = o.rules.buildings.find(rule => rule.id === b.type)?.cost.stone ?? 0
        return n + Math.max(0, Math.min(cost, b.workRemaining) - (deliveredStone.get(b.id) ?? 0))
      }, 0)
      // Keep the quarry's real budget even before granite is discovered.
      // Free piles can still be committed to existing sites, so conservatively
      // include those costs before promising stone to optional construction.
      const quarry = o.view.buildings.some(b => b.owner === o.player && b.type === 'stonecutter' && !b.suspended && !demolishing.has(b.id) && !['exhausted', 'no-resources'].includes(b.shortage ?? ''))
      const canFund = (type: string): boolean => {
        const cost = o.rules.buildings.find(rule => rule.id === type)?.cost.stone ?? 0
        return quarry || type === 'stonecutter' || cost === 0 || free(o, 'stone') >= stoneBudget + cost
      }
      const restoreStone = free(o, 'stone') <= stoneBudget && !own(o, 'stonecutter') && o.view.buildings.some(b => b.owner === o.player && b.type === 'sawmill' && b.phase === 'active')
        && free(o, 'plank') >= (stoneRule.cost.plank ?? 0) && find(o, t => o.object(t) === 'stone', 1, { neutral: true }).length > 0
      const pioneers = o.view.settlers.filter(s => s.owner === o.player && s.profession === 'pioneer')
      const readyPioneer = pioneers.some(s => !s.inside && !s.cargo && s.action !== 'walking' && (!s.busy || s.diagnostic === 'duty complete'))
      const tool = o.rules.professions.find(p => p.id === 'pioneer')?.tool
      const carriers = idleCarriers
      const surveyCrew = geologists.length === 0 && orders.some(command => command.type === 'specialists' && command.profession === 'geologist') ? 1 : 0
      const canEquip = pioneers.length === 0 && (tool === null || (typeof tool === 'string' && offered(o, tool) > 0))
        && carriers - surveyCrew - 1 >= Math.ceil(o.view.population * o.settings.carrierRatio / 100)
      const frontier = (readyPioneer || canEquip) && !diagnosis.some(d => d.recovery?.type === 'dismiss') ? resourceFrontier(o, restoreStone ? [stoneWant] : policy) : null
      if (frontier) orders.push({ type: 'specialists', profession: 'pioneer', ...frontier, count: 1 })
      if (diagnosis.some(d => d.material === 'stone' && d.recovery) || sites >= maxSites || !capacity.build || capacity.awaitingSmith || diagnosis.some(d => (d.kind === 'materials' || d.kind === 'population') && !d.recoverable)) return orders
      if (restoreStone) {
        const at = placeNear(o, 'stonecutter', stoneWant.near(o))
        if (at && free(o, 'stone') >= (stoneRule.cost.stone ?? 0)) orders.push({ type: 'build', building: 'stonecutter', ...at })
        return orders
      }
      const counts = new Map<string, number>()
      for (const b of o.view.buildings) if (b.owner === o.player && !demolishing.has(b.id)) counts.set(b.type, (counts.get(b.type) ?? 0) + 1)
      const have = (type: string): number => counts.get(type) ?? 0
      // Hungry mines put the fisher first, and buildings without workers put a residence first, whatever the usual order.
      const timber: Want[] = !have('sawmill') && (have('woodcutter') > 0 || free(o, 'log') > 0) ? [{ building: 'sawmill', count: 1, near: home }] : []
      const reserve = Math.ceil(o.view.population * o.settings.carrierRatio / 100)
      const armyShort = !!options.military && have('barracks') > 0 && (o.view.professions.carrier ?? 0) < reserve + 5
      const incoming = o.view.buildings.some(b => b.owner === o.player && !demolishing.has(b.id) && !b.suspended && o.rules.buildings.some(rule => rule.id === b.type && rule.residents) && (b.phase !== 'active' || (b.residentsRemaining ?? 0) > 0))
      const housing: Want[] = (shortHanded || armyShort) && !incoming ? [{ building: 'small-residence', count: Math.min(8, have('small-residence') + 1), near: holdings }] : []
      const hungryMines = diagnosis.filter(d => d.kind === 'food').length
      const extraFish = hungryMines >= 2 && !o.rules.foods.some(g => free(o, g) > 0)
        && o.view.buildings.some(b => b.owner === o.player && b.type === 'fisher' && b.phase === 'active' && !b.suspended && b.worker && !b.shortage)
      const ordered = [...timber, ...(blockedDelivery ? [{ building: 'storage', count: 1, near: holdings }] : []), ...(hungry ? [{ building: 'fisher', count: extraFish ? 2 : 1, near: (o: Observation) => find(o, terrainPredicate(o, 'sea')) }] : []), ...housing, ...policy]
      for (const want of ordered as Want[]) {
        if (!o.rules.buildings.some(rule => rule.id === want.building) || have(want.building) >= want.count || (want.when && !want.when(o, have))) continue
        // An unaffordable building cannot be placed this cadence; don't scan
        // the entire city or claim new land for it until its budget recovers.
        if (!canFund(want.building)) continue
        const anchors = want.near(o)
        const site = placeNear(o, want.building, anchors)
        if (site) {
          orders.push({ type: 'build', building: want.building, ...site }); break
        }
        // Recovery: a needed resource lies outside the border, so push the border toward it with a tower.
        const need = NEEDS[want.building]
        // Unknown resources are sought by towers in a fixed rotation of directions, which also widens sight.
        const center = home(o)[0]
        const rotation = [[1, 0], [1, 1], [0, 1], [-1, 0], [-1, -1], [0, -1]][have('small-tower') % 6]!
        const explore = center ? { x: Math.max(0, Math.min(o.width - 1, center.x + rotation[0]! * 30)), y: Math.max(0, Math.min(o.height - 1, center.y + rotation[1]! * 30)) } : undefined
        // Neutral harvest anchors may be known before any workplace fits on
        // owned land. They still need expansion, just as undiscovered resources do.
        const target = need ? !anchors.some(p => o.view.owner[indexOf(o, p.x, p.y)] === o.player) ? beyond(o, need(o))[0] ?? explore : undefined : anchors.length ? explore : undefined
        if (target && canFund('small-tower') && have('small-tower') < 4 && !o.view.buildings.some(b => b.owner === o.player && b.type === 'small-tower' && b.phase !== 'active')) {
          const tower = placeNear(o, 'small-tower', borderToward(o, target))
          if (tower) { orders.push({ type: 'build', building: 'small-tower', ...tower }); break }
        }
      }
      return orders
    },
  }
  return ai
}

/** Explored tiles outside the border that would serve a want, nearest the settlement first. */
function beyond(o: Observation, test: (t: number) => boolean): Point[] {
  const center = home(o)[0]
  if (!center) return []
  const found: Point[] = []
  for (const t of area({ width: o.width, height: o.height }, center, 40)) if (o.view.owner[t] !== o.player && test(t)) found.push({ x: t % o.width, y: Math.floor(t / o.width) })
  return found.sort((a, b) => distance(a, center) - distance(b, center) || a.y - b.y || a.x - b.x).slice(0, 3)
}
/** Owned tiles at the border nearest a target, where a tower would push the border toward it. */
function borderToward(o: Observation, target: Point): Point[] {
  const edge: Point[] = []
  for (const t of area({ width: o.width, height: o.height }, target, 40)) {
    if (o.view.owner[t] !== o.player) continue
    const x = t % o.width, y = Math.floor(t / o.width)
    if (neighbours({ width: o.width, height: o.height }, t).some(n => o.view.owner[n] !== o.player)) edge.push({ x, y })
  }
  // Step a few tiles back from the edge so the tower's own footprint stays inside the border.
  return edge.sort((a, b) => distance(a, target) - distance(b, target) || a.y - b.y || a.x - b.x).slice(0, 4).map(p => ({ x: Math.round(p.x + (home(o)[0]!.x - p.x) * 0.25), y: Math.round(p.y + (home(o)[0]!.y - p.y) * 0.25) }))
}

const STORED = ['log', 'plank', 'stone', 'coal', 'ironore', 'goldore', 'iron', 'gold', 'hammer', 'shovel', 'axe', 'saw', 'pickaxe', 'scythe', 'fishingrod', 'sword']
/** Resources a want depends on, so the AI can expand toward them when none lie inside its border. */
const NEEDS: Record<string, (o: Observation) => (t: number) => boolean> = {
  woodcutter: o => t => o.object(t) === 'tree', stonecutter: o => t => o.object(t) === 'stone',
  fisher: o => terrainPredicate(o, 'sea'), waterworks: o => terrainPredicate(o, 'river'),
}

/** A known resource without room for its workplace is expanded toward through ordinary pioneer orders. */
function resourceFrontier(o: Observation, policy: Want[]): Point | null {
  const center = home(o)[0]
  if (!center) return null
  for (const want of policy) {
    if (!o.rules.buildings.some(rule => rule.id === want.building) || own(o, want.building) >= want.count || (want.when && !want.when(o, type => own(o, type)))) continue
    const workflow = o.rules.buildings.find(rule => rule.id === want.building)?.workflow
    const mineral = workflow?.kind === 'extract' && workflow.food ? workflow.resource : null
    const visible = NEEDS[want.building]
    if ((!mineral && !visible) || placeNear(o, want.building, want.near(o))) continue
    const known = mineral ? o.view.signs.filter(sign => sign.good === mineral && sign.amount > 0 && [0, o.player].includes(o.view.owner[sign.tile]!))
      .map(sign => ({ x: sign.tile % o.width, y: Math.floor(sign.tile / o.width) }))
      .sort((a, b) => distance(a, center) - distance(b, center) || a.y - b.y || a.x - b.x)
      : find(o, visible!(o), 1, { neutral: true })
    const target = known[0]
    if (target) {
      const walkable = new Set(o.rules.terrain.filter(t => t.walkable).map(t => t.id))
      const blocked = new Set(o.rules.objects.filter(object => object.blocks).map(object => object.id))
      const occupied = new Set(o.view.buildings.flatMap(b => footprint(o.rules.buildings.find(rule => rule.id === b.type)!, b).map(p => indexOf(o, p.x, p.y))))
      let frontier: Point | undefined, bestDistance = Infinity
      for (let tile = 0; tile < o.width * o.height; tile++) {
        if (o.view.owner[tile] !== 0 || !o.explored(tile) || !walkable.has(o.terrain(tile) ?? '') || blocked.has(o.object(tile) ?? '') || occupied.has(tile)) continue
        if (!neighbours(o, tile).some(next => o.view.owner[next] === o.player)) continue
        const point = { x: tile % o.width, y: Math.floor(tile / o.width) }, d = distance(point, target)
        // Row-major traversal preserves the old stable distance/y/x tie-break.
        if (d < bestDistance) { bestDistance = d; frontier = point }
      }
      if (frontier) return frontier
    }
  }
  return null
}

// Exact old row-major ring order, prepared once rather than scanning every
// interior square for each resource anchor on each decision.
const SITE_OFFSETS: Point[] = []
for (let r = 0; r <= 14; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++)
  if (Math.max(Math.abs(dx), Math.abs(dy)) === r) SITE_OFFSETS.push({ x: dx, y: dy })

function placeNear(o: Observation, type: string, anchors: Point[]): Point | null {
  // Nearby resource anchors share most candidate tiles. Keep their first
  // occurrence so the same pure placement check runs once per search.
  const checked = new Set<number>()
  // Harvesting and extracting buildings must have their resource within their working radius.
  const building = o.rules.buildings.find(b => b.id === type)
  const workflow = building?.workflow
  const mine = workflow?.kind === 'extract' && !!workflow.food
  const forecast = mine ? surveyedMineForecast(o.view, o.rules, type) : null
  const need = mine ? null : NEEDS[type]?.(o)
  const radius = workflow && 'radius' in workflow ? workflow.radius : 0
  const workingReach = workflow?.kind === 'extract' && !workflow.food ? radius * 3 : radius
  const shifted = !!need && workingReach > radius
  const serves = (x: number, y: number): boolean => (!need || !radius || area(o, { x, y }, workingReach).some(t => (!shifted || (o.explored(t) && (o.view.owner[t] === o.player || o.view.owner[t] === 0))) && need(t)))
    && (!forecast || forecast({ x, y }))
    && (workflow?.kind !== 'harvest' || o.harvestable(type, x, y))
  for (const anchor of anchors) {
    for (const offset of SITE_OFFSETS) {
      const x = anchor.x + offset.x, y = anchor.y + offset.y
      if (x < 0 || y < 0 || x >= o.width || y >= o.height) continue
      const tile = indexOf(o, x, y)
      if (!o.explored(tile) || checked.has(tile)) continue
      checked.add(tile)
      if (building?.ground && !building.ground.includes(o.terrain(tile) ?? '')) continue
      if (!o.placement(type, x, y) && serves(x, y)) return { x, y }
    }
  }
  if (!anchors.length) return null
  // Once the nearby city fills, known owned ground can still have room.
  // Enumerate it once instead of extending the nested ring loops across the
  // whole map. Nearby choices above keep their established preference.
  const distant: (Point & { rank: number })[] = []
  for (let tile = 0; tile < o.width * o.height; tile++) {
    if (checked.has(tile) || !o.explored(tile) || o.view.owner[tile] !== o.player) continue
    if (building?.ground && !building.ground.includes(o.terrain(tile) ?? '')) continue
    const x = tile % o.width, y = Math.floor(tile / o.width)
    let rank = Infinity
    for (const anchor of anchors) rank = Math.min(rank, Math.max(Math.abs(x - anchor.x), Math.abs(y - anchor.y)))
    distant.push({ x, y, rank })
  }
  distant.sort((a, b) => a.rank - b.rank || a.y - b.y || a.x - b.x)
  for (const { x, y } of distant) if (!o.placement(type, x, y) && serves(x, y)) return { x, y }
  return null
}

/** Runs a computer player's decisions on its cadence by enqueuing ordinary commands for the current tick. */
export function stepAI(session: Session, ai: EconomicAI, sequence: { next: number }, phase = 0): void {
  if (session.state.tick % ai.interval !== phase || session.state.mission?.outcome[ai.player] === 'lost' || session.state.mission?.outcome[ai.player] === 'won') return
  for (const order of ai.decide(observe(session, ai.player))) {
    const rejected = session.enqueue({ ...order, tick: session.state.tick, player: ai.player, seq: sequence.next++ })
    if (rejected) { ai.results.push(rejected); if (ai.results.length > 256) ai.results.shift() }
  }
}
