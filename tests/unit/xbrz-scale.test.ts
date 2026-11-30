import { expect, test } from 'bun:test'
import { MAX_XBRZ_INPUT_PIXELS, xbrzInputScale } from '../../resources/game/xbrz-filter'

test('normal displays retain full input resolution', () => {
  expect(xbrzInputScale(1280, 720, 8192, 8192, 8192)).toBe(1)
})

test('large and wide displays fit the GPU and total output budget', () => {
  for (const [w, h, texture, vx, vy] of [[3840, 2160, 8192, 8192, 8192], [6000, 600, 4096, 4096, 4096], [1200, 5000, 2048, 4096, 2048]] as const) {
    const scale = xbrzInputScale(w, h, texture, vx, vy)
    const iw = Math.floor(w * scale), ih = Math.floor(h * scale)
    expect(iw * ih).toBeLessThanOrEqual(MAX_XBRZ_INPUT_PIXELS)
    expect(iw).toBeLessThanOrEqual(texture)
    expect(ih).toBeLessThanOrEqual(texture)
    expect(iw * 2).toBeLessThanOrEqual(vx)
    expect(ih * 2).toBeLessThanOrEqual(vy)
  }
})

test('high-density screens gain detail within the existing output budget', () => {
  expect(xbrzInputScale(800, 600, 8192, 8192, 8192, 3)).toBe(1.5)
  expect(xbrzInputScale(800, 600, 8192, 8192, 8192, 2)).toBe(1)
  const scale = xbrzInputScale(3840, 2160, 8192, 8192, 8192, 3)
  expect(Math.floor(3840 * scale) * Math.floor(2160 * scale)).toBeLessThanOrEqual(MAX_XBRZ_INPUT_PIXELS)
})
