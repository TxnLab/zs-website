import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { FALLBACK_ROWS } from '../data/models'
import { buildRows, loadCatalog, publicHttpsUrl } from './catalog'

type Details = Parameters<typeof buildRows>[0][number]
type Model = NonNullable<Details['models']>[number]

const text = (id: string, input: number, output: number, extra: Partial<Model> = {}): Model => ({
  id,
  input_rate_usd_per_1m: input,
  output_rate_usd_per_1m: output,
  ...extra,
})

describe('buildRows', () => {
  test('grosses rates up by the protocol fee (payer-net)', () => {
    const [r] = buildRows([{ models: [text('acme/m', 1, 4)] }], 500)
    expect(r.in).toBe('$1.05')
    expect(r.out).toBe('$4.20')
    expect(r.inputUsd).toBeCloseTo(1.05)
  })

  test('without a readable fee, rates stay operator-net', () => {
    const [r] = buildRows([{ models: [text('acme/m', 1, 4)] }], null)
    expect(r.in).toBe('$1.00')
  })

  test('dedupes each model to the cheapest operator', () => {
    const rows = buildRows(
      [{ models: [text('acme/m', 0.5, 1)] }, { models: [text('acme/m', 0.2, 9)] }, { models: [text('acme/m', 0.3, 0)] }],
      null,
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].in).toBe('$0.20')
    expect(rows[0].out).toBe('$9.00')
  })

  test('free means zero rates and no minimum charge', () => {
    expect(buildRows([{ models: [text('a/m', 0, 0)] }], 500)[0]).toMatchObject({ free: true, in: 'Free' })
    expect(buildRows([{ models: [text('a/m', 0, 0)], min_charge_microusdc: 100 }], 500)[0].free).toBe(false)
    expect(buildRows([{ models: [text('a/m', 0, 1)] }], 500)[0].free).toBe(false)
    expect(buildRows([{ models: [text('a/m', 1, 0)] }], 500)[0].free).toBe(false)
  })

  test('skips malformed models', () => {
    const models = [
      text('', 1, 1),
      { id: 'no-rates' },
      text('nan/m', Number.NaN, 1),
      text('inf/m', 1, Number.POSITIVE_INFINITY),
      null as unknown as Model,
      { id: 42 } as unknown as Model,
      text('ok/m', 1, 1),
    ]
    expect(buildRows([{ models }, {}], null).map((r) => r.id)).toEqual(['ok/m'])
  })

  test('image models are priced per image, preferring the default-size price', () => {
    const rows = buildRows(
      [
        {
          models: [
            { id: 'gen/base', output_modalities: ['image'], image_rate_micro_usdc: 30_000 },
            { id: 'gen/sized', serves_image_gen: true, image_rate_micro_usdc: 30_000, image_default_micro_usdc: 66_000 },
            { id: 'edit/only', serves_image_edit: true, image_edit_rate_micro_usdc: 40_000 },
            { id: 'gen/unpriced', output_modalities: ['Image'] },
          ],
        },
      ],
      500,
    )
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]))
    expect(Object.keys(byId).sort()).toEqual(['edit/only', 'gen/base', 'gen/sized'])
    expect(byId['gen/base']).toMatchObject({ in: '$0.0315 / image', out: null, free: false })
    expect(byId['gen/sized'].in).toBe('$0.0693 / image')
    expect(byId['edit/only'].in).toBe('$0.042 / image')
  })

  const image = (m: Omit<Model, 'id'>) => buildRows([{ models: [{ id: 'img/m', ...m }] }], null)

  test('generation wins over edit when both are served', () => {
    const [r] = image({
      serves_image_gen: true,
      serves_image_edit: true,
      image_rate_micro_usdc: 30_000,
      image_edit_rate_micro_usdc: 40_000,
    })
    expect(r.in).toBe('$0.03 / image')
  })

  test('edit uses its default-size price when advertised; a zero default is ignored', () => {
    expect(image({ image_edit_rate_micro_usdc: 40_000, image_edit_default_micro_usdc: 50_000 })[0].in).toBe(
      '$0.05 / image',
    )
    expect(image({ image_edit_rate_micro_usdc: 40_000, image_edit_default_micro_usdc: 0 })[0].in).toBe(
      '$0.04 / image',
    )
    expect(image({ serves_image_gen: true, image_rate_micro_usdc: 30_000, image_default_micro_usdc: 0 })[0].in).toBe(
      '$0.03 / image',
    )
  })

  test('image models are detected by output modality, flag or rate', () => {
    // Image output with token rates is still a per-image model: no price → no row.
    expect(image({ output_modalities: ['image'], input_rate_usd_per_1m: 1, output_rate_usd_per_1m: 1 })).toEqual([])
    expect(image({ serves_image_gen: true, image_default_micro_usdc: 50_000 })[0]).toMatchObject({
      in: '$0.05 / image',
      caps: ['Generation'],
    })
    expect(image({ serves_image_edit: true, image_edit_default_micro_usdc: 50_000 })[0].caps).toEqual(['Edit'])
    expect(image({ image_edit_rate_micro_usdc: 40_000 })[0].caps).toEqual(['Edit'])
    expect(image({ serves_image_gen: true, image_rate_micro_usdc: null as unknown as number })).toEqual([])
  })

  test('context window is formatted', () => {
    expect(buildRows([{ models: [text('a/m', 1, 1, { context_window: 131_072 })] }], null)[0].ctx).toBe('131k')
  })

  test('capabilities come from an allowlist; unknown operator tags are dropped', () => {
    const [r] = buildRows(
      [
        {
          models: [
            text('a/m', 1, 1, {
              input_modalities: ['text', 'image'],
              reasoning: { supported: true },
              tool_use: true,
              tags: ['CODE', 'code', '<script>', 'nsfw'],
              image_tool_rate_micro_usdc: 5,
            }),
          ],
        },
      ],
      null,
    )
    expect(r.caps).toEqual(['Vision', 'Image tools', 'Reasoning', 'Tools', 'Code'])
  })

  test('capabilities need an explicit true, and match case-insensitively', () => {
    const caps = (extra: Partial<Model>) => buildRows([{ models: [text('a/m', 1, 1, extra)] }], null)[0].caps
    expect(caps({})).toEqual([])
    expect(caps({ reasoning: { supported: false }, tool_use: false })).toEqual([])
    expect(caps({ tags: ['CODE'] })).toEqual(['Code'])
    expect(caps({ input_modalities: ['IMAGE'] })).toEqual(['Vision'])
    expect(caps({ image_edit_tool_rate_micro_usdc: 5 })).toEqual(['Image tools'])
  })

  test('links only well-formed Hugging Face sources', () => {
    const href = (source?: string) => buildRows([{ models: [text('a/m', 1, 1, { source })] }], null)[0].href
    expect(href('hf:acme/model-7b@main')).toBe('https://huggingface.co/acme/model-7b')
    expect(href('hf:Qwen/Qwen2.5-7B-Instruct')).toBe('https://huggingface.co/Qwen/Qwen2.5-7B-Instruct')
    expect(href('hf:acme/model/extra')).toBeNull()
    expect(href('hf:javascript:alert(1)')).toBeNull()
    expect(href('gh:acme/model')).toBeNull()
    expect(href(undefined)).toBeNull()
  })

  test('sorts text cheapest-first, then image rows', () => {
    const rows = buildRows(
      [{ models: [{ id: 'img', output_modalities: ['image'], image_rate_micro_usdc: 1 }, text('b', 2, 2), text('a', 1, 1)] }],
      null,
    )
    expect(rows.map((r) => r.id)).toEqual(['a', 'b', 'img'])
  })
})

describe('publicHttpsUrl', () => {
  test.each([
    ['https://node.example.com', 'https://node.example.com'],
    ['https://node.example.com/zs/', 'https://node.example.com/zs'],
    ['https://node.example.com:8443/', 'https://node.example.com:8443'],
    ['https://NODE.example.com?x=1#y', 'https://node.example.com'],
  ])('accepts %s → %s', (raw, url) => expect(publicHttpsUrl(raw)).toBe(url))

  test.each([
    'http://node.example.com',
    'ftp://node.example.com',
    'not a url',
    'https://user:pass@node.example.com',
    'https://user@node.example.com',
    'https://:pw@node.example.com',
    'https://localhost',
    'https://api.localhost',
    'https://printer.local',
    'https://127.0.0.1',
    'https://2130706433', // 127.0.0.1 in integer form
    'https://0x7f.1',
    'https://10.1.2.3',
    'https://172.16.0.1',
    'https://172.29.0.1',
    'https://172.31.255.255',
    'https://192.168.1.1',
    'https://169.254.169.254',
    'https://100.64.0.1',
    'https://100.99.0.1',
    'https://100.110.0.1',
    'https://100.127.255.255',
    'https://0.0.0.0',
    'https://[::1]',
    'https://[fc00::1]',
    'https://[fd12::1]',
    'https://[fe80::1]',
    // Trailing-dot FQDNs resolve to the same host.
    'https://localhost.',
    'https://api.localhost.',
    'https://printer.local.',
    'https://127.0.0.1.',
    'https://127.1', // short form of 127.0.0.1
    'https://0177.0.0.1', // octal 127
    // Multicast, reserved and broadcast IPv4.
    'https://224.0.0.1',
    'https://239.255.255.250',
    'https://240.0.0.1',
    'https://255.255.255.255',
    // IPv6: unspecified, IPv4-mapped and IPv4-compatible (the parser rewrites
    // the embedded IPv4 to hex, e.g. [::ffff:7f00:1]), all of link-local
    // fe80::/10, and multicast.
    'https://[::]',
    'https://[::ffff:127.0.0.1]',
    'https://[::ffff:10.0.0.1]',
    'https://[::ffff:8.8.8.8]',
    'https://[::127.0.0.1]',
    'https://[FE90::1]',
    'https://[febf:ffff::1]',
    'https://[ff02::1]',
  ])('rejects %s', (raw) => expect(publicHttpsUrl(raw)).toBeNull())

  test.each([
    'https://172.15.255.255',
    'https://172.32.0.1',
    'https://100.63.255.255',
    'https://100.128.0.1',
    'https://11.0.0.1',
    'https://223.255.255.255',
    'https://node.example.com.',
    'https://localhost.example.com',
    'https://[2001:db8::1]',
    'https://[2606:4700::1111]',
    'https://[fec0::1]',
    'https://[fbff::1]',
  ])('public edge %s passes', (raw) => {
    expect(publicHttpsUrl(raw)).not.toBeNull()
  })
})

/* ---------------------------------------------------------- loadCatalog */

const ALGOD = 'https://mainnet-api.4160.nodely.dev'
const APP = '3628061142'

// ZeroSignalEscrow box layouts (arc56 structs), written out by hand so a
// drifted field list in catalog.ts shows up here.
const NODE_STATUS = 0
const NODE_URL_LEN = 33
const NODE_URL = 34
const NODE_STAGING = 722
const NODE_SIZE = 723
const OPERATOR_STATUS = 32
const OPERATOR_SIZE = 41

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64')
const u64 = (n: number) => {
  const b = new Uint8Array(8)
  new DataView(b.buffer).setBigUint64(0, BigInt(n))
  return b
}
const concat = (...parts: Uint8Array[]) => Uint8Array.from(parts.flatMap((p) => [...p]))
const ascii = (s: string) => new TextEncoder().encode(s)

const operatorBox = (id: number, status: number) => {
  const value = new Uint8Array(OPERATOR_SIZE)
  value[OPERATOR_STATUS] = status
  return { name: b64(concat(ascii('o:'), u64(id))), value: b64(value) }
}
const nodeBox = (op: number, node: number, url: string, { status = 1, staging = 0 } = {}) => {
  const value = new Uint8Array(NODE_SIZE)
  value[NODE_STATUS] = status
  value[NODE_URL_LEN] = url.length
  value.set(ascii(url), NODE_URL)
  value[NODE_STAGING] = staging
  return { name: b64(concat(ascii('n:'), u64(op), u64(node))), value: b64(value) }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

interface Chain {
  feeBps?: number
  operators: ReturnType<typeof operatorBox>[]
  /** Node boxes split across algod pages (exercises `next-token`). */
  nodePages: ReturnType<typeof nodeBox>[][]
  details: Record<string, Details | number>
}

function stubFetch(chain: Chain) {
  const probed: string[] = []
  const fetchMock = vi.fn(async (input: string | URL) => {
    const url = new URL(String(input))
    if (url.origin === ALGOD && url.pathname === `/v2/applications/${APP}`) {
      const gs = chain.feeBps === undefined ? [] : [{ key: btoa('pfee'), value: { uint: chain.feeBps } }]
      return json({ params: { 'global-state': gs } })
    }
    if (url.origin === ALGOD && url.pathname === `/v2/applications/${APP}/boxes`) {
      expect(url.searchParams.get('include')).toBe('values')
      const prefix = atob(url.searchParams.get('prefix')!.replace(/^b64:/, ''))
      if (prefix === 'o:') return json({ boxes: chain.operators })
      const page = Number(url.searchParams.get('next') ?? 0)
      const next = page + 1 < chain.nodePages.length ? String(page + 1) : undefined
      return json({ boxes: chain.nodePages[page], 'next-token': next })
    }
    if (url.pathname.endsWith('/v1/zs/details')) {
      const base = url.origin + url.pathname.replace(/\/v1\/zs\/details$/, '')
      probed.push(base)
      const d = chain.details[base]
      if (d === undefined) throw new TypeError('Failed to fetch')
      return typeof d === 'number' ? json({}, d) : json(d)
    }
    throw new Error(`unexpected fetch ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return { probed, fetchMock }
}

describe('loadCatalog', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  test('probes only routable nodes and folds their catalogs payer-net', async () => {
    const { probed } = stubFetch({
      feeBps: 500,
      operators: [operatorBox(1, 1), operatorBox(2, 0), operatorBox(4, 2)],
      nodePages: [
        [
          nodeBox(1, 1, 'https://a.example.com/'),
          nodeBox(1, 2, 'https://staging.example.com', { staging: 1 }),
          nodeBox(2, 1, 'https://inactive-op.example.com'),
        ],
        [
          nodeBox(1, 3, 'http://plain.example.com'),
          nodeBox(1, 4, 'https://paused.example.com', { status: 2 }),
          nodeBox(1, 5, 'https://down.example.com'),
          nodeBox(1, 6, 'https://127.0.0.1'),
          nodeBox(3, 1, 'https://unknown-op.example.com'),
          nodeBox(4, 1, 'https://suspended-op.example.com'),
        ],
      ],
      details: {
        'https://a.example.com': { models: [text('acme/m', 1, 2), text('acme/free', 0, 0)] },
        'https://down.example.com': 503,
      },
    })
    const updates: number[] = []
    const snap = await loadCatalog({ onUpdate: (s) => updates.push(s.rows.length) })

    expect(probed.sort()).toEqual(['https://a.example.com', 'https://down.example.com'])
    expect(snap.source).toBe('live')
    expect(snap.feeBps).toBe(500)
    expect(snap.rows.map((r) => [r.id, r.in])).toEqual([
      ['acme/free', 'Free'],
      ['acme/m', '$1.05'],
    ])
    expect(updates).toEqual([2])
  })

  test('reads only baseUrlLen bytes of the URL', async () => {
    const box = nodeBox(1, 1, 'https://a.example.comXYZ')
    const value = Buffer.from(box.value, 'base64')
    value[NODE_URL_LEN] -= 3
    const { probed } = stubFetch({
      operators: [operatorBox(1, 1)],
      nodePages: [[{ ...box, value: value.toString('base64') }]],
      details: { 'https://a.example.com': { models: [text('acme/m', 1, 2)] } },
    })
    await loadCatalog()
    expect(probed).toEqual(['https://a.example.com'])
  })

  test('onUpdate streams the accumulated rows as each node answers', async () => {
    stubFetch({
      operators: [operatorBox(1, 1)],
      nodePages: [[nodeBox(1, 1, 'https://a.example.com'), nodeBox(1, 2, 'https://b.example.com')]],
      details: {
        'https://a.example.com': { models: [text('acme/one', 1, 1)] },
        'https://b.example.com': { models: [text('acme/two', 2, 2)] },
      },
    })
    const updates: number[] = []
    await loadCatalog({ onUpdate: (s) => updates.push(s.rows.length) })
    expect(updates).toEqual([1, 2])
  })

  test('onUpdate never blanks the table with an empty snapshot', async () => {
    stubFetch({
      operators: [operatorBox(1, 1)],
      nodePages: [[nodeBox(1, 1, 'https://a.example.com')]],
      details: { 'https://a.example.com': { models: [{ id: 'unpriced' }] } },
    })
    const onUpdate = vi.fn()
    const snap = await loadCatalog({ onUpdate })
    expect(onUpdate).not.toHaveBeenCalled()
    expect(snap.source).toBe('fallback')
  })

  test('an unreadable fee leaves rates operator-net', async () => {
    stubFetch({
      operators: [operatorBox(1, 1)],
      nodePages: [[nodeBox(1, 1, 'https://a.example.com')]],
      details: { 'https://a.example.com': { models: [text('acme/m', 1, 2)] } },
    })
    const snap = await loadCatalog()
    expect(snap.feeBps).toBeNull()
    expect(snap.rows[0].in).toBe('$1.00')
  })

  test('falls back to the illustrative rows when algod is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))))
    const snap = await loadCatalog()
    expect(snap.source).toBe('fallback')
    expect(snap.rows).toEqual([...FALLBACK_ROWS])
  })

  test('falls back when no node is routable or none answers with rows', async () => {
    stubFetch({ feeBps: 500, operators: [operatorBox(1, 0)], nodePages: [[nodeBox(1, 1, 'https://a.example.com')]], details: {} })
    expect((await loadCatalog()).source).toBe('fallback')

    stubFetch({
      feeBps: 500,
      operators: [operatorBox(1, 1)],
      nodePages: [[nodeBox(1, 1, 'https://a.example.com'), nodeBox(1, 2, 'https://b.example.com')]],
      details: { 'https://a.example.com': { models: [] }, 'https://b.example.com': 500 },
    })
    expect((await loadCatalog()).source).toBe('fallback')
  })
})
