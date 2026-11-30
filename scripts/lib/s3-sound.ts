import { Buffer } from 'node:buffer'

// Format evidence: pinned JSettlers SoundManager.java; original bytes are
// supplied by the local installation, never by this repository.
export const SOUND_GROUPS = 118
const TABLE = 0x24, TABLE_END = TABLE + SOUND_GROUPS * 4
const MAGIC = Buffer.from([0x44, 0x15, 1, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0x1c, 0, 0, 0])
export interface SoundSample { group: number, sample: number, offset: number, length: number, rate: number }

export function readSoundBank(bytes: Buffer): { samples: SoundSample[], diagnostics: string[] } {
  if (bytes.length < TABLE_END || !bytes.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('Invalid original sound bank header')
  const samples: SoundSample[] = [], diagnostics: string[] = []
  for (let group = 0; group < SOUND_GROUPS; group++) {
    const start = bytes.readUInt32LE(TABLE + group * 4)
    if (start < TABLE_END || start > bytes.length - 4) { diagnostics.push(`Group ${group}: invalid offset`); continue }
    const count = bytes.readUInt32LE(start)
    if (count > 256 || start + 4 + count * 4 > bytes.length) { diagnostics.push(`Group ${group}: invalid sample table`); continue }
    for (let sample = 0; sample < count; sample++) {
      const at = bytes.readUInt32LE(start + 4 + sample * 4)
      if (at < TABLE_END || at > bytes.length - 20) { diagnostics.push(`Group ${group}/${sample}: invalid sample offset`); continue }
      const length = Math.floor(bytes.readUInt32LE(at) / 2) * 2 - 32, rate = bytes.readUInt32LE(at + 8)
      if (length <= 0 || length > 16 * 1024 * 1024 || at + 20 + length > bytes.length || rate < 8000 || rate > 96000) {
        diagnostics.push(`Group ${group}/${sample}: unsupported or invalid PCM`); continue
      }
      samples.push({ group, sample, offset: at + 20, length, rate })
    }
  }
  return { samples, diagnostics }
}

export function soundWav(bytes: Buffer, sample: SoundSample): Buffer {
  const { offset, length, rate } = sample
  const wav = Buffer.alloc(44 + length)
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + length, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28)
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(length, 40)
  bytes.copy(wav, 44, offset, offset + length)
  return wav
}

/** A lightweight container sanity check, not a complete codec decoder. */
export function isOggTrack(bytes: Buffer): boolean {
  if (bytes.length < 28 || bytes.length > 128 * 1024 * 1024 || bytes.toString('ascii', 0, 4) !== 'OggS' || bytes[4] !== 0 || !(bytes[5]! & 2)) return false
  const segments = bytes[26]!, offset = 27 + segments
  if (!segments || offset > bytes.length) return false
  let size = 0
  for (let i = 27; i < offset; i++) size += bytes[i]!
  return size >= 7 && offset + size <= bytes.length && bytes[offset] === 1 && bytes.toString('ascii', offset + 1, offset + 7) === 'vorbis'
}
