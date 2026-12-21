import { createElement, type FC } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'

import { PrivacyPolicyPage } from './privacy-policy'
import { TermsPage } from './terms-of-service'
import privacyGolden from './golden/privacy-policy.json'
import termsGolden from './golden/terms.json'

// The legal pages were ported verbatim from the app. Each golden is the text
// the app page rendered before the move (see its `_about`), so any drift in
// the port, or any later edit that doesn't update the golden on purpose, fails
// here. Exact equality: no whitespace or entity normalisation beyond what the
// DOM itself does.

// renderToStaticMarkup escapes only these; decoding them gives back the text
// nodes, whose concatenation is exactly the DOM's textContent.
function decode(html: string): string {
  return html
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

const textContent = (html: string) => decode(html.replace(/<[^>]*>/g, ''))

function links(html: string) {
  return [...html.matchAll(/<a\b([^>]*)>(.*?)<\/a>/gs)].map(([, attrs, inner]) => ({
    text: textContent(inner),
    href: decode(/\bhref="([^"]*)"/.exec(attrs)?.[1] ?? ''),
  }))
}

describe.each([
  ['/terms', TermsPage, termsGolden],
  ['/privacy-policy', PrivacyPolicyPage, privacyGolden],
] as [string, FC, typeof termsGolden][])('%s', (_, Page, golden) => {
  const html = renderToStaticMarkup(createElement(Page))

  test('renders exactly the text the app page served', () => {
    expect(textContent(html)).toBe(golden.text)
  })

  test('renders exactly the links the app page served', () => {
    expect(links(html)).toEqual(golden.links)
  })

  test('is the article the rendered check selects', () => {
    expect(html.startsWith('<article data-legal="true"')).toBe(true)
  })
})
