/** One HTTP byte range. Invalid/multi-range headers are ignored; valid
 * unsatisfiable ranges return 416. End is inclusive, per HTTP semantics. */
export type ByteRange = { start: number, end: number } | 'unsatisfiable' | null
export function byteRange(header: string | null, size: number): ByteRange {
  if (!header || !Number.isSafeInteger(size) || size < 0 || header.length > 128) return null
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim())
  if (!match || (!match[1] && !match[2])) return null
  const length = BigInt(size)
  if (!match[1]) {
    const suffix = BigInt(match[2]!)
    if (!suffix || !size) return 'unsatisfiable'
    return { start: Number(suffix >= length ? 0n : length - suffix), end: size - 1 }
  }
  const start = BigInt(match[1]), end = match[2] ? BigInt(match[2]) : length - 1n
  if (start >= length || end < start) return 'unsatisfiable'
  return { start: Number(start), end: Number(end >= length ? length - 1n : end) }
}
