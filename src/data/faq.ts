/* FAQ content. Every answer ends with a link to the longer version in the
 * docs. */
import { DOCS, GITHUB_URL, TXNLAB_URL } from '../site'

export interface FaqItem {
  q: string
  a: string
  /** Trailing link text ("<link> →"). */
  link: string
  href: string
  /** `faq-` + the first four words, kebab-case. */
  id: string
}
export interface FaqGroup {
  label: string
  items: FaqItem[]
}

/** `faq-` + first four words, kebab-case (matches the design's slug()). */
export function faqSlug(q: string): string {
  return (
    'faq-' +
    q
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .split('-')
      .slice(0, 4)
      .join('-')
  )
}

const raw: { label: string; items: [q: string, a: string, link: string, href: string][] }[] = [
  {
    label: 'Privacy',
    items: [
      [
        'Is it actually private, or is that just marketing?',
        'Privacy here is a property of the architecture, not a promise in a policy. You sign in with a passkey that lives on your device, so there is nothing to look you up in. Prompts are encrypted in your browser so only the operator running your model can read them, and your history stays on your device. Where privacy has limits, we publish them.',
        'How privacy works',
        DOCS.privacy,
      ],
      [
        'What can an operator see?',
        'The operator serving your request decrypts it to run the model, so it sees the prompt and the reply. It cannot see who you are: behind a request there is only a payment address, and requests reach it routed through a peer, not from you directly.',
        'The full threat model',
        DOCS.threatModel,
      ],
      [
        'What happens if I lose my passkey?',
        'There is no “forgot password”, because nothing exists anywhere else to reset. Your passkey manager syncs it across devices, and Settings → Recovery gives you a 24-word phrase that can move your balance to a fresh passkey. Without either, a lost passkey means a lost balance, so keep only what you will use on hand.',
        'How recovery works',
        DOCS.recovery,
      ],
    ],
  },
  {
    label: 'Payments',
    items: [
      [
        'Why does a privacy tool use a blockchain?',
        'Only payment touches it; prompts never do. Settling each message on a public ledger is what lets us bill you without knowing who you are. The trade-off is that payments are public: an observer sees an address paying amounts, not what was asked and not whose address it is.',
        'Why a chain, in plain terms',
        DOCS.whyCrypto,
      ],
      [
        'How do I add funds?',
        'Top up from inside the app by card or debit, or send crypto from a wallet you already have. Either way it lands as dollars, and nothing is billed to you later. The balance is yours, and you can withdraw it.',
        'How billing works',
        DOCS.pricing,
      ],
    ],
  },
  {
    label: 'About',
    items: [
      [
        'Is this related to Signal, the messaging app?',
        'No. There is no affiliation with Signal Messenger or the Signal Foundation, though we are fans of the work. The name is the design goal: emit zero signal, and say so plainly where zero is not reachable.',
        'About the team',
        TXNLAB_URL,
      ],
      [
        'Is the client open source?',
        'Yes. The web app’s source is on GitHub, as is the source of the proxy, the node and this website, so you can read exactly what runs in your browser. What the client sends is also inspectable from your own network tab, and we document exactly what each party can see.',
        'Our open-source record',
        GITHUB_URL,
      ],
    ],
  },
]

export const FAQ: readonly FaqGroup[] = raw.map((g) => ({
  label: g.label,
  items: g.items.map(([q, a, link, href]) => ({ q, a, link, href, id: faqSlug(q) })),
}))

/* Expected ids (deep-link targets; keep stable):
 *   faq-is-it-actually-private · faq-what-can-an-operator · faq-what-happens-if-i
 *   faq-why-does-a-privacy · faq-how-do-i-add · faq-is-this-related-to
 *   faq-is-the-client-open */
export const FAQ_ITEMS: readonly FaqItem[] = FAQ.flatMap((g) => g.items)
