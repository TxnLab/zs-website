/* Models table: the row shape, the illustrative fallback rows from the design,
 * and the formatters/family map shared by the fallback and the live catalog
 * (marketing/catalog.ts). */

export interface ModelRow {
  /** Wire model id (also the display label, as in the app). */
  id: string
  /** id without the `org/` prefix (shown <768). */
  short: string
  /** Family key for the "All families" select. */
  family: string
  familyLabel: string
  /** Tile logo under /logos, or null → monogram tile. */
  logo: string | null
  /** Capability chips (a narrowed subset of the app's allowlist vocabulary). */
  caps: string[]
  /** Context window, e.g. "128k" / "1M" / "—". */
  ctx: string
  /** Payer-net input rate per 1M ("$0.05", "Free") or "$0.066 / image". */
  in: string
  /** Payer-net output rate per 1M; null = image model (input spans both columns). */
  out: string | null
  free: boolean
  /** Hugging Face model card, when the model is HF-sourced. */
  href: string | null
  /** Sort key: payer-net USD per 1M input tokens (per-image USD for image models). */
  inputUsd: number
}

/** Text rows cheapest-first, then image rows cheapest-first — per-image USD
 *  never sorts against per-1M USD. Model id breaks ties. */
export function compareRows(a: ModelRow, b: ModelRow): number {
  const image = Number(a.out === null) - Number(b.out === null)
  return image || a.inputUsd - b.inputUsd || a.id.localeCompare(b.id)
}

export type ModelFilter = 'All' | 'Free' | 'Text' | 'Image'
export const MODEL_FILTERS: readonly ModelFilter[] = ['All', 'Free', 'Text', 'Image']

/** The app's marketing rate formatter: 0 → Free, sub-cent → 2 significant digits. */
export function fmtUsd(v: number): string {
  if (v === 0) return 'Free'
  if (v < 0.01) return `$${v.toPrecision(2)}`
  return `$${v.toFixed(2)}`
}

/** The app's per-image price (formatImageRate): up to 6 decimals, trailing
 *  zeros trimmed, at least 2 — $0.066, $0.03, $0.000064. */
export function fmtImageUsd(v: number): string {
  const s = v.toFixed(6).replace(/0+$/, '')
  const decimals = s.length - s.indexOf('.') - 1
  return `$${decimals >= 2 ? s : s.padEnd(s.indexOf('.') + 3, '0')} / image`
}

/** Context window → "128k" / "1M" / "—". */
export function fmtCtx(tokens: number | undefined): string {
  if (!tokens || !Number.isFinite(tokens) || tokens <= 0) return '—'
  if (tokens >= 1_000_000) {
    // 1,048,576 → "1M"; 1,310,720 → "1.3M"
    return `${(tokens / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  }
  return `${Math.round(tokens / 1000)}k`
}

interface Family {
  key: string
  label: string
  logo: string | null
}
const FAM = (key: string, label: string, logo: string | null = key): Family => ({ key, label, logo })

/* Priority-ordered, first match wins — ported from the app's
 * model-family-icon.tsx FAMILY_RULES (e.g. "deepseek-r1-distill-qwen" stays
 * DeepSeek). Tested against the wire id first, then the HF source, so
 * `AEON-7/Gemma-4…` → Google and `moonshotai/kimi-k3` → Moonshot. */
const FAMILY_RULES: readonly (readonly [RegExp, Family])[] = [
  [/claude|anthropic/i, FAM('anthropic', 'Anthropic')],
  [/\bgpt|\bo\d|openai/i, FAM('openai', 'OpenAI')],
  [/gemma|gemini|google/i, FAM('google', 'Google', 'gemini')],
  [/deepseek/i, FAM('deepseek', 'DeepSeek')],
  [/\bglm|z-?ai/i, FAM('zai', 'Z.ai', 'zai')],
  [/z-?image/i, FAM('zimage', 'Z-Image')],
  [/qwen/i, FAM('qwen', 'Qwen')],
  [/flux|black-forest/i, FAM('flux', 'FLUX')],
  [/llama|meta-llama/i, FAM('meta', 'Meta')],
  [/grok|x-?ai/i, FAM('xai', 'xAI')],
  [/mistral|mixtral|ministral|magistral|codestral|pixtral|devstral/i, FAM('mistral', 'Mistral')],
  [/moonshot|kimi/i, FAM('moonshot', 'Moonshot AI')],
  [/minimax/i, FAM('minimax', 'MiniMax')],
  [/xiaomi|mimo/i, FAM('xiaomi', 'Xiaomi')],
  [/stepfun|step-\d/i, FAM('stepfun', 'StepFun')],
  [/tencent|hunyuan|\bhy\d/i, FAM('tencent', 'Tencent')],
  [/inception|mercury/i, FAM('inception', 'Inception')],
  // Fireworks' in-house Ember line (e.g. ember-1). Word-bounded so
  // "member"/"remember"/"december" can't match it.
  [/fireworks|\bember\b/i, FAM('fireworks', 'Fireworks')],
  [/poolside|laguna/i, FAM('poolside', 'Poolside')],
]

/** Family + logo from the wire id (then the HF source). Unknown → the org
 *  as the label and a monogram tile. */
export function familyOf(id: string, source?: string | null): Family {
  const src = source && source.startsWith('hf:') ? source.slice(3) : ''
  for (const [re, fam] of FAMILY_RULES) if (re.test(id) || (src && re.test(src))) return fam
  const org = id.includes('/') ? id.split('/')[0] : id.split(/[-_.]/)[0]
  return { key: org.toLowerCase(), label: org, logo: null }
}

export function shortId(id: string): string {
  return id.split('/').pop() ?? id
}

const hf = (slug: string) => `https://huggingface.co/${slug}`

/* Illustrative rows from the design (design file `defs3`), shown until the
 * live catalog loads and whenever it is unreachable. Payer-net, fee included.
 * Only ids with a real Hugging Face card link out; the rest are examples. */
type Def = [id: string, caps: string[], ctx: string, inUsd: number, outUsd: number | null, href: string | null]
const DEFS: Def[] = [
  ['glm-4.7-flash', ['Tools'], '128k', 0, 0, null],
  ['openai/gpt-oss-120b', ['Reasoning', 'Tools'], '128k', 0.05, 0.29, hf('openai/gpt-oss-120b')],
  ['deepseek-ai/DeepSeek-V4-Flash', ['Reasoning'], '128k', 0.12, 0.24, hf('deepseek-ai/DeepSeek-V4-Flash')],
  ['meta-llama/llama-4-maverick', ['Vision', 'Tools'], '1M', 0.18, 0.6, null],
  ['qwen/qwen3-coder', ['Tools', 'Code'], '256k', 0.2, 0.8, null],
  ['xai/grok-4-fast', ['Reasoning', 'Tools'], '2M', 0.2, 0.5, null],
  ['minimax/minimax-m2', ['Tools'], '200k', 0.3, 1.2, null],
  ['google/gemini-3-flash', ['Vision', 'Image tools', 'Tools'], '1M', 0.3, 2.5, null],
  ['black-forest-labs/flux-2', ['Generation', 'Edit'], '—', 0.03, null, null],
  ['mistralai/mistral-large-3', ['Tools'], '128k', 0.6, 1.8, hf('mistralai/mistral-large-3')],
  ['glm-4.7', ['Reasoning', 'Tools', 'Code'], '200k', 0.73, 2.66, null],
  ['anthropic/claude-sonnet-5', ['Vision', 'Reasoning', 'Tools'], '1M', 2.66, 13.31, null],
]

export const FALLBACK_ROWS: readonly ModelRow[] = DEFS.map(([id, caps, ctx, inUsd, outUsd, href]) => {
  const fam = familyOf(id)
  const image = outUsd === null
  return {
    id,
    short: shortId(id),
    family: fam.key,
    familyLabel: fam.label,
    logo: fam.logo,
    caps,
    ctx,
    in: image ? fmtImageUsd(inUsd) : fmtUsd(inUsd),
    out: image ? null : fmtUsd(outUsd),
    free: !image && inUsd === 0 && outUsd === 0,
    href,
    inputUsd: inUsd,
  }
})
