import { describe, expect, test } from 'vitest'
import {
  FALLBACK_ROWS,
  compareRows,
  familyOf,
  fmtCtx,
  fmtImageUsd,
  fmtUsd,
  shortId,
  type ModelRow,
} from './models'

describe('fmtUsd', () => {
  test.each([
    [0, 'Free'],
    [0.005, '$0.0050'],
    [0.000123, '$0.00012'],
    [0.01, '$0.01'],
    [0.05, '$0.05'],
    [1.234, '$1.23'],
    [13.31, '$13.31'],
  ])('%s → %s', (v, s) => expect(fmtUsd(v)).toBe(s))
})

describe('fmtImageUsd', () => {
  test.each([
    [0.066, '$0.066 / image'],
    [0.03, '$0.03 / image'],
    [0.000064, '$0.000064 / image'],
    [0.1, '$0.10 / image'],
    [1, '$1.00 / image'],
    [0.03 * 1.05, '$0.0315 / image'],
  ])('%s → %s', (v, s) => expect(fmtImageUsd(v)).toBe(s))
})

describe('fmtCtx', () => {
  test.each([
    [undefined, '—'],
    [0, '—'],
    [-5, '—'],
    [Number.NaN, '—'],
    [Number.POSITIVE_INFINITY, '—'],
    [8_192, '8k'],
    [128_000, '128k'],
    [32_768, '33k'],
    [131_072, '131k'],
    [1_000_000, '1M'],
    [1_048_576, '1M'],
    [1_310_720, '1.3M'],
    [2_000_000, '2M'],
  ])('%s → %s', (v, s) => expect(fmtCtx(v)).toBe(s))
})

describe('familyOf', () => {
  test.each([
    ['anthropic/claude-sonnet-5', 'anthropic', 'Anthropic', 'anthropic'],
    ['openai/gpt-oss-120b', 'openai', 'OpenAI', 'openai'],
    ['o3-mini', 'openai', 'OpenAI', 'openai'],
    ['google/gemini-3-flash', 'google', 'Google', 'gemini'],
    // Priority order: DeepSeek wins over the Qwen it was distilled into.
    ['deepseek-r1-distill-qwen-32b', 'deepseek', 'DeepSeek', 'deepseek'],
    ['glm-4.7-flash', 'zai', 'Z.ai', 'zai'],
    ['black-forest-labs/flux-2', 'flux', 'FLUX', 'flux'],
    ['moonshotai/kimi-k3', 'moonshot', 'Moonshot AI', 'moonshot'],
    ['kimi-k2', 'moonshot', 'Moonshot AI', 'moonshot'],
    ['ember-1', 'fireworks', 'Fireworks', 'fireworks'],
    ['accounts/fireworks/models/ember-1', 'fireworks', 'Fireworks', 'fireworks'],
  ])('%s → %s', (id, key, label, logo) => {
    expect(familyOf(id)).toEqual({ key, label, logo })
  })

  test('falls back to the Hugging Face source when the id has no family', () => {
    expect(familyOf('aeon/bespoke-7b', 'hf:AEON-7/Gemma-4-9b').key).toBe('google')
    expect(familyOf('aeon/bespoke-7b', 'not-hf:gemma').key).toBe('aeon')
  })

  test('unknown ids use the org (or the first id segment) with a monogram tile', () => {
    expect(familyOf('Acme/foo-1')).toEqual({ key: 'acme', label: 'Acme', logo: null })
    expect(familyOf('acme-foo_1.2')).toEqual({ key: 'acme', label: 'acme', logo: null })
    expect(familyOf('nous-research/hermes-4').label).toBe('nous-research')
    // `o\d` only at a word start: "proto1" is not OpenAI.
    expect(familyOf('acme/proto1').key).toBe('acme')
    // `ember` only as a whole word: "member"/"remember"/"december" are not Fireworks.
    expect(familyOf('member-1').key).toBe('member')
    expect(familyOf('acme/remember-7b').key).toBe('acme')
    expect(familyOf('acme/december-v2').key).toBe('acme')
  })
})

test('shortId drops the org prefix', () => {
  expect(shortId('openai/gpt-oss-120b')).toBe('gpt-oss-120b')
  expect(shortId('glm-4.7')).toBe('glm-4.7')
})

describe('compareRows', () => {
  const row = (id: string, inputUsd: number, image = false) =>
    ({ id, inputUsd, out: image ? null : '$1.00' }) as ModelRow

  test('text before image, cheapest first, id breaks ties', () => {
    const rows = [row('img-cheap', 0.01, true), row('b', 2), row('a', 2), row('free', 0), row('img', 0.5, true)]
    expect(rows.sort(compareRows).map((r) => r.id)).toEqual(['free', 'a', 'b', 'img-cheap', 'img'])
  })
})

describe('FALLBACK_ROWS', () => {
  test('ids are unique', () => {
    const ids = FALLBACK_ROWS.map((r) => r.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  test('only zero-rate text rows are free; image rows span both columns', () => {
    for (const r of FALLBACK_ROWS) {
      expect(r.free, r.id).toBe(r.out !== null && r.in === 'Free' && r.out === 'Free')
      if (r.out === null) expect(r.in, r.id).toMatch(/ \/ image$/)
    }
  })
})
