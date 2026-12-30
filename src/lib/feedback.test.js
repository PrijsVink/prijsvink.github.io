import { test } from 'node:test'
import assert from 'node:assert/strict'
import { errorKey, fromPage } from './feedback.js'

test('fromPage keeps only a path on this site', () => {
  assert.equal(fromPage('?from=/route/'), '/route/')
  assert.equal(fromPage('?from=https://evil.example/'), '')
  assert.equal(fromPage('?from=//evil.example'), '')
  assert.equal(fromPage(''), '')
})

test('errorKey maps API statuses', () => {
  assert.equal(errorKey(403), 'captchaFailed')
  assert.equal(errorKey(429), 'tooMany')
  assert.equal(errorKey(503), 'off')
  assert.equal(errorKey(502), 'failed')
})
