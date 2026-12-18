// Needs jsdom: DOMPurify requires a DOM
import { RuleType } from 'markdown-to-jsx'
import { describe, expect, it } from 'vitest'

import { type ASTNode, getMarkdownPreview, getMediaKind, parseMarkdown } from '../../utils/markdownUtils'

type HtmlNode = Extract<ASTNode, { type: typeof RuleType.htmlBlock | typeof RuleType.htmlSelfClosing }>

function isNode(value: unknown): value is ASTNode {
  return typeof value === 'object' && value !== null && 'type' in value
}

function allNodes(value: unknown): ASTNode[] {
  if (Array.isArray(value)) {
    return value.flatMap(allNodes)
  }

  if (!isNode(value)) {
    return []
  }

  return [value, ...Object.values(value).flatMap(allNodes)]
}

function htmlNodes(markdown: string): HtmlNode[] {
  return allNodes(parseMarkdown(markdown)).filter(
    (node): node is HtmlNode => node.type === RuleType.htmlBlock || node.type === RuleType.htmlSelfClosing,
  )
}

function textOf(markdown: string) {
  return allNodes(parseMarkdown(markdown))
    .map((node) => ('text' in node && typeof node.text === 'string' ? node.text : ''))
    .join('')
}

describe('parseMarkdown', () => {
  it('keeps text after the closing tag of an HTML block', () => {
    const text = allNodes(parseMarkdown('<div>body</div>\nafter'))
      .filter((node) => node.type === RuleType.text)
      .map((node) => node.text)
      .join('')

    expect(text).toContain('body')
    expect(text).toContain('after')
  })

  it('renders raw HTML as text when HTML is disabled', () => {
    const ast = parseMarkdown('<details><summary>More</summary><img src=x onerror=alert(1)></details>', {
      html: false,
    })

    expect(
      allNodes(ast).filter((node) => node.type === RuleType.htmlBlock || node.type === RuleType.htmlSelfClosing),
    ).toEqual([])
    expect(JSON.stringify(ast)).toContain('More')
    expect(JSON.stringify(ast)).not.toContain('onerror')
  })

  it('parses allowed raw HTML into HTML nodes', () => {
    const tags = htmlNodes('<details><summary>More</summary>Hidden</details>').map((node) => node.tag)

    expect(tags).toEqual(expect.arrayContaining(['details', 'summary']))
  })

  it('parses allowed inline HTML into HTML nodes', () => {
    expect(htmlNodes('H<sub>2</sub>O').map((node) => node.tag)).toEqual(['sub'])
  })

  it.each([
    ['script', '<script>alert(1)</script>'],
    ['style', '<style>body { display: none }</style>'],
    ['iframe', '<iframe src="https://evil.example"></iframe>'],
    ['form', '<form action="https://evil.example"><input name="password"></form>'],
  ])('removes %s nodes', (tag, markdown) => {
    expect(htmlNodes(markdown).map((node) => node.tag)).not.toContain(tag)
  })

  it.each([
    ['script', '<script>alert(1)</script>', 'alert(1)'],
    ['style', '<style>body { display: none }</style>', 'display'],
  ])('drops %s contents rather than showing them as text', (_tag, markdown, contents) => {
    expect(textOf(markdown)).not.toContain(contents)
  })

  it('removes event handlers from kept elements', () => {
    const [image] = htmlNodes('<img src="/a.png" alt="A" onerror="alert(1)">')

    expect(image?.tag).toBe('img')
    expect(Object.keys(image?.attrs ?? {}).map((name) => name.toLowerCase())).not.toContain('onerror')
  })

  it('removes style attributes from kept elements', () => {
    const [element] = htmlNodes('<div style="position:fixed">x</div>')

    expect(element?.tag).toBe('div')
    expect(element?.attrs ?? {}).not.toHaveProperty('style')
  })

  it('prefixes ids to prevent DOM clobbering', () => {
    const [element] = htmlNodes('<div id="__next">x</div>')

    expect(element?.attrs).toMatchObject({ id: 'user-content-__next' })
  })

  it.each([
    ['inline code', '`<script>alert(1)</script>`', RuleType.codeInline],
    ['fenced code', '```html\n<script>alert(1)</script>\n```', RuleType.codeBlock],
  ])('keeps HTML in %s as text', (_name, markdown, type) => {
    const [code] = allNodes(parseMarkdown(markdown)).filter((node) => node.type === type)

    expect(code && 'text' in code ? code.text : undefined).toBe('<script>alert(1)</script>')
  })

  it('removes HTML comments', () => {
    const types = allNodes(parseMarkdown('<!-- note -->visible')).map((node) => node.type)

    expect(types).not.toContain(RuleType.htmlComment)
  })

  it('returns the same AST for Markdown without HTML', () => {
    expect(parseMarkdown('# Title\n\nSome **bold** text')).toMatchObject([
      { type: RuleType.heading, level: 1 },
      { type: RuleType.paragraph },
    ])
  })
})

describe('getMediaKind', () => {
  it('identifies Markdown images', () => {
    const [image] = allNodes(parseMarkdown('![A](/a.png)')).filter((node) => node.type === RuleType.image)

    expect(getMediaKind(image)).toBe('image')
  })

  it.each([
    ['image', '<img src="/a.png" alt="A">'],
    ['video', '<video src="/a.mp4"></video>'],
    ['audio', '<audio src="/a.mp3"></audio>'],
  ])('identifies HTML %s', (kind, markdown) => {
    const [node] = htmlNodes(markdown)

    expect(node).toBeDefined()
    expect(getMediaKind(node)).toBe(kind)
  })

  it('does not treat other HTML as media', () => {
    const [node] = htmlNodes('<details>x</details>')

    expect(node).toBeDefined()
    expect(getMediaKind(node)).toBeUndefined()
  })
})

describe('getMarkdownPreview', () => {
  it('counts only the visible text of allowed HTML', () => {
    expect(getMarkdownPreview('H<sub>2</sub>O', 3)).toEqual({ markdown: 'H<sub>2</sub>O', truncated: false })
  })

  it('does not count script or style contents', () => {
    const markdown = `<script>${'x'.repeat(100)}</script><style>${'y'.repeat(100)}</style>Short`

    expect(getMarkdownPreview(markdown, 10).truncated).toBe(false)
  })

  it('keeps an allowed element when truncating inside it', () => {
    const preview = getMarkdownPreview(`<details><summary>Title</summary>${'a'.repeat(50)}</details>`, 20)

    expect(preview.truncated).toBe(true)
    expect(htmlNodes(preview.markdown).map((node) => node.tag)).toContain('details')
  })

  it('does not prefix ids twice when the preview is parsed again', () => {
    const preview = getMarkdownPreview(`<div id="intro">${'a'.repeat(50)}</div>`, 20)
    const [element] = htmlNodes(preview.markdown)

    expect(preview.truncated).toBe(true)
    expect(element?.attrs).toMatchObject({ id: 'user-content-intro' })
  })

  it('does not reintroduce removed HTML when truncating', () => {
    const preview = getMarkdownPreview(`<div onclick="alert(1)">${'a'.repeat(50)}</div>`, 20)

    expect(preview.truncated).toBe(true)
    expect(preview.markdown).not.toMatch(/onclick/i)
  })
})
