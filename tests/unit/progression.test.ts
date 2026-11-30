import { describe, expect, test } from 'bun:test'
import type { Context } from '../../resources/game/engine/context'
import type { Settler } from '../../resources/game/engine/state'
import { combatDamage, computerLevels, duration, formatNumber, installModifiers, PROFILE_KEY, Progression, recordUpgradeKill, UPGRADES, workTicks } from '../../resources/game/progression'

function device() {
  const data = new Map<string, string>()
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value) } }
}
const total = (levels: Record<string, string>): bigint => Object.values(levels).reduce((sum, n) => sum + BigInt(n), 0n)

describe('permanent progression', () => {
  test('50 unique upgrades, only production time is capped', () => {
    expect(UPGRADES.length).toBe(50)
    expect(new Set(UPGRADES.map(u => u.id)).size).toBe(50)
    expect(UPGRADES.filter(u => u.cap === null).length).toBe(30)
    expect(UPGRADES.filter(u => u.cap === 50).length).toBe(20)
  })
  test('one expected drop per 600 seconds, including long offline absences', () => {
    const p = new Progression(device(), 0, () => 0)
    expect(total(p.offlineDrops(600))).toBe(1n)
    const seconds = 365 * 24 * 3600 * 10
    expect(total(p.offlineDrops(seconds))).toBe(BigInt(seconds / 600))
    for (const u of UPGRADES.filter(u => u.cap !== null)) expect(BigInt(p.view.levels[u.id] ?? '0') <= BigInt(u.cap!)).toBe(true)
  })
  test('offline report survives reload and cannot award the same time twice', () => {
    const store = device()
    new Progression(store, 1000, () => 0)
    const p = new Progression(store, 601000, () => 0)
    expect(p.view.offline?.seconds).toBe(600)
    expect(total(p.view.levels)).toBe(1n)
    const reloaded = new Progression(store, 601000, () => 0)
    expect(reloaded.view.offline?.seconds).toBe(600)
    expect(total(reloaded.view.levels)).toBe(1n)
    reloaded.dismiss()
    expect(JSON.parse(store.getItem(PROFILE_KEY)!).pending).toBeNull()
  })
  test('kills redeem banked active time and report in the chat', () => {
    const p = new Progression(device(), 0, () => 0)
    expect(p.kill()).toBeNull()
    p.activeTime(600)
    expect(p.kill()).toContain('Upgrade drop')
    expect(total(p.view.levels)).toBe(1n)
    expect(p.kill()).toBeNull()
  })
  test('short sessions carry offline remainder and clock rollback cannot repeat awards', () => {
    const store = device()
    new Progression(store, 1000, () => 0)
    const a = new Progression(store, 301000, () => 0)
    expect(total(a.view.levels)).toBe(0n)
    const b = new Progression(store, 601000, () => 0)
    expect(total(b.view.levels)).toBe(1n)
    new Progression(store, 1000, () => 0)
    expect(total(new Progression(store, 601000, () => 0).view.levels)).toBe(1n)
  })
  test('frequent kills and reloads preserve earned active intervals', () => {
    const store = device(), a = new Progression(store, 1000, () => 0)
    a.activeTime(300)
    expect(a.kill()).toBeNull()
    a.save(1000)
    const b = new Progression(store, 1000, () => 0)
    b.activeTime(1500)
    expect(b.kill()).not.toBeNull()
    expect(b.kill()).not.toBeNull()
    expect(b.kill()).not.toBeNull()
    expect(b.kill()).toBeNull()
    expect(total(b.view.levels)).toBe(3n)
  })
  test('brief absences retain fractions without opening an empty modal', () => {
    const store = device(), a = new Progression(store, 1000, () => 0)
    a.resume(1500)
    expect(a.view.offline).toBeNull()
    const b = new Progression(store, 601000, () => 0)
    expect(total(b.view.levels)).toBe(1n)
  })
  test('a stale tab cannot overwrite a newer profile', () => {
    const store = device(), a = new Progression(store, 1000, () => 0), b = new Progression(store, 1000, () => 0)
    a.activeTime(600); a.kill(); a.save(2000)
    const latest = store.getItem(PROFILE_KEY)
    b.activeTime(1200); b.save(3000)
    expect(store.getItem(PROFILE_KEY)).toBe(latest)
    expect(b.view.error).toContain('Another game window')
  })
  test('military upgrades do not inflate computer economic levels', () => {
    const levels = { 'swordsman:attack': '100000' }
    const ai = computerLevels(levels, 42, 2)
    expect(ai['work:woodcutter']).toBe('0')
    expect(BigInt(ai['swordsman:attack']!)).toBeGreaterThan(0n)
  })
  test('unbounded levels are preserved as decimal strings', () => {
    const store = device()
    const id = UPGRADES[0]!.id
    store.setItem(PROFILE_KEY, JSON.stringify({ levels: { [id]: '1' + '0'.repeat(300), 'work:woodcutter': '999999' }, lastSeen: 1000 }))
    const p = new Progression(store, 1000, () => 0)
    expect(p.view.levels[id]).toBe('1' + '0'.repeat(300))
    expect(p.view.levels['work:woodcutter']).toBe('50')
  })
  test('temporary AI profiles are reproducible, variable, and do not modify the permanent profile', () => {
    const levels = Object.fromEntries(UPGRADES.map(u => [u.id, '100']))
    const first = computerLevels(levels, 2, 2)
    expect(first).toEqual(computerLevels(levels, 2, 2))
    expect(first).not.toEqual(computerLevels(levels, 2, 3))
    expect(levels['work:woodcutter']).toBe('100')
    expect(first['work:woodcutter']).toBe('50')
  })
  test('work and combat modifiers are scoped to the installed session', () => {
    const ctx = {} as Context, other = {} as Context
    const attacker = { owner: 1, profession: 'swordsman' } as Settler
    const target = { owner: 2, profession: 'pikeman' } as Settler
    const kills: number[] = []
    installModifiers(ctx, { levels: player => player === 1 ? { 'swordsman:attack': '100', 'work:woodcutter': '50' } : {}, kill: player => kills.push(player) })
    expect(combatDamage(ctx, attacker, target, 10, true)).toBe(40)
    expect(combatDamage(ctx, attacker, target, 0, true)).toBe(0)
    expect(combatDamage(other, attacker, target, 10, true)).toBe(10)
    expect(workTicks(ctx, 1, 'woodcutter', 100)).toBe(50)
    expect(workTicks(other, 1, 'woodcutter', 100)).toBe(100)
    recordUpgradeKill(ctx, 1, 1); recordUpgradeKill(ctx, 1, 2)
    expect(kills).toEqual([1])
  })
  test('suffixes extend beyond the usual names and elapsed time includes all four units', () => {
    expect(formatNumber(999)).toBe('999')
    expect(formatNumber(1234567)).toBe('1.23M')
    expect(formatNumber(10n ** 15n)).toBe('1aa')
    expect(formatNumber(10n ** 3000n)).not.toContain('Infinity')
    expect(duration(90061)).toBe('1 days, 1 hours, 1 minutes, 1 seconds')
  })
})

test('banked reward is not lost at the random source upper boundary', () => {
  const profile = new Progression(device(), 1000, () => 1)
  profile.activeTime(600)
  expect(profile.snapshot().banked).toBe(1)
  expect(profile.kill()).toContain('Upgrade drop')
  expect(profile.snapshot().banked).toBe(0)
})

test('brief offline periods accumulate in the next report across reloads', () => {
  const store = device()
  new Progression(store, 1000, () => 0)
  const first = new Progression(store, 30500, () => 0)
  expect(first.view.offline).toBeNull()
  const second = new Progression(store, 60000, () => 0)
  expect(second.view.offline).toBeNull()
  const third = new Progression(store, 61000, () => 0)
  expect(third.view.offline?.seconds).toBe(60)
  expect(total(third.view.levels)).toBe(0n)
  const fourth = new Progression(store, 601000, () => 0)
  expect(fourth.view.offline?.seconds).toBe(600)
  expect(total(fourth.view.levels)).toBe(1n)
})

test('cached combat bonuses immediately reflect a changed upgrade', () => {
  const ctx = {} as Context, a = { owner: 1, profession: 'swordsman' } as Settler, d = { owner: 2, profession: 'pikeman' } as Settler
  const levels: Record<string, string> = { 'swordsman:attack': '1' }
  installModifiers(ctx, { levels: player => player === 1 ? levels : {}, kill: () => {} })
  expect(combatDamage(ctx, a, d, 100, true)).toBe(112)
  levels['swordsman:attack'] = '2'
  expect(combatDamage(ctx, a, d, 100, true)).toBe(124)
  delete levels['swordsman:attack']
  expect(combatDamage(ctx, a, d, 100, true)).toBe(100)
})

test('offline countdown preserves fractional credit across reloads', () => {
  const store = device()
  new Progression(store, 1000, () => 0)
  const a = new Progression(store, 301500, () => 0)
  expect(a.snapshot().nextOfflineSeconds).toBe(300)
  const b = new Progression(store, 601000, () => 0)
  expect(b.snapshot().nextOfflineSeconds).toBe(600)
  expect(total(b.view.levels)).toBe(1n)
})
test('an invalid profile container is not silently overwritten', () => {
  const store = device()
  store.setItem(PROFILE_KEY, '[]')
  const p = new Progression(store, 1000)
  expect(p.view.error).toContain('could not be read')
  expect(store.getItem(PROFILE_KEY)).toBe('[]')
})


test('fractional frame durations unlock an earned active interval', () => {
  const p = new Progression(device(), 1000, () => 0)
  for (let frame = 0; frame < 36000; frame++) p.activeTime(1 / 60)
  expect(p.snapshot().banked).toBe(1)
  expect(p.kill()).not.toBeNull()
  expect(p.snapshot().banked).toBe(0)
})

test('invalid random samples cannot create a fractional offline reward', () => {
  const p = new Progression(device(), 1000, () => -Infinity)
  expect(total(p.offlineDrops(599))).toBe(0n)
  expect(total(p.offlineDrops(600))).toBe(1n)
})


test('peaceful settlements redeem banked intervals without granting extra drops', () => {
  const p = new Progression(device(), 1000, () => 0)
  expect(p.claimPeaceful()).toBeNull()
  p.activeTime(1200)
  p.view.battle = true
  expect(p.claimPeaceful()).toBeNull()
  expect(p.snapshot().banked).toBe(2)
  p.view.battle = false
  expect(p.claimPeaceful()).toContain('settlement')
  expect(p.snapshot().banked).toBe(1)
  expect(p.claimPeaceful()).not.toBeNull()
  expect(p.claimPeaceful()).toBeNull()
  expect(total(p.view.levels)).toBe(2n)
})


test('peaceful batch claims spend at most fifty earned intervals and preserve the remainder', () => {
  const p = new Progression(device(), 1000, () => 0)
  p.activeTime(600 * 52 + 30)
  expect(p.claimPeaceful(0)).toBeNull()
  expect(p.claimPeaceful(100)).toContain('50 settlement upgrades')
  expect(total(p.view.levels)).toBe(50n)
  expect(p.snapshot().banked).toBe(2)
  expect(p.snapshot().nextDropSeconds).toBe(570)
  p.view.battle = true
  expect(p.claimPeaceful(50)).toBeNull()
  expect(p.kill()).not.toBeNull()
  expect(p.snapshot().banked).toBe(1)
})


test('invalid lifecycle timestamps cannot corrupt offline credit', () => {
  const store = device(), p = new Progression(store, 1000, () => 0)
  p.save(NaN)
  p.resume(Infinity)
  p.resume(-1)
  p.resume(601000)
  expect(total(p.view.levels)).toBe(1n)
  expect(JSON.parse(store.getItem(PROFILE_KEY)!).lastSeen).toBe(601000)
})


test('offline progress recovers from invalid initial timestamp', () => {
  const store = device(), p = new Progression(store, NaN, () => 0)
  const saved = JSON.parse(store.getItem(PROFILE_KEY)!)
  expect(Number.isSafeInteger(saved.lastSeen)).toBe(true)
  p.resume(saved.lastSeen + 600000)
  expect(total(p.view.levels)).toBe(1n)
})


test('restoring an old offline report drops zero-count rewards', () => {
  const store = device()
  store.setItem(PROFILE_KEY, JSON.stringify({ lastSeen: 1000, levels: {}, pending: { seconds: 60, drops: { 'swordsman:attack': '000', 'bowman:attack': '2' } } }))
  const p = new Progression(store, 1000, () => 0)
  expect(p.view.offline?.drops).toEqual({ 'bowman:attack': '2' })
})


test('equivalent faction workshops benefit from the same permanent upgrade', () => {
  const ctx = {} as Context
  installModifiers(ctx, { levels: () => ({ 'work:winery': '20', 'work:grain-farm': '30', 'work:coal-mine': '40', 'work:gold-mine': '50' }), kill: () => {} })
  for (const id of ['winery', 'brewery', 'distillery', 'mead-brewery']) expect(workTicks(ctx, 1, id, 100)).toBe(80)
  for (const id of ['rice-farm', 'beekeeper']) expect(workTicks(ctx, 1, id, 100)).toBe(70)
  expect(workTicks(ctx, 1, 'sulfur-mine', 100)).toBe(60)
  expect(workTicks(ctx, 1, 'gem-mine', 100)).toBe(50)
  expect(UPGRADES).toHaveLength(50)
})


test('auto-claim is opt-in, persists and respects the combat gate', () => {
  const store = device(), p = new Progression(store, 1000, () => 0)
  p.activeTime(1200)
  expect(p.claimAutomatically()).toBeNull()
  p.view.autoClaim = true; p.view.autoMilitary = false; p.view.cameraTour = false
  p.save(1000)
  const copy = new Progression(store, 1000, () => 0)
  expect(copy.view.autoClaim).toBe(true)
  expect(copy.view.autoMilitary).toBe(false)
  expect(copy.view.cameraTour).toBe(false)
  copy.view.battle = true
  expect(copy.claimAutomatically()).toBeNull()
  expect(copy.snapshot().banked).toBe(2)
  copy.view.battle = false
  expect(copy.claimAutomatically()).toContain('2 settlement upgrades')
  expect(copy.snapshot().banked).toBe(0)
  expect(total(copy.view.levels)).toBe(2n)
})


test('rival difficulty is persisted and scales deterministic upgrades without changing the standard default', () => {
  const store = device(), p = new Progression(store, 1000)
  p.view.difficulty = 'challenging'; p.view.levels = { 'swordsman:attack': '3000', 'work:winery': '50' }; p.save(1000)
  const restored = new Progression(store, 1000)
  expect(restored.view.difficulty).toBe('challenging')
  expect(restored.snapshot().totalLevels).toBe('3050')
  expect(restored.snapshot().cappedWorkshops).toBe(1)
  const levels = restored.view.levels
  expect(computerLevels(levels, 2, 2, 'standard')).toEqual(computerLevels(levels, 2, 2))
  const easy = computerLevels(levels, 2, 2, 'relaxed'), hard = computerLevels(levels, 2, 2, 'challenging')
  expect(BigInt(hard['swordsman:attack']!) > BigInt(easy['swordsman:attack']!)).toBe(true)
})


test('offline remainder stays exact across fractional millisecond boundaries', () => {
  const store = device(), p = new Progression(store, 1000, () => 0)
  p.resume(600999)
  expect(p.snapshot().nextOfflineSeconds).toBe(1)
  expect(total(p.view.levels)).toBe(0n)
  p.resume(601000)
  expect(total(p.view.levels)).toBe(1n)
  expect(p.snapshot().nextOfflineSeconds).toBe(600)
})


test('active progression never rounds past safe integer range', () => {
  const store = device(), p = new Progression(store, 1000, () => 0)
  p.activeTime(Number.MAX_SAFE_INTEGER)
  p.save(1000)
  expect(JSON.parse(store.getItem(PROFILE_KEY)!).active).toBe(Number.MAX_SAFE_INTEGER)
})


test('reward focus changes eligible weights without creating additional drops', () => {
  const store = device(), p = new Progression(store, 1000, () => 0.5)
  p.view.rewardFocus = 'economy'
  p.save(1000)
  const copy = new Progression(store, 1000, () => 0.5)
  expect(copy.view.rewardFocus).toBe('economy')
  expect(Object.keys(copy.offlineDrops(600))[0]?.startsWith('work:')).toBe(true)
  const drops = copy.offlineDrops(600 * 10000)
  expect(total(drops)).toBe(10000n)
  for (const u of UPGRADES.filter(u => u.cap !== null)) expect(BigInt(copy.view.levels[u.id] ?? '0') <= BigInt(u.cap!)).toBe(true)
  expect(total(copy.offlineDrops(600))).toBe(1n)
})

test('very long offline intervals preserve exact whole rewards and fractional boundaries', () => {
  const seconds = Number.MAX_SAFE_INTEGER - (Number.MAX_SAFE_INTEGER % 600) - 1
  const whole = BigInt(seconds) / 600n
  const noExtra = new Progression(device(), 1000, () => 0.999)
  const extra = new Progression(device(), 1000, () => 0)
  expect(total(noExtra.offlineDrops(seconds))).toBe(whole)
  expect(total(extra.offlineDrops(seconds))).toBe(whole + 1n)
})

test('visible-tab sleep grants offline intervals once without consuming active credit', () => {
  const store = device(), p = new Progression(store, 1000, () => 0)
  p.activeTime(300)
  expect(p.resumeAfterStall(1000, 59999)).toBe(false)
  expect(p.resumeAfterStall(1000, 601000)).toBe(true)
  expect(total(p.view.levels)).toBe(1n)
  expect(p.snapshot().nextDropSeconds).toBe(300)
  expect(p.view.offline?.seconds).toBe(600)
  expect(p.resumeAfterStall(601000, 601001)).toBe(false)
  expect(p.resumeAfterStall(1000, 601000)).toBe(false)
  expect(total(p.view.levels)).toBe(1n)
  const copy = new Progression(store, 601000, () => 0)
  expect(total(copy.view.levels)).toBe(1n)
  expect(copy.snapshot().nextDropSeconds).toBe(300)
})

test('sleep recovery does not award time already recorded by a newer save', () => {
  const p = new Progression(device(), 1000, () => 0)
  p.save(601000)
  p.resumeAfterStall(1000, 601000)
  expect(total(p.view.levels)).toBe(0n)
  expect(p.view.offline).toBeNull()
})

test('offline report fractions survive repeated visible sleeps and reloads', () => {
  const store = device(), a = new Progression(store, 1000, () => 0)
  expect(a.resumeAfterStall(1000, 61001)).toBe(true)
  expect(a.view.offline?.seconds).toBe(60)
  const b = new Progression(store, 121999, () => 0)
  expect(b.view.offline?.seconds).toBe(120)
  b.resume(122000)
  expect(b.view.offline?.seconds).toBe(121)
  expect(total(b.view.levels)).toBe(0n)
})

test('acknowledging offline progress can redeem banked peaceful credit once', () => {
  const p = new Progression(device(), 1000, () => 0)
  p.activeTime(600); p.view.autoClaim = true
  p.resume(601000)
  expect(p.view.offline?.seconds).toBe(600)
  expect(total(p.view.levels)).toBe(1n)
  expect(p.claimAutomatically()).toBeNull()
  expect(p.dismissAndClaim()).toContain('settlement')
  expect(p.snapshot().banked).toBe(0)
  expect(total(p.view.levels)).toBe(2n)
  expect(p.dismissAndClaim()).toBeNull()
})

test('offline acknowledgement never automatically redeems battle or opted-out credit', () => {
  const p = new Progression(device(), 1000, () => 0)
  p.activeTime(600); p.resume(601000)
  expect(p.dismissAndClaim()).toBeNull()
  p.view.autoClaim = true; p.view.battle = true
  expect(p.dismissAndClaim()).toBeNull()
  expect(p.snapshot().banked).toBe(1)
  expect(total(p.view.levels)).toBe(1n)
})

test('invalid injected workshop levels cannot slow or poison production', () => {
  const ctx = {} as Context, levels = { 'work:woodcutter': '-20' }
  installModifiers(ctx, { levels: () => levels, kill: () => {} })
  expect(workTicks(ctx, 1, 'woodcutter', 100)).toBe(100)
  levels['work:woodcutter'] = 'not a level'
  expect(workTicks(ctx, 1, 'woodcutter', 100)).toBe(100)
  levels['work:woodcutter'] = '999999'
  expect(workTicks(ctx, 1, 'woodcutter', 100)).toBe(50)
})
