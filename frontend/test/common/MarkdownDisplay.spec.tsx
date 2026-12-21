import { ThemeProvider } from '@mui/material/styles'
import { render } from '@testing-library/react'
import MarkdownDisplay from 'src/common/MarkdownDisplay'
import { lightTheme } from 'src/theme'
import { describe, expect, it } from 'vitest'

import { expectSafeHtml } from '../testUtils/expectSafeHtml'

function renderMarkdown(markdown: string, inline = false) {
  const { container } = render(
    <ThemeProvider theme={lightTheme}>
      <MarkdownDisplay inline={inline}>{markdown}</MarkdownDisplay>
    </ThemeProvider>,
  )

  const content = container.firstElementChild
  if (!content) {
    throw new Error('MarkdownDisplay rendered nothing')
  }

  return content
}

describe('MarkdownDisplay', () => {
  it('renders headings with prefixed slug ids', () => {
    const content = renderMarkdown('# Model overview\n\n## Intended use')

    expect(content.querySelector('h1')?.textContent).toBe('Model overview')
    expect(content.querySelector('h1')?.id).toBe('user-content-model-overview')
    expect(content.querySelector('h2')?.id).toBe('user-content-intended-use')
  })

  it('renders emphasis, inline code and code blocks', () => {
    const content = renderMarkdown('Some **bold** and `code`\n\n```python\nprint(1)\n```')

    expect(content.querySelector('strong')?.textContent).toBe('bold')
    expect(content.querySelector('p code')?.textContent).toBe('code')
    expect(content.querySelector('pre code')?.className).toBe('language-python')
  })

  it('renders GFM tables with alignment', () => {
    const content = renderMarkdown('| Name | Score |\n| :--- | ---: |\n| a | 1 |')

    expect(content.querySelectorAll('th')).toHaveLength(2)
    expect(content.querySelector<HTMLElement>('td:last-child')?.style.textAlign).toBe('right')
  })

  it('renders GFM task lists with disabled checkboxes', () => {
    const content = renderMarkdown('- [x] done\n- [ ] todo')
    const checkboxes = content.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')

    expect(checkboxes).toHaveLength(2)
    expect(checkboxes[0].checked).toBe(true)
    expect(checkboxes[0].disabled).toBe(true)
  })

  it('renders strikethrough and autolinks', () => {
    const content = renderMarkdown('~~old~~ https://example.com')

    expect(content.querySelector('del')?.textContent).toBe('old')
    expect(content.querySelector('a')?.getAttribute('href')).toBe('https://example.com')
  })

  it('renders footnotes with matching references', () => {
    const content = renderMarkdown('Text[^1]\n\n[^1]: The note')
    const reference = content.querySelector('a[data-footnote-ref]')

    expect(reference?.getAttribute('href')).toBe('#user-content-fn-1')
    expect(content.querySelector('#user-content-fn-1')?.tagName).toBe('LI')
    expect(content.querySelector('#user-content-fn-1')?.textContent).toContain('The note')
    expect(content.querySelector('a[data-footnote-backref]')?.getAttribute('href')).toBe('#user-content-fnref-1')
    expect(content.querySelector('#user-content-fnref-1')).toBe(reference)
  })

  it('points same-page links at the prefixed heading ids', () => {
    const content = renderMarkdown('## Intended use\n\nSee [intended use](#intended-use)')

    expect(content.querySelector('a')?.getAttribute('href')).toBe('#user-content-intended-use')
    expect(content.querySelector('#user-content-intended-use')?.tagName).toBe('H2')
  })

  it.each([
    ['javascript:', '[link](javascript:alert(1))'],
    ['vbscript:', '[link](vbscript:msgbox(1))'],
    ['data:', '[link](data:text/html,hello)'],
  ])('removes %s link targets', (_scheme, markdown) => {
    const link = renderMarkdown(markdown).querySelector('a')

    expect(link?.textContent).toBe('link')
    expect(link?.hasAttribute('href')).toBe(false)
  })

  it('keeps relative, http(s) and mailto links', () => {
    const links = renderMarkdown('[a](/docs) [b](https://example.com) [c](mailto:someone)').querySelectorAll('a')

    expect([...links].map((link) => link.getAttribute('href'))).toEqual([
      '/docs',
      'https://example.com',
      'mailto:someone',
    ])
  })

  it('renders images from http(s) URLs', () => {
    const image = renderMarkdown('![A chart](https://example.com/chart.png)').querySelector('img')

    expect(image?.getAttribute('src')).toBe('https://example.com/chart.png')
    expect(image?.getAttribute('alt')).toBe('A chart')
  })

  it('renders without paragraphs when inline', () => {
    const content = renderMarkdown('Some *text*', true)

    expect(content.tagName).toBe('SPAN')
    expect(content.querySelector('p')).toBeNull()
    expect(content.querySelector('em')?.textContent).toBe('text')
  })

  describe('allowed HTML', () => {
    it('renders details, summary and open', () => {
      const details = renderMarkdown('<details open><summary>More</summary>Hidden text</details>').querySelector(
        'details',
      )

      expect(details?.hasAttribute('open')).toBe(true)
      expect(details?.querySelector('summary')?.textContent).toBe('More')
      expect(details?.textContent).toMatch(/Hidden text/)
    })

    it('renders Markdown inside allowed HTML', () => {
      const details = renderMarkdown('<details>\n<summary>More</summary>\n\n**bold**\n</details>').querySelector(
        'details',
      )

      expect(details?.querySelector('strong')?.textContent).toBe('bold')
    })

    it.each([
      ['sub', 'H<sub>2</sub>O', '2'],
      ['sup', 'x<sup>2</sup>', '2'],
      ['kbd', 'Press <kbd>Ctrl</kbd>', 'Ctrl'],
      ['ins', '<ins>added</ins>', 'added'],
      ['del', '<del>removed</del>', 'removed'],
      ['dl dt', '<dl><dt>Term</dt><dd>Definition</dd></dl>', 'Term'],
      ['dl dd', '<dl><dt>Term</dt><dd>Definition</dd></dl>', 'Definition'],
      ['ruby rt', '<ruby>BL<rt>Bailo</rt></ruby>', 'Bailo'],
    ])('renders %s', (selector, markdown, text) => {
      expect(renderMarkdown(markdown).querySelector(selector)?.textContent).toBe(text)
    })

    it('renders img with src, alt and width', () => {
      const image = renderMarkdown('<img src="https://example.com/a.png" alt="A chart" width="100">').querySelector(
        'img',
      )

      expect(image?.getAttribute('src')).toBe('https://example.com/a.png')
      expect(image?.getAttribute('alt')).toBe('A chart')
      expect(image?.getAttribute('width')).toBe('100')
    })

    it('keeps allowed attributes on raw HTML headings', () => {
      const heading = renderMarkdown('<h2 dir="rtl" title="Arabic title">x</h2>').querySelector('h2')

      expect(heading?.getAttribute('dir')).toBe('rtl')
      expect(heading?.getAttribute('title')).toBe('Arabic title')
    })

    it('keeps the value of a raw HTML list item on the item', () => {
      expect(renderMarkdown('<ol><li value="3">x</li></ol>').querySelector('li')?.getAttribute('value')).toBe('3')
    })

    it('keeps a safe blockquote cite', () => {
      const quote = renderMarkdown('<blockquote cite="https://example.com/source">x</blockquote>').querySelector(
        'blockquote',
      )

      expect(quote?.getAttribute('cite')).toBe('https://example.com/source')
    })

    it.each([
      ['a', 'href', '<a href="javascript:alert(1)">x</a>'],
      ['img', 'src', '<img src="javascript:alert(1)" alt="x">'],
      ['img', 'src', '<img src="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" alt="x">'],
      ['blockquote', 'cite', '<blockquote cite="javascript:alert(1)">x</blockquote>'],
    ])('removes an unsafe %s %s', (tag, attribute, markdown) => {
      const element = renderMarkdown(markdown).querySelector(tag)

      expect(element).not.toBeNull()
      expect(element?.hasAttribute(attribute)).toBe(false)
    })

    it('renders allowed HTML when displayed inline', () => {
      expect(renderMarkdown('H<sub>2</sub>O', true).querySelector('sub')?.textContent).toBe('2')
    })

    it.each([
      ['video', '<video src="/media/demo.mp4" controls>fallback</video>'],
      ['audio', '<audio src="/media/demo.mp3" controls>fallback</audio>'],
      ['iframe', '<iframe src="https://example.com"></iframe>'],
    ])('does not render %s, which the default schema does not allow', (tag, markdown) => {
      const content = renderMarkdown(markdown)

      expect(content.querySelector(tag)).toBeNull()
      expectSafeHtml(content)
    })

    it.each([
      ['abbr', '<abbr title="Machine Learning">ML</abbr>', 'ML'],
      ['mark', '<mark>highlighted</mark>', 'highlighted'],
      ['figure', '<figure><figcaption>Caption</figcaption></figure>', 'Caption'],
    ])('unwraps %s and keeps its text', (tag, markdown, text) => {
      const content = renderMarkdown(markdown)

      expect(content.querySelector(tag)).toBeNull()
      expect(content.textContent).toBe(text)
    })
  })

  describe('unsafe HTML', () => {
    it('prefixes an id that would clobber the Next.js root', () => {
      const content = renderMarkdown('<div id="__next">x</div>')

      expect(content.querySelector('#__next')).toBeNull()
      expect(content.querySelector('[id="user-content-__next"]')).not.toBeNull()
    })

    it('prefixes a name that would clobber document.cookie', () => {
      const image = renderMarkdown('<img name="cookie" src="/a.png" alt="x">').querySelector('img')

      expect(image?.getAttribute('name')).toBe('user-content-cookie')
    })

    it('keeps an img but drops its onerror handler', () => {
      const image = renderMarkdown('<img src="x" onerror="alert(1)" alt="x">').querySelector('img')

      expect(image).not.toBeNull()
      expect(image?.hasAttribute('onerror')).toBe(false)
    })

    it('strips a style used to overlay the page', () => {
      const content = renderMarkdown(
        '<div style="position:fixed;top:0;left:0;width:100%;height:100%;z-index:9999">Log in again</div>',
      )

      expect(content.textContent).toBe('Log in again')
      expect(content.innerHTML).not.toMatch(/position/)
    })

    it('strips user classes', () => {
      const content = renderMarkdown('<span class="evil MuiDialog-root">x</span>')

      expect(content.innerHTML).not.toMatch(/evil/)
      expect(content.innerHTML).not.toMatch(/MuiDialog-root/)
    })

    it.each([
      ['meta refresh', '<meta http-equiv="refresh" content="0;url=https://evil.example">'],
      ['base', '<base href="https://evil.example/">'],
      ['object', '<object data="https://evil.example/a.swf"></object>'],
      ['embed', '<embed src="https://evil.example/a.swf">'],
      ['iframe srcdoc', '<iframe srcdoc="<script>alert(1)</script>"></iframe>'],
      ['link stylesheet', '<link rel="stylesheet" href="https://evil.example/a.css">'],
    ])('does not render %s', (_name, markdown) => {
      const content = renderMarkdown(markdown)

      expect(content.querySelector('form, input, meta, base, object, embed, iframe, link')).toBeNull()
      expectSafeHtml(content)
    })

    it('prefixes ids on raw HTML headings', () => {
      expect(renderMarkdown('<h2 id="cookie">x</h2>').querySelector('h2')?.id).toBe('user-content-cookie')
    })

    it('strips style from raw table cells but keeps align', () => {
      const cell = renderMarkdown(
        '<table><tr><td style="text-align:right;position:fixed" align="right">x</td></tr></table>',
      ).querySelector('td')

      expect(cell?.textContent).toBe('x')
      expect(cell?.style.position).toBe('')
      expect(cell?.style.textAlign).toBe('right')
    })

    it.each([
      ['checkbox', 'Agree <input type="checkbox" checked>'],
      [
        'password field in a form',
        '<form action="https://evil.example"><input name="password" type="password"></form>',
      ],
    ])('turns a raw %s into a disabled checkbox', (_name, markdown) => {
      const content = renderMarkdown(markdown)
      const input = content.querySelector('input')

      expect(content.querySelector('form')).toBeNull()
      expect(input?.type).toBe('checkbox')
      expect(input?.disabled).toBe(true)
      expectSafeHtml(content)
    })
  })

  describe('event handlers that fire without user interaction', () => {
    it.each([
      ['details', '<details open ontoggle="alert(1)"><summary>S</summary>x</details>'],
      ['img', '<img src="x" onload="alert(1)" alt="x">'],
      ['div', '<div onanimationstart="alert(1)" onfocus="alert(1)" tabindex="0">x</div>'],
      ['a', '<a href="https://example.com" onmouseover="alert(1)">x</a>'],
    ])('keeps %s but removes its handlers', (selector, markdown) => {
      const content = renderMarkdown(markdown)

      expect(content.querySelector(selector)).not.toBeNull()
      expectSafeHtml(content)
    })
  })

  describe('parsing tricks', () => {
    it.each([
      ['upper case script', '<SCRIPT>alert(1)</SCRIPT>'],
      ['mixed case script', '<ScRiPt>alert(1)</sCrIpT>'],
    ])('removes %s and its contents', (_name, markdown) => {
      const content = renderMarkdown(markdown)

      expect(content.querySelector('script')).toBeNull()
      expect(content.textContent).not.toMatch(/alert\(1\)/)
    })

    it('removes handlers written in upper case', () => {
      const content = renderMarkdown('<IMG SRC="/a.png" ONERROR="alert(1)" ALT="x">')

      expect(content.querySelector('img')?.getAttribute('src')).toBe('/a.png')
      expectSafeHtml(content)
    })

    it.each([
      ['script split by a comment', '<scr<!-- -->ipt>alert(1)</script>'],
      ['unclosed tag', '<img src=x onerror=alert(1)'],
      ['unclosed element', '<details><summary>S</summary><img src=x onerror=alert(1)>text'],
      ['backtick quoted attribute', '<img src=`x` onerror=alert(1)>'],
      ['slashes between attributes', '<img/src="x"/onerror=alert(1)>'],
      ['newline between attributes', '<img src="x"\nonerror="alert(1)">'],
      ['duplicate attributes', '<a href="/safe" href="javascript:alert(1)">x</a>'],
      ['comment breakout', '<!--><img src=x onerror=alert(1)>-->'],
      ['bogus comment close', '<!-- --!><img src=x onerror=alert(1)>-->'],
      ['CDATA', '<![CDATA[<img src=x onerror=alert(1)>]]>'],
      ['processing instruction', '<?xml version="1.0"?><img src=x onerror=alert(1)>'],
      ['noscript breakout', '<noscript><p title="</noscript><img src=x onerror=alert(1)>">'],
      ['textarea breakout', '<textarea><img src=x onerror=alert(1)></textarea>'],
    ])('stays safe with %s', (_name, markdown) => {
      expectSafeHtml(renderMarkdown(markdown))
    })

    it.each([
      ['hex entity', '&#x6A;avascript:alert(1)'],
      ['named colon entity', 'javascript&colon;alert(1)'],
      ['newline entity', 'java&NewLine;script:alert(1)'],
    ])('removes javascript URLs hidden with a %s', (_name, url) => {
      const link = renderMarkdown(`<a href="${url}">x</a>`).querySelector('a')

      expect(link).not.toBeNull()
      expect(link?.hasAttribute('href')).toBe(false)
    })

    it('does not render HTML comments', () => {
      expect(renderMarkdown('<!-- secret note -->visible').textContent).toBe('visible')
    })
  })

  describe('nesting', () => {
    it('removes disallowed HTML inside allowed HTML', () => {
      const details = renderMarkdown(
        '<details><summary>S</summary><script>alert(1)</script><form action="/x">kept</form></details>',
      ).querySelector('details')

      expect(details).not.toBeNull()
      expect(details?.querySelector('script, form')).toBeNull()
      expect(details?.textContent).toMatch(/kept/)
      expect(details?.textContent).not.toMatch(/alert\(1\)/)
    })

    it('keeps allowed HTML inside disallowed HTML', () => {
      const content = renderMarkdown(
        '<form action="https://evil.example"><details><summary>S</summary>kept</details></form>',
      )

      expect(content.querySelector('form')).toBeNull()
      expect(content.querySelector('details')?.textContent ?? '').toMatch(/kept/)
    })

    it.each([
      ['svg', '<svg><a href="javascript:alert(1)"><text>x</text></a></svg>'],
      ['math', '<math><mi xlink:href="javascript:alert(1)">x</mi></math>'],
      ['template', '<template><img src=x onerror=alert(1)></template>'],
    ])('removes foreign content in %s', (_name, markdown) => {
      expectSafeHtml(renderMarkdown(markdown))
    })

    it('renders deeply nested HTML without throwing', () => {
      const depth = 500
      const content = renderMarkdown(`${'<span>'.repeat(depth)}deep${'</span>'.repeat(depth)}`)

      expect(content.textContent).toBe('deep')
    })
  })

  describe('HTML shown as text', () => {
    it.each([
      ['inline code', '`<details>x</details>`', '<details>x</details>'],
      ['fenced code', '```html\n<script>alert(1)</script>\n```', '<script>alert(1)</script>\n'],
      ['escaped tag', '\\<details>x', '<details>x'],
      ['entities', '&lt;b&gt;not bold&lt;/b&gt;', '<b>not bold</b>'],
    ])('shows HTML in %s as text', (_name, markdown, text) => {
      const content = renderMarkdown(markdown)

      expect(content.textContent).toBe(text)
      expect(content.querySelector('details, script, b')).toBeNull()
    })
  })

  describe('Markdown syntax URLs', () => {
    it.each([
      ['javascript link', '[x](javascript:alert(1))'],
      ['mixed case javascript link', '[x](JaVaScRiPt:alert(1))'],
      ['vbscript link', '[x](vbscript:msgbox(1))'],
      ['HTML data link', '[x](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)'],
      ['unknown scheme link', '[x](svg:svg)'],
      ['unknown scheme autolink', '<svg:svg>'],
      ['javascript autolink', '<javascript:alert(1)>'],
      ['javascript reference link', '[x][ref]\n\n[ref]: javascript:alert(1)'],
      ['javascript image', '![x](javascript:alert(1))'],
      ['SVG data image', '![x](data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=)'],
    ])('neutralises an unsafe %s', (_name, markdown) => {
      expectSafeHtml(renderMarkdown(markdown))
    })
  })
})
