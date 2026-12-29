// @vitest-environment node
// No DOM on the server, so DOMPurify cannot run
import { ThemeProvider } from '@mui/material/styles'
import { JSDOM } from 'jsdom'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import MarkdownDisplay from '../../src/common/MarkdownDisplay'
import { lightTheme } from '../../src/theme'
import { dompurifyPayloads } from '../fixtures/sanitisation/dompurifyPayloads'
import { expectSafeHtml } from '../testUtils/expectSafeHtml'

function renderOnServer(markdown: string) {
  return renderToString(
    <ThemeProvider theme={lightTheme}>
      <MarkdownDisplay>{markdown}</MarkdownDisplay>
    </ThemeProvider>,
  )
}

describe('MarkdownDisplay on the server', () => {
  it('still renders Markdown', () => {
    const html = renderOnServer('Some **bold** text')

    expect(html).toContain('<strong>bold</strong>')
  })

  it.each([
    ['img onerror', '<img src="x" onerror="alert(1)">'],
    ['script', '<script>alert(1)</script>'],
    ['overlay style', '<div style="position:fixed">x</div>'],
    ['form', '<form action="https://evil.example"><input name="password"></form>'],
    ['javascript link', '<a href="javascript:alert(1)">x</a>'],
  ])('does not output raw %s HTML', (_name, markdown) => {
    const html = renderOnServer(markdown)

    expect(html).not.toMatch(/<(img|script|form|input|a)\b/i)
    expect(html).not.toMatch(/\son[a-z]+=/i)
    expect(html).not.toMatch(/position:\s*fixed/i)
    expect(html).not.toMatch(/javascript:/i)
    expect(html).not.toContain('alert(1)')
  })

  describe('renders DOMPurify XSS payloads safely', () => {
    it.each(dompurifyPayloads)('$title', ({ payload }) => {
      const dom = new JSDOM(renderOnServer(payload))
      // Emotion's own styles
      dom.window.document.querySelectorAll('style[data-emotion]').forEach((style) => style.remove())

      expectSafeHtml(dom.window.document.body)
    })
  })

  it('keeps the text inside allowed HTML', () => {
    const html = renderOnServer('<details><summary>More</summary>Hidden text</details>')

    expect(html).toContain('More')
    expect(html).toContain('Hidden text')
    expect(html).not.toContain('&lt;details')
  })
})
