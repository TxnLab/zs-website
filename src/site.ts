/* Site-wide constants shared by every page and component. */

export const SITE_URL = 'https://zerosignal.ai'
export const LOGIN_URL = 'https://zerosignal.ai/login'
export const CHAT_URL = 'https://zerosignal.ai/chat'
export const DOCS_URL = 'https://docs.zerosignal.ai/'
export const GITHUB_URL = 'https://github.com/TxnLab'
export const OPERATOR_DASHBOARD_URL = 'https://operator.zerosignal.ai/'
export const TERMS_URL = 'https://zerosignal.ai/terms'
export const PRIVACY_POLICY_URL = 'https://zerosignal.ai/privacy-policy'
/** Public Discord invite (the legal pages' support contact). Mirrors
 * `COMMUNITY_URL` in zs-client `src/lib/links.ts`. */
export const COMMUNITY_URL = 'https://discord.gg/qfsTY5XWby'
/** The company behind ZeroSignal (the FAQ's "About the team"). */
export const TXNLAB_URL = 'https://www.txnlab.dev/'

/** The app state the inline hint script writes to `<html data-zs-app>`
 * (src/lib/app-hint-inline.js). */
export type AppState = 'new' | 'signed-out' | 'session'

/** The primary app CTA, one variant per app state. Every variant is rendered;
 * global.css hides the ones that don't match `data-zs-app`, so the right link
 * is in place before paint. `label` is the button's; the nav uses `nav`, and
 * `short` below 768px. */
export const APP_CTAS: readonly { state: AppState; href: string; label: string; nav: string; short: string }[] = [
  { state: 'new', href: LOGIN_URL, label: 'Try chat free', nav: 'Try chat free', short: 'Try free' },
  { state: 'signed-out', href: LOGIN_URL, label: 'Sign in to chat', nav: 'Sign in', short: 'Sign in' },
  { state: 'session', href: CHAT_URL, label: 'Return to chat', nav: 'Return to chat', short: 'Chat' },
]

const docs = (path: string) => DOCS_URL + path

/** Docs pages linked from the site. Paths are the docs site's slugs
 * (zerosignal-docs `docs/**` frontmatter), not its source file paths. */
export const DOCS = {
  privacy: docs('for-users/privacy'),
  threatModel: docs('for-users/privacy#what-is-visible'),
  recovery: docs('for-users/recovery'),
  pricing: docs('for-users/pricing'),
  whyCrypto: docs('for-users/funding#why-use-crypto'),
  proxyOverview: docs('using-the-proxy/overview'),
  proxyQuickStart: docs('using-the-proxy/quick-start'),
  connectingTools: docs('using-the-proxy/connecting-tools'),
  guides: docs('using-the-proxy/guides'),
  whatIsAnOperator: docs('for-operators/what-is-an-operator'),
  operatorQuickStart: docs('for-operators/quick-start'),
  staking: docs('concepts/staking-and-economics'),
  connectors: docs('for-users/connectors'),
} as const

/** Per-tool connect guide (tool tiles + the connect modal's "Full guide" link). */
export const guideUrl = (tool: string) => docs(`using-the-proxy/guides/${tool}`)

export type NavPage = 'privacy' | 'pricing' | 'faq'

export const NAV_LINKS: readonly [label: string, href: string, page: NavPage | null][] = [
  ['Privacy', '/privacy', 'privacy'],
  ['Pricing', '/pricing', 'pricing'],
  ['FAQ', '/faq', 'faq'],
  ['Docs', DOCS_URL, null],
]

/** Mobile menu rows: the in-site pages only (Docs/GitHub sit in the menu footer). */
export const MENU_LINKS = NAV_LINKS.filter(([, , page]) => page !== null)

export const MENU_FOOTER_LINKS: readonly [string, string][] = [
  ['Docs', DOCS_URL],
  ['GitHub', GITHUB_URL],
]

export const FOOTER_COLS: readonly [heading: string, links: readonly [string, string][]][] = [
  [
    'Product',
    [
      ['Chat', LOGIN_URL],
      ['Pricing', '/pricing'],
      ['Models', '/pricing#models'],
      ['Privacy', '/privacy'],
      ['FAQ', '/faq'],
    ],
  ],
  [
    'Developers',
    [
      ['Proxy quick start', DOCS.proxyQuickStart],
      ['Connecting tools', DOCS.connectingTools],
      ['Tool guides', DOCS.guides],
    ],
  ],
  [
    'Operators',
    [
      ['Run a node', DOCS.operatorQuickStart],
      ['Staking & economics', DOCS.staking],
      ['Dashboard', OPERATOR_DASHBOARD_URL],
    ],
  ],
  [
    'Company',
    [
      ['Docs', DOCS_URL],
      ['GitHub', GITHUB_URL],
      ['Terms', TERMS_URL],
      ['Privacy policy', PRIVACY_POLICY_URL],
    ],
  ],
]
