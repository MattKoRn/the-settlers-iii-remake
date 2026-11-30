import { expect, test } from 'bun:test'
import { chooseCameraTarget, cameraBlend } from '../../resources/game/auto-camera'
import type { Settler } from '../../resources/game/engine/state'

const subject = (id: number, action: Settler['action'], extra: Partial<Settler> = {}): Settler => ({ id, owner: 1, inside: 0, action, ...extra } as Settler)
const soldier = { rank: 1, health: 10, cooldown: 0, order: -1, attack: 0, garrison: 0 }

test('camera tours active workers in stable ID order, ignoring foreign and hidden units', () => {
  const workers = [subject(9, 'walking'), subject(2, 'working'), subject(4, 'walking'), subject(1, 'walking', { owner: 2 }), subject(3, 'inside', { inside: 1 })]
  expect(chooseCameraTarget(workers, 1, null)?.id).toBe(2)
  expect(chooseCameraTarget(workers, 1, 4)?.id).toBe(4)
  expect(chooseCameraTarget(workers, 1, 4, true)?.id).toBe(9)
  expect(chooseCameraTarget(workers, 1, 9, true)?.id).toBe(2)
})

test('camera cuts to combat but holds the same battle subject and ignores patients', () => {
  const subjects = [subject(1, 'working'), subject(5, 'walking', { soldier: { ...soldier, attack: 3, cooldown: 1 } }), subject(6, 'walking', { soldier: { ...soldier, attack: 3, cooldown: 1 } }), subject(2, 'walking', { soldier: { ...soldier, attack: 3, cooldown: 1, treatment: 1 } })]
  expect(chooseCameraTarget(subjects, 1, 1)?.id).toBe(5)
  expect(chooseCameraTarget(subjects, 1, 6, true)?.id).toBe(6)
  expect(chooseCameraTarget([subjects[0]!, subjects[3]!], 1, 6)?.id).toBe(1)
})


test('brief idle moments retain a worker until a new active subject appears', () => {
  const idle = subject(2, 'idle'), active = subject(3, 'walking')
  expect(chooseCameraTarget([idle], 1, 2)?.id).toBe(2)
  expect(chooseCameraTarget([idle, active], 1, 2)?.id).toBe(3)
  expect(chooseCameraTarget([idle], 1, null)).toBeUndefined()
})


test('explicit camera cycling can change battle subjects without automatic combat cuts', () => {
  const soldiers = [subject(2, 'walking', { soldier: { ...soldier, attack: 3, cooldown: 1 } }), subject(4, 'walking', { soldier: { ...soldier, attack: 3, cooldown: 1 } })]
  expect(chooseCameraTarget(soldiers, 1, 2, true)?.id).toBe(2)
  expect(chooseCameraTarget(soldiers, 1, 2, true, true)?.id).toBe(4)
})


test('manual next view can leave a single combat subject for an active civilian', () => {
  const units = [subject(2, 'walking', { soldier: { ...soldier, attack: 3, cooldown: 1 } }), subject(4, 'working'), subject(3, 'walking', { owner: 2 })]
  expect(chooseCameraTarget(units, 1, 2, true)?.id).toBe(2)
  expect(chooseCameraTarget(units, 1, 2, true, true)?.id).toBe(4)
  expect(chooseCameraTarget(units, 1, 4, true, true)?.id).toBe(2)
})


test('camera easing is frame-rate independent and guards invalid deltas', () => {
  const half = cameraBlend(50, 100, false), full = cameraBlend(100, 100, false)
  expect(Math.abs((1 - half) ** 2 - (1 - full))).toBeLessThan(1e-12)
  expect(cameraBlend(10000, 100, false)).toBe(full)
  expect(cameraBlend(-1, 100, false)).toBe(0)
  expect(cameraBlend(NaN, 100, false)).toBe(0)
  expect(cameraBlend(16, 0.1, false)).toBe(1)
  expect(cameraBlend(16, 100, true)).toBe(1)
})


test('manual camera can tour idle workers when no active subjects remain', () => {
  const units = [subject(9, 'idle'), subject(2, 'idle'), subject(3, 'idle', { owner: 2 })]
  expect(chooseCameraTarget(units, 1, null)).toBeUndefined()
  expect(chooseCameraTarget(units, 1, null, true, true)?.id).toBe(2)
  expect(chooseCameraTarget(units, 1, 2, true, true)?.id).toBe(9)
  expect(chooseCameraTarget(units, 1, 9, true, true)?.id).toBe(2)
})

test('manual next view leaves the only active unit for idle visible workers', () => {
  const units = [subject(9, 'idle'), subject(2, 'working'), subject(5, 'idle'), subject(4, 'idle', { owner: 2 }), subject(3, 'inside', { inside: 1 })]
  expect(chooseCameraTarget(units, 1, null, true, true)?.id).toBe(2)
  expect(chooseCameraTarget(units, 1, 2, true, true)?.id).toBe(5)
  expect(chooseCameraTarget(units, 1, 5, true, true)?.id).toBe(9)
  expect(chooseCameraTarget(units, 1, 9, true, true)?.id).toBe(2)
  expect(chooseCameraTarget(units, 1, 5)?.id).toBe(2)
})

test('automatic touring rotates marching soldiers while prioritizing combat', () => {
  const units = [subject(2, 'walking', { soldier: { ...soldier, order: 10 } }), subject(4, 'walking', { soldier: { ...soldier, order: 11 } })]
  expect(chooseCameraTarget(units, 1, 2, true)?.id).toBe(4)
  units.push(subject(6, 'walking', { soldier: { ...soldier, attack: 3, cooldown: 1 } }))
  expect(chooseCameraTarget(units, 1, 4, true)?.id).toBe(6)
  expect(chooseCameraTarget(units, 1, 6, true)?.id).toBe(6)
})

test('a soldier marching toward a distant attack target does not monopolize live combat focus', () => {
  const march = subject(2, 'walking', { soldier: { ...soldier, attack: 7 } })
  const fight = subject(4, 'working', { soldier: { ...soldier, cooldown: 2 } })
  expect(chooseCameraTarget([march, fight], 1, 2)?.id).toBe(4)
  expect(chooseCameraTarget([march], 1, null)?.id).toBe(2)
})

test('a quiet settlement tour can rotate idle guards without stealing battle focus', () => {
  const guards = [subject(2, 'idle', { soldier }), subject(5, 'idle', { soldier })]
  expect(chooseCameraTarget(guards, 1, 2, true)?.id).toBe(5)
  expect(chooseCameraTarget(guards, 1, 5, true)?.id).toBe(2)
  expect(chooseCameraTarget(guards, 1, 2)?.id).toBe(2)
})

test('a carrier waiting briefly with cargo remains an active camera subject', () => {
  const carrier = subject(3, 'waiting', { cargo: 'plank' })
  const guard = subject(2, 'idle', { soldier })
  expect(chooseCameraTarget([guard, carrier], 1, 3)?.id).toBe(3)
})
