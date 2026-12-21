import { ThemeProvider } from '@mui/material/styles'
import { render } from '@testing-library/react'
import MarkdownDisplay from 'src/common/MarkdownDisplay'
import { lightTheme } from 'src/theme'
import { describe, expect, it } from 'vitest'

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
})
