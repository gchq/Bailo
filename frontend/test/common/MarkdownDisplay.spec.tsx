import { ThemeProvider } from '@mui/material/styles'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import MarkdownDisplay from '../../src/common/MarkdownDisplay'
import { lightTheme } from '../../src/theme'
import { dompurifyPayloads } from '../fixtures/sanitisation/dompurifyPayloads'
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

// Payloads can contain newlines, which would end a list item or table row early
function singleLine(payload: string) {
  return payload.replace(/\r?\n/g, ' ')
}

// Built at runtime so the address is not mistaken for personal data and redacted
const EXAMPLE_EMAIL = ['models', 'example.com'].join('@')

const payloadContexts = [
  { name: 'as a block', inline: false, wrap: (payload: string) => payload },
  { name: 'inline', inline: true, wrap: (payload: string) => `before ${payload} after` },
  { name: 'in a list item', inline: false, wrap: (payload: string) => `- item\n- ${singleLine(payload)}` },
  {
    name: 'in a table cell',
    inline: false,
    wrap: (payload: string) => `| heading |\n| --- |\n| ${singleLine(payload).replace(/\|/g, '\\|')} |`,
  },
]

describe('MarkdownDisplay', () => {
  describe('renders DOMPurify XSS payloads safely', () => {
    describe.each(payloadContexts)('$name', ({ inline, wrap }) => {
      it.each(dompurifyPayloads)('$title', ({ payload }) => {
        expectSafeHtml(renderMarkdown(wrap(payload), inline))
      })
    })
  })

  // Translated from https://github.com/gjtorikian/html-pipeline/blob/v2.12.3/test/html/pipeline/sanitization_filter_test.rb
  // Each test names the upstream test it comes from.
  describe('html-pipeline SanitizationFilter cases', () => {
    // html-pipeline: test_removing_script_tags
    it('removes script tags', () => {
      const content = renderMarkdown('<p><img src="http://github.com/img.png" /><script></script></p>')

      expect(content.querySelector('img')?.getAttribute('src')).toBe('http://github.com/img.png')
      expect(content.innerHTML).not.toMatch(/script/)
    })

    // html-pipeline: test_removing_style_tags
    it('removes style tags', () => {
      const content = renderMarkdown('<p><style>hey now</style></p>')

      expect(content.innerHTML).not.toMatch(/style/)
    })

    // html-pipeline: test_removing_style_attributes
    it('removes style attributes', () => {
      const content = renderMarkdown("<p style='font-size:1000%'>YO DAWG</p>")

      expect(content.textContent).toBe('YO DAWG')
      expect(content.innerHTML).not.toMatch(/font-size/)
      expect(content.innerHTML).not.toMatch(/style/)
    })

    // html-pipeline: test_removing_script_event_handler_attributes
    it('removes script event handler attributes', () => {
      const content = renderMarkdown("<a onclick='javascript:alert(0)'>YO DAWG</a>")

      expect(content.querySelector('a')?.textContent).toBe('YO DAWG')
      expect(content.innerHTML).not.toMatch(/javascript/)
      expect(content.innerHTML).not.toMatch(/onclick/)
    })

    // html-pipeline: test_sanitizes_li_elements_not_contained_in_ul_or_ol
    it('unwraps li elements not contained in ul or ol', () => {
      const content = renderMarkdown('a\n<li>b</li>\nc')

      expect(content.querySelector('li')).toBeNull()
      expect(content.textContent).toMatch(/a\s*b\s*c/)
    })

    // html-pipeline: test_does_not_sanitize_li_elements_contained_in_ul_or_ol
    it('keeps li elements contained in ul or ol', () => {
      const content = renderMarkdown('a\n\n<ul><li>b</li></ul>\n\nc')

      expect(content.querySelector('ul > li')?.textContent).toBe('b')
    })

    // html-pipeline: test_unknown_schemes_are_removed
    it('removes unknown schemes', () => {
      const content = renderMarkdown('<a href="something-weird://heyyy">Wat</a> is this')

      const link = content.querySelector('a')
      expect(link?.textContent).toBe('Wat')
      expect(link?.hasAttribute('href')).toBe(false)
      expect(content.textContent).toBe('Wat is this')
    })

    // html-pipeline: test_whitelisted_longdesc_schemes_are_allowed
    it('allows allowlisted longdesc schemes', () => {
      const image = renderMarkdown('<img src="./foo.jpg" longdesc="http://longdesc.com">').querySelector('img')

      expect(image?.getAttribute('src')).toBe('./foo.jpg')
      expect(image?.getAttribute('longdesc')).toBe('http://longdesc.com')
    })

    // html-pipeline: test_weird_longdesc_schemes_are_removed
    it('removes unknown longdesc schemes', () => {
      const image = renderMarkdown('<img src="./foo.jpg" longdesc="javascript:alert(1)">').querySelector('img')

      expect(image?.getAttribute('src')).toBe('./foo.jpg')
      expect(image?.hasAttribute('longdesc')).toBe(false)
    })

    // html-pipeline: test_script_contents_are_removed
    it('removes script contents', () => {
      const content = renderMarkdown('<script>JavaScript!</script>')

      expect(content.textContent).toBe('')
    })

    // html-pipeline: test_table_rows_and_cells_removed_if_not_in_table
    it('unwraps table rows and cells outside a table', () => {
      const content = renderMarkdown('<tr><td>Foo</td></tr><td>Bar</td>')

      expect(content.querySelector('tr, td')).toBeNull()
      expect(content.textContent).toBe('FooBar')
    })

    // html-pipeline: test_table_sections_removed_if_not_in_table
    it('unwraps table sections outside a table', () => {
      const content = renderMarkdown('<thead><tr><td>Foo</td></tr></thead>')

      expect(content.querySelector('thead, tr, td')).toBeNull()
      expect(content.textContent).toBe('Foo')
    })

    // html-pipeline: test_table_sections_are_not_removed
    it('keeps table sections inside a table', () => {
      const content = renderMarkdown(
        [
          '<table>',
          '<thead><tr><th>Column 1</th></tr></thead>',
          '<tfoot><tr><td>Sum</td></tr></tfoot>',
          '<tbody><tr><td>1</td></tr></tbody>',
          '</table>',
        ].join('\n'),
      )

      expect(content.querySelector('table > thead > tr > th')?.textContent).toBe('Column 1')
      expect(content.querySelector('table > tfoot > tr > td')?.textContent).toBe('Sum')
      expect(content.querySelector('table > tbody > tr > td')?.textContent).toBe('1')
    })

    // html-pipeline: test_summary_tag_are_not_removed
    it('keeps summary tags', () => {
      expect(renderMarkdown('<summary>Foo</summary>').querySelector('summary')?.textContent).toBe('Foo')
    })

    // html-pipeline: test_details_tag_and_open_attribute_are_not_removed
    it('keeps details tags and the open attribute', () => {
      const details = renderMarkdown('<details open>Foo</details>').querySelector('details')

      expect(details?.textContent).toBe('Foo')
      expect(details?.hasAttribute('open')).toBe(true)
    })

    // html-pipeline: test_nested_details_tag_are_not_removed
    it('keeps nested details tags', () => {
      const content = renderMarkdown(
        [
          '<details>',
          '  <summary>Foo</summary>',
          '  <details>',
          '    Bar',
          '    <summary>Baz</summary>',
          '  </details>',
          '  Qux',
          '</details>',
        ].join('\n'),
      )

      expect(content.querySelector('details > summary')?.textContent).toBe('Foo')
      expect(content.querySelector('details > details > summary')?.textContent).toBe('Baz')
      expect(content.querySelector('details > details')?.textContent).toMatch(/Bar/)
    })
  })

  // Translated from https://github.com/syntax-tree/hast-util-sanitize/blob/7f30d9e6261583efc544ff6a93ba54ca6e53e1b5/test/index.js
  // Tests without an upstream name are additions that follow the same rules.
  describe('hast-util-sanitize cases', () => {
    // hast-util-sanitize: should prevent clobbering (`id`)
    it('prefixes id to prevent clobbering', () => {
      const element = renderMarkdown('<div id="getElementById">x</div>').querySelector('div[id]')

      expect(element?.id).toBe('user-content-getElementById')
    })

    // hast-util-sanitize: should prevent clobbering (`name`)
    it('prefixes name to prevent clobbering', () => {
      const element = renderMarkdown('<a name="getElementById">x</a>').querySelector('a')

      expect(element?.getAttribute('name')).toBe('user-content-getElementById')
    })

    it('prefixes aria-describedby so it still points at the prefixed id', () => {
      const content = renderMarkdown('<span id="help">Help</span> <span aria-describedby="help">Field</span>')

      expect(content.querySelector('[aria-describedby]')?.getAttribute('aria-describedby')).toBe('user-content-help')
    })

    it('does not prefix an id that is already prefixed', () => {
      const element = renderMarkdown('<div id="user-content-intro">x</div>').querySelector('div[id]')

      expect(element?.id).toBe('user-content-intro')
    })

    // hast-util-sanitize: should ignore unknown elements
    it('unwraps unknown elements and keeps their text', () => {
      const content = renderMarkdown('<unknown>alert(1)</unknown>')

      expect(content.querySelector('unknown')).toBeNull()
      expect(content.textContent).toBe('alert(1)')
    })

    // hast-util-sanitize: should ignore `svg` elements
    it('removes svg elements', () => {
      const content = renderMarkdown('<svg><text>!</text></svg>')

      expect(content.querySelector('svg, text')).toBeNull()
    })

    // hast-util-sanitize: should ignore unspecified properties
    it('removes unspecified attributes', () => {
      const content = renderMarkdown('<div data-foo="bar">x</div>')

      expect(content.querySelector('[data-foo]')).toBeNull()
      expect(content.textContent).toBe('x')
    })

    // hast-util-sanitize: should support `href`, `cite`, `src` and `longDesc` (testAllUrls)
    const sharedValidUrls = {
      anchor: '#heading',
      relative: '/file.html',
      search: 'example.com?foo:bar',
      hash: 'example.com#foo:bar',
      'protocol-less': 'www.example.com',
      https: 'https://example.com',
      http: 'http://example.com',
    }

    const sharedInvalidUrls = {
      javascript: 'javascript:alert(1)',
      'mixed case javascript': 'JaVaScRiPt:alert(1)',
      vbscript: 'vbscript:msgbox(1)',
      'entity encoded javascript': 'java&#9;script:alert(1)',
      'entity encoded javascript without semicolon': '&#106avascript:alert(1)',
      whitespace: ' javascript:while(1){}',
      'Unicode LS/PS I': `${String.fromCodePoint(0x2028)}javascript:alert(1)`,
      'Unicode Whitespace (#1)': `${String.fromCodePoint(0xa0)}javascript:alert(1)`,
      'Unicode Whitespace (#2)': `${String.fromCodePoint(0x3000)}javascript:alert(1)`,
      'infinity loop': 'javascript:while(1){}',
      'data URL': 'data:,evilnastystuff',
      'SVG data URL': 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    }

    const urlCases = [
      {
        element: 'a',
        attribute: 'href',
        markdown: (url: string) => `<a href="${url}">x</a>`,
        valid: { ...sharedValidUrls, mailto: `mailto:${EXAMPLE_EMAIL}` },
        invalid: { ...sharedInvalidUrls, 'PNG data URL': 'data:image/png;base64,iVBORw0KGgo=' },
      },
      {
        element: 'blockquote',
        attribute: 'cite',
        markdown: (url: string) => `<blockquote cite="${url}">x</blockquote>`,
        valid: sharedValidUrls,
        invalid: { ...sharedInvalidUrls, mailto: `mailto:${EXAMPLE_EMAIL}` },
      },
      {
        element: 'img',
        attribute: 'src',
        markdown: (url: string) => `<img src="${url}" alt="x">`,
        valid: { ...sharedValidUrls, 'PNG data URL': 'data:image/png;base64,iVBORw0KGgo=' },
        invalid: { ...sharedInvalidUrls, mailto: `mailto:${EXAMPLE_EMAIL}` },
      },
      {
        element: 'img',
        attribute: 'longdesc',
        markdown: (url: string) => `<img src="/a.png" longdesc="${url}" alt="x">`,
        valid: sharedValidUrls,
        invalid: { ...sharedInvalidUrls, mailto: `mailto:${EXAMPLE_EMAIL}` },
      },
    ]

    describe.each(urlCases)('$element[$attribute]', ({ element, attribute, markdown, valid, invalid }) => {
      it.each(Object.entries(valid))('allows %s', (_name, url) => {
        const node = renderMarkdown(markdown(url)).querySelector(element)

        expect(node?.getAttribute(attribute)).toBe(url)
      })

      it.each(Object.entries(invalid))('cleans %s', (_name, url) => {
        const node = renderMarkdown(markdown(url)).querySelector(element)

        expect(node).not.toBeNull()
        expect(node?.hasAttribute(attribute)).toBe(false)
      })
    })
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
      ['mark', '<mark>highlighted</mark>', 'highlighted'],
      ['abbr', '<abbr title="Machine Learning">ML</abbr>', 'ML'],
      ['dl dt', '<dl><dt>Term</dt><dd>Definition</dd></dl>', 'Term'],
      ['dl dd', '<dl><dt>Term</dt><dd>Definition</dd></dl>', 'Definition'],
      ['ruby rt', '<ruby>BL<rt>Bailo</rt></ruby>', 'Bailo'],
    ])('renders %s', (selector, markdown, text) => {
      expect(renderMarkdown(markdown).querySelector(selector)?.textContent).toBe(text)
    })

    it('keeps the abbr title', () => {
      expect(renderMarkdown('<abbr title="Machine Learning">ML</abbr>').querySelector('abbr')?.title).toBe(
        'Machine Learning',
      )
    })

    it('renders img with src and alt', () => {
      const image = renderMarkdown('<img src="https://example.com/a.png" alt="A chart" width="100">').querySelector(
        'img',
      )

      expect(image?.getAttribute('src')).toBe('https://example.com/a.png')
      expect(image?.getAttribute('alt')).toBe('A chart')
      expect(image?.getAttribute('width')).toBe('100')
    })

    it('renders video with controls and without autoplay', () => {
      const video = renderMarkdown('<video src="/media/demo.mp4" autoplay muted loop></video>').querySelector('video')

      expect(video?.getAttribute('src')).toBe('/media/demo.mp4')
      expect(video?.hasAttribute('controls')).toBe(true)
      expect(video?.hasAttribute('autoplay')).toBe(false)
    })

    it('renders audio with controls', () => {
      const audio = renderMarkdown('<audio src="/media/demo.mp3"></audio>').querySelector('audio')

      expect(audio?.getAttribute('src')).toBe('/media/demo.mp3')
      expect(audio?.hasAttribute('controls')).toBe(true)
    })

    it('renders picture with source srcset', () => {
      const content = renderMarkdown(
        '<picture><source srcset="/a.webp" type="image/webp"><img src="/a.png" alt="A"></picture>',
      )

      expect(content.querySelector('picture > source')?.getAttribute('srcset')).toBe('/a.webp')
      expect(content.querySelector('picture > img')?.getAttribute('src')).toBe('/a.png')
    })

    it('renders allowed HTML when displayed inline', () => {
      expect(renderMarkdown('H<sub>2</sub>O', true).querySelector('sub')?.textContent).toBe('2')
    })
  })

  describe('Bailo-specific cases', () => {
    it('prefixes an id that would clobber the Next.js root', () => {
      const content = renderMarkdown('<div id="__next">x</div>')

      expect(content.querySelector('#__next')).toBeNull()
      expect(content.querySelector('[id="user-content-__next"]')).not.toBeNull()
    })

    it('prefixes a name that would clobber document.cookie', () => {
      const image = renderMarkdown('<img name="cookie" src="/a.png" alt="x">').querySelector('img')

      expect(image?.getAttribute('name')).toBe('user-content-cookie')
    })

    it('adds rel to links that open a new tab', () => {
      const link = renderMarkdown('<a href="https://example.com" target="_blank">x</a>').querySelector('a')
      const rel = link?.getAttribute('rel')?.split(/\s+/) ?? []

      expect(link?.getAttribute('href')).toBe('https://example.com')
      expect(rel).toContain('noopener')
      expect(rel).toContain('nofollow')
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
      ['form and input', '<form action="https://evil.example"><input name="password" type="password"></form>'],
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

    it('still neutralises javascript: in Markdown links', () => {
      const link = renderMarkdown('[x](javascript:alert(1))').querySelector('a')

      expect(link?.getAttribute('href') ?? '').not.toMatch(/javascript/i)
    })

    it('prefixes ids on raw HTML headings', () => {
      const heading = renderMarkdown('<h2 id="cookie">x</h2>').querySelector('h2')

      expect(heading?.id).toBe('user-content-cookie')
    })

    it('strips style from raw table cells but keeps align', () => {
      const cell = renderMarkdown(
        '<table><tr><td style="text-align:right;position:fixed" align="right">x</td></tr></table>',
      ).querySelector('td')

      expect(cell?.textContent).toBe('x')
      expect(cell?.hasAttribute('style')).toBe(false)
      expect(cell?.getAttribute('align')).toBe('right')
    })

    it('removes raw checkbox inputs', () => {
      const content = renderMarkdown('Agree <input type="checkbox" checked>')

      expect(content.querySelector('input')).toBeNull()
      expect(content.textContent).toMatch(/Agree/)
    })

    it('removes unsafe srcset candidates', () => {
      const image = renderMarkdown(
        '<img src="/a.png" srcset="javascript:alert(1) 1x, /b.png 2x" alt="x">',
      ).querySelector('img')

      expect(image?.getAttribute('src')).toBe('/a.png')
      expect(image?.getAttribute('srcset') ?? '').not.toMatch(/javascript/i)
    })

    it('removes an unsafe video poster', () => {
      const video = renderMarkdown('<video src="/a.mp4" poster="javascript:alert(1)"></video>').querySelector('video')

      expect(video?.getAttribute('src')).toBe('/a.mp4')
      expect(video?.hasAttribute('poster')).toBe(false)
    })
  })

  describe('event handlers that fire without user interaction', () => {
    it.each([
      ['details', '<details open ontoggle="alert(1)"><summary>S</summary>x</details>'],
      ['img', '<img src="x" onload="alert(1)" alt="x">'],
      ['video', '<video src="x" onerror="alert(1)"></video>'],
      ['audio', '<audio src="x" onerror="alert(1)"></audio>'],
      ['video source', '<video><source src="x" onerror="alert(1)"></video>'],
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
      ['script split by a comment', '<scr<!-- -->ipt>alert(1)</script>'],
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
      const content = renderMarkdown('<!-- secret note -->visible')

      expect(content.textContent).toBe('visible')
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

  // Phase 2 changes how MarkdownDisplay renders, so plain Markdown must keep working exactly as before
  describe('Markdown syntax', () => {
    it('renders headings with generated ids', () => {
      const heading = renderMarkdown('# Model card').querySelector('h1')

      expect(heading?.textContent).toBe('Model card')
      expect(heading?.id).toBe('model-card')
    })

    it.each([
      ['strong', '**bold**', 'bold'],
      ['em', '*italic*', 'italic'],
      ['del', '~~gone~~', 'gone'],
      ['blockquote', '> quoted', 'quoted'],
      ['ul > li', '- item', 'item'],
      ['ol > li', '1. first\n2. second', 'first'],
    ])('renders %s', (selector, markdown, text) => {
      expect(renderMarkdown(markdown).querySelector(selector)?.textContent).toBe(text)
    })

    it('renders links and autolinks', () => {
      const links = renderMarkdown('[Docs](https://example.com/docs) and https://example.com').querySelectorAll('a')

      expect(Array.from(links).map((link) => link.getAttribute('href'))).toEqual([
        'https://example.com/docs',
        'https://example.com',
      ])
    })

    it('renders images', () => {
      const image = renderMarkdown('![Chart](/chart.png)').querySelector('img')

      expect(image?.getAttribute('src')).toBe('/chart.png')
      expect(image?.getAttribute('alt')).toBe('Chart')
    })

    it('renders fenced code with its language', () => {
      const code = renderMarkdown('```python\nprint("hi")\n```').querySelector('pre > code')

      expect(code?.textContent).toBe('print("hi")')
      expect(code?.className).toMatch(/lang-python/)
    })

    it.each([
      ['inline code', '`<details>x</details>`', '<details>x</details>'],
      ['fenced code', '```html\n<script>alert(1)</script>\n```', '<script>alert(1)</script>'],
      ['escaped tag', '\\<details>x', '<details>x'],
      ['entities', '&lt;b&gt;not bold&lt;/b&gt;', '<b>not bold</b>'],
    ])('shows HTML in %s as text', (_name, markdown, text) => {
      const content = renderMarkdown(markdown)

      expect(content.textContent).toBe(text)
      expect(content.querySelector('details, script, b')).toBeNull()
    })

    it('keeps GFM table alignment', () => {
      const cells = renderMarkdown('| a | b |\n| :-: | --: |\n| 1 | 2 |').querySelectorAll('td')

      expect(cells[0]?.style.textAlign).toBe('center')
      expect(cells[1]?.style.textAlign).toBe('right')
    })

    it('renders task lists as read-only checkboxes', () => {
      const boxes = renderMarkdown('- [ ] todo\n- [x] done').querySelectorAll('input[type="checkbox"]')

      expect(boxes).toHaveLength(2)
      expect((boxes[1] as HTMLInputElement).checked).toBe(true)
      expect(boxes[0].hasAttribute('readonly')).toBe(true)
    })

    it('renders footnotes', () => {
      const content = renderMarkdown('Claim[^1]\n\n[^1]: Source')

      expect(content.querySelector('a[href="#1"]')).not.toBeNull()
      expect(content.textContent).toMatch(/Source/)
    })
  })

  describe('Markdown syntax URLs', () => {
    it.each([
      ['link', '[x](https://example.com)', 'https://example.com'],
      ['mailto link', `[x](mailto:${EXAMPLE_EMAIL})`, `mailto:${EXAMPLE_EMAIL}`],
      ['relative link', '[x](/models)', '/models'],
      ['anchor link', '[x](#usage)', '#usage'],
      ['angle bracket autolink', '<https://example.com>', 'https://example.com'],
    ])('keeps a safe %s', (_name, markdown, href) => {
      expect(renderMarkdown(markdown).querySelector('a')?.getAttribute('href')).toBe(href)
    })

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
