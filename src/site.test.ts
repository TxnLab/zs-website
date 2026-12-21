import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { APP_CTAS, CHAT_URL, LOGIN_URL } from './site'

test('one app CTA per state, pointing where the contract says', () => {
  expect(APP_CTAS.map((c) => [c.state, c.href])).toEqual([
    ['new', LOGIN_URL],
    ['signed-out', LOGIN_URL],
    ['session', CHAT_URL],
  ])
})

// The CTA swap is pure CSS keyed off <html data-zs-app>: a state without its
// hide rules would render two CTAs side by side.
test('global.css hides every non-matching CTA variant', () => {
  const css = readFileSync(new URL('./styles/global.css', import.meta.url), 'utf8')
  for (const { state } of APP_CTAS.filter((c) => c.state !== 'new')) {
    expect(css).toContain(`html:not([data-zs-app='${state}']) [data-zs-cta='${state}']`)
    expect(css).toContain(`html[data-zs-app='${state}'] [data-zs-cta='new']`)
  }
})
