export interface OriginalAudio {
  version: 1
  groups: Record<string, string[]>
  tracks: string[]
  diagnostics: string[]
}
const PREFIX = '/assets/settlers-original/'
const aliases = ['build.wav', 'wood.wav', 'click.wav', 'birds.wav', 'river.wav', 'raid.wav']
const trackName = /^music\/track(?:0[2-9]|1[0-4])\.ogg$/

export function parseOriginalAudio(raw: unknown): OriginalAudio {
  const value = raw as Partial<OriginalAudio> | null
  if (!value || value.version !== 1 || !value.groups || typeof value.groups !== 'object' || Array.isArray(value.groups) || !Array.isArray(value.tracks) || value.tracks.length > 13 || !Array.isArray(value.diagnostics)) throw new Error('Invalid original audio catalog')
  const groups: Record<string, string[]> = {}
  for (const [id, files] of Object.entries(value.groups)) {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(id) || Number(id) >= 118 || !Array.isArray(files) || files.length > 256 || files.some(file => typeof file !== 'string' || !(aliases.includes(file) || new RegExp('^sfx-' + id + '-(?:0|[1-9]\\d{0,2})\\.wav$').test(file)))) throw new Error('Invalid original sound group')
    groups[id] = [...new Set(files)]
  }
  if (value.tracks.some(file => typeof file !== 'string' || !trackName.test(file))) throw new Error('Invalid original soundtrack path')
  return { version: 1, groups, tracks: [...new Set(value.tracks)].sort(), diagnostics: value.diagnostics.filter((x): x is string => typeof x === 'string') }
}

// Reference-remake track grouping, not a claim of observed original scheduling.
const FACTION_TRACKS: Record<string, number[]> = { roman: [2, 3, 12], egyptian: [6, 7, 14], asian: [4, 5, 13], amazon: [8, 9, 10] }
export function factionMusic(audio: OriginalAudio | null, faction?: string): string[] {
  if (!audio) return []
  const preferred = FACTION_TRACKS[faction ?? '']
  const tracks = preferred ? audio.tracks.filter(file => preferred.includes(Number(file.slice(-6, -4)))) : audio.tracks
  return tracks.length ? tracks : audio.tracks
}
export function soundVariant(audio: OriginalAudio | null, group: number, serial: number, fallback?: string): string | undefined {
  const files = audio?.groups[String(group)]
  return files?.length && Number.isSafeInteger(serial) ? files[((serial % files.length) + files.length) % files.length] : fallback
}

// Known group labels in the pinned SoundManager reference. Do not guess IDs
// for professions without a documented sample.
const WORK_GROUPS: Record<string, number> = { woodcutter: 0, builder: 1, digger: 2, stonecutter: 3, sawyer: 5, toolsmith: 6, weaponsmith: 7, farmer: 8, fisher: 15, geologist: 24 }
const COMBAT_GROUPS: Record<string, number> = { swordsman: 30, bowman: 33, pikeman: 34 }
export function activitySound(profession: string, action: string, fighting: boolean): number | undefined {
  if (fighting) return COMBAT_GROUPS[profession]
  return action === 'working' ? WORK_GROUPS[profession] : undefined
}

/** Streaming one track at a time, with bounded recovery from missing media.
 * Invoked from the sound button's user gesture; no autoplay on page load. */
export function createOriginalMusic() {
  let element: HTMLAudioElement | null = null, generation = 0
  let current: string[] = []
  function stop(): void {
    generation++; current = []
    if (!element) return
    element.onended = element.onerror = null
    element.pause(); element.removeAttribute('src'); element.load(); element = null
  }
  function start(tracks: string[]): void {
    if (element && current.join('|') === tracks.join('|')) return
    stop()
    if (!tracks.length) return
    current = [...tracks]
    const token = generation, audio = new Audio()
    element = audio; audio.preload = 'none'; audio.volume = 0.22
    let index = 0, failures = 0, attempt = 0
    const next = (failed = false): void => {
      if (token !== generation) return
      if (failed && ++failures >= tracks.length) { stop(); return }
      if (!failed) failures = 0
      index = (index + 1) % tracks.length
      play()
    }
    function play(): void {
      const sequence = ++attempt
      let settled = false
      const finish = (failed: boolean): void => {
        if (settled || token !== generation || sequence !== attempt) return
        settled = true; next(failed)
      }
      const fail = (): void => finish(true)
      audio.onended = () => finish(false)
      audio.onerror = fail
      audio.src = PREFIX + tracks[index]!
      void audio.play().catch(error => {
        if (token !== generation || sequence !== attempt) return
        if (error?.name === 'NotAllowedError') stop()
        else fail()
      })
    }
    play()
  }
  return { start, stop }
}
