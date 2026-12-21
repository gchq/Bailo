import { type Element, type Root, type RootContent } from 'hast'
import { truncate } from 'hast-util-truncate'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import rehypeSlug from 'rehype-slug'
import remarkGfm from 'remark-gfm'
import { type Options as RemarkRehypeOptions } from 'remark-rehype'
import { type PluggableList } from 'unified'

const defaultClobberPrefix = defaultSchema.clobberPrefix ?? 'user-content-'

// Raw HTML is kept here so rehype-raw can parse it, and is then cleaned by the sanitiser.
// The sanitiser prefixes every id, so footnote ids are left unprefixed here to avoid prefixing them twice.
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

/** Points same-page links (e.g. `#intro`, footnotes) at the ids the sanitiser has prefixed. */
function rehypePrefixFragmentLinks({ clobberPrefix }: { clobberPrefix: string }) {
  return (tree: Root) => prefixFragmentLinks(tree, clobberPrefix)
}

export const remarkPlugins: PluggableList = [remarkGfm]

// GFM footnotes are listed after the content, so they are left out of previews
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

/** Counts text the same way as `rehypeTruncate`, so the two agree on whether content is cut short. */
export function getPreviewLength(tree: Root): number {
  const preview = removeFootnoteReferences(tree)
  return countText(preview, getFootnoteSections(preview))
}

type TruncateOptions = { maxLength: number }

/**
 * Cuts the sanitised tree down to `maxLength` characters of text, keeping the elements around it. Footnotes are left
 * out, so references to them are removed too.
 */
function rehypeTruncate({ maxLength }: TruncateOptions) {
  return (tree: Root) => {
    const preview = removeFootnoteReferences(tree)
    return truncate(preview, { size: maxLength, ellipsis: '...', ignore: getFootnoteSections(preview) })
  }
}

type RehypePluginOptions = {
  /** Prefix for ids, so content shown more than once on a page (e.g. in a diff) can have unique ids. */
  clobberPrefix?: string
  /** Shortens the content to this many characters of text. */
  maxLength?: number
}

export function getRehypePlugins({
  clobberPrefix = defaultClobberPrefix,
  maxLength,
}: RehypePluginOptions = {}): PluggableList {
  // Sanitising must run after every plugin that adds nodes or attributes, so its output is what is rendered.
  // rehype-raw turns raw HTML into elements first, and rehype-slug runs before sanitising so heading ids are prefixed
  // like every other id.
  const plugins: PluggableList = [
    rehypeRaw,
    rehypeSlug,
    [rehypeSanitize, { ...defaultSchema, clobberPrefix }],
    [rehypePrefixFragmentLinks, { clobberPrefix }],
  ]

  return maxLength === undefined ? plugins : [...plugins, [rehypeTruncate, { maxLength }]]
}
