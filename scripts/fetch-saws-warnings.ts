// Usage: node scripts/fetch-saws-warnings.ts <output.json>
// Run by the deploy workflow after the build. Always writes the file, with
// status "error" and the reason when SAWS cannot be read, so the app can say so.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { gather } from '../build/sawsWarnings.ts'

const out = process.argv[2]
if (!out) {
  console.error('usage: node scripts/fetch-saws-warnings.ts <output.json>')
  process.exit(2)
}

const fetchText = (url: string) =>
  fetch(url, { signal: AbortSignal.timeout(30_000), headers: { 'User-Agent': 'Tempest weather app (GitHub Pages build)' } })

const file = await gather(fetchText)
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, JSON.stringify(file))
console.log(
  file.status === 'error'
    ? `SAWS: could not read the feed (${file.message})`
    : `SAWS: ${file.alerts.length} current warnings${file.message ? `; ${file.message}` : ''}`,
)
