/* Content for /privacy (and the home card-2 minis). Copy is final. */

/** [key, value] — an empty value renders as a redaction bar. */
export type DealtRow = readonly [key: string, value: string]

export interface Party {
  who: string
  rows: readonly DealtRow[]
}

/* Dealt cards: the relay sees an IP, never the address; the ledger sees the
 * address, never the IP; ZeroSignal sees nothing. */
export const PARTIES: readonly Party[] = [
  { who: 'Relay', rows: [['who', '203.0.113.42'], ['prompt', ''], ['paid', '']] },
  {
    who: 'Operator',
    rows: [['who', ''], ['prompt', 'Is this rash something I should see a doctor about?'], ['paid', '']],
  },
  { who: 'Ledger', rows: [['who', 'ZS7Q…K4MD'], ['prompt', ''], ['paid', '$0.0032']] },
  { who: 'ZeroSignal', rows: [['who', ''], ['prompt', ''], ['paid', '']] },
]

/** Home card 2 "Private by structure": Relay + Operator, first two rows each. */
export const MINI_CARDS: readonly Party[] = PARTIES.slice(0, 2).map((p) => ({
  who: p.who,
  rows: p.rows.slice(0, 2),
}))

export const NEVER_COLLECTED: readonly (readonly [string, string])[] = [
  ['No email, no phone', 'You sign in with a passkey. No password, no name, no card on file.'],
  ['No chat history on a server', 'Conversations stay encrypted on your device. Nothing syncs anywhere unless you choose to.'],
  [
    'No profile of what you ask',
    'Prompts are encrypted before they leave your device. Nobody in the middle can read them, so nobody can build on them.',
  ],
]

/** Who-sees-what matrix. `null` = a redaction bar. */
export interface WhoSeesRow {
  who: string
  role: string
  id: string | null
  prompt: string | null
  pay: string | null
}
export const WHO_SEES_WHAT_COLS = ['Who you are', 'Your prompt', 'Your payments'] as const
export const WHO_SEES_WHAT: readonly WhoSeesRow[] = [
  { who: 'The relay', role: 'forwards your envelope', id: 'your IP address', prompt: null, pay: null },
  { who: 'The operator', role: 'runs the model, briefly', id: null, prompt: 'the prompt', pay: null },
  { who: 'The ledger', role: 'public, by design', id: null, prompt: null, pay: 'address + amount' },
  { who: 'Frontier labs', role: 'only if you pick one', id: null, prompt: 'the text, unattributed', pay: null },
  { who: 'ZeroSignal', role: 'the people who built this', id: null, prompt: null, pay: null },
]

/* Compared table: each vendor's published defaults, last verified
 * 19 Dec 2026. Vendors change these pages often; re-check them when editing.
 *   ChatGPT: help.openai.com/en/articles/7039943 (who can access content),
 *            help.openai.com/en/articles/10388702 (phone-only sign-up)
 *   Claude:  anthropic.com/legal/privacy (safety review of flagged chats),
 *            support.claude.com/en/articles/8287232 (phone verification)
 *   Gemini:  support.google.com/gemini/answer/13594961 (human reviewers,
 *            18-month default auto-delete)
 * ChatGPT and Gemini also allow limited signed-out use with no saved history,
 * hence "Account to keep chats". */
export const COMPETITORS: readonly (readonly [name: string, mark: string])[] = [
  ['ChatGPT', '/logos/openai.svg'],
  ['Claude', '/logos/claude-color.svg'],
  ['Gemini', '/logos/gemini-color.svg'],
]
export interface ComparedRow {
  label: string
  zs: string
  others: readonly [string, string, string]
}
export const COMPARED: readonly ComparedRow[] = [
  { label: 'Account to keep chats', zs: 'Passkey only', others: ['Email or phone', 'Email + phone', 'Google account'] },
  {
    label: 'Who can read prompts',
    zs: 'One operator, unattributed',
    others: ['Staff and service providers', 'Safety review, if flagged', 'Human reviewers'],
  },
  { label: 'History stored off-device', zs: 'None', others: ['Default on', 'Default on', 'Default on, 18 months'] },
  {
    label: 'Payment',
    zs: 'Per message, any address',
    others: ['Card, on the account', 'Card, on the account', 'Google Play, on the account'],
  },
]
