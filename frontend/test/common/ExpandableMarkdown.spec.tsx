import { ThemeProvider } from '@mui/material/styles'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import ExpandableMarkdown from '../../src/common/ExpandableMarkdown'
import { lightTheme } from '../../src/theme'
import { dompurifyPayloads } from '../fixtures/sanitisation/dompurifyPayloads'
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

// The "Show more" button is part of the component, so only the rendered Markdown is checked
function markdownContent(container: Element) {
  const content = container.querySelector('button')?.previousElementSibling ?? container.firstElementChild
  if (!content) {
    throw new Error('ExpandableMarkdown rendered nothing')
  }

  return content
}

describe('ExpandableMarkdown', () => {
  // The preview is rebuilt from the parsed AST, so it must not turn sanitised content back into unsafe HTML
  describe('renders truncated XSS payloads safely', () => {
    it.each(dompurifyPayloads)('$title', ({ payload }) => {
      const container = renderExpandable(`${payload}\n\n${LONG_TEXT}`)

      expectSafeHtml(markdownContent(container))
    })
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

    expect(markdownContent(container).querySelector('details > summary')?.textContent).toBe('Summary')
  })

  it('does not prefix ids twice in the preview', () => {
    const container = renderExpandable(`<div id="intro">${LONG_TEXT}</div>`)

    expect(markdownContent(container).querySelector('[id]')?.id).toBe('user-content-intro')
  })

  it('does not count hidden HTML towards the preview length', () => {
    renderExpandable(`<script>${LONG_TEXT}</script>Short`)

    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull()
  })
})
