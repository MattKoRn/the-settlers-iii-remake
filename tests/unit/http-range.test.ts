import { expect, test } from 'bun:test'
import { byteRange } from '../../scripts/lib/http-range'

test('local media ranges support streaming, seeking and oversized requests', () => {
  expect(byteRange('bytes=0-9', 100)).toEqual({ start: 0, end: 9 })
  expect(byteRange('bytes=90-', 100)).toEqual({ start: 90, end: 99 })
  expect(byteRange('bytes=-20', 100)).toEqual({ start: 80, end: 99 })
  expect(byteRange('bytes=-9999999999999999999999', 100)).toEqual({ start: 0, end: 99 })
  expect(byteRange('bytes=5-9999999999999999999999', 100)).toEqual({ start: 5, end: 99 })
  expect(byteRange('bytes=100-', 100)).toBe('unsatisfiable')
  expect(byteRange('bytes=9-2', 100)).toBe('unsatisfiable')
  expect(byteRange('bytes=-0', 100)).toBe('unsatisfiable')
  expect(byteRange('bytes=0-', 0)).toBe('unsatisfiable')
  expect(byteRange('bytes=0-1,2-3', 100)).toBeNull()
  expect(byteRange('bad', 100)).toBeNull()
  expect(byteRange(null, 100)).toBeNull()
})
