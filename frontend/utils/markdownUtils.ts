import { type Root } from 'hast'
import { type MarkdownToJSX, parser, RuleType } from 'markdown-to-jsx'
import remarkParse from 'remark-parse'
import remarkRehype from 'remark-rehype'
import { unified } from 'unified'
import { getPreviewLength, rehypePlugins, remarkPlugins, remarkRehypeOptions } from 'utils/markdownPlugins'

export type ASTNode = MarkdownToJSX.ASTNode

export type MarkdownAST = ASTNode[]

export const markdownParserOptions = { disableParsingRawHTML: true } as const

export function parseMarkdown(markdown: string): MarkdownAST {
  return parser(markdown, markdownParserOptions)
}

export type MediaKind = 'image'

export function getMediaKind(node: ASTNode): MediaKind | undefined {
  return node.type === RuleType.image ? 'image' : undefined
}

/** Parses Markdown into the same sanitised HTML tree that `MarkdownDisplay` renders. */
export function markdownToHast(markdown: string): Root {
  const processor = unified()
    .use(remarkParse)
    .use(remarkPlugins)
    .use(remarkRehype, remarkRehypeOptions)
    .use(rehypePlugins)

  return processor.runSync(processor.parse(markdown))
}

export function isMarkdownLongerThan(markdown: string, maxLength: number): boolean {
  return getPreviewLength(markdownToHast(markdown)) > Math.max(0, maxLength)
}
