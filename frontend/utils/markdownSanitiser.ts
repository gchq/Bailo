import createDOMPurify, { type DOMPurify } from 'dompurify'
import { type MarkdownToJSX, parser, RuleType, sanitizer as defaultUrlSanitiser } from 'markdown-to-jsx'
import { astToMarkdown } from 'markdown-to-jsx/markdown'

type ASTNode = MarkdownToJSX.ASTNode
type HtmlNode = MarkdownToJSX.HTMLNode | MarkdownToJSX.HTMLSelfClosingNode

const CLOBBER_PREFIX = 'user-content-'

// html-pipeline's allowlist (as used by GitLab), without h7, h8 and tt, plus video, audio, picture and source:
// https://github.com/gjtorikian/html-pipeline/blob/v2.12.3/lib/html/pipeline/sanitization_filter.rb
const ALLOWED_TAGS = [
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'br',
  'b',
  'i',
  'strong',
  'em',
  'a',
  'pre',
  'code',
  'img',
  'div',
  'ins',
  'del',
  'sup',
  'sub',
  'p',
  'ol',
  'ul',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'blockquote',
  'dl',
  'dt',
  'dd',
  'kbd',
  'q',
  'samp',
  'var',
  'hr',
  'ruby',
  'rt',
  'rp',
  'li',
  'tr',
  'td',
  'th',
  's',
  'strike',
  'summary',
  'details',
  'caption',
  'figure',
  'figcaption',
  'abbr',
  'bdo',
  'cite',
  'dfn',
  'mark',
  'small',
  'span',
  'time',
  'wbr',
  'video',
  'audio',
  'picture',
  'source',
]

// html-pipeline's global attributes, without form-only ones, plus `id` (prefixed like `name`)
const ALLOWED_GLOBAL_ATTRIBUTES = [
  'abbr',
  'align',
  'alt',
  'aria-describedby',
  'aria-hidden',
  'aria-label',
  'aria-labelledby',
  'axis',
  'border',
  'cellpadding',
  'cellspacing',
  'char',
  'charoff',
  'charset',
  'clear',
  'colspan',
  'color',
  'compact',
  'coords',
  'datetime',
  'dir',
  'frame',
  'headers',
  'height',
  'hreflang',
  'hspace',
  'id',
  'ismap',
  'lang',
  'media',
  'name',
  'nohref',
  'noshade',
  'nowrap',
  'open',
  'rel',
  'rev',
  'rows',
  'rowspan',
  'rules',
  'scope',
  'shape',
  'size',
  'span',
  'start',
  'summary',
  'tabindex',
  'target',
  'title',
  'type',
  'usemap',
  'valign',
  'vspace',
  'width',
  'itemprop',
]

const ALLOWED_ELEMENT_ATTRIBUTES: Record<string, string[]> = {
  a: ['href'],
  img: ['src', 'longdesc'],
  blockquote: ['cite'],
  del: ['cite'],
  ins: ['cite'],
  q: ['cite'],
  video: ['src', 'poster', 'controls', 'muted', 'loop', 'playsinline', 'preload'],
  audio: ['src', 'controls', 'muted', 'loop', 'preload'],
  source: ['src', 'srcset', 'type', 'media'],
}

const ELEMENT_ONLY_ATTRIBUTES = new Set(Object.values(ALLOWED_ELEMENT_ATTRIBUTES).flat())

const REMOVE_WITH_CONTENTS = new Set([
  'applet',
  'embed',
  'frame',
  'frameset',
  'head',
  'iframe',
  'math',
  'noembed',
  'noframes',
  'noscript',
  'object',
  'option',
  'plaintext',
  'script',
  'select',
  'style',
  'svg',
  'template',
  'textarea',
  'title',
  'xmp',
])

const LIST_TAGS = new Set(['ul', 'ol'])
const TABLE_PART_TAGS = new Set(['thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'caption'])

const BOOLEAN_ATTRIBUTES = new Set([
  'compact',
  'controls',
  'ismap',
  'loop',
  'muted',
  'nohref',
  'noshade',
  'nowrap',
  'open',
  'playsinline',
])

const ID_REFERENCE_ATTRIBUTES = new Set(['aria-describedby', 'aria-labelledby'])

const URL_ATTRIBUTES = new Set(['href', 'src', 'cite', 'longdesc', 'poster', 'srcset'])

const SCHEME_PATTERN = /^([a-z][a-z0-9+.-]*):/i
const SAFE_IMAGE_DATA_URL_PATTERN = /^data:image\/(png|jpeg|gif|webp)[;,]/i

// Browsers strip leading C0 controls and spaces, and remove tabs and newlines, before parsing a URL (the Unicode spaces
// are extra caution): https://url.spec.whatwg.org/#concept-basic-url-parser
// eslint-disable-next-line no-control-regex
const IGNORED_LEADING_URL_CHARACTERS = /^[\u0000-\u0020\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+/
const IGNORED_URL_CHARACTERS = /[\t\n\r]/g

export function isSafeMarkdownUrl(url: string, tag: string, attribute: string): boolean {
  const normalised = url.replace(IGNORED_LEADING_URL_CHARACTERS, '').replace(IGNORED_URL_CHARACTERS, '')
  const scheme = SCHEME_PATTERN.exec(normalised)?.[1]?.toLowerCase()

  if (!scheme) {
    return true
  }

  if (scheme === 'data') {
    return tag === 'img' && attribute === 'src' && SAFE_IMAGE_DATA_URL_PATTERN.test(normalised)
  }

  if (scheme === 'mailto') {
    return tag === 'a' && attribute === 'href'
  }

  return scheme === 'http' || scheme === 'https'
}

function isSafeSrcset(srcset: string, tag: string) {
  return srcset
    .split(',')
    .map((candidate) => candidate.trim().split(/\s+/)[0])
    .filter(Boolean)
    .every((url) => isSafeMarkdownUrl(url, tag, 'src'))
}

export function sanitiseMarkdownUrl(url: string, tag: string, attribute: string): string | null {
  const sanitised = defaultUrlSanitiser(url, tag, attribute)

  return sanitised !== null && isSafeMarkdownUrl(sanitised, tag, attribute) ? sanitised : null
}

function prefixId(value: string) {
  return value.startsWith(CLOBBER_PREFIX) ? value : `${CLOBBER_PREFIX}${value}`
}

let purifier: DOMPurify | undefined
let inertDocument: Document | undefined

function createPurifier(): DOMPurify | undefined {
  if (typeof window === 'undefined') {
    return undefined
  }

  // Own instance, so the hooks do not affect other uses of DOMPurify
  const instance = createDOMPurify(window)
  if (!instance.isSupported) {
    return undefined
  }

  instance.addHook('uponSanitizeAttribute', (node, data) => {
    const tag = node.nodeName.toLowerCase()
    const attribute = data.attrName

    if (ELEMENT_ONLY_ATTRIBUTES.has(attribute) && !ALLOWED_ELEMENT_ATTRIBUTES[tag]?.includes(attribute)) {
      data.keepAttr = false
      return
    }

    if (attribute === 'srcset' && !isSafeSrcset(data.attrValue, tag)) {
      data.keepAttr = false
      return
    }

    if (URL_ATTRIBUTES.has(attribute) && attribute !== 'srcset' && !isSafeMarkdownUrl(data.attrValue, tag, attribute)) {
      data.keepAttr = false
      return
    }

    // IDs are prefixed, so references must be too
    if (ID_REFERENCE_ATTRIBUTES.has(attribute)) {
      data.attrValue = data.attrValue.split(/\s+/).filter(Boolean).map(prefixId).join(' ')
    }
  })

  instance.addHook('afterSanitizeAttributes', (node) => {
    if (node.nodeType !== Node.ELEMENT_NODE || !(node instanceof Element)) {
      return
    }

    const tag = node.nodeName.toLowerCase()

    if (tag === 'a' && node.hasAttribute('href')) {
      node.setAttribute('rel', 'nofollow noopener noreferrer')
    }

    if (tag === 'video' || tag === 'audio') {
      node.setAttribute('controls', '')
      node.removeAttribute('autoplay')
    }
  })

  return instance
}

function getPurifier() {
  purifier ??= createPurifier()
  return purifier
}

function getInertDocument() {
  // Inert: elements here never load resources or run handlers (no browsing context)
  // https://dom.spec.whatwg.org/#dom-domimplementation-createhtmldocument
  inertDocument ??= window.document.implementation.createHTMLDocument('')
  return inertDocument
}

const PURIFY_CONFIG = {
  ALLOWED_TAGS,
  ALLOWED_ATTR: [...ALLOWED_GLOBAL_ATTRIBUTES, ...ELEMENT_ONLY_ATTRIBUTES],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
  SANITIZE_NAMED_PROPS: true,
}

const VOID_TAGS = new Set(['br', 'hr', 'img', 'source', 'wbr'])

// React warns about text nodes inside tables
const NO_TEXT_CHILDREN_TAGS = new Set(['table', 'thead', 'tbody', 'tfoot', 'tr'])

const BLANK_LINE = /\n[^\S\n]*\n/

type Context = {
  purify: DOMPurify | undefined
  inList: boolean
  inTable: boolean
}

function isHtmlNode(node: ASTNode): node is HtmlNode {
  return node.type === RuleType.htmlBlock || node.type === RuleType.htmlSelfClosing
}

function isAstNode(value: unknown): value is ASTNode {
  return typeof value === 'object' && value !== null && 'type' in value
}

function escapeHtmlText(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Parses text inside raw HTML as Markdown. Escaped first, so decoded entities such as `&lt;` stay text. */
function textToNodes(text: string, parentTag: string, context: Context): ASTNode[] {
  if (text.trim() === '') {
    return NO_TEXT_CHILDREN_TAGS.has(parentTag) ? [] : [{ type: RuleType.text, text }]
  }

  const escaped = escapeHtmlText(text)

  if (BLANK_LINE.test(text)) {
    return sanitiseNodes(parser(escaped, { tagfilter: false }), context)
  }

  // Parsing trims whitespace that separates text from neighbouring elements
  const leading = /^\s*/.exec(text)?.[0] ?? ''
  const trailing = /\s*$/.exec(text)?.[0] ?? ''
  return [
    ...(leading ? [{ type: RuleType.text, text: leading } as ASTNode] : []),
    ...sanitiseNodes(unwrapParagraphs(parser(escaped.trim(), { tagfilter: false })), context),
    ...(trailing ? [{ type: RuleType.text, text: trailing } as ASTNode] : []),
  ]
}

function unwrapParagraphs(nodes: ASTNode[]): ASTNode[] {
  return nodes.flatMap((node) => (node.type === RuleType.paragraph ? node.children : [node]))
}

function readAttributes(element: Element): Record<string, string | true> {
  const attrs: Record<string, string | true> = {}
  for (const { name, value } of Array.from(element.attributes)) {
    attrs[name] = value === '' && BOOLEAN_ATTRIBUTES.has(name) ? true : value
  }

  return attrs
}

function isAllowedHere(tag: string, context: Context) {
  if (tag === 'li') {
    return context.inList
  }

  return !TABLE_PART_TAGS.has(tag) || context.inTable
}

function domToNodes(node: Node, parentTag: string, context: Context): ASTNode[] {
  if (node.nodeType === Node.TEXT_NODE) {
    return textToNodes(node.textContent ?? '', parentTag, context)
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return []
  }

  const element = node as Element
  const tag = element.localName
  const childContext = {
    ...context,
    inList: context.inList || LIST_TAGS.has(tag),
    inTable: context.inTable || tag === 'table',
  }
  const children = Array.from(element.childNodes).flatMap((child) => domToNodes(child, tag, childContext))

  // As html-pipeline, unwrap list items and table parts outside a list or table
  if (!isAllowedHere(tag, context)) {
    return children
  }

  if (VOID_TAGS.has(tag)) {
    return [{ type: RuleType.htmlSelfClosing, tag, attrs: readAttributes(element) }]
  }

  return [{ type: RuleType.htmlBlock, tag, attrs: readAttributes(element), children }]
}

type RawSourceFields = { body: string; attrs: string }

/**
 * markdown-to-jsx renders raw HTML from internal source fields, not its sometimes-incomplete `children`. Their names
 * are minified, so find them from a sample. Without them, `astToMarkdown` drops text after a block's closing tag.
 */
function findRawSourceFields(): RawSourceFields | undefined {
  const [node] = parser('<div title="t">body</div>\nafter', { tagfilter: false })
  if (!node) {
    return undefined
  }

  const entries = Object.entries(node)
  const body = entries.find(([, value]) => value === 'body</div>\nafter')?.[0]
  const attrs = entries.find(([, value]) => typeof value === 'string' && value.trim() === 'title="t"')?.[0]

  return body && attrs ? { body, attrs } : undefined
}

const rawSourceFields = findRawSourceFields()

function htmlSource(node: HtmlNode): string {
  if (node.type === RuleType.htmlBlock && rawSourceFields) {
    const fields = node as unknown as Record<string, unknown>
    const body = fields[rawSourceFields.body]
    const attrs = fields[rawSourceFields.attrs]

    if (typeof body === 'string' && typeof attrs === 'string') {
      return `<${node.tag} ${attrs.trim()}>${body}`
    }
  }

  return astToMarkdown([node])
}

function sanitiseHtmlSource(source: string, context: Context): ASTNode[] {
  if (!context.purify) {
    return htmlSourceToText(source, context)
  }

  const clean = context.purify.sanitize(source, PURIFY_CONFIG)

  const template = getInertDocument().createElement('template')
  template.innerHTML = clean

  return Array.from(template.content.childNodes).flatMap((child) => domToNodes(child, '', context))
}

const REMOVE_WITH_CONTENTS_PATTERN = new RegExp(
  `<(${[...REMOVE_WITH_CONTENTS].join('|')})\\b[\\s\\S]*?(</\\1\\s*>|$)`,
  'gi',
)

/** Without a DOM, keep only the text. It is rendered as text, so a loose tag strip cannot produce markup. */
function htmlSourceToText(source: string, context: Context): ASTNode[] {
  const text = source
    .replace(/<!--[\s\S]*?(-->|$)/g, '')
    .replace(REMOVE_WITH_CONTENTS_PATTERN, '')
    .replace(/<[^>]*>?/g, '')

  return textToNodes(text, '', context)
}

function sanitiseValue(value: unknown, context: Context): unknown {
  if (!Array.isArray(value)) {
    return value
  }

  return value.flatMap((item) => {
    if (Array.isArray(item)) {
      return [sanitiseValue(item, context)]
    }

    return isAstNode(item) ? sanitiseNode(item, context) : [item]
  })
}

function sanitiseNode(node: ASTNode, context: Context): ASTNode[] {
  // A comment starting a line begins an HTML block, so the rest of the block is raw HTML too
  // https://spec.commonmark.org/0.31.2/#html-blocks
  if (node.type === RuleType.htmlComment) {
    return node.raw ? sanitiseHtmlSource(node.text, context) : []
  }

  if (isHtmlNode(node)) {
    return sanitiseHtmlSource(htmlSource(node), context)
  }

  const isList = node.type === RuleType.orderedList || node.type === RuleType.unorderedList
  const childContext = { ...context, inList: context.inList || isList }

  const sanitised: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(node)) {
    sanitised[key] = sanitiseValue(value, childContext)
  }

  return [sanitised as unknown as ASTNode]
}

function sanitiseNodes(nodes: ASTNode[], context: Context): ASTNode[] {
  return nodes.flatMap((node) => sanitiseNode(node, context))
}

/** With `html` false, raw HTML is reduced to its text, as on the server. */
export function sanitiseMarkdownAst(ast: ASTNode[], html = true): ASTNode[] {
  return sanitiseNodes(ast, { purify: html ? getPurifier() : undefined, inList: false, inTable: false })
}
