import { expect, test } from 'bun:test'
import { availableGoldFactions, createGoldGame, createOriginalSandbox, GOLD_FACTIONS, goldElimination, startGoldGame } from '../../resources/game/new-game'
import { originalMapFaction, originalPreviewUrl, readOriginalBriefing, readOriginalMapRecords, readOriginalVictory } from '../../resources/game/maps'
import { PUBLISHED_RULES, restore, save } from '../../resources/game/engine'

test('GOG civilization options require original art and the edition marker', () => {
  expect(availableGoldFactions(undefined, () => true)).toEqual([])
  expect(availableGoldFactions('GOG Gold Edition', () => true)).toEqual(['roman', 'egyptian', 'asian', 'amazon'])
  expect(availableGoldFactions('GOG Gold Edition', key => !key.startsWith('building:asian/'))).toEqual(['roman', 'egyptian', 'amazon'])
})

test('all four civilizations have playable deterministic starts and their own rules', () => {
  for (const faction of Object.keys(GOLD_FACTIONS) as (keyof typeof GOLD_FACTIONS)[]) {
    const setup = { faction, size: 128 as const, opponents: 3, seed: 2 }
    const session = createGoldGame(setup, 2)
    expect(session.rules.id).toBe(GOLD_FACTIONS[faction].profile.id)
    expect(session.state.players.map(p => p.civilization)).toEqual([faction, faction, faction, faction])
    expect(session.state.players.filter(p => p.controller === 'computer')).toHaveLength(3)
    expect(session.state.map.width).toBe(128)
    expect(session.identity.content.id).toBe('rival-gold-128-3-elimination-v1')
    expect(session.state.buildings.size).toBe(4)
    expect(session.identity.content.digest).toBe('seed:2')
    const copy = restore(JSON.parse(JSON.stringify(save(session))), PUBLISHED_RULES)
    expect(copy.checksum()).toBe(session.checksum())
    copy.dispose(); session.dispose()
  }
})

test('free-for-all only wins after every rival has lost', () => {
  const mission = goldElimination(4)
  expect(mission.triggers.filter(t => t.id.startsWith('victory-'))).toHaveLength(4)
  const session = createGoldGame({ faction: 'roman', size: 128, opponents: 3 }, 2)
  for (const b of [...session.state.buildings.values()].filter(b => b.owner !== 1)) {
    expect(session.enqueue({ tick: session.state.tick, player: b.owner, seq: 0, type: 'demolish', building: b.id })).toBeNull()
    session.advance(20)
    if (b.owner < 4) expect(session.view(1).mission?.outcome).toBe('playing')
  }
  expect(session.view(1).mission?.outcome).toBe('won')
  session.dispose()
})

test('random seed, peaceful mode and validation', () => {
  const session = startGoldGame({ faction: 'roman', size: 96, opponents: 0 }, () => 2 / 0x100000000)
  expect(session.identity.content.digest).toBe('seed:2')
  expect(session.state.players).toHaveLength(1)
  expect(session.state.mission).toBeNull()
  session.dispose()
  expect(() => createGoldGame({ faction: 'roman', size: 96, opponents: 4 }, 2)).toThrow()
})

const originalFixture = () => {
  const size = 96, layer = () => new Uint8Array(size * size)
  return { source: { path: 'Map/MULTI/Test.MAP', sha256: 'a'.repeat(64) }, input: {
    area: { size, elevation: layer().fill(90), landscape: layer().fill(16), objects: layer(), resourceType: layer(), resourceAmount: layer() },
    players: [{ index: 2, civilization: 0, name: 'Rome', startX: 24, startY: 24 }, { index: 5, civilization: 255, name: 'Rival', startX: 72, startY: 72 }],
    settlers: [], buildings: [], stacks: [],
  } }
}

test('original sandbox preserves player slots and restores with no original mission claim', () => {
  const { session, warnings } = createOriginalSandbox(originalFixture(), 2)
  expect(session.identity.content).toEqual({ id: 'gold-map-sandbox-v1:2-5', digest: 'a'.repeat(64) })
  expect(session.state.players.map(player => player.controller)).toEqual(['human', 'computer'])
  expect(session.state.mission).toBeNull()
  expect(session.state.map.width).toBe(96)
  expect(warnings).toBe(0)
  const copy = restore(JSON.parse(JSON.stringify(save(session))), PUBLISHED_RULES)
  expect(copy.checksum()).toBe(session.checksum())
  copy.dispose(); session.dispose()
})

test('original sandbox refuses unsupported civilizations and invalid starts', () => {
  const asset = originalFixture()
  asset.input.players[1]!.civilization = 1
  expect(() => createOriginalSandbox(asset, 2)).toThrow('Mixed-civilization')
  asset.input.players[1]!.civilization = 0
  asset.input.players[1]!.startX = 0
  expect(() => createOriginalSandbox(asset, 2)).toThrow('start does not fit')
})

const victoryFixture = () => ({
  killPlayers: { enabled: false, players: [] },
  destroyBuildings: { enabled: false, targets: [] },
  conquerPositions: { enabled: true, positions: [{ enabled: true, x: 24, y: 24 }] },
  survive: { enabled: false, durations: [] },
  produceGoods: { enabled: false, goals: [] },
})

test('translated objectives are explicit and survive a save', () => {
  const asset = { ...originalFixture(), victory: readOriginalVictory(victoryFixture()) }
  const { session } = createOriginalSandbox(asset, 2, true)
  expect(session.identity.content.id).toBe('gold-map-objectives-v1:2-5')
  expect(session.view(1).mission?.objectives[0]?.id).toBe('conquer-0')
  const copy = restore(JSON.parse(JSON.stringify(save(session))), PUBLISHED_RULES)
  expect(copy.checksum()).toBe(session.checksum())
  session.dispose(); copy.dispose()
})

test('objective mode refuses malformed or partly unsupported goals', () => {
  expect(() => readOriginalVictory({ killPlayers: {} })).toThrow('Invalid original victory')
  const victory = victoryFixture()
  victory.survive.enabled = true
  expect(() => createOriginalSandbox({ ...originalFixture(), victory }, 2, true)).toThrow('not fully translatable')
  expect(() => createOriginalSandbox(originalFixture(), 2, true)).toThrow('No decoded victory')
})

test('homogeneous Egyptian, Asian and Amazon original maps select their own profiles and restore', () => {
  for (const [id, faction] of [[1, 'egyptian'], [2, 'asian'], [3, 'amazon']] as const) {
    const asset = originalFixture()
    asset.input.players[0]!.civilization = id
    expect(originalMapFaction(asset.input.players.map(player => player.civilization))).toBe(faction)
    const { session } = createOriginalSandbox(asset, 2)
    expect(session.rules.id).toBe(GOLD_FACTIONS[faction].profile.id)
    expect(session.state.players.map(player => player.civilization)).toEqual([faction, faction])
    expect(session.identity.content.id).toBe(`gold-map-sandbox-v2:${faction}:2-5`)
    const copy = restore(JSON.parse(JSON.stringify(save(session))), PUBLISHED_RULES)
    expect(copy.checksum()).toBe(session.checksum())
    copy.dispose(); session.dispose()
  }
  expect(originalMapFaction([0, 1])).toBeNull()
  expect(originalMapFaction([255, 255])).toBe('roman')
})

test('map record validation refuses malformed garrisons and out-of-range positions', () => {
  const input = originalFixture().input
  expect(readOriginalMapRecords(input, 96).players).toEqual(input.players)
  expect(() => readOriginalMapRecords({ ...input, buildings: [{ player: 2, referenceName: 'TOWER', x: 24, y: 24, soldiers: { sword1: 1000000 } }] }, 96)).toThrow('records are invalid')
  expect(() => readOriginalMapRecords({ ...input, settlers: [{ player: 2, referenceName: 'BEARER', x: 96, y: 24 }] }, 96)).toThrow('records are invalid')
})


test('larger homogeneous original maps retain source player slots and restore', () => {
  const asset = originalFixture()
  asset.input.players = [
    { index: 2, civilization: 0, name: 'Rome', startX: 16, startY: 16 },
    { index: 5, civilization: 255, name: 'Rival 1', startX: 48, startY: 16 },
    { index: 8, civilization: 0, name: 'Rival 2', startX: 80, startY: 16 },
    { index: 12, civilization: 0, name: 'Rival 3', startX: 16, startY: 72 },
    { index: 17, civilization: 0, name: 'Rival 4', startX: 72, startY: 72 },
  ]
  expect(originalMapFaction(asset.input.players.map(p => p.civilization))).toBe('roman')
  expect(originalMapFaction(Array(21).fill(0))).toBeNull()
  const { session } = createOriginalSandbox(asset, 2)
  expect(session.state.players).toHaveLength(5)
  expect(session.identity.content.id).toBe('gold-map-sandbox-v1:2-5-8-12-17')
  const copy = restore(JSON.parse(JSON.stringify(save(session))), PUBLISHED_RULES)
  expect(copy.checksum()).toBe(session.checksum())
  copy.dispose(); session.dispose()
})


test('all-free original maps accept the selected faction, while fixed maps keep their own', () => {
  const asset = originalFixture()
  asset.input.players.forEach(p => { p.civilization = 255 })
  expect(originalMapFaction([255, 255], 'amazon')).toBe('amazon')
  expect(originalMapFaction([0, 255], 'amazon')).toBe('roman')
  const { session } = createOriginalSandbox(asset, 2, false, 'amazon')
  expect(session.rules.id).toBe(GOLD_FACTIONS.amazon.profile.id)
  expect(session.state.players.map(p => p.civilization)).toEqual(['amazon', 'amazon'])
  expect(session.identity.content.id).toBe('gold-map-sandbox-v2:amazon:2-5')
  session.dispose()
})

test('empty original stack records do not prevent sandbox startup', () => {
  const asset = originalFixture()
  const input = { ...asset.input, stacks: [{ x: 24, y: 25, referenceName: 'PLANK', amount: 0 }] }
  const { session } = createOriginalSandbox({ ...asset, input }, 2)
  expect(session.skipped).toEqual({})
  session.dispose()
})


test('original conquest is a separate identity with a restorable elimination mission', () => {
  const { session } = createOriginalSandbox(originalFixture(), 2, 'conquest')
  expect(session.identity.content.id).toBe('gold-map-conquest-v1:2-5')
  expect(session.view(1).mission?.objectives[0]?.id).toBe('eliminate-rivals')
  const copy = restore(JSON.parse(JSON.stringify(save(session))), PUBLISHED_RULES)
  expect(copy.checksum()).toBe(session.checksum())
  copy.dispose(); session.dispose()
  expect(goldElimination(20).triggers).toHaveLength(40)
})


test('original map seat selection keeps source colors and start locations together', () => {
  const { session } = createOriginalSandbox(originalFixture(), 2, 'conquest', 'roman', 1)
  expect(session.identity.content.id).toBe('gold-map-conquest-v1:5-2')
  expect(session.state.players.map(p => p.name)).toEqual(['Rival', 'Rome'])
  expect([...session.state.buildings.values()].find(b => b.owner === 1)?.x).toBe(72)
  const copy = restore(JSON.parse(JSON.stringify(save(session))), PUBLISHED_RULES)
  expect(copy.checksum()).toBe(session.checksum())
  copy.dispose(); session.dispose()
  expect(() => createOriginalSandbox(originalFixture(), 2, true, 'roman', 1)).toThrow('valid original player seat')
})


test('original briefing is optional, bounded plain text, without control characters', () => {
  expect(readOriginalBriefing(null, undefined)).toBeUndefined()
  expect(readOriginalBriefing('  Mission\u0000 text  ', 'Tip')).toEqual({ text: 'Mission text', tip: 'Tip' })
  expect(readOriginalBriefing('x'.repeat(5000), null)?.text.length).toBe(4096)
})


test('terrain-only original maps can use explicit remake starting settlements', () => {
  const original = originalFixture()
  const asset = { ...original, input: { ...original.input, buildings: [], settlers: [], stacks: [] } }
  const { session, generatedStarts } = createOriginalSandbox(asset, 2, 'conquest')
  expect(generatedStarts).toBe(true)
  expect(session.state.players).toHaveLength(2)
  expect([...session.state.buildings.values()].filter(b => b.type === 'castle')).toHaveLength(2)
  expect(session.skipped).toEqual({})
  session.dispose()
  expect(() => createOriginalSandbox(asset, 2, true)).toThrow('No decoded victory')
})


test('incomplete original scenarios are not silently replaced by default starts', () => {
  const original = originalFixture()
  const asset = { ...original, input: { ...original.input, settlers: [{ player: 2, referenceName: 'BEARER', x: 24, y: 24 }] } }
  expect(() => createOriginalSandbox(asset, 2)).toThrow('incomplete or unsupported')
})


test('mixed original landscapes can be explicitly adapted without claiming original scenario fidelity', () => {
  const asset = originalFixture()
  asset.input.players[1]!.civilization = 1
  expect(() => createOriginalSandbox(asset, 2)).toThrow('Mixed-civilization')
  const { session, generatedStarts } = createOriginalSandbox(asset, 2, 'landscape', 'amazon', 1)
  expect(generatedStarts).toBe(true)
  expect(session.identity.content.id).toBe('gold-map-landscape-v2:amazon:5-2')
  expect(session.state.players.map(p => p.civilization)).toEqual(['amazon', 'amazon'])
  expect(session.view(1).mission?.objectives[0]?.id).toBe('eliminate-rivals')
  const copy = restore(JSON.parse(JSON.stringify(save(session))), PUBLISHED_RULES)
  expect(copy.checksum()).toBe(session.checksum())
  copy.dispose(); session.dispose()
})


test('original conversion exposes sorted diagnostics with consistent totals', () => {
  const asset = originalFixture()
  asset.input.area.objects[0] = 1
  asset.input.area.objects[1] = 2
  const { session, warnings, diagnostics } = createOriginalSandbox(asset, 2)
  expect(diagnostics).toContainEqual({ description: 'decorative objects not represented', count: 2 })
  expect(warnings).toBe(diagnostics.reduce((sum, row) => sum + row.count, 0))
  session.dispose()
})


test('invalid victory data can be reported in sandbox but not translated', () => {
  const asset = { ...originalFixture(), victoryError: 'Invalid original victory records.' }
  const { session, diagnostics } = createOriginalSandbox(asset, 2)
  expect(diagnostics).toContainEqual({ description: 'invalid original victory records ignored in non-objective mode', count: 1 })
  session.dispose()
  expect(() => createOriginalSandbox(asset, 2, true)).toThrow('Invalid original victory records')
})

test('original map preview URLs are local, optional and validated', () => {
  const entry = { path: 'Map/TUTORIAL/T1.MAP', sha256: 'a'.repeat(64), asset: 't1', preview: true }
  expect(originalPreviewUrl(entry)).toBe('/assets/settlers-original/maps/t1-preview.png')
  expect(originalPreviewUrl({ ...entry, preview: false })).toBeNull()
  expect(originalPreviewUrl({ ...entry, asset: '../outside' })).toBeNull()
  expect(originalPreviewUrl(undefined)).toBeNull()
})
