import { ThemeProvider } from '@mui/material/styles'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import InlineMarkdownDiff from '../../../src/common/InlineDiff/InlineMarkdownDiff'
import { lightTheme } from '../../../src/theme'
import { dompurifyPayloads } from '../../fixtures/sanitisation/dompurifyPayloads'
import { expectSafeHtml } from '../../testUtils/expectSafeHtml'

function renderDiff(from: string, to: string) {
  const { container } = render(
    <ThemeProvider theme={lightTheme}>
      <InlineMarkdownDiff from={from} to={to} />
    </ThemeProvider>,
  )

  return container
}

// Unchanged surrounding text keeps both sides non-empty and different, so the word-level diff path is used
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
      it.each([...bailoPayloads, ...dompurifyPayloads])('$title', ({ payload }) => {
        expectSafeHtml(renderDiff(from(payload), to(payload)))
      })
    })
  })

  it('renders safely when the whole value is added', () => {
    expectSafeHtml(renderDiff('', '<img src="x" onerror="alert(1)"><div style="position:fixed">x</div>'))
  })

  it('renders safely when the whole value is removed', () => {
    expectSafeHtml(renderDiff('<img src="x" onerror="alert(1)"><div style="position:fixed">x</div>', ''))
  })

  it('shows a changed video as a media replacement', () => {
    const container = renderDiff(
      'Demo\n\n<video src="/media/old.mp4"></video>',
      'Demo\n\n<video src="/media/new.mp4"></video>',
    )

    const comparison = container.querySelector('[data-diff-media-comparison="video"]')
    expect(comparison).not.toBeNull()
    expect(comparison?.querySelector('del video')?.getAttribute('src')).toBe('/media/old.mp4')
    expect(comparison?.querySelector('ins video')?.getAttribute('src')).toBe('/media/new.mp4')
  })

  it('shows a changed audio file as a media replacement', () => {
    const container = renderDiff('<audio src="/media/old.mp3"></audio>', '<audio src="/media/new.mp3"></audio>')

    expect(container.querySelector('[data-diff-media-comparison="audio"]')).not.toBeNull()
  })

  it('shows a changed HTML image as a media replacement', () => {
    const container = renderDiff('<img src="/old.png" alt="Old">', '<img src="/new.png" alt="New">')

    expect(container.querySelector('[data-diff-media-comparison="image"]')).not.toBeNull()
  })

  // Converting HTML back to Markdown drops it, so comparing serialised Markdown would hide attribute-only changes
  it('shows a change to an HTML attribute only', () => {
    const container = renderDiff('<abbr title="Old meaning">ML</abbr>', '<abbr title="New meaning">ML</abbr>')

    expect(container.querySelector('del abbr')?.getAttribute('title')).toBe('Old meaning')
    expect(container.querySelector('ins abbr')?.getAttribute('title')).toBe('New meaning')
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
