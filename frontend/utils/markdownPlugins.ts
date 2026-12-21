import { type Element, type Root, type RootContent } from 'hast'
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
