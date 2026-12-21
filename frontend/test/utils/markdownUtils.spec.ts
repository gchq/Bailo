// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { isMarkdownLongerThan, markdownToHast } from '../../utils/markdownUtils'

describe('markdownToHast', () => {
  it('returns the sanitised tree with prefixed heading ids', () => {
    const [heading] = markdownToHast('# Title').children

    expect(heading).toMatchObject({ type: 'element', tagName: 'h1', properties: { id: 'user-content-title' } })
  })

  it('removes unsafe link targets', () => {
    const [paragraph] = markdownToHast('[link](javascript:alert(1))').children

    expect(paragraph).toMatchObject({ children: [{ tagName: 'a', properties: {} }] })
  })
})

describe('isMarkdownLongerThan', () => {
  it('is false for text within the limit', () => {
    expect(isMarkdownLongerThan('Short text', 20)).toBe(false)
  })

  it('is true for text over the limit', () => {
    expect(isMarkdownLongerThan('a'.repeat(21), 20)).toBe(true)
  })

  it('counts only visible text, not Markdown syntax or link targets', () => {
    expect(isMarkdownLongerThan(`**bold** [link](https://example.com/${'a'.repeat(100)})`, 15)).toBe(false)
  })

  it('does not count footnote definitions', () => {
    expect(isMarkdownLongerThan(`Text[^1]\n\n[^1]: ${'a'.repeat(100)}`, 20)).toBe(false)
  })

  it('does not count footnote references, which previews leave out', () => {
    // 'abc' plus the newline between blocks
    expect(isMarkdownLongerThan('abc[^1]\n\n[^1]: Note', 4)).toBe(false)
  })

  it('treats a negative limit as zero', () => {
    expect(isMarkdownLongerThan('a', -5)).toBe(true)
  })
})
