// Post-build check: every inline <script> in dist/ must be allowed by its
// sha256 hash in the CSP that vercel.json sends for the marketing pages.
// Astro's own inline scripts change when Astro is upgraded; when this fails,
// copy the printed hashes into the policy. Run after `pnpm build`.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
const policies = vercel.headers
  .flatMap((h) => h.headers)
  .filter(({ key }) => /^content-security-policy(-report-only)?$/i.test(key))
  .map(({ value }) => value)
const scriptSrc = policies
  .map((p) => p.split(';').map((d) => d.trim()).find((d) => d.startsWith('script-src ')))
  .filter(Boolean)
if (scriptSrc.length === 0) throw new Error('no script-src in vercel.json')
const allowed = new Set(scriptSrc.flatMap((d) => d.match(/'sha256-[A-Za-z0-9+/=]+'/g) ?? []))

const dist = new URL('../dist/', import.meta.url).pathname
const html = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? html(join(dir, e.name)) : e.name.endsWith('.html') ? [join(dir, e.name)] : [],
  )

const missing = new Map()
let inline = 0
for (const file of html(dist)) {
  for (const [, attrs, body] of readFileSync(file, 'utf8').matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/\bsrc=/.test(attrs)) continue
    inline++
    const hash = `'sha256-${createHash('sha256').update(body).digest('base64')}'`
    if (!allowed.has(hash)) missing.set(hash, file.slice(dist.length))
  }
}
if (missing.size) {
  console.error('Inline scripts not allowed by the CSP in vercel.json:')
  for (const [hash, file] of missing) console.error(`  ${hash}  (first seen in ${file})`)
  process.exit(1)
}
console.log(`check-csp: ${inline} inline scripts, all allowed by hash`)
