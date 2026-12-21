import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const APP_ORIGIN = 'https://app-origin.zerosignal.ai'

const { rewrites, redirects, headers } = JSON.parse(
  readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'),
) as {
  rewrites: { source: string; destination: string }[]
  redirects: { source: string; destination: string; permanent?: boolean }[]
  headers: {
    source: string
    has?: { type: string; value?: string }[]
    headers: { key: string; value: string }[]
  }[]
}

// The app allowlist proxies to the stable app-origin hostname, never to a
// *.vercel.app alias that changes when the Vercel project is renamed.
test('every app rewrite targets app-origin at the same path', () => {
  expect(rewrites.length).toBeGreaterThan(0)
  for (const { source, destination } of rewrites) {
    expect(destination).toBe(`${APP_ORIGIN}${source}`)
  }
})

// A path is either a page here or an app route proxied by the allowlist, never
// both: a rewrite wins over the static page, and once the app redirects a path
// it no longer serves (as it does /terms and /privacy-policy) back to
// zerosignal.ai, a leftover rewrite for it is a redirect loop.
test('no rewrite shadows a page in src/pages', () => {
  const pages = readdirSync(new URL('./pages', import.meta.url))
    .filter((f) => f.endsWith('.astro'))
    .map((f) => '/' + f.replace(/\.astro$/, '').replace(/^index$/, ''))
  expect(pages).toContain('/terms')
  const matchers = rewrites.map(
    ({ source }) => new RegExp('^' + source.replace(/:path\*/g, '.*').replace(/:\w+/g, '[^/]+') + '$'),
  )
  for (const page of pages) {
    expect(matchers.filter((re) => re.test(page)), page).toEqual([])
  }
})

// A noindex must never reach zerosignal.ai: every X-Robots-Tag entry is keyed
// to a non-production host (zerosignal-website.vercel.app, the duplicate of the
// stitched site), never unconditional on a path.
test('every X-Robots-Tag header is scoped to a non-production host', () => {
  const robots = headers.filter((h) =>
    h.headers.some(({ key }) => key.toLowerCase() === 'x-robots-tag'),
  )
  expect(robots.length).toBeGreaterThan(0)
  for (const entry of robots) {
    const hosts = (entry.has ?? []).filter(({ type }) => type === 'host')
    expect(hosts, entry.source).not.toEqual([])
    for (const { value } of hosts) {
      expect(value).toBeTruthy()
      expect(value).not.toMatch(/(^|\.)zerosignal\.ai$/)
    }
  }
})

// /index.html would otherwise serve a second copy of the home page.
test('/index.html redirects permanently to /', () => {
  expect(redirects).toContainEqual(
    expect.objectContaining({ source: '/index.html', destination: '/', permanent: true }),
  )
})

// ZeroSignal Connect's popup (/connect, an app route) answers the page that
// opened it through window.opener. A Cross-Origin-Opener-Policy other than
// unsafe-none cuts that link: the opener reads null and the user's approval
// goes nowhere, with nothing in the console. Headers set here apply to the
// proxied app routes as well, and the app's own test reads only its config.
test('no header sends a Cross-Origin-Opener-Policy', () => {
  const coop = headers
    .flatMap((h) => h.headers)
    .filter(({ key }) => key.toLowerCase() === 'cross-origin-opener-policy')
  expect(coop.filter(({ value }) => value.trim().toLowerCase() !== 'unsafe-none')).toEqual([])
})

// The marketing pages' security headers (CSP, framing, nosniff) must not reach
// the proxied app routes, which set their own: the entry's source excludes
// every rewrite. Its referrer policy must keep same-origin referrers, which
// the returning-user hint script reads (see src/lib/app-hint-inline.js).
test('marketing security headers cover the pages and skip every app route', () => {
  const entry = headers.find((h) =>
    h.headers.some(({ key }) => key.toLowerCase() === 'content-security-policy-report-only'),
  )
  expect(entry).toBeDefined()
  const re = new RegExp('^' + entry!.source + '$')
  const pages = readdirSync(new URL('./pages', import.meta.url))
    .filter((f) => f.endsWith('.astro'))
    .map((f) => '/' + f.replace(/\.astro$/, '').replace(/^index$/, ''))
  for (const page of [...pages, '/_astro/x.js', '/logos/openai.svg', '/og-image.jpg']) {
    expect(re.test(page), page).toBe(true)
  }
  for (const { source } of rewrites) {
    const path = source.replace(/:path\*/g, 'x/y').replace(/:\w+/g, 'x')
    expect(re.test(path), path).toBe(false)
  }
  const referrer = entry!.headers.find(({ key }) => key.toLowerCase() === 'referrer-policy')
  expect(referrer?.value).not.toMatch(/no-referrer|same-origin-only/)
})
