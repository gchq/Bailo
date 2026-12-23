import { type ElementContent, type Root } from 'hast'
import remarkParse from 'remark-parse'
import remarkRehype from 'remark-rehype'
import { unified } from 'unified'
import { getPreviewLength, getRehypePlugins, remarkPlugins, remarkRehypeOptions } from 'utils/markdownPlugins'

export type MarkdownNode = ElementContent

type MarkdownToHastOptions = {
  /** Makes ids unique when content appears more than once on a page. */
  clobberPrefix?: string
}

/** Parses Markdown into the same sanitised HTML tree that `MarkdownDisplay` renders. */
export function markdownToHast(markdown: string, { clobberPrefix }: MarkdownToHastOptions = {}): Root {
  const processor = unified()
    .use(remarkParse)
    .use(remarkPlugins)
    .use(remarkRehype, remarkRehypeOptions)
    .use(getRehypePlugins({ clobberPrefix }))

  return processor.runSync(processor.parse(markdown))
}

/** Root children, narrowed to `MarkdownNode`. */
export function getMarkdownNodes(tree: Root): MarkdownNode[] {
  return tree.children.filter(
    (node): node is MarkdownNode => node.type === 'element' || node.type === 'text' || node.type === 'comment',
  )
}

export type MediaKind = 'image'

export function getMediaKind(node: MarkdownNode): MediaKind | undefined {
  return node.type === 'element' && node.tagName === 'img' ? 'image' : undefined
}

export function isMarkdownLongerThan(markdown: string, maxLength: number): boolean {
  return getPreviewLength(markdownToHast(markdown)) > Math.max(0, maxLength)
}
