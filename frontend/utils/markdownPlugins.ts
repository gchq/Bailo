import { type Element, type Root, type RootContent } from 'hast'
import { truncate } from 'hast-util-truncate'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import rehypeSlug from 'rehype-slug'
import remarkGfm from 'remark-gfm'
import { type Options as RemarkRehypeOptions } from 'remark-rehype'
import { type PluggableList } from 'unified'

const defaultClobberPrefix = defaultSchema.clobberPrefix ?? 'user-content-'

// rehype-raw parses raw HTML. The sanitiser cleans it and prefixes ids, so none are prefixed here.
export const remarkRehypeOptions: RemarkRehypeOptions = { allowDangerousHtml: true, clobberPrefix: '' }

function prefixFragmentLinks(node: Root | RootContent, clobberPrefix: string) {
  if (node.type === 'element' && node.tagName === 'a') {
    prefixFragmentLink(node, clobberPrefix)
  }

  if ('children' in node) {
    node.children.forEach((child) => prefixFragmentLinks(child, clobberPrefix))
  }
}

function prefixFragmentLink(link: Element, clobberPrefix: string) {
  const href = link.properties.href
  if (typeof href === 'string' && href.startsWith('#') && !href.startsWith(`#${clobberPrefix}`)) {
    link.properties.href = `#${clobberPrefix}${href.slice(1)}`
  }
}

/** Prefixes `#fragment` links to match the ids the sanitiser prefixes. */
function rehypePrefixFragmentLinks({ clobberPrefix }: { clobberPrefix: string }) {
  return (tree: Root) => prefixFragmentLinks(tree, clobberPrefix)
}

export const remarkPlugins: PluggableList = [remarkGfm]

// Footnotes follow the content, so previews leave them out
function getFootnoteSections(tree: Root): RootContent[] {
  return tree.children.filter((node) => node.type === 'element' && node.properties.dataFootnotes !== undefined)
}

function countText(node: Root | RootContent, ignored: RootContent[]): number {
  if (node.type === 'text') {
    return node.value.length
  }

  if (!('children' in node)) {
    return 0
  }

  return node.children.reduce(
    (length, child) => (ignored.includes(child) ? length : length + countText(child, ignored)),
    0,
  )
}

function isFootnoteReference(node: RootContent): boolean {
  return (
    node.type === 'element' &&
    node.tagName === 'sup' &&
    node.children.some((child) => child.type === 'element' && child.properties.dataFootnoteRef !== undefined)
  )
}

function removeFootnoteReferences<Node extends Root | RootContent>(node: Node): Node {
  if (!('children' in node)) {
    return node
  }

  const children = node.children.filter((child) => !isFootnoteReference(child)).map(removeFootnoteReferences)
  return { ...node, children }
}

/** Counts text as `rehypeTruncate` does, so both agree on whether content is cut. */
export function getPreviewLength(tree: Root): number {
  const preview = removeFootnoteReferences(tree)
  return countText(preview, getFootnoteSections(preview))
}

type TruncateOptions = { maxLength: number }

/** Keeps the elements around the cut. Drops footnotes and references to them. */
function rehypeTruncate({ maxLength }: TruncateOptions) {
  return (tree: Root) => {
    const preview = removeFootnoteReferences(tree)
    return truncate(preview, { size: maxLength, ellipsis: '...', ignore: getFootnoteSections(preview) })
  }
}

type RehypePluginOptions = {
  /** Makes ids unique when content appears more than once on a page. */
  clobberPrefix?: string
  /** Truncates to this many characters of visible text. */
  maxLength?: number
}

export function getRehypePlugins({
  clobberPrefix = defaultClobberPrefix,
  maxLength,
}: RehypePluginOptions = {}): PluggableList {
  // Nothing that adds nodes or attributes may run after the sanitiser, and slugs run before it so they are prefixed:
  // https://github.com/rehypejs/rehype-sanitize#security
  const plugins: PluggableList = [
    rehypeRaw,
    rehypeSlug,
    [rehypeSanitize, { ...defaultSchema, clobberPrefix }],
    [rehypePrefixFragmentLinks, { clobberPrefix }],
  ]

  return maxLength === undefined ? plugins : [...plugins, [rehypeTruncate, { maxLength }]]
}
