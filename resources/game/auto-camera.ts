import type { Settler } from './engine/state'

export const CAMERA_TOUR_MS = 12000
export const CAMERA_MANUAL_SUBJECT_MS = 10000

/** Frame-rate independent camera easing, bounded across tab stalls. */
export function cameraBlend(delta: number, distance: number, reduced: boolean): number {
  if (reduced || distance < 0.5) return 1
  if (!Number.isFinite(delta) || delta <= 0) return 0
  return -Math.expm1(-Math.min(delta, 100) / 450)
}

function rank(s: Settler, player: number): number {
  if (s.owner !== player || s.inside || s.action === 'inside' || s.soldier?.treatment) return 0
  const soldier = s.soldier
  if (soldier && (soldier.cooldown > 0 || (soldier.attack > 0 && s.action !== 'walking'))) return 4
  if (soldier && (soldier.attack > 0 || soldier.order >= 0 || s.action === 'walking')) return 3
  if (s.action === 'walking' || s.action === 'working') return 2
  if (s.action === 'waiting' && s.cargo) return 2
  return soldier ? 1 : 0
}

/** Pure presentation policy: stay with the current subject unless a higher
 * priority appears; tour equally active civilians periodically, never cut
 * away from a battle just because the tour timer expired. */
export function chooseCameraTarget(settlers: Iterable<Settler>, player: number, current: number | null, rotate = false, explicit = false): Settler | undefined {
  // Explicit next-view can leave a solitary battle for another active unit.
  if (rotate && explicit) {
    let first: Settler | undefined, following: Settler | undefined
    let idleFirst: Settler | undefined, idleFollowing: Settler | undefined
    for (const s of settlers) {
      if (!rank(s, player)) {
        if (s.owner === player && !s.inside && s.action !== 'inside' && !s.soldier?.treatment) {
          if (!idleFirst || s.id < idleFirst.id) idleFirst = s
          if (current !== null && s.id > current && (!idleFollowing || s.id < idleFollowing.id)) idleFollowing = s
        }
        continue
      }
      if (!first || s.id < first.id) first = s
      if (current !== null && s.id > current && (!following || s.id < following.id)) following = s
    }
    // Explicit cycling traverses both active and idle subjects in ID order.
    // With no current subject, start with activity when possible.
    if (current === null) return first ?? idleFirst
    if (following && idleFollowing) return following.id < idleFollowing.id ? following : idleFollowing
    if (following || idleFollowing) return following ?? idleFollowing
    if (first && idleFirst) return first.id < idleFirst.id ? first : idleFirst
    return first ?? idleFirst
  }
  let best = 0, first: Settler | undefined, following: Settler | undefined, previous: Settler | undefined
  for (const s of settlers) {
    // A worker pausing between jobs remains a valid subject instead of
    // throwing the camera back to the castle for a fraction of a second.
    const priority = rank(s, player) || (s.id === current && s.owner === player && !s.inside && s.action !== 'inside' && !s.soldier?.treatment ? 1 : 0)
    if (!priority || priority < best) continue
    if (priority > best) { best = priority; first = following = previous = undefined }
    if (!first || s.id < first.id) first = s
    if (s.id === current) previous = s
    if (current !== null && s.id > current && (!following || s.id < following.id)) following = s
  }
  // Rotate idle guards as well as working and marching subjects; retain
  // the active battle target. Never select foreign or hidden subjects.
  return previous && (!rotate || best === 4) ? previous : previous ? following ?? first : first
}
