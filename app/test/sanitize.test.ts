import { describe, expect, test } from 'vitest'
import { sanitizeDescription, sanitizeHtml } from '../src/sanitize.ts'

describe('sanitize.ts: sanitizeHtml()', () => {
  test('keeps the allowed formatting tags', () => {
    const html = 'a<br>b <b>bold</b> <em>em</em> <ul><li>x</li></ul>'
    expect(sanitizeHtml(html)).toBe(html)
  })

  test('keeps a web link with its allowed attributes', () => {
    const html = '<a href="https://example.com/x" target="_blank" rel="noopener">x</a>'
    const result = sanitizeHtml(html)
    expect(result).toContain('href="https://example.com/x"')
    expect(result).toContain('rel="noopener"')
  })

  test('removes scripts, event handlers and other tags', () => {
    const result = sanitizeHtml('<script>alert(1)</script><img src=x onerror=alert(1)><b onclick="x()">t</b>')
    expect(result).toBe('<b>t</b>')
  })

  test('removes a javascript: link target', () => {
    expect(sanitizeHtml('<a href="javascript:alert(1)">x</a>')).toBe('<a>x</a>')
  })

  test('renders a missing text as an empty string', () => {
    expect(sanitizeHtml(undefined)).toBe('')
    expect(sanitizeHtml(null)).toBe('')
  })

  test('sanitizeDescription() applies the same rules', () => {
    expect(sanitizeDescription('x<script>y</script>')).toBe('x')
  })
})
