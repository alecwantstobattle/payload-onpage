// Verifies, against a production build (`pnpm build`), that public pages ship none of the
// payload-onpage Bridge runtime: no prerendered page may reference a chunk that contains it.
// Dev mode preloads dynamic-import chunks, so this can only be checked on a production build.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'

const nextDir = new URL('../.next/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
// A string only the runtime contains (the dataset key it sets once connected).
const RUNTIME_MARKER = 'onpageBridgeConnected'

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })

const chunks = walk(join(nextDir, 'static', 'chunks')).filter((f) => f.endsWith('.js'))
const runtimeChunks = chunks
  .filter((f) => readFileSync(f, 'utf8').includes(RUNTIME_MARKER))
  .map((f) => basename(f))

if (runtimeChunks.length === 0) {
  console.error('check-bridge-bundle: no chunk contains the Bridge runtime. Was the demo built?')
  process.exit(1)
}

const pages = walk(join(nextDir, 'server', 'app')).filter(
  (f) => f.endsWith('.html') || f.endsWith('.rsc'),
)
const leaks = pages.flatMap((page) => {
  const content = readFileSync(page, 'utf8')
  return runtimeChunks.filter((chunk) => content.includes(chunk)).map((chunk) => ({ chunk, page }))
})

if (pages.length === 0) {
  console.error('check-bridge-bundle: no prerendered pages found.')
  process.exit(1)
}
if (leaks.length > 0) {
  console.error('check-bridge-bundle: public pages reference the Bridge runtime:')
  for (const { chunk, page } of leaks) console.error(`  ${page} -> ${chunk}`)
  process.exit(1)
}
console.log(
  `check-bridge-bundle: ok — ${pages.length} prerendered files, none reference the Bridge runtime (${runtimeChunks.join(', ')}).`,
)
