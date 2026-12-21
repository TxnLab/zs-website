// Runs the inline hint script exactly as it ships (APP_HINT_SCRIPT) in a
// mocked window and checks its decision: the `data-zs-app` value and whether
// it bounces to /chat.
import { createHash } from 'node:crypto'
import vm from 'node:vm'
import { describe, expect, test } from 'vitest'
import { APP_HINT_SCRIPT } from './app-hint'

const ORIGIN = 'https://zerosignal.ai'
const NOW = 1_800_000_000_000
const SESSION = '{"v":1,"state":"session"}'
const SIGNED_OUT = '{"v":1,"state":"signed-out"}'

/** If a CSP allows this script by hash, update it together with this value. */
const SCRIPT_SHA256 = 'sha256-yBOugoU/j1kv2k2VNTfVBs9XQwDOF5dhCEGZAa7YI1w='

type Blocked = 'localStorage' | 'sessionStorage' | 'sessionStorage.setItem' | 'replaceState'

interface Input {
  hint?: string | null
  path?: string
  search?: string
  hash?: string
  navType?: string
  referrer?: string
  session?: Record<string, string>
  now?: number
  prerendering?: boolean
  noNavTiming?: boolean
  throwOn?: Blocked | null
}

const storage = (init: Record<string, string> = {}, blockWrites = false) => {
  const map = new Map(Object.entries(init))
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (blockWrites) throw new Error('QuotaExceededError')
      map.set(k, String(v))
    },
  }
}

/** Run the script once. Returns { attr, redirect } plus the side effects. */
function run({
  hint = null,
  path = '/',
  search = '',
  hash = '',
  navType = 'navigate',
  referrer = '',
  session = {},
  now = NOW,
  prerendering = false,
  noNavTiming = false,
  throwOn = null,
}: Input = {}) {
  const local = storage(hint === null ? {} : { 'zs:app': hint })
  const ss = storage(session, throwOn === 'sessionStorage.setItem')
  const listeners: Record<string, () => void> = {}
  const out = {
    attr: undefined as string | undefined,
    redirect: false,
    replacedUrl: null as string | null,
    listeners,
    session: ss.map,
  }
  const dataset: Record<string, string> = {}
  const guard = <T>(name: Blocked, v: T): T => {
    if (throwOn === name) throw new Error(`${name} blocked`)
    return v
  }
  const ctx = {
    location: {
      pathname: path,
      search,
      hash,
      origin: ORIGIN,
      replace: (u: string) => {
        if (u === '/chat') out.redirect = true
      },
    },
    history: {
      state: { k: 1 },
      replaceState: (state: unknown, _title: string, u: string) => {
        if (throwOn === 'replaceState') throw new Error('SecurityError')
        if ((state as { k?: number })?.k === 1) out.replacedUrl = u
      },
    },
    performance: {
      getEntriesByType: noNavTiming
        ? undefined
        : (t: string) => (t === 'navigation' ? [{ type: navType }] : []),
    },
    document: {
      referrer,
      prerendering,
      documentElement: { dataset },
      addEventListener: (ev: string, fn: () => void) => (listeners[ev] = fn),
    },
    Date: { now: () => now },
  }
  Object.defineProperty(ctx, 'localStorage', { get: () => guard('localStorage', local) })
  Object.defineProperty(ctx, 'sessionStorage', { get: () => guard('sessionStorage', ss) })
  vm.runInNewContext(APP_HINT_SCRIPT, ctx)
  out.attr = dataset.zsApp
  return out
}

describe('the shipped script', () => {
  test('drops the header comment and keeps the code', () => {
    expect(APP_HINT_SCRIPT.startsWith(';(function () {')).toBe(true)
    expect(APP_HINT_SCRIPT).not.toContain('Returning-user hint reader')
  })

  test('hash is pinned for the CSP', () => {
    const digest = createHash('sha256').update(APP_HINT_SCRIPT).digest('base64')
    expect(`sha256-${digest}`, 'script changed: update the CSP hash and SCRIPT_SHA256 together').toBe(
      SCRIPT_SHA256,
    )
  })
})

describe('data-zs-app from the hint', () => {
  test.each([
    ['absent', null, 'new'],
    ['garbage', 'not json{', 'new'],
    ['JSON null', 'null', 'new'],
    ['a JSON string', '"session"', 'new'],
    ['v2', '{"v":2,"state":"session"}', 'new'],
    ['v as a string', '{"v":"1","state":"session"}', 'new'],
    ['unknown state', '{"v":1,"state":"live"}', 'new'],
    ['signed-out', SIGNED_OUT, 'signed-out'],
    ['session', SESSION, 'session'],
    ['session with additive fields', '{"v":1,"state":"session","extra":true}', 'session'],
  ])('%s → %s on / and /pricing', (_name, hint, attr) => {
    expect(run({ hint, path: '/', navType: 'reload' }).attr).toBe(attr)
    expect(run({ hint, path: '/pricing' }).attr).toBe(attr)
  })

  test('blocked sessionStorage or history never costs the attribute', () => {
    expect(run({ hint: SESSION, path: '/pricing', throwOn: 'sessionStorage' }).attr).toBe('session')
    expect(run({ hint: SESSION, path: '/', throwOn: 'sessionStorage' }).attr).toBe('session')
    expect(run({ hint: SESSION, search: '?home', throwOn: 'replaceState' }).attr).toBe('session')
  })

  test('blocked localStorage leaves no attribute (new-visitor CSS default)', () => {
    const r = run({ hint: SESSION, throwOn: 'localStorage' })
    expect(r.attr).toBeUndefined()
    expect(r.redirect).toBe(false)
  })
})

describe('entry bounce on /', () => {
  test('session + typed/bookmark (navigate, no referrer) bounces and stamps the guard', () => {
    const r = run({ hint: SESSION })
    expect(r.attr).toBe('session')
    expect(r.redirect).toBe(true)
    expect(r.session.get('zs:bounced')).toBe(String(NOW))
  })

  test.each([null, 'garbage', '{"v":2,"state":"session"}', SIGNED_OUT])('hint %s never bounces', (hint) => {
    expect(run({ hint }).redirect).toBe(false)
  })

  test.each(['/pricing', '/faq', '/privacy', '/chat', '/index.html'])('never bounces on %s', (path) => {
    expect(run({ hint: SESSION, path }).redirect).toBe(false)
  })

  test.each([
    ['https://www.google.com/', true],
    ['https://zerosignal.ai.evil.com/', true],
    ['https://docs.zerosignal.ai/', true],
    ['https://evil.com/?u=https://zerosignal.ai/', true],
    ['https://zerosignal.ai/pricing', false],
    ['https://zerosignal.ai/login', false],
    ['https://zerosignal.ai/', false],
    [ORIGIN, false],
  ])('referrer %s → bounce %s', (referrer, bounce) => {
    expect(run({ hint: SESSION, referrer }).redirect).toBe(bounce)
  })

  test.each([
    ['back_forward', false],
    ['reload', false],
    ['prerender', true],
    ['', true],
  ])('navigation type "%s" → bounce %s', (navType, bounce) => {
    expect(run({ hint: SESSION, navType }).redirect).toBe(bounce)
  })

  test('no navigation timing counts as navigate', () => {
    expect(run({ hint: SESSION, noNavTiming: true }).redirect).toBe(true)
  })

  test('bounce guard: suppressed within 10 s of the last bounce, allowed after', () => {
    const at = (ms: number) => run({ hint: SESSION, session: { 'zs:bounced': String(NOW - ms) } }).redirect
    expect(at(0)).toBe(false)
    expect(at(9_999)).toBe(false)
    expect(at(10_000)).toBe(true)
    expect(at(60_000)).toBe(true)
    // A stamp from the future (clock stepped back) is stale, not recent.
    expect(at(-60_000)).toBe(true)
    expect(run({ hint: SESSION, session: { 'zs:bounced': 'junk' } }).redirect).toBe(true)
  })

  test('zs:home remembered for the tab suppresses the bounce', () => {
    expect(run({ hint: SESSION, session: { 'zs:home': '1' } }).redirect).toBe(false)
  })

  test('a prerendered page bounces only on activation', () => {
    const r = run({ hint: SESSION, navType: 'prerender', prerendering: true })
    expect(r.redirect).toBe(false)
    expect(r.session.has('zs:bounced')).toBe(false)
    r.listeners.prerenderingchange()
    expect(r.redirect).toBe(true)
    expect(r.session.get('zs:bounced')).toBe(String(NOW))
  })

  test('blocked sessionStorage: no bounce', () => {
    expect(run({ hint: SESSION, throwOn: 'sessionStorage' }).redirect).toBe(false)
  })

  test('no bounce when the loop guard cannot be written', () => {
    expect(run({ hint: SESSION, throwOn: 'sessionStorage.setItem' }).redirect).toBe(false)
    const r = run({ hint: SESSION, navType: 'prerender', prerendering: true, throwOn: 'sessionStorage.setItem' })
    expect(() => r.listeners.prerenderingchange()).not.toThrow()
    expect(r.redirect).toBe(false)
  })
})

describe('?home', () => {
  const home = (search: string, hash = '', hint: string | null = SESSION) => run({ hint, search, hash })

  test('stays, remembers the tab and strips the param', () => {
    const r = home('?home')
    expect(r.redirect).toBe(false)
    expect(r.session.get('zs:home')).toBe('1')
    expect(r.replacedUrl).toBe('/')
    expect(r.attr).toBe('session')
  })

  test.each([
    ['?home', '#models', '/#models'],
    ['?home=1&utm_source=app', '#x', '/?utm_source=app#x'],
    ['?a=1&home&b=2', '', '/?a=1&b=2'],
  ])('%s%s → %s (other params and the hash kept)', (search, hash, url) => {
    expect(home(search, hash).replacedUrl).toBe(url)
  })

  test('is not confused by look-alike params', () => {
    const r = home('?homepage=1')
    expect(r.replacedUrl).toBeNull()
    expect(r.redirect).toBe(true)
  })

  test('applies whatever the state, but only on /', () => {
    expect(home('?home', '', null).session.get('zs:home')).toBe('1')
    const r = run({ hint: SESSION, path: '/pricing', search: '?home' })
    expect(r.replacedUrl).toBeNull()
    expect(r.session.has('zs:home')).toBe(false)
  })

  test('a reload or a new entry after ?home still stays (flag outlives the stripped URL)', () => {
    const session = Object.fromEntries(home('?home').session)
    expect(run({ hint: SESSION, navType: 'reload', session }).redirect).toBe(false)
    expect(run({ hint: SESSION, session }).redirect).toBe(false)
  })
})

// The marketing half of zs-client's src/lib/arrival-source.ts: same key,
// allowlist and strip rules.
describe('arrival tag', () => {
  const STASH = 'hayai:arrival-src'

  test.each(['/', '/pricing', '/faq'])('#src=x on %s is stashed and stripped', (path) => {
    const r = run({ path, hash: '#src=x' })
    expect(r.session.get(STASH)).toBe('x')
    expect(r.replacedUrl).toBe(path)
  })

  test.each([
    ['', '#src=x', '/'],
    ['?utm_source=x&utm_medium=paid-social', '#src=x', '/?utm_source=x&utm_medium=paid-social'],
    ['', '#models&src=x', '/#models'],
    ['', '#src=x&models', '/#models'],
    ['', '#src=x&', '/'],
    ['?src=x', '', '/'],
    ['?a=1&src=x', '#b', '/?a=1#b'],
    ['?a=1&src=x', '#src=x', '/?a=1'],
    // Every other segment is kept byte for byte, never re-encoded.
    ['', '#c=zsmirror1:abc%3A&src=x', '/#c=zsmirror1:abc%3A'],
    ['?q=a+b%2F', '#src=x', '/?q=a+b%2F'],
    ['?a=1&&b=2&src=x', '', '/?a=1&&b=2'],
  ])('%s%s → %s', (search, hash, url) => {
    const r = run({ search, hash })
    expect(r.replacedUrl).toBe(url)
    expect(r.session.get(STASH)).toBe('x')
  })

  test('a percent-encoded value is decoded', () => {
    expect(run({ hash: '#src=%78' }).session.get(STASH)).toBe('x')
  })

  test.each(['#src=discord', '#src=X', '#src=x%20', '#src=%zz', '#src=', '#src'])(
    'unrecognised %s is stripped but never stashed',
    (hash) => {
      const r = run({ hash })
      expect(r.replacedUrl).toBe('/')
      expect(r.session.has(STASH)).toBe(false)
    },
  )

  test('the fragment wins over the query', () => {
    expect(run({ search: '?src=x', hash: '#src=nope' }).session.has(STASH)).toBe(false)
    expect(run({ search: '?src=nope', hash: '#src=x' }).session.get(STASH)).toBe('x')
    // Even when the fragment's value is missing or malformed.
    for (const hash of ['#src', '#src=%zz']) {
      const r = run({ search: '?src=x', hash })
      expect(r.session.has(STASH)).toBe(false)
      expect(r.replacedUrl).toBe('/')
    }
  })

  test.each([
    ['#src=x&src=nope', true],
    ['#src=nope&src=x', false],
    ['#src&src=x', false],
  ])('the first src segment decides: %s → stashed %s', (hash, stashed) => {
    const r = run({ hash })
    expect(r.session.has(STASH)).toBe(stashed)
    expect(r.replacedUrl).toBe('/')
  })

  test('no tag: the URL and an earlier stash are left alone', () => {
    for (const hash of ['', '#models', '#source=x', '#srcx', '#SRC=x']) {
      const r = run({ path: '/pricing', search: '?srcs=x', hash, session: { [STASH]: 'x' } })
      expect(r.replacedUrl).toBeNull()
      expect(r.session.get(STASH)).toBe('x')
    }
  })

  test('with ?home: both stripped, UTMs kept, no bounce', () => {
    const r = run({ hint: SESSION, search: '?home&utm_source=x', hash: '#src=x' })
    expect(r.replacedUrl).toBe('/?utm_source=x')
    expect(r.session.get(STASH)).toBe('x')
    expect(r.session.get('zs:home')).toBe('1')
    expect(r.redirect).toBe(false)
  })

  test('the entry bounce still runs, with the tab already stashed', () => {
    const r = run({ hint: SESSION, hash: '#src=x' })
    expect(r.redirect).toBe(true)
    expect(r.session.get(STASH)).toBe('x')
    expect(r.replacedUrl).toBe('/')
  })

  test('blocked storage still strips the tag and keeps the attribute', () => {
    for (const throwOn of ['sessionStorage', 'sessionStorage.setItem'] as const) {
      for (const path of ['/', '/pricing']) {
        const r = run({ hint: SIGNED_OUT, path, hash: '#src=x', throwOn })
        expect(r.replacedUrl).toBe(path)
        expect(r.attr).toBe('signed-out')
        expect(r.redirect).toBe(false)
      }
    }
  })

  test('blocked history leaves the attribute and skips the bounce', () => {
    const r = run({ hint: SESSION, hash: '#src=x', throwOn: 'replaceState' })
    expect(r.attr).toBe('session')
    expect(r.redirect).toBe(false)
    // Stashed before the strip, so the tab still gets the notice.
    expect(r.session.get(STASH)).toBe('x')
  })
})
