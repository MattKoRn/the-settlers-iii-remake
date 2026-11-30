import { expect, test } from 'bun:test'
import { availableGoldFactions, createGoldGame, GOLD_FACTIONS, goldElimination, startGoldGame } from '../../resources/game/new-game'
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
