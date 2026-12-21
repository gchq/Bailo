// @vitest-environment node
import { ThemeProvider } from '@mui/material/styles'
import { renderToString } from 'react-dom/server'
import MarkdownDisplay from 'src/common/MarkdownDisplay'
import { lightTheme } from 'src/theme'
import { describe, expect, it } from 'vitest'

function renderOnServer(markdown: string) {
  return renderToString(
    <ThemeProvider theme={lightTheme}>
      <MarkdownDisplay>{markdown}</MarkdownDisplay>
    </ThemeProvider>,
  )
}

describe('MarkdownDisplay on the server', () => {
  it('renders Markdown without a DOM', () => {
    const html = renderOnServer('# Title\n\nSome **bold** text')

    expect(html).toContain('id="user-content-title"')
    expect(html).toContain('<strong>bold</strong>')
  })

  it('sanitises link targets without a DOM', () => {
    const html = renderOnServer('[link](javascript:alert(1))')

    expect(html).not.toContain('javascript:')
  })
})
