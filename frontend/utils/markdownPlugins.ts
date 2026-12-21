import { type Element, type Root, type RootContent } from 'hast'
import { truncate } from 'hast-util-truncate'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import rehypeSlug from 'rehype-slug'
import remarkGfm from 'remark-gfm'
import { type Options as RemarkRehypeOptions } from 'remark-rehype'
import { type PluggableList } from 'unified'

const clobberPrefix = defaultSchema.clobberPrefix ?? 'user-content-'

// The sanitiser prefixes every id, so footnote ids are left unprefixed here to avoid prefixing them twice
export const remarkRehypeOptions: RemarkRehypeOptions = { clobberPrefix: '' }

function prefixFragmentLinks(node: Root | RootContent) {
  if (node.type === 'element' && node.tagName === 'a') {
    prefixFragmentLink(node)
  }

  if ('children' in node) {
    node.children.forEach(prefixFragmentLinks)
  }
}

function prefixFragmentLink(link: Element) {
  const href = link.properties.href
  if (typeof href === 'string' && href.startsWith('#') && !href.startsWith(`#${clobberPrefix}`)) {
    link.properties.href = `#${clobberPrefix}${href.slice(1)}`
  }
}

/** Points same-page links (e.g. `#intro`, footnotes) at the ids the sanitiser has prefixed. */
function rehypePrefixFragmentLinks() {
  return prefixFragmentLinks
}

export const remarkPlugins: PluggableList = [remarkGfm]

// Sanitising must run after every plugin that adds nodes or attributes, so its output is what is rendered.
// rehype-slug runs first so heading ids are prefixed like every other id.
export const rehypePlugins: PluggableList = [rehypeSlug, [rehypeSanitize, defaultSchema], rehypePrefixFragmentLinks]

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

/** Counts text the same way as `hast-util-truncate`, so the two agree on whether content is cut short. */
export function getPreviewLength(tree: Root): number {
  return countText(tree, getFootnoteSections(tree))
}

type TruncateOptions = { maxLength: number }

/** Cuts the sanitised tree down to `maxLength` characters of text, keeping the elements around it. */
function rehypeTruncate({ maxLength }: TruncateOptions) {
  return (tree: Root) => truncate(tree, { size: maxLength, ellipsis: '...', ignore: getFootnoteSections(tree) })
}

export function getRehypePlugins(maxLength?: number): PluggableList {
  return maxLength === undefined ? rehypePlugins : [...rehypePlugins, [rehypeTruncate, { maxLength }]]
}
