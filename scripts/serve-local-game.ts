import { isAbsolute, relative, resolve, sep } from 'node:path'

const root = resolve(import.meta.dir, '../dist-mod')
const port = 3450

// Serve only the generated offline build, never source files, .env or APIs.
// Keep the original loopback origin so browser saves and upgrades survive.
Bun.serve({
  hostname: '127.0.0.1',
  port,
  async fetch(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD')
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } })

    const url = new URL(request.url)
    if (url.pathname === '/') return Response.redirect(new URL('/local-game' + url.search, url), 302)
    let path: string
    try { path = decodeURIComponent(url.pathname) }
    catch { return new Response('Bad request', { status: 400 }) }

    // Reject encoded traversal and Windows alternate separators/streams.
    if (path.includes('\\') || path.includes(':') || path.includes('\0') || path.split('/').some(part => part === '..' || part.startsWith('.')))
      return new Response('Not found', { status: 404 })

    const target = resolve(root, '.' + path)
    const child = relative(root, target)
    if (isAbsolute(child) || child === '..' || child.startsWith('..' + sep))
      return new Response('Not found', { status: 404 })

    for (const candidate of [target, target + '.html', resolve(target, 'index.html')]) {
      const file = Bun.file(candidate)
      if (!await file.exists()) continue
      return new Response(request.method === 'HEAD' ? null : file, {
        headers: { 'Content-Type': file.type || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' },
      })
    }
    return new Response('Not found', { status: 404 })
  },
})
console.log('Settlers III Mod is running at http://127.0.0.1:' + port + '/local-game')
