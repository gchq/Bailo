import { ThemeProvider } from '@mui/material/styles'
import { render } from '@testing-library/react'
import InlineMarkdownDiff from 'src/common/InlineDiff/InlineMarkdownDiff'
import { lightTheme } from 'src/theme'
import { describe, expect, it } from 'vitest'

import { expectSafeHtml } from '../../testUtils/expectSafeHtml'

function renderDiff(from: string, to: string) {
  const { container } = render(
    <ThemeProvider theme={lightTheme}>
      <InlineMarkdownDiff from={from} to={to} />
    </ThemeProvider>,
  )

  return container
}

// Strips the +/- marker and screen reader label
function marked(container: Element, operation: 'insert' | 'delete') {
  return [...container.querySelectorAll(`[data-diff-operation="${operation}"]`)].map((mark) =>
    (mark.textContent ?? '').replace(/^[+-](Inserted|Deleted) content: /, ''),
  )
}

// Both sides non-empty and different, so the inline diff is used
const placements = [
  { name: 'only in the old value', from: (payload: string) => `Intro\n\n${payload}`, to: () => 'Intro changed' },
  { name: 'only in the new value', from: () => 'Intro', to: (payload: string) => `Intro changed\n\n${payload}` },
  {
    name: 'in both values',
    from: (payload: string) => `Intro\n\n${payload}`,
    to: (payload: string) => `Intro changed\n\n${payload} changed`,
  },
]

const bailoPayloads = [
  { title: 'img onerror', payload: '<img src="x" onerror="alert(1)">' },
  { title: 'overlay style', payload: '<div style="position:fixed;inset:0;z-index:9999">Log in again</div>' },
  { title: 'form', payload: '<form action="https://evil.example"><input name="password"></form>' },
  { title: 'id clobbering', payload: '<div id="__next">x</div>' },
  { title: 'name clobbering', payload: '<img name="cookie" src="/a.png">' },
  { title: 'javascript link', payload: '<a href="javascript:alert(1)">x</a>' },
  { title: 'video autoplay with handler', payload: '<video src="/a.mp4" autoplay onplay="alert(1)"></video>' },
]

describe('InlineMarkdownDiff', () => {
  describe('renders XSS payloads safely', () => {
    describe.each(placements)('$name', ({ from, to }) => {
      it.each(bailoPayloads)('$title', ({ payload }) => {
        expectSafeHtml(renderDiff(from(payload), to(payload)))
      })
    })
  })

  it('renders safely when the whole value is added', () => {
    expectSafeHtml(renderDiff('', '<img src="x" onerror="alert(1)"><script>alert(1)</script>'))
  })

  it('renders safely when the whole value is removed', () => {
    expectSafeHtml(renderDiff('<img src="x" onerror="alert(1)"><script>alert(1)</script>', ''))
  })

  it('renders an unchanged value once without diff marks', () => {
    const container = renderDiff('Same **text**', 'Same **text**')

    expect(container.querySelector('[data-diff-operation]')).toBeNull()
    expect(container.querySelector('strong')?.textContent).toBe('text')
  })

  it('marks a whole value that was added', () => {
    const container = renderDiff('', 'New text')

    expect(container.querySelector('[data-diff-whole-value]')).not.toBeNull()
    expect(marked(container, 'insert')).toEqual(['New text'])
  })

  it('diffs words inside a paragraph in place', () => {
    const container = renderDiff('The quick fox', 'The slow fox')

    expect(container.querySelectorAll('p')).toHaveLength(1)
    expect(marked(container, 'delete')).toEqual(['quick'])
    expect(marked(container, 'insert')).toEqual(['slow'])
  })

  it('diffs text inside emphasis and inline code in place', () => {
    const container = renderDiff('**bold old** and `code old`', '**bold new** and `code new`')

    expect(container.querySelector('strong [data-diff-operation="insert"]')?.textContent).toContain('new')
    expect(container.querySelector('code [data-diff-operation="insert"]')?.textContent).toContain('new')
  })

  it('diffs a heading in place when only its text changes', () => {
    const container = renderDiff('## Intended use', '## Intended users')

    expect(container.querySelectorAll('h2')).toHaveLength(1)
    expect(marked(container, 'insert').join('')).toContain('users')
  })

  it('replaces a heading whose level changes', () => {
    const container = renderDiff('## Title', '### Title')

    expect(container.querySelector('[data-diff-operation="delete"] h2')?.textContent).toBe('Title')
    expect(container.querySelector('[data-diff-operation="insert"] h3')?.textContent).toBe('Title')
  })

  it('marks an added list item without marking the others', () => {
    const container = renderDiff('- one\n- two', '- one\n- two\n- three')

    expect(container.querySelectorAll('li')).toHaveLength(3)
    expect(marked(container, 'insert')).toEqual(['three'])
    expect(marked(container, 'delete')).toEqual([])
  })

  it('shows a ticked task as a replaced checkbox', () => {
    const container = renderDiff('- [ ] task', '- [x] task')

    expect(container.querySelector<HTMLInputElement>('[data-diff-operation="delete"] input')?.checked).toBe(false)
    expect(container.querySelector<HTMLInputElement>('[data-diff-operation="insert"] input')?.checked).toBe(true)
    expect(container.querySelectorAll('li')).toHaveLength(1)
  })

  it('stacks changed paragraphs inside a blockquote', () => {
    const container = renderDiff('> First\n>\n> Second', '> First\n>\n> Third')

    expect(container.querySelectorAll('blockquote')).toHaveLength(1)
    expect(marked(container, 'insert')).toEqual(['Third'])
  })

  it('marks only the content of an item added to a loose list', () => {
    const container = renderDiff('- one\n\n- two', '- one\n\n- two\n\n- three')

    expect(marked(container, 'insert')).toEqual(['three'])
  })

  it('marks only the content of a row added to a table', () => {
    const container = renderDiff('| Name |\n| --- |\n| a |', '| Name |\n| --- |\n| a |\n| b |')

    expect(marked(container, 'insert')).toEqual(['b'])
  })

  it('pairs footnotes by label, so removing one does not diff it against the next', () => {
    const container = renderDiff('A[^a] B[^b]\n\n[^a]: Alpha\n[^b]: Beta', 'A B[^b]\n\n[^b]: Beta')

    expect(marked(container, 'delete').join(' ')).toContain('Alpha')
    expect(marked(container, 'insert').join(' ')).not.toContain('Beta')
  })

  it('does not repeat ids when a heading is replaced', () => {
    const container = renderDiff('## Title', '### Title')
    const ids = [...container.querySelectorAll('[id]')].map((element) => element.id)

    expect(ids).toHaveLength(1)
    expect(container.querySelector('[data-diff-operation="insert"] h3')?.id).toBe(ids[0])
  })

  it('replaces a changed code block', () => {
    const container = renderDiff('```\nold()\n```', '```\nnew()\n```')

    expect(container.querySelector('[data-diff-operation="delete"] pre')?.textContent).toContain('old()')
    expect(container.querySelector('[data-diff-operation="insert"] pre')?.textContent).toContain('new()')
  })

  it('diffs link text in place and replaces a link whose target changes', () => {
    const text = renderDiff('[old](https://example.com)', '[new](https://example.com)')
    expect(text.querySelectorAll('a')).toHaveLength(1)

    const target = renderDiff('[link](https://example.com/a)', '[link](https://example.com/b)')
    expect(target.querySelector('[data-diff-operation="delete"] a')?.getAttribute('href')).toBe('https://example.com/a')
    expect(target.querySelector('[data-diff-operation="insert"] a')?.getAttribute('href')).toBe('https://example.com/b')
  })

  it('diffs table cells in place', () => {
    const container = renderDiff(
      '| Name | Score |\n| --- | ---: |\n| a | 1 |',
      '| Name | Score |\n| --- | ---: |\n| a | 2 |',
    )

    expect(container.querySelectorAll('table')).toHaveLength(1)
    expect(container.querySelector('td [data-diff-operation="insert"]')?.textContent).toContain('2')
    expect(container.querySelector<HTMLElement>('td:last-child')?.style.textAlign).toBe('right')
  })

  it('matches table columns by header when a column is added', () => {
    const container = renderDiff('| Name |\n| --- |\n| a |', '| Name | Score |\n| --- | --- |\n| a | 1 |')

    expect(container.querySelector('th [data-diff-operation="insert"]')?.textContent).toContain('Score')
    expect(container.querySelector('th:first-child [data-diff-operation]')).toBeNull()
  })

  it('shows a changed image as a side-by-side replacement', () => {
    const container = renderDiff('![chart](https://example.com/a.png)', '![chart](https://example.com/b.png)')
    const comparison = container.querySelector('[data-diff-media-comparison="image"]')

    expect(comparison?.querySelector('[data-diff-operation="delete"] img')?.getAttribute('src')).toBe(
      'https://example.com/a.png',
    )
    expect(comparison?.querySelector('[data-diff-operation="insert"] img')?.getAttribute('src')).toBe(
      'https://example.com/b.png',
    )
  })

  it('diffs footnote text and keeps references pointing at it', () => {
    const container = renderDiff('Text[^1]\n\n[^1]: Old note', 'Text[^1]\n\n[^1]: New note')
    const reference = container.querySelector<HTMLAnchorElement>('sup a')
    const target = reference?.getAttribute('href')?.slice(1)

    expect(marked(container, 'delete')).toContain('Old')
    expect(marked(container, 'insert')).toContain('New')
    expect(target && container.querySelector(`[id="${target}"]`)?.textContent).toContain('note')
  })

  it('gives each diff its own footnote ids', () => {
    const container = render(
      <ThemeProvider theme={lightTheme}>
        <InlineMarkdownDiff from={'A[^1]\n\n[^1]: one'} to={'A[^1]\n\n[^1]: two'} />
        <InlineMarkdownDiff from={'B[^1]\n\n[^1]: one'} to={'B[^1]\n\n[^1]: three'} />
      </ThemeProvider>,
    ).container
    const targets = [...container.querySelectorAll('sup a')].map((link) => link.getAttribute('href'))

    expect(new Set(targets).size).toBe(2)
  })

  it('removes unsafe link targets', () => {
    const container = renderDiff('[link](https://example.com)', '[link](javascript:alert(1))')

    expect(container.innerHTML).not.toContain('javascript:')
  })

  describe('raw HTML', () => {
    it('shows a changed HTML image as a media replacement', () => {
      const container = renderDiff('<img src="/old.png" alt="Old">', '<img src="/new.png" alt="New">')

      expect(container.querySelector('[data-diff-media-comparison="image"]')).not.toBeNull()
    })

    it('shows a change to an HTML attribute only as a replacement', () => {
      const container = renderDiff('<div title="Old meaning">ML</div>', '<div title="New meaning">ML</div>')

      expect(container.querySelector('del div[title]')?.getAttribute('title')).toBe('Old meaning')
      expect(container.querySelector('ins div[title]')?.getAttribute('title')).toBe('New meaning')
    })

    it.each([
      [
        'without a header',
        '<table><tr><td>x</td><td>1</td></tr></table>',
        '<table><tr><td>x</td><td>2</td></tr></table>',
      ],
      [
        'with a footer',
        '<table><thead><tr><th>h</th></tr></thead><tbody><tr><td>a</td></tr></tbody><tfoot><tr><td>Total 1</td></tr></tfoot></table>',
        '<table><thead><tr><th>h</th></tr></thead><tbody><tr><td>a</td></tr></tbody><tfoot><tr><td>Total 2</td></tr></tfoot></table>',
      ],
    ])('shows a changed HTML table %s as a replacement, keeping every cell', (_name, from, to) => {
      const container = renderDiff(from, to)

      expect(container.querySelector('del table')?.textContent).toMatch(/1/)
      expect(container.querySelector('ins table')?.textContent).toMatch(/2/)
    })

    it('renders unchanged HTML once without diff marks', () => {
      const details = '<details><summary>Notes</summary>Same</details>'
      const container = renderDiff(`Before\n\n${details}`, `After\n\n${details}`)
      const rendered = container.querySelectorAll('details')

      expect(rendered).toHaveLength(1)
      expect(rendered[0].closest('ins, del')).toBeNull()
    })

    it('ignores a change to an HTML comment only', () => {
      const container = renderDiff('Text <!-- old note -->', 'Text <!-- new note -->')

      expect(container.querySelector('ins, del')).toBeNull()
      expect(container.textContent).not.toMatch(/note/)
    })

    it('diffs text inside details in place', () => {
      const container = renderDiff(
        '<details>\n<summary>Notes</summary>\n\nold text\n</details>',
        '<details>\n<summary>Notes</summary>\n\nnew text\n</details>',
      )
      const details = container.querySelectorAll('details')

      expect(details).toHaveLength(1)
      expect(details[0].querySelector('summary')?.textContent).toBe('Notes')
      expect(details[0].querySelector('del[data-diff-operation="delete"]')?.textContent).toMatch(/old/)
      expect(details[0].querySelector('ins[data-diff-operation="insert"]')?.textContent).toMatch(/new/)
    })
  })
})
