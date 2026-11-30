import { expect, test } from 'bun:test'
import { Buffer } from 'node:buffer'
import { isOggTrack, readSoundBank, soundWav } from '../../scripts/lib/s3-sound'
import { activitySound, factionMusic, parseOriginalAudio, soundVariant } from '../../resources/game/original-audio'

test('original bank preserves PCM variants and rejects corrupt offsets without losing valid clips', () => {
  const bytes = Buffer.alloc(1024)
  bytes.set([0x44, 0x15, 1, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0x1c, 0, 0, 0])
  for (let i = 0; i < 118; i++) bytes.writeUInt32LE(520, 0x24 + i * 4)
  bytes.writeUInt32LE(524, 0x24)
  bytes.writeUInt32LE(3, 524)
  bytes.writeUInt32LE(600, 528); bytes.writeUInt32LE(700, 532); bytes.writeUInt32LE(1023, 536)
  for (const at of [600, 700]) {
    bytes.writeUInt32LE(36, at); bytes.writeUInt32LE(22050, at + 8)
    bytes.writeInt16LE(-10, at + 20); bytes.writeInt16LE(10, at + 22)
  }
  const { samples, diagnostics } = readSoundBank(bytes)
  expect(samples.map(sample => [sample.group, sample.sample])).toEqual([[0, 0], [0, 1]])
  expect(diagnostics).toHaveLength(1)
  const wav = soundWav(bytes, samples[0]!)
  expect(wav.toString('ascii', 0, 4)).toBe('RIFF')
  expect(wav.readUInt32LE(24)).toBe(22050)
  expect(wav.readUInt32LE(40)).toBe(4)
  expect(wav.readInt16LE(44)).toBe(-10)
  expect(() => readSoundBank(Buffer.alloc(1024))).toThrow()
})

test('Ogg import checks the identification packet and rejects truncated files', () => {
  const bytes = Buffer.alloc(35)
  bytes.write('OggS'); bytes[5] = 2; bytes[26] = 1; bytes[27] = 7; bytes[28] = 1; bytes.write('vorbis', 29)
  expect(isOggTrack(bytes)).toBe(true)
  expect(isOggTrack(bytes.subarray(0, 34))).toBe(false)
  expect(isOggTrack(Buffer.alloc(35))).toBe(false)
})

test('soundtrack selection follows available faction tracks with safe fallback', () => {
  const audio = parseOriginalAudio({ version: 1, groups: { '1': ['build.wav', 'sfx-1-1.wav'] }, tracks: ['music/track12.ogg', 'music/track06.ogg', 'music/track02.ogg'], diagnostics: [] })
  expect(factionMusic(audio, 'roman')).toEqual(['music/track02.ogg', 'music/track12.ogg'])
  expect(factionMusic(audio, 'egyptian')).toEqual(['music/track06.ogg'])
  expect(factionMusic(audio, 'amazon')).toEqual(audio.tracks)
  expect(soundVariant(audio, 1, 1)).toBe('sfx-1-1.wav')
  expect(soundVariant(audio, 1, 2)).toBe('build.wav')
  expect(soundVariant(null, 69, 0, 'birds.wav')).toBe('birds.wav')
  expect(() => parseOriginalAudio({ ...audio, tracks: ['../secret.ogg'] })).toThrow()
  expect(() => parseOriginalAudio({ ...audio, groups: { '1': ['../bad.wav'] } })).toThrow()
})

test('activity clips use known sound IDs without inventing idle or unknown-profession sounds', () => {
  expect(activitySound('woodcutter', 'working', false)).toBe(0)
  expect(activitySound('builder', 'walking', false)).toBeUndefined()
  expect(activitySound('bowman', 'walking', true)).toBe(33)
  expect(activitySound('carrier', 'working', false)).toBeUndefined()
})

test('sound variants remain safe when the sequence counter is invalid or negative', () => {
  const audio = parseOriginalAudio({ version: 1, groups: { '1': ['build.wav', 'sfx-1-1.wav'] }, tracks: [], diagnostics: [] })
  expect(soundVariant(audio, 1, -1)).toBe('sfx-1-1.wav')
  expect(soundVariant(audio, 1, NaN, 'build.wav')).toBe('build.wav')
})
