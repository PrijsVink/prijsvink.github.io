import { test } from 'node:test'
import assert from 'node:assert/strict'
import { markdownToHtml } from './markdown.js'

test('markdown preview: blocks and inline', () => {
  assert.equal(
    markdownToHtml('## Kop\n\nTekst met **vet** en *schuin*.\nNog een regel.\n\n- a\n- b\n\n1. een\n\n> citaat\n\n[site](https://www.prijsvink.xyz)'),
    '<h3>Kop</h3>\n<p>Tekst met <strong>vet</strong> en <em>schuin</em>. Nog een regel.</p>\n<ul>\n<li>a</li>\n<li>b</li>\n</ul>\n<ol>\n<li>een</li>\n</ol>\n<blockquote>citaat</blockquote>\n<p><a href="https://www.prijsvink.xyz" rel="noopener noreferrer" target="_blank">site</a></p>',
  )
})

test('markdown preview never passes HTML or script links through', () => {
  const html = markdownToHtml('<img src=x onerror=alert(1)>\n\n[x](javascript:alert(1))\n\n```\n<script>\n```')
  assert.ok(!html.includes('<img'))
  assert.ok(!html.includes('href="javascript'))
  assert.ok(html.includes('&lt;script&gt;'))
})
