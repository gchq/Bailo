import { JSDOM } from 'jsdom'
import { expect } from 'vitest'

const FORBIDDEN_ELEMENTS = [
  'applet',
  'base',
  'button',
  'dialog',
  'embed',
  'form',
  'frame',
  'frameset',
  'iframe',
  'link',
  'math',
  'meta',
  'noscript',
  'object',
  'option',
  'script',
  'select',
  'style',
  'svg',
  'template',
  'textarea',
]

const FORBIDDEN_ATTRIBUTES = ['srcdoc', 'formaction', 'action', 'xlink:href', 'background', 'dynsrc', 'lowsrc']

const URL_ATTRIBUTES = ['href', 'src', 'poster', 'cite', 'longdesc', 'srcset']

// Added by MUI, Emotion, fenced code blocks and GFM task lists and footnotes. rehype-sanitize's default schema also
// allows the GFM classes in raw HTML, where they only change styling.
const TRUSTED_CLASS_PATTERN =
  /^(Mui[A-Za-z]+-|css-|language-|task-list-item$|contains-task-list$|footnotes$|sr-only$|data-footnote-backref$)/

// GFM table alignment: https://github.github.com/gfm/#tables-extension-
const TRUSTED_STYLE_PATTERN = /^\s*text-align:\s*(left|right|center)\s*;?\s*$/

// The protocols rehype-sanitize's default schema allows, plus relative URLs
const SAFE_URL_PATTERN = /^(https?:|mailto:|xmpp:|ircs?:|#|\/|\.{1,2}\/|[^:/?#]*(?:[/?#]|$))/i

const LEADING_AND_TRAILING_IGNORED_CHARACTERS =
  // eslint-disable-next-line no-control-regex
  /^[\u0000-\u0020\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\u0000-\u0020]+$/g

function describeElement(element: Element) {
  return element.outerHTML.slice(0, 200)
}

function urlsFromAttribute(name: string, value: string) {
  if (name !== 'srcset') {
    return [value]
  }

  return value
    .split(',')
    .map((candidate) => candidate.trim().split(/\s+/)[0])
    .filter(Boolean)
}

function isSafeUrl(url: string) {
  return SAFE_URL_PATTERN.test(url.replace(LEADING_AND_TRAILING_IGNORED_CHARACTERS, ''))
}

// Named access adds a window property for each rendered id or name, so compare against an empty window:
// https://html.spec.whatwg.org/multipage/nav-history-apis.html#named-access-on-the-window-object
const pristineWindow = new JSDOM('').window

function isClobberingName(value: string) {
  return value in pristineWindow || value in pristineWindow.document
}

export function expectSafeHtml(container: Element) {
  const problems: string[] = []

  for (const element of container.querySelectorAll('*')) {
    const tag = element.localName

    if (FORBIDDEN_ELEMENTS.includes(tag)) {
      problems.push(`forbidden element <${tag}>: ${describeElement(element)}`)
    }

    // GFM task lists: https://github.github.com/gfm/#task-list-items-extension-
    if (tag === 'input' && !(element.getAttribute('type') === 'checkbox' && element.hasAttribute('disabled'))) {
      problems.push(`forbidden input: ${describeElement(element)}`)
    }

    for (const { name, value } of Array.from(element.attributes)) {
      const attribute = name.toLowerCase()

      if (attribute.startsWith('on')) {
        problems.push(`event handler ${name}: ${describeElement(element)}`)
      }

      if (FORBIDDEN_ATTRIBUTES.includes(attribute)) {
        problems.push(`forbidden attribute ${name}: ${describeElement(element)}`)
      }

      if (attribute === 'style' && !TRUSTED_STYLE_PATTERN.test(value)) {
        problems.push(`inline style "${value}": ${describeElement(element)}`)
      }

      if (attribute === 'class') {
        const untrusted = value.split(/\s+/).filter((token) => token && !TRUSTED_CLASS_PATTERN.test(token))
        if (untrusted.length > 0) {
          problems.push(`user class ${untrusted.join(' ')}: ${describeElement(element)}`)
        }
      }

      if (URL_ATTRIBUTES.includes(attribute)) {
        for (const url of urlsFromAttribute(attribute, value)) {
          if (!isSafeUrl(url)) {
            problems.push(`unsafe URL in ${name}="${url}": ${describeElement(element)}`)
          }
        }
      }

      if ((attribute === 'id' || attribute === 'name') && isClobberingName(value)) {
        problems.push(`DOM clobbering ${name}="${value}": ${describeElement(element)}`)
      }
    }
  }

  expect(problems).toEqual([])
}
