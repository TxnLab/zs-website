import { expect, test } from 'vitest'
import { FAQ_ITEMS, faqSlug } from './faq'

test('faqSlug keeps the first four words, kebab-case', () => {
  expect(faqSlug('Is it actually private, or is that just marketing?')).toBe('faq-is-it-actually-private')
  expect(faqSlug('  What’s “zero” -- signal?  ')).toBe('faq-what-s-zero-signal')
  expect(faqSlug('One two')).toBe('faq-one-two')
  expect(faqSlug('Why?')).toBe('faq-why')
  expect(faqSlug('¿Por qué?')).toBe('faq-por-qu')
})

test('FAQ anchors are unique and stable (deep links point at them)', () => {
  const ids = FAQ_ITEMS.map((i) => i.id)
  expect(new Set(ids).size).toBe(ids.length)
  expect(ids).toEqual(
    expect.arrayContaining(['faq-is-it-actually-private', 'faq-what-can-an-operator', 'faq-what-happens-if-i']),
  )
})
