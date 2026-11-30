import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dir, '..')
const source = readFileSync(resolve(root, 'resources/views/play.stx'), 'utf8')
const gate = /<script server>[\s\S]*?<\/script>/
const room = "const room = String(useRoute().query.room ?? '').trim().toUpperCase()"
if (!gate.test(source) || !source.includes(room)) throw new Error('The play template changed; review the local-game generator.')
// This generated page exposes no account or multiplayer APIs. The normal /play gate remains unchanged.
// It is deliberately ignored by Git and generated only in the local Windows installation.
const local = source.replace(gate, '<script server>\nconst noindex = true\n</script>').replace(room, "const room: string = ''")
// A separate pages directory avoids compiling login, blog, and online routes.
// Keep it beside views so ../game imports retain their original meaning.
const pages = resolve(root, 'resources/views-local')
mkdirSync(pages, { recursive: true })
writeFileSync(resolve(pages, 'local-game.stx'), local, 'utf8')
copyFileSync(resolve(root, 'resources/views/credits.stx'), resolve(pages, 'credits.stx'))
