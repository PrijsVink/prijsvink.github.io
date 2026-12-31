// Run: node --test src/lib/*.test.js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { browserLang, chineseScript, navigatorLanguages, pick, pickLang } from './i18n.js'

test('a saved choice wins over the browser language', () => {
  assert.equal(pickLang('en', ['nl-NL', 'nl']), 'en')
  assert.equal(pickLang('nl', ['en-US']), 'nl')
})

test('a Dutch browser gets Dutch', () => {
  assert.equal(pickLang(null, ['nl-NL']), 'nl')
  assert.equal(pickLang(null, ['nl-BE', 'fr']), 'nl')
  assert.equal(pickLang(null, ['en-GB', 'nl']), 'nl') // any entry counts
  assert.equal(browserLang(['NL']), 'nl')
})

test('an English or German browser gets English', () => {
  assert.equal(pickLang(null, ['en-US', 'en']), 'en')
  assert.equal(pickLang(null, ['de-DE', 'de']), 'en')
  assert.equal(pickLang(null, []), 'en')
})

test('a Chinese browser gets Simplified or Traditional Chinese', () => {
  assert.equal(pickLang(null, ['zh-CN', 'zh']), 'zh-Hans')
  assert.equal(pickLang(null, ['zh']), 'zh-Hans')
  assert.equal(pickLang(null, ['zh-TW']), 'zh-Hant')
  assert.equal(pickLang(null, ['zh-HK', 'en']), 'zh-Hant')
  assert.equal(pickLang(null, ['zh-Hant-TW']), 'zh-Hant')
  assert.equal(pickLang(null, ['zh-Hans-HK']), 'zh-Hans')
  assert.equal(pickLang(null, ['zh-TW', 'nl']), 'nl') // Dutch still wins
  assert.equal(pickLang(null, ['en-US', 'zh-CN']), 'en') // only the first language
  assert.equal(pickLang('zh-Hant', ['nl']), 'zh-Hant')
  assert.equal(chineseScript('zhx'), null)
})

test('pick falls back to English, then Dutch', () => {
  const dict = { nl: 'n', en: 'e', 'zh-Hans': 's' }
  assert.equal(pick(dict, 'zh-Hans'), 's')
  assert.equal(pick(dict, 'zh-Hant'), 'e')
  assert.equal(pick({ nl: 'n' }, 'zh-Hant'), 'n')
  assert.equal(pick(dict, 'nl'), 'n')
})

test('an invalid saved value is ignored', () => {
  assert.equal(pickLang('fr', ['nl-NL']), 'nl')
  assert.equal(pickLang('', ['de']), 'en')
  assert.equal(pickLang('"en"', ['nl']), 'nl')
})

test('navigator.language is used when navigator.languages is missing', () => {
  assert.deepEqual(navigatorLanguages({ language: 'nl-NL' }), ['nl-NL'])
  assert.deepEqual(navigatorLanguages({ languages: ['en'], language: 'nl' }), ['en'])
  assert.deepEqual(navigatorLanguages({ languages: [], language: 'de' }), ['de'])
  assert.deepEqual(navigatorLanguages(null), [])
})
