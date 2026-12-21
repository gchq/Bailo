import { ThemeProvider } from '@mui/material/styles'
import { fireEvent, render, screen } from '@testing-library/react'
import ExpandableMarkdown from 'src/common/ExpandableMarkdown'
import { lightTheme } from 'src/theme'
import { describe, expect, it } from 'vitest'

function renderExpandable(markdown: string, maxLength = 20) {
  const { container } = render(
    <ThemeProvider theme={lightTheme}>
      <ExpandableMarkdown maxLength={maxLength}>{markdown}</ExpandableMarkdown>
    </ThemeProvider>,
  )

  return container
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

  it('does not prefix ids twice in the preview', () => {
    const container = renderExpandable(`# Title\n\n${'word '.repeat(10)}`)

    expect(container.querySelector('h1')?.id).toBe('user-content-title')
  })
})
