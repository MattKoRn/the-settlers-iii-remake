import type { Context } from './engine/context'
import type { Settler } from './engine/state'

export interface Upgrade {
  id: string
  tab: 'Military' | 'Economy'
  sub: string
  name: string
  description: string
  cap: number | null
}

const classes = ['swordsman', 'pikeman', 'bowman'] as const
const title = (s: string): string => s.replace(/(^|-)([a-z])/g, (_, space: string, ch: string) => (space ? ' ' : '') + ch.toUpperCase())
const military: Upgrade[] = classes.flatMap(unit => {
  const make = (key: string, name: string, description: string): Upgrade => ({ id: unit + ':' + key, tab: 'Military', sub: title(unit), name, description, cap: null })
  return [
    make('attack', 'Weapon mastery', 'Increases all outgoing damage.'),
    make('defense', 'Armour mastery', 'Reduces all incoming damage.'),
    ...classes.map(enemy => make('attack-' + enemy, 'Slayer: ' + title(enemy), 'Increases damage against ' + enemy + ' units.')),
    ...classes.map(enemy => make('defense-' + enemy, 'Guard: ' + title(enemy), 'Reduces damage from ' + enemy + ' units.')),
    make('home', 'Homeland defender', 'Increases damage on your own territory.'),
    make('away', 'Expeditionary force', 'Increases damage outside your territory.'),
  ]
})
const workshops: Record<string, string[]> = {
  'Timber & stone': ['woodcutter', 'forester', 'stonecutter', 'sawmill'],
  'Food & drink': ['fisher', 'grain-farm', 'waterworks', 'mill', 'bakery', 'pig-farm', 'slaughterhouse', 'winery'],
  'Mining & fuel': ['coal-mine', 'iron-mine', 'gold-mine', 'charcoal-maker'],
  'Metal & tools': ['iron-smelter', 'gold-smelter', 'toolsmith', 'weaponsmith'],
}
export const UPGRADES: readonly Upgrade[] = [...military, ...Object.entries(workshops).flatMap(([sub, ids]) => ids.map(id => ({
  id: 'work:' + id, tab: 'Economy' as const, sub, name: title(id), description: 'Reduces work time by 1% per level (up to 50%). Travel and goods requirements are unchanged.', cap: 50,
})))]
export const DROP_SECONDS = 600
export const PROFILE_KEY = 'settlers-iii:permanent-upgrades:v1'
export type Levels = Record<string, string>
export interface OfflineReport { seconds: number, drops: Levels }
export type RewardFocus = 'balanced' | 'economy' | 'military'
export const rewardFocus = (value: unknown): RewardFocus => value === 'economy' || value === 'military' ? value : 'balanced'
export const rewardWeight = (u: Upgrade, focus: RewardFocus): number => (focus === 'economy' && u.tab === 'Economy') || (focus === 'military' && u.tab === 'Military') ? 2 : 1
export type RivalDifficulty = 'relaxed' | 'standard' | 'challenging'
export const rivalDifficulty = (value: unknown): RivalDifficulty => value === 'relaxed' || value === 'challenging' ? value : 'standard'
export const RIVAL_LEVEL_PERCENT = { relaxed: 70, standard: 100, challenging: 130 } as const
export interface ProgressView {
  enabled: boolean
  levels: Levels
  offline: OfflineReport | null
  chat: string[]
  open: boolean
  autoPlay: boolean
  autoMilitary: boolean
  autoClaim: boolean
  difficulty: RivalDifficulty
  rewardFocus: RewardFocus
  totalLevels: string
  cappedWorkshops: number
  autoCamera: boolean
  cameraTour: boolean
  cameraSubject: string
  autoAdvice: string
  battle: boolean
  manualOverride: boolean
  banked: number
  nextDropSeconds: number
  nextOfflineSeconds: number
  error: string
}
export const emptyProgress = (): ProgressView => ({ enabled: false, levels: {}, offline: null, chat: [], open: false, autoPlay: false, autoMilitary: true, autoClaim: false, difficulty: 'standard', rewardFocus: 'balanced', totalLevels: '0', cappedWorkshops: 0, autoCamera: false, cameraTour: true, cameraSubject: '', autoAdvice: '', battle: false, manualOverride: false, banked: 0, nextDropSeconds: DROP_SECONDS, nextOfflineSeconds: DROP_SECONDS, error: '' })

/** bijective base-26 suffixes after T; no fixed suffix table or floating point conversion of bigint. */
export function formatNumber(value: number | bigint | string | null | undefined): string {
  if (value == null) return '—'
  if (typeof value === 'number' && !Number.isFinite(value)) return String(value)
  if (typeof value === 'number' && Math.abs(value) < 1000) return String(value)
  let n: bigint
  try { n = typeof value === 'number' ? BigInt(Math.trunc(value)) : BigInt(value) }
  catch { return String(value) }
  const negative = n < 0n
  const digits = (negative ? -n : n).toString()
  const group = Math.floor((digits.length - 1) / 3)
  if (!group) return n.toString()
  let suffix = ['', 'K', 'M', 'B', 'T'][group]
  if (!suffix) {
    let index = group - 5, letters = ''
    // Start at aa after T, then ab ... zz, aaa ...; no collisions with K/M/B/T.
    let length = 2, span = 26 ** length
    while (index >= span) { index -= span; length++; span *= 26 }
    for (let i = 0; i < length; i++) { letters = String.fromCharCode(97 + index % 26) + letters; index = Math.floor(index / 26) }
    suffix = letters
  }
  const whole = digits.length - group * 3
  const decimal = digits.slice(whole, whole + 2).replace(/0+$/, '')
  return (negative ? '-' : '') + digits.slice(0, whole) + (decimal ? '.' + decimal : '') + suffix
}

export function duration(seconds: number): string {
  const n = Math.max(0, Math.floor(seconds))
  return Math.floor(n / 86400) + ' days, ' + Math.floor(n % 86400 / 3600) + ' hours, ' + Math.floor(n % 3600 / 60) + ' minutes, ' + n % 60 + ' seconds'
}

const level = (levels: Levels, id: string): bigint => BigInt(levels[id] ?? '0')
function cleanLevels(raw: unknown, cap = true): Levels {
  const result: Levels = {}
  if (!raw || typeof raw !== 'object') return result
  for (const item of UPGRADES) {
    const value = (raw as Record<string, unknown>)[item.id]
    if (typeof value !== 'string' || !/^\d+$/.test(value)) continue
    const digits = value.replace(/^0+/, '') || '0'
    // Old or manually edited reports may contain zero-count entries; these
    // are not rewards and should not produce misleading "+0 levels" cards.
    if (!cap && digits === '0') continue
    result[item.id] = cap && item.cap !== null && (digits.length > String(item.cap).length || Number(digits) > item.cap) ? String(item.cap) : digits
  }
  return result
}
interface Stored { levels: Levels, lastSeen: number, active?: number, offlineRemainder?: number, unreportedSeconds?: number, pending: OfflineReport | null, chat: string[], autoPlay: boolean, autoCamera: boolean, autoMilitary?: boolean, autoClaim?: boolean, cameraTour?: boolean, difficulty?: RivalDifficulty, rewardFocus?: RewardFocus }
type Device = Pick<Storage, 'getItem' | 'setItem'>

/** A device-local profile, independent of settlement slots and rule identities. */
export class Progression {
  readonly view: ProgressView = { ...emptyProgress(), enabled: true }
  private seen: number
  private active = 0
  private offlineRemainder = 0
  private unreportedSeconds = 0
  private stored: string | null = null
  constructor(private device: Device | null, now = Date.now(), private rng: () => number = Math.random) {
    // Callers supplying an invalid initial clock cannot poison later saves.
    if (!Number.isSafeInteger(now) || now < 0) now = Date.now()
    this.seen = now
    try {
      const raw = this.device?.getItem(PROFILE_KEY) ?? null
      this.stored = raw
      if (!raw) { this.save(now); return }
      const p = JSON.parse(raw) as Partial<Stored>
      if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error('Invalid permanent profile')
      this.view.levels = cleanLevels(p.levels)
      this.view.chat = Array.isArray(p.chat) ? p.chat.filter((x): x is string => typeof x === 'string').slice(-100).map(line => line.slice(0, 512)) : []
      this.view.autoPlay = p.autoPlay === true; this.view.autoCamera = p.autoCamera === true
      this.view.autoMilitary = p.autoMilitary !== false; this.view.autoClaim = p.autoClaim === true; this.view.cameraTour = p.cameraTour !== false; this.view.difficulty = rivalDifficulty(p.difficulty); this.view.rewardFocus = rewardFocus(p.rewardFocus)
      if (p.pending && Number.isSafeInteger(p.pending.seconds) && p.pending.seconds >= 0) this.view.offline = { seconds: p.pending.seconds, drops: cleanLevels(p.pending.drops, false) }
      this.active = typeof p.active === 'number' && Number.isFinite(p.active) && p.active >= 0 ? Math.min(Number.MAX_SAFE_INTEGER, p.active) : 0
      this.offlineRemainder = typeof p.offlineRemainder === 'number' && Number.isFinite(p.offlineRemainder) && p.offlineRemainder >= 0 && p.offlineRemainder < DROP_SECONDS ? p.offlineRemainder : 0
      this.unreportedSeconds = typeof p.unreportedSeconds === 'number' && Number.isFinite(p.unreportedSeconds) && p.unreportedSeconds >= 0 && p.unreportedSeconds < 60 ? p.unreportedSeconds : 0
      this.seen = typeof p.lastSeen === 'number' && Number.isSafeInteger(p.lastSeen) && p.lastSeen >= 0 ? p.lastSeen : now
      this.resume(now)
    }
    catch { this.device = null; this.view.error = 'Permanent profile could not be read. Progress is temporary; the existing profile was left untouched.' }
  }

  snapshot(): ProgressView {
    return { ...this.view, totalLevels: Object.values(this.view.levels).reduce((sum, value) => sum + BigInt(value), 0n).toString(), cappedWorkshops: UPGRADES.filter(u => u.cap !== null && level(this.view.levels, u.id) >= BigInt(u.cap)).length, banked: Math.floor(this.active / DROP_SECONDS), nextDropSeconds: Math.ceil(DROP_SECONDS - this.active % DROP_SECONDS), nextOfflineSeconds: Math.ceil(DROP_SECONDS - this.offlineRemainder), levels: { ...this.view.levels }, chat: [...this.view.chat], offline: this.view.offline ? { seconds: this.view.offline.seconds, drops: { ...this.view.offline.drops } } : null }
  }
  save(now = Date.now()): void {
    // Reject invalid timestamps without poisoning the persisted high-water mark.
    if (!Number.isSafeInteger(now) || now < 0) return
    this.seen = Math.max(this.seen, now)
    if (!this.device) { this.view.error ||= 'Permanent profile storage is unavailable.'; return }
    try {
      const { levels, offline, chat, autoPlay, autoCamera, autoMilitary, autoClaim, cameraTour, difficulty, rewardFocus } = this.view
      // Optimistic conflict detection: never overwrite a profile changed by another tab.
      // localStorage has no atomic compare-and-swap, so this is not a multi-tab lock.
      if (this.device.getItem(PROFILE_KEY) !== this.stored) {
        this.device = null
        this.view.error = 'Another game window changed the upgrade profile. This window is temporary; reload to use the saved profile.'
        return
      }
      const next = JSON.stringify({ levels, lastSeen: this.seen, active: this.active, offlineRemainder: this.offlineRemainder, unreportedSeconds: this.unreportedSeconds, pending: offline, chat, autoPlay, autoCamera, autoMilitary, autoClaim, cameraTour, difficulty, rewardFocus } satisfies Stored)
      this.device.setItem(PROFILE_KEY, next)
      this.stored = next
      this.view.error = ''
    }
    catch { this.view.error = 'Permanent profile could not be saved. Keep this window open and check device storage.' }
  }
  resume(now = Date.now()): void {
    if (!Number.isSafeInteger(now) || now < 0) return
    const seconds = Math.max(0, (now - this.seen) / 1000)
    if (seconds > 0) {
      // Work in milliseconds to avoid floating-point drift across fractional tab switches.
      const accrued = BigInt(now - this.seen) + BigInt(Math.round(this.offlineRemainder * 1000))
      const interval = BigInt(DROP_SECONDS * 1000)
      const complete = Number(accrued / interval) * DROP_SECONDS
      this.offlineRemainder = Number(accrued % interval) / 1000
      const drops = this.offlineDrops(complete)
      // Brief tab switches should not block play with an empty modal.
      const unreported = BigInt(now - this.seen) + BigInt(Math.round(this.unreportedSeconds * 1000))
      if (this.view.offline || unreported >= 60_000n || Object.keys(drops).length) {
        const pending = this.view.offline ?? { seconds: 0, drops: {} }
        for (const [id, n] of Object.entries(drops)) pending.drops[id] = (level(pending.drops, id) + BigInt(n)).toString()
        pending.seconds = Math.min(Number.MAX_SAFE_INTEGER, pending.seconds + Number(unreported / 1000n))
        this.unreportedSeconds = Number(unreported % 1000n) / 1000
        this.view.offline = pending
        this.view.open = false
      }
      else this.unreportedSeconds = Number(unreported) / 1000
    }
    this.save(now)
  }
  /** Sleep or OS suspension may leave a visible tab without a visibility event.
   * Attribute long frame gaps to offline time exactly once, not active time.
   * Preserve a newer saved high-water mark and ignore clock rollback. */
  resumeAfterStall(previous: number, now: number): boolean {
    if (!Number.isSafeInteger(previous) || previous < 0 || !Number.isSafeInteger(now) || now - previous < 60_000 || now <= this.seen) return false
    this.seen = Math.max(this.seen, previous)
    this.resume(now)
    return true
  }
  dismiss(): void { this.view.offline = null; this.save() }
  /** After a report is acknowledged, redeem only already-earned active credit.
   * Battle mode and the player's auto-claim preference still apply. */
  dismissAndClaim(): string | null { this.dismiss(); return this.claimAutomatically() }
  activeTime(seconds: number): void {
    if (seconds <= 0 || !Number.isFinite(seconds)) return
    this.active = Math.min(Number.MAX_SAFE_INTEGER, this.active + seconds)
    // Frame-duration additions can land a fraction of a microsecond below an earned interval.
    const boundary = Math.round(this.active / DROP_SECONDS) * DROP_SECONDS
    if (Number.isSafeInteger(boundary) && Math.abs(this.active - boundary) < 1e-7) this.active = boundary
  }

  private eligible(): Upgrade[] { return UPGRADES.filter(u => u.cap === null || level(this.view.levels, u.id) < BigInt(u.cap)) }
  private award(u: Upgrade, amount: bigint, drops: Levels): void {
    const previous = level(this.view.levels, u.id)
    const gained = u.cap === null ? amount : amount < BigInt(u.cap) - previous ? amount : BigInt(u.cap) - previous
    if (gained <= 0n) return
    this.view.levels[u.id] = (previous + gained).toString()
    drops[u.id] = (level(drops, u.id) + gained).toString()
  }
  private roll(drops: Levels, choices = this.eligible()): void {
    if (!choices.length) return
    const sample = this.rng()
    const weights = choices.reduce((sum, u) => sum + rewardWeight(u, this.view.rewardFocus), 0)
    let index = Math.max(0, Math.min(weights - 1, Math.floor((Number.isFinite(sample) ? sample : 0) * weights)))
    const item = choices.find(u => { index -= rewardWeight(u, this.view.rewardFocus); return index < 0 })
    if (item) {
      this.award(item, 1n, drops)
      if (item.cap !== null && level(this.view.levels, item.id) >= BigInt(item.cap)) choices.splice(choices.indexOf(item), 1)
    }
  }
  private announce(drops: Levels, source: string): void {
    for (const u of UPGRADES) if (drops[u.id]) this.view.chat.push('[Upgrade drop · ' + source + '] ' + u.sub + ' / ' + u.name + ' +' + formatNumber(drops[u.id]) + ' → Lv ' + formatNumber(this.view.levels[u.id]))
    this.view.chat = this.view.chat.slice(-100).map(line => line.slice(0, 512))
  }
  /** Each complete interval earns one banked drop, redeemed on a kill. */
  kill(): string | null { return this.redeem('kill') }
  /** Peaceful games have no kills; claim one existing banked interval instead. */
  claimPeaceful(requested = 1): string | null {
    if (this.view.battle || this.view.offline || !Number.isSafeInteger(requested) || requested < 1) return null
    return this.redeem('settlement', Math.min(50, requested))
  }
  /** Optional automation redeems earned intervals, never bonus drops. */
  claimAutomatically(): string | null {
    return this.view.autoClaim && this.active >= DROP_SECONDS ? this.claimPeaceful(50) : null
  }
  private redeem(source: 'kill' | 'settlement', requested = 1): string | null {
    const count = Math.min(requested, Math.floor(this.active / DROP_SECONDS))
    if (count < 1) return null
    const drops: Levels = {}, choices = this.eligible()
    let awarded = 0
    for (; awarded < count && choices.length; awarded++) this.roll(drops, choices)
    if (!awarded) return null
    this.active -= awarded * DROP_SECONDS
    this.announce(drops, source); this.save()
    return awarded > 1 ? 'Claimed ' + awarded + ' settlement upgrades. See upgrade chat for details.' : this.view.chat.at(-1) ?? null
  }
  /** For long absences, batch awards without replaying millions of ticks. No elapsed-time cap. */
  offlineDrops(seconds: number): Levels {
    if (!Number.isSafeInteger(seconds) || seconds < 0) return {}
    if (seconds === 0) return {}
    // Derive the fraction from integer seconds; subtracting large floating
    // quotients can round a nearly complete interval to a full one.
    const remainder = seconds % DROP_SECONDS
    const whole = (seconds - remainder) / DROP_SECONDS
    const fraction = remainder / DROP_SECONDS
    let count = whole
    if (fraction > 0) {
      const sample = this.rng()
      if (Number.isFinite(sample) && Math.max(0, Math.min(1, sample)) < fraction) count++
    }
    const drops: Levels = {}
    // Keep long offline claims proportional to the complete elapsed duration. For very large counts,
    // distribute bulk shares first; random individual rolls preserve the remainder and capped redistribution.
    while (count > 1000) {
      const choices = this.eligible()
      if (!choices.length) break
      const share = Math.floor(count / choices.reduce((sum, u) => sum + rewardWeight(u, this.view.rewardFocus), 0))
      if (share < 1) break
      for (const u of choices) {
        const before = level(drops, u.id)
        this.award(u, BigInt(share) * BigInt(rewardWeight(u, this.view.rewardFocus)), drops)
        count -= Number(level(drops, u.id) - before)
      }
    }
    const choices = this.eligible()
    for (let i = 0; i < count && choices.length; i++) this.roll(drops, choices)
    this.announce(drops, 'offline')
    return drops
  }
}

/** Computer profiles are temporary and scaled by the player's average level, with per-stat seeded variance. */
export function computerLevels(levels: Levels, seed: number, player: number, difficulty: RivalDifficulty = 'standard'): Levels {
  const groups = { Military: UPGRADES.filter(u => u.tab === 'Military'), Economy: UPGRADES.filter(u => u.tab === 'Economy') }
  const totals = { Military: groups.Military.reduce((sum, u) => sum + level(levels, u.id), 0n), Economy: groups.Economy.reduce((sum, u) => sum + level(levels, u.id), 0n) }
  let state = (seed ^ Math.imul(player, 0x9e3779b9)) >>> 0
  const result: Levels = {}
  for (const u of UPGRADES) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const percent = BigInt(65 + state % 71)
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const denominator = BigInt(groups[u.tab].length * 100)
    // Scale the same seeded stat without changing standard-profile results.
    const n = (totals[u.tab] * percent * BigInt(RIVAL_LEVEL_PERCENT[rivalDifficulty(difficulty)]) + (BigInt(state) % denominator) * 100n) / (denominator * 100n)
    result[u.id] = (u.cap !== null && n > BigInt(u.cap) ? BigInt(u.cap) : n).toString()
  }
  return result
}

interface Modifiers { levels: (player: number) => Levels; kill: (player: number, victim: number) => void }
const modifiers = new WeakMap<Context, Modifiers>()
export function installModifiers(ctx: Context, value: Modifiers): void { modifiers.set(ctx, value) }
const EMPTY: Levels = {}
// Convert only enough significant digits to compute a bounded engine multiplier; stored levels stay exact.
const bonusCache = new WeakMap<Levels, Map<string, { raw: string, value: number }>>()
function bonus(levels: Levels, key: string): number {
  const raw = levels[key]
  if (!raw || raw === '0') return 0
  let cache = bonusCache.get(levels)
  if (!cache) { cache = new Map(); bonusCache.set(levels, cache) }
  const previous = cache.get(key)
  if (previous?.raw === raw) return previous.value
  const digits = raw.replace(/^0+/, '') || '0'
  const value = digits.length < 15 ? Math.log1p(Number(digits) * 0.12) : Math.log(Number(digits.slice(0, 15)) * 0.12) + (digits.length - 15) * Math.LN10
  cache.set(key, { raw, value })
  return value
}
export function combatDamage(ctx: Context, attacker: Settler, target: Settler, base: number, home: boolean): number {
  const mod = modifiers.get(ctx)
  if (!mod) return base
  const a = mod.levels(attacker.owner) ?? EMPTY, d = mod.levels(target.owner) ?? EMPTY
  const attack = attacker.profession + ':', defense = target.profession + ':'
  const log = bonus(a, attack + 'attack') + bonus(a, attack + 'attack-' + target.profession) + bonus(a, attack + (home ? 'home' : 'away')) - bonus(d, defense + 'defense') - bonus(d, defense + 'defense-' + attacker.profession)
  if (base <= 0) return base
  return Math.max(1, Math.round(base * Math.exp(Math.max(-Math.log(4), Math.min(Math.log(4), log)))))
}
// Share existing permanent levels with equivalent faction-specific workshops.
 // No new roll entries: the saved 50-upgrade catalog and drop odds are unchanged.
const WORK_EQUIVALENTS: Readonly<Record<string, string>> = {
  brewery: 'winery', distillery: 'winery', 'mead-brewery': 'winery',
  'rice-farm': 'grain-farm', beekeeper: 'grain-farm',
  'gem-mine': 'gold-mine', 'sulfur-mine': 'coal-mine',
}
export function workTicks(ctx: Context, owner: number, building: string, ticks: number): number {
  const mod = modifiers.get(ctx)
  if (!mod) return ticks
  const raw = Number(mod.levels(owner)['work:' + (WORK_EQUIVALENTS[building] ?? building)] ?? 0)
  const n = Number.isNaN(raw) ? 0 : Math.max(0, Math.min(50, raw))
  return Math.max(1, Math.ceil(ticks * (100 - n) / 100))
}
export function recordUpgradeKill(ctx: Context, killer: number, victim: number): void {
  if (killer !== victim) modifiers.get(ctx)?.kill(killer, victim)
}
