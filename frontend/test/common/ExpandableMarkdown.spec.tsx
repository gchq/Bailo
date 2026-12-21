import { ThemeProvider } from '@mui/material/styles'
import { fireEvent, render, screen } from '@testing-library/react'
import ExpandableMarkdown from 'src/common/ExpandableMarkdown'
import { lightTheme } from 'src/theme'
import { describe, expect, it } from 'vitest'

import { expectSafeHtml } from '../testUtils/expectSafeHtml'

const LONG_TEXT = 'a'.repeat(200)

function renderExpandable(markdown: string, maxLength = 20) {
  const { container } = render(
    <ThemeProvider theme={lightTheme}>
      <ExpandableMarkdown maxLength={maxLength}>{markdown}</ExpandableMarkdown>
    </ThemeProvider>,
  )

  return container
}

// Leaves out the Show more/less button, which is not user content
function markdownContent(container: Element) {
  const content = container.querySelector('button')?.previousElementSibling ?? container.firstElementChild
  if (!content) {
    throw new Error('ExpandableMarkdown rendered nothing')
  }

  return content
}

describe('ExpandableMarkdown', () => {
  it('shows short content in full without a button', () => {
    const container = renderExpandable('Short text')

    expect(container.textContent).toBe('Short text')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('truncates long content and expands and collapses it', () => {
    const text = `${'word '.repeat(10)}end`
    const container = renderExpandable(text)

    expect(container.textContent).not.toContain('end')
    expect(container.textContent).toContain('...')

    fireEvent.click(screen.getByRole('button', { name: 'Show more' }))
    expect(container.textContent).toContain('end')
    expect(container.textContent).not.toContain('...')

    fireEvent.click(screen.getByRole('button', { name: 'Show less' }))
    expect(container.textContent).not.toContain('end')
  })

  it('keeps the elements around the text it cuts', () => {
    const container = renderExpandable(`**${'bold '.repeat(9)}bold**\n\nhidden paragraph`)

    expect(container.querySelector('strong')?.textContent).toMatch(/^bold.*\.\.\.$/)
    expect(container.textContent).not.toContain('hidden')
  })

  it('drops footnote definitions from the preview', () => {
    const container = renderExpandable(`${'word '.repeat(10)}[^1]\n\n[^1]: The note`)

    expect(container.querySelector('section')).toBeNull()
  })

  it('drops footnote references from the preview, as their footnotes are not shown', () => {
    const container = renderExpandable(`Short[^1] ${'word '.repeat(10)}\n\n[^1]: The note`)

    expect(container.textContent).toContain('Short')
    expect(container.querySelector('a[data-footnote-ref]')).toBeNull()
  })

  it('does not prefix ids twice in the preview', () => {
    const container = renderExpandable(`# Title\n\n${'word '.repeat(10)}`)

    expect(container.querySelector('h1')?.id).toBe('user-content-title')
  })

  it('renders a truncated preview of unsafe HTML safely', () => {
    const container = renderExpandable(`<img src="x" onerror="alert(1)"><script>alert(1)</script>${LONG_TEXT}`)

    expectSafeHtml(markdownContent(container))
  })

  it('renders the full payload safely after expanding', () => {
    const container = renderExpandable(
      `<img src="x" onerror="alert(1)"><div style="position:fixed">x</div>${LONG_TEXT}`,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show more' }))

    expectSafeHtml(markdownContent(container))
  })

  it('keeps allowed HTML in the preview', () => {
    const container = renderExpandable(`<details><summary>Summary</summary>${LONG_TEXT}</details>`)

    expect(container.querySelector('details > summary')?.textContent).toBe('Summary')
  })

  it('does not prefix raw HTML ids twice in the preview', () => {
    const container = renderExpandable(`<div id="intro">${LONG_TEXT}</div>`)

    expect(container.querySelector('[id]')?.id).toBe('user-content-intro')
  })

  it('does not count removed HTML towards the preview length', () => {
    renderExpandable(`<script>${LONG_TEXT}</script>Short`)

    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull()
  })
})
