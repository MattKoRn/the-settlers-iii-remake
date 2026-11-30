import { XBRZ_VERTEX_SHADER, XBRZ_FRAG_2X } from './xbrz-shaders'

// Keep the original 2D canvas as the input surface and interactive map.
// The GPU-only presentation layer never participates in input or simulation.
export const XBRZ_PREFERENCE = 'settlers3:graphics:xbrz'
const MAX_OUTPUT_PIXELS = 16_777_216
export const MAX_XBRZ_INPUT_PIXELS = MAX_OUTPUT_PIXELS / 4

/** Fit the 2x output to both the pixel budget and actual GPU dimensions. */
export function xbrzInputScale(width: number, height: number, maxTexture: number, maxViewportWidth: number, maxViewportHeight: number, deviceRatio = 1): number {
  const w = Math.max(1, Math.ceil(width)), h = Math.max(1, Math.ceil(height))
  const desired = Number.isFinite(deviceRatio) ? Math.max(1, Math.min(1.5, deviceRatio / 2)) : 1
  return Math.min(desired, Math.sqrt(MAX_XBRZ_INPUT_PIXELS / (w * h)), maxTexture / w, maxTexture / h, Math.floor(maxViewportWidth / 2) / w, Math.floor(maxViewportHeight / 2) / h)
}

export function createXbrzFilter(source: HTMLCanvasElement) {
  const output = source.ownerDocument.createElement('canvas')
  output.setAttribute('aria-hidden', 'true')
  output.dataset.xbrzOutput = '2x'
  Object.assign(output.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', visibility: 'hidden', imageRendering: 'auto' })
  const gl = output.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false })
  if (!gl) throw new Error('WebGL2 is unavailable')
  const program = gl.createProgram(), texture = gl.createTexture(), buffer = gl.createBuffer()
  if (!program || !texture || !buffer) {
    if (program) gl.deleteProgram(program)
    if (texture) gl.deleteTexture(texture)
    if (buffer) gl.deleteBuffer(buffer)
    throw new Error('Could not allocate xBRZ graphics resources')
  }
  const shaders: WebGLShader[] = []
  let disposed = false, lost = false, inputWidth = 0, inputHeight = 0
  const maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number
  const maxViewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array
  const onLoss = (event: Event): void => { event.preventDefault(); lost = true; output.style.visibility = 'hidden' }
  output.addEventListener('webglcontextlost', onLoss)
  const dispose = (): void => {
    if (disposed) return
    disposed = true
    output.removeEventListener('webglcontextlost', onLoss)
    for (const shader of shaders) gl.deleteShader(shader)
    gl.deleteTexture(texture); gl.deleteBuffer(buffer); gl.deleteProgram(program)
    output.remove(); output.width = output.height = 0
  }
  try {
    for (const [kind, code] of [[gl.VERTEX_SHADER, XBRZ_VERTEX_SHADER], [gl.FRAGMENT_SHADER, XBRZ_FRAG_2X]] as const) {
      const shader = gl.createShader(kind)
      if (!shader) throw new Error('Could not allocate xBRZ shader')
      shaders.push(shader); gl.shaderSource(shader, code); gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Could not compile xBRZ shader')
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Could not link xBRZ shader')
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.uniform1i(gl.getUniformLocation(program, 'uTex'), 0)
    gl.uniform1f(gl.getUniformLocation(program, 'uFlipY'), 1)
    gl.uniform1f(gl.getUniformLocation(program, 'uEqualColorTolerance'), 30 / 255)
    gl.uniform1f(gl.getUniformLocation(program, 'uCenterDirectionBias'), 4)
    gl.uniform1f(gl.getUniformLocation(program, 'uSteepDirectionThreshold'), 2.2)
    gl.uniform1f(gl.getUniformLocation(program, 'uDominantDirectionThreshold'), 3.6)
    const inputRes = gl.getUniformLocation(program, 'uInputRes')
    source.insertAdjacentElement('afterend', output)
    return {
      inputScale: (width: number, height: number): number => xbrzInputScale(width, height, maxTexture, maxViewport[0]!, maxViewport[1]!, source.ownerDocument.defaultView?.devicePixelRatio ?? 1),
      draw(): boolean {
        if (disposed || lost || gl.isContextLost()) return false
        const w = source.width, h = source.height, ow = w * 2, oh = h * 2
        if (!w || !h || w > maxTexture || h > maxTexture || ow > maxViewport[0]! || oh > maxViewport[1]! || ow * oh > MAX_OUTPUT_PIXELS) return false
        try {
          if (inputWidth !== w || inputHeight !== h) {
            output.width = ow; output.height = oh
            gl.viewport(0, 0, ow, oh); gl.uniform2f(inputRes, w, h)
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
            if (gl.getError() !== gl.NO_ERROR) return false
            inputWidth = w; inputHeight = h
          }
          else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source)
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
          if (gl.isContextLost()) return false
          output.style.visibility = 'visible'
          return true
        }
        catch { return false }
      },
      dispose,
    }
  }
  catch (error) { dispose(); throw error }
}
