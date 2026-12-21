/* Live model catalog for the pricing table — the same data path the app's
 * model picker and its own signed-out /pricing page run, with raw REST in
 * place of algosdk/algokit-utils (no dependencies; runs in a browser or Node):
 *
 *   1. protocol fee bps   ← escrow app global `protocolFeeBps` (one algod GET)
 *   2. node registry      ← escrow `operators` + `nodes` box maps (bulk algod GET)
 *   3. per-node catalog   ← GET {baseUrl}/v1/zs/details (public, CORS `*`, no auth)
 *   4. payer-net gross-up + dedupe per model to the cheapest operator
 *
 * The row count is a function of which nodes the *viewer's* browser can reach,
 * so probes get the app's patience (no short timeout), rows stream in as each
 * node answers (`onUpdate`), and every load logs a per-node summary to the
 * console (`[zs/catalog]`) so an operator can see why their node is missing.
 *
 * There is no hosted aggregate endpoint (zs-proxy's is loopback-only), so the
 * browser aggregates, exactly as the app does. `loadCatalog()` never rejects:
 * any failure resolves to the design's illustrative rows (`source: 'fallback'`).
 * Freshness is deliberately low — marketing, not the picker; the app always
 * shows the exact price before a request is sent. */
import { FALLBACK_ROWS, compareRows, familyOf, fmtCtx, fmtImageUsd, fmtUsd, shortId, type ModelRow } from '../data/models'

/** ZeroSignalEscrow on MainNet (docs/operators/configuration.md). */
const ESCROW_APP_ID = import.meta.env?.PUBLIC_ZS_ESCROW_APP_ID || '3628061142'
/** Token-free, CORS-open public algod. */
const ALGOD = (import.meta.env?.PUBLIC_ALGOD_ENDPOINT || 'https://mainnet-api.4160.nodely.dev').replace(/\/+$/, '')

/** Refresh cadence while the page is visible — matches the app's chain-read
 *  stale window and the proxy's re-probe interval (5 min). */
export const CATALOG_REFRESH_MS = 5 * 60_000
/** The app's probe has no timeout; rows now render as probes resolve, so this
 *  only bounds a hung socket so refresh cycles can't pile up. */
const PROBE_TIMEOUT_MS = 30_000
const OPERATOR_STATUS_ACTIVE = 1
const NODE_STATUS_ACTIVE = 1

export interface CatalogSnapshot {
  rows: ModelRow[]
  /** Protocol fee in basis points, or null when unreadable (rates then operator-net). */
  feeBps: number | null
  fetchedAt: number
  source: 'live' | 'fallback'
}

/* ------------------------------------------------------------------ algod */

const b64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const utf8 = new TextDecoder()

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-store', signal })
  if (!res.ok) throw new Error(`${res.status} ${url}`)
  return (await res.json()) as T
}

/** Global `protocolFeeBps` (ARC-56 key "pfee", uint64). */
async function loadFeeBps(signal?: AbortSignal): Promise<number | null> {
  try {
    const app = await getJson<{ params?: { 'global-state'?: { key: string; value: { uint?: number } }[] } }>(
      `${ALGOD}/v2/applications/${ESCROW_APP_ID}`,
      signal,
    )
    const entry = app.params?.['global-state']?.find((kv) => kv.key === btoa('pfee'))
    const v = entry?.value?.uint
    return typeof v === 'number' && Number.isFinite(v) ? v : null
  } catch {
    return null
  }
}

/** One paginated `getApplicationBoxes` sweep with values, filtered by prefix. */
async function listBoxes(prefix: string, signal?: AbortSignal): Promise<{ name: Uint8Array; value: Uint8Array }[]> {
  const out: { name: Uint8Array; value: Uint8Array }[] = []
  let next: string | undefined
  do {
    const url = new URL(`${ALGOD}/v2/applications/${ESCROW_APP_ID}/boxes`)
    url.searchParams.set('prefix', `b64:${btoa(prefix)}`)
    url.searchParams.set('include', 'values')
    if (next) url.searchParams.set('next', next)
    const page = await getJson<{ boxes: { name: string; value?: string }[]; 'next-token'?: string }>(
      url.toString(),
      signal,
    )
    for (const box of page.boxes) {
      if (typeof box.value !== 'string') throw new Error('algod ignored include=values')
      out.push({ name: b64(box.name), value: b64(box.value) })
    }
    next = page['next-token'] || undefined
  } while (next)
  return out
}

/* ARC-4 static structs decode at fixed offsets. Field lists copied from
 * ZeroSignalEscrow.arc56.json (`structs`); every field is static-length. */
type FieldType = 'address' | 'uint8' | 'uint64' | `uint64[${number}]` | `byte[${number}]`
const size = (t: FieldType): number => {
  if (t === 'address') return 32
  if (t === 'uint8') return 1
  if (t === 'uint64') return 8
  const m = /^(uint64|byte)\[(\d+)\]$/.exec(t)!
  return (m[1] === 'uint64' ? 8 : 1) * Number(m[2])
}
const offsets = (fields: [string, FieldType][]): Record<string, number> => {
  const o: Record<string, number> = {}
  let at = 0
  for (const [name, t] of fields) {
    o[name] = at
    at += size(t)
  }
  return o
}
const OPERATOR = offsets([
  ['owner', 'address'],
  ['status', 'uint8'],
  ['nfdAppId', 'uint64'],
])
const NODE = offsets([
  ['status', 'uint8'],
  ['signing', 'address'],
  ['baseUrlLen', 'uint8'],
  ['baseUrl', 'byte[248]'],
  ['lastActivityAt', 'uint64'],
  ['ticketsOpened', 'uint64'],
  ['ticketsSettled', 'uint64'],
  ['ticketsLapsedSettled', 'uint64'],
  ['ticketsRefundedInactive', 'uint64'],
  ['totalRefundedInactiveUsdc', 'uint64'],
  ['ticketsProtested', 'uint64'],
  ['totalProtestedUsdc', 'uint64'],
  ['ticketsFrozenDispute', 'uint64'],
  ['totalFrozenDisputeUsdc', 'uint64'],
  ['latencyTotalMs', 'uint64'],
  ['latencyEwmaMs', 'uint64'],
  ['totalRevenueGross', 'uint64'],
  ['bucketsLastDay', 'uint64'],
  ['revenueBuckets', 'uint64[30]'],
  ['totalInputTokens', 'uint64'],
  ['outputUnits', 'uint64[8]'],
  ['tokensPerSecEwma', 'uint64'],
  ['usdcEscrowed', 'uint64'],
  ['staging', 'uint8'],
])

const u64 = (bytes: Uint8Array, at: number): bigint =>
  new DataView(bytes.buffer, bytes.byteOffset + at, 8).getBigUint64(0)

/** Literal hosts a visitor's browser must never be sent to: its own machine or
 *  LAN. The URL parser has already canonicalised IP literals (`2130706433` and
 *  `127.1` → `127.0.0.1`, `[::ffff:127.0.0.1]` → `[::ffff:7f00:1]`), so this
 *  sees one spelling of each address. A hostname that *resolves* privately
 *  can't be caught in a browser. Mirrors zs-client's operators/host-guard.ts. */
function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '') // `localhost.` is still localhost
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local')) return true
  const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h)
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])]
    if (a === 0 || a === 10 || a === 127) return true // unspecified 0/8, RFC1918 10/8, loopback 127/8
    if (a === 172 && b >= 16 && b <= 31) return true // RFC1918 172.16/12
    if (a === 192 && b === 168) return true // RFC1918 192.168/16
    if (a === 169 && b === 254) return true // link-local 169.254/16
    if (a === 100 && b >= 64 && b <= 127) return true // CGNAT 100.64/10
    return a >= 224 // multicast 224/4, reserved 240/4, broadcast
  }
  if (!h.startsWith('[')) return false
  // Everything under ::/96 is special: unspecified, loopback, IPv4-compatible
  // and IPv4-mapped. Global unicast (2000::/3) never compresses to a leading "::".
  if (h.startsWith('[::')) return true
  const first = parseInt(h.slice(1).split(':')[0], 16)
  if (first >= 0xfc00 && first <= 0xfdff) return true // ULA fc00::/7
  if (first >= 0xfe80 && first <= 0xfebf) return true // link-local fe80::/10
  return first >= 0xff00 // multicast ff00::/8
}

/** Operator-controlled base URL guard: https only, no credentials, no
 *  loopback/private hosts. Returns the normalised base URL, or null. */
export function publicHttpsUrl(raw: string): string | null {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return null
  }
  if (u.protocol !== 'https:' || u.username || u.password) return null
  if (isPrivateHost(u.hostname)) return null
  return u.origin + u.pathname.replace(/\/+$/, '')
}

interface NodeList {
  /** Every routable node's base URL: ACTIVE operator, ACTIVE non-staging node. */
  urls: string[]
  /** Registered nodes left out, with why — for the console summary only. */
  skipped: { node: string; reason: string }[]
}

async function listNodeUrls(signal?: AbortSignal): Promise<NodeList> {
  const [ops, nodes] = await Promise.all([listBoxes('o:', signal), listBoxes('n:', signal)])
  const active = new Set<bigint>()
  for (const { name, value } of ops) {
    if (name.length !== 10 || value.length < OPERATOR.status + 1) continue
    if (value[OPERATOR.status] === OPERATOR_STATUS_ACTIVE) active.add(u64(name, 2))
  }
  const urls = new Set<string>()
  const skipped: NodeList['skipped'] = []
  for (const { name, value } of nodes) {
    if (name.length !== 18 || value.length < NODE.staging + 1) continue
    const len = value[NODE.baseUrlLen]
    const raw = utf8.decode(value.subarray(NODE.baseUrl, NODE.baseUrl + len)).replace(/\0+$/, '')
    const node = `${u64(name, 2)}/${u64(name, 10)} ${raw}`
    if (!active.has(u64(name, 2))) skipped.push({ node, reason: 'operator not active' })
    else if (value[NODE.status] !== NODE_STATUS_ACTIVE) skipped.push({ node, reason: 'node not active' })
    else if (value[NODE.staging] !== 0) skipped.push({ node, reason: 'staging' })
    else {
      const url = publicHttpsUrl(raw)
      if (url) urls.add(url)
      else skipped.push({ node, reason: 'not a public https URL' })
    }
  }
  return { urls: [...urls], skipped }
}

/* --------------------------------------------------- /v1/zs/details wire */

interface WireModel {
  id: string
  input_rate_usd_per_1m?: number
  output_rate_usd_per_1m?: number
  context_window?: number
  input_modalities?: string[]
  output_modalities?: string[]
  reasoning?: { supported?: boolean }
  tool_use?: boolean
  tags?: string[]
  source?: string
  serves_image_gen?: boolean
  serves_image_edit?: boolean
  image_rate_micro_usdc?: number
  image_edit_rate_micro_usdc?: number
  /** What an unsized request pays when the operator pins a `default_size`. */
  image_default_micro_usdc?: number
  image_edit_default_micro_usdc?: number
  image_tool_rate_micro_usdc?: number
  image_edit_tool_rate_micro_usdc?: number
}
interface WireDetails {
  models?: WireModel[]
  min_charge_microusdc?: number
}

async function probe(baseUrl: string): Promise<WireDetails> {
  const res = await fetch(`${baseUrl}/v1/zs/details`, {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`${res.status} ${baseUrl}`)
  return (await res.json()) as WireDetails
}

/* ------------------------------------------------------------- the fold */

/** Payer-net gross-up (the app's float rule — never the bigint receipt math). */
const grossUp = (rate: number, feeBps: number | null): number =>
  typeof feeBps === 'number' && feeBps > 0 ? rate * (1 + feeBps / 10_000) : rate

const hasImage = (mods?: string[]) => !!mods?.some((m) => m.toLowerCase() === 'image')
const servesImageGen = (m: WireModel) => m.serves_image_gen === true || (m.image_rate_micro_usdc ?? 0) > 0
const servesImageEdit = (m: WireModel) => m.serves_image_edit === true || (m.image_edit_rate_micro_usdc ?? 0) > 0
const offersImageTools = (m: WireModel) =>
  (m.image_tool_rate_micro_usdc ?? 0) > 0 || (m.image_edit_tool_rate_micro_usdc ?? 0) > 0
/** Dedicated image model: priced per image, not per token. */
const isImageModel = (m: WireModel) => hasImage(m.output_modalities) || servesImageGen(m) || servesImageEdit(m)

/** Allowlisted classification tags — narrower than the app's KNOWN_TAGS: a
 *  marketing page shows capabilities, not content classes. Unknown operator
 *  tags are dropped on purpose — never render arbitrary operator text. */
const KNOWN_TAGS: Record<string, string> = {
  code: 'Code',
}

function capabilities(m: WireModel): string[] {
  const caps: string[] = []
  if (hasImage(m.input_modalities)) caps.push('Vision')
  if (servesImageGen(m)) caps.push('Generation')
  if (servesImageEdit(m)) caps.push('Edit')
  if (offersImageTools(m)) caps.push('Image tools')
  if (m.reasoning?.supported === true) caps.push('Reasoning')
  if (m.tool_use === true) caps.push('Tools')
  for (const t of m.tags ?? []) {
    const label = KNOWN_TAGS[String(t).toLowerCase()]
    if (label && !caps.includes(label)) caps.push(label)
  }
  return caps
}

function huggingFaceUrl(source: string | undefined): string | null {
  if (!source || !source.startsWith('hf:')) return null
  const slug = source.slice(3).split('@')[0]
  return /^[\w.-]+\/[\w.-]+$/.test(slug) ? `https://huggingface.co/${slug}` : null
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const positive = (v: unknown): v is number => finite(v) && v > 0

/** Per-image price a request that names no size pays — the app's
 *  `imageModePrice`: the operator's default-size price when advertised, else
 *  the per-1024²-standard base rate. Generation wins over edit when both are served. */
const imagePriceMicro = (m: WireModel): number | undefined =>
  servesImageGen(m)
    ? positive(m.image_default_micro_usdc) ? m.image_default_micro_usdc : m.image_rate_micro_usdc
    : positive(m.image_edit_default_micro_usdc) ? m.image_edit_default_micro_usdc : m.image_edit_rate_micro_usdc

/** Pure: many operators' catalogs → deduped, cheapest-first rows. */
export function buildRows(details: readonly WireDetails[], feeBps: number | null): ModelRow[] {
  const best = new Map<string, ModelRow>()
  for (const d of details) {
    const minCharge = d.min_charge_microusdc ?? 0
    for (const m of d.models ?? []) {
      if (!m || typeof m.id !== 'string' || !m.id) continue
      let row: ModelRow
      const fam = familyOf(m.id, m.source)
      const base = {
        id: m.id,
        short: shortId(m.id),
        family: fam.key,
        familyLabel: fam.label,
        logo: fam.logo,
        caps: capabilities(m),
        ctx: fmtCtx(m.context_window),
        href: huggingFaceUrl(m.source),
      }
      if (isImageModel(m)) {
        // Dedicated route price per image, grossed up like the app's formatImageRate.
        const micro = imagePriceMicro(m)
        if (!finite(micro)) continue
        const usd = grossUp(micro / 1_000_000, feeBps)
        row = { ...base, in: fmtImageUsd(usd), out: null, free: false, inputUsd: usd }
      } else {
        if (!finite(m.input_rate_usd_per_1m) || !finite(m.output_rate_usd_per_1m)) continue
        const inUsd = grossUp(m.input_rate_usd_per_1m, feeBps)
        const outUsd = grossUp(m.output_rate_usd_per_1m, feeBps)
        const free = m.input_rate_usd_per_1m === 0 && m.output_rate_usd_per_1m === 0 && minCharge <= 0
        row = { ...base, in: fmtUsd(inUsd), out: fmtUsd(outUsd), free, inputUsd: inUsd }
      }
      // Lowest payer-net input rate wins across operators.
      const prev = best.get(m.id)
      if (prev && prev.inputUsd <= row.inputUsd) continue
      best.set(m.id, row)
    }
  }
  return [...best.values()].sort(compareRows)
}

interface ProbeResult {
  url: string
  ms: number
  details?: WireDetails
  error?: string
}

/** One console line per load: every node probed (ok/failed, ms) and every
 *  registered node left out, so an operator can see why theirs is missing. */
function logSummary(results: ProbeResult[], skipped: NodeList['skipped']): void {
  const ok = results.filter((r) => r.details).length
  const lines = [
    `[zs/catalog] ${results.length} node(s) probed from this browser: ${ok} ok, ${results.length - ok} failed`,
    ...[...results]
      .sort((a, b) => a.ms - b.ms)
      .map((r) =>
        r.details
          ? `  ok      ${String(r.ms).padStart(6)} ms  ${r.url}  (${r.details.models?.length ?? 0} models)`
          : `  failed  ${String(r.ms).padStart(6)} ms  ${r.url}  (${r.error})`,
      ),
    ...skipped.map((s) => `  skipped            ${s.node}  (${s.reason})`),
  ]
  console.info(lines.join('\n'))
}

/**
 * Loads the live catalog. `onUpdate` receives a partial live snapshot each time
 * another node answers with rows, so the table can fill in as probes resolve;
 * the resolved snapshot is the complete one.
 */
export async function loadCatalog(
  opts: { signal?: AbortSignal; onUpdate?: (snap: CatalogSnapshot) => void } = {},
): Promise<CatalogSnapshot> {
  const fallback = (): CatalogSnapshot => ({ rows: [...FALLBACK_ROWS], feeBps: null, fetchedAt: Date.now(), source: 'fallback' })
  let nodes: NodeList
  let feeBps: number | null
  try {
    ;[nodes, feeBps] = await Promise.all([listNodeUrls(opts.signal), loadFeeBps(opts.signal)])
  } catch {
    return fallback()
  }
  if (nodes.urls.length === 0) return fallback()

  const details: WireDetails[] = []
  const results = await Promise.all(
    nodes.urls.map(async (url): Promise<ProbeResult> => {
      const t0 = performance.now()
      try {
        const d = await probe(url)
        details.push(d)
        if (opts.onUpdate && d.models?.length) {
          const rows = buildRows(details, feeBps)
          if (rows.length) opts.onUpdate({ rows, feeBps, fetchedAt: Date.now(), source: 'live' })
        }
        return { url, ms: Math.round(performance.now() - t0), details: d }
      } catch (err) {
        const error = err instanceof Error ? (err.name === 'TimeoutError' ? `timed out` : err.message) : String(err)
        return { url, ms: Math.round(performance.now() - t0), error }
      }
    }),
  )
  logSummary(results, nodes.skipped)

  const rows = buildRows(details, feeBps)
  if (rows.length === 0) return fallback()
  return { rows, feeBps, fetchedAt: Date.now(), source: 'live' }
}
