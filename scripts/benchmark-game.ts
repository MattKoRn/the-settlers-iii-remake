// Asset-free deterministic simulation benchmark. Run with Bun, not the browser.
import { audit, economicAI, stepAI } from '../resources/game/engine'
import { createGoldGame } from '../resources/game/new-game'
import type { GoldSize } from '../resources/game/new-game'

const ticks = Number(Bun.argv[2] ?? 2000), size = Number(Bun.argv[3] ?? 128)
if (!Number.isInteger(ticks) || ticks < 1 || ticks > 100000 || ![96, 128, 192].includes(size)) throw new Error('Usage: bun scripts/benchmark-game.ts [ticks 1–100000] [96|128|192]')
const s = createGoldGame({ faction: 'roman', size: size as GoldSize, opponents: 3 }, 2)
try {
  const ais = s.state.players.map(p => ({ ai: economicAI(p.id, { military: { attackAt: 8, scoutEvery: 1600, scoutParty: 3 } }), seq: { next: 0 } }))
  const samples: number[] = [], start = performance.now()
  for (let i = 0; i < ticks; i++) {
    const at = performance.now()
    for (const { ai, seq } of ais) stepAI(s, ai, seq, ((ai.player - 1) * 17) % ai.interval)
    s.advance(1)
    samples.push(performance.now() - at)
  }
  const elapsed = performance.now() - start
  samples.sort((a, b) => a - b)
  const errors = audit(s.context)
  console.log(JSON.stringify({ size, ticks, elapsedMs: elapsed, ticksPerSecond: ticks * 1000 / elapsed, p95TickMs: samples[Math.floor((samples.length - 1) * .95)], maxTickMs: samples.at(-1), settlers: s.state.settlers.size, buildings: s.state.buildings.size, checksum: s.checksum(), auditErrors: errors, enqueueRejections: ais.flatMap(({ ai }) => ai.results) }, null, 2))
  if (errors.length) process.exitCode = 1
} finally { s.dispose() }
