import { expect } from 'vitest'

// Elements that must never reach the page from user-supplied Markdown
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

// Classes added by MUI, Emotion and markdown-to-jsx (fenced code language) rather than by user content
const TRUSTED_CLASS_PATTERN = /^(Mui[A-Za-z]+-|css-|language-|lang-)/

// GFM table alignment is the only inline style Markdown itself produces
const TRUSTED_STYLE_PATTERN = /^\s*text-align:\s*(left|right|center)\s*;?\s*$/

const SAFE_URL_PATTERN = /^(https?:|mailto:|#|\/|\.{1,2}\/|[^:/?#]*(?:[/?#]|$))/i
const SAFE_IMAGE_DATA_URL_PATTERN = /^data:image\/(png|jpeg|gif|webp)[;,]/i

const LEADING_AND_TRAILING_IGNORED_CHARACTERS =
  // eslint-disable-next-line no-control-regex
  /^[\u0000-\u0020\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\u0000-\u0020]+$/g

const HEADING_ELEMENTS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6']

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

function isSafeUrl(element: Element, attribute: string, url: string) {
  // Browsers strip leading/trailing whitespace and control characters before resolving a URL
  const normalised = url.replace(LEADING_AND_TRAILING_IGNORED_CHARACTERS, '')

  if (SAFE_IMAGE_DATA_URL_PATTERN.test(normalised)) {
    return element.localName === 'img' && attribute === 'src'
  }

  return SAFE_URL_PATTERN.test(normalised)
}

function isClobberingName(value: string, view: Window) {
  return value in view || value in view.document
}

/**
 * Asserts that rendered Markdown contains nothing that could run script, phish, redirect or clobber page globals.
 * Pass `view` when the markup was parsed into a separate window, such as a JSDOM instance in a node environment.
 */
export function expectSafeHtml(container: Element, view: Window = window) {
  const problems: string[] = []

  for (const element of container.querySelectorAll('*')) {
    const tag = element.localName

    if (FORBIDDEN_ELEMENTS.includes(tag)) {
      problems.push(`forbidden element <${tag}>: ${describeElement(element)}`)
    }

    // Markdown task lists render read-only checkboxes; any other input is user HTML
    if (tag === 'input' && !(element.getAttribute('type') === 'checkbox' && element.hasAttribute('readonly'))) {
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
          if (!isSafeUrl(element, attribute, url)) {
            problems.push(`unsafe URL in ${name}="${url}": ${describeElement(element)}`)
          }
        }
      }

      // Heading IDs are slugs generated from Markdown headings, not user-supplied attributes
      const isGeneratedHeadingId = attribute === 'id' && HEADING_ELEMENTS.includes(tag)
      if ((attribute === 'id' || attribute === 'name') && !isGeneratedHeadingId && isClobberingName(value, view)) {
        problems.push(`DOM clobbering ${name}="${value}": ${describeElement(element)}`)
      }
    }
  }

  expect(problems).toEqual([])
}
