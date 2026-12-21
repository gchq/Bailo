import { Box } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import { type Element } from 'hast'
import { type Options as JsxOptions, toJsxRuntime } from 'hast-util-to-jsx-runtime'
import { cloneElement, Fragment, isValidElement, type ReactNode, useId, useMemo } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'
import DiffMark, { DiffChunks, stackedDiffLayout, WholeValueDiff } from 'src/common/InlineDiff/DiffMark'
import { diffMarkdown, type RichDiff } from 'src/common/InlineDiff/markdownDiff'
import MarkdownDisplay, { createMarkdownComponents } from 'src/common/MarkdownDisplay'
import { getMarkdownNodes, getMediaKind, type MarkdownNode, markdownToHast } from 'utils/markdownUtils'

// Changes inside these are stacked rather than marked inline
const BLOCK_CONTAINER_TAGS = new Set(['blockquote', 'section', 'div', 'details', 'dl', 'dd', 'figure'])

function renderNode(node: MarkdownNode, options: JsxOptions): ReactNode {
  return toJsxRuntime(node, options)
}

function containsMediaChange(entries: RichDiff[]): boolean {
  return entries.some(
    (entry) =>
      (entry.kind === 'replace' && !!getMediaKind(entry.to)) ||
      ((entry.kind === 'insert' || entry.kind === 'delete') && !!getMediaKind(entry.node)),
  )
}

/** Renders the container element, then swaps in the diffed children. */
function renderContainer(node: Element, children: ReactNode, options: JsxOptions, entries: RichDiff[]): ReactNode {
  const element = renderNode({ ...node, children: [] }, options)

  if (!isValidElement<{ component?: string }>(element)) {
    return children
  }

  // Media comparisons are rendered as grids, which are not valid inside a <p>
  if (node.tagName === 'p' && containsMediaChange(entries)) {
    return cloneElement(element, { component: 'div' }, children)
  }

  return cloneElement(element, undefined, children)
}

function renderEntries(entries: RichDiff[], options: JsxOptions, inline: boolean): ReactNode {
  return entries.map((entry, index) => <Fragment key={index}>{renderRichDiff(entry, options, inline)}</Fragment>)
}

function renderList(entry: Extract<RichDiff, { kind: 'list' }>, options: JsxOptions): ReactNode {
  const items = entry.items.map((item, index) => (
    <Fragment key={index}>
      {renderContainer(item.node, renderEntries(item.entries, options, true), options, item.entries)}
    </Fragment>
  ))

  return renderContainer(entry.node, items, options, [])
}

function renderTable(entry: Extract<RichDiff, { kind: 'table' }>, options: JsxOptions): ReactNode {
  const textAlign = (index: number) => entry.align[index] as React.CSSProperties['textAlign']

  return (
    <Box sx={{ overflowX: 'auto' }}>
      <table>
        <thead>
          <tr>
            {entry.header.map((cell, index) => (
              <th key={index} style={{ textAlign: textAlign(index) }}>
                {renderEntries(cell, options, true)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {entry.cells.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} style={{ textAlign: textAlign(cellIndex) }}>
                  {renderEntries(cell, options, true)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Box>
  )
}

function withoutIds(node: MarkdownNode): MarkdownNode {
  if (node.type !== 'element') {
    return node
  }

  const { id: _id, name: _name, ...properties } = node.properties
  return { ...node, properties, children: node.children.map(withoutIds) }
}

function renderReplacement(replaced: MarkdownNode, to: MarkdownNode, options: JsxOptions, inline: boolean): ReactNode {
  const from = withoutIds(replaced)
  const media = getMediaKind(to)

  // nodeKind only pairs media of the same kind, so `from` is the same kind of media as `to`
  if (media) {
    return (
      <Box
        data-diff-media-comparison={media}
        sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 1 }}
      >
        <DiffMark operation='delete' media={media}>
          {renderNode(from, options)}
        </DiffMark>
        <DiffMark operation='insert' media={media}>
          {renderNode(to, options)}
        </DiffMark>
      </Box>
    )
  }

  const marks = (
    <>
      <DiffMark operation='delete' block={!inline}>
        {renderNode(from, options)}
      </DiffMark>
      <DiffMark operation='insert' block={!inline}>
        {renderNode(to, options)}
      </DiffMark>
    </>
  )

  return inline ? marks : <Box sx={stackedDiffLayout}>{marks}</Box>
}

function renderRichDiff(entry: RichDiff, options: JsxOptions, inline = false): ReactNode {
  switch (entry.kind) {
    case 'equal':
      return renderNode(entry.node, options)
    case 'insert':
    case 'delete': {
      const media = getMediaKind(entry.node)
      return (
        <DiffMark operation={entry.kind} block={!inline && !media} media={media}>
          {renderNode(entry.kind === 'delete' ? withoutIds(entry.node) : entry.node, options)}
        </DiffMark>
      )
    }
    case 'replace':
      return renderReplacement(entry.from, entry.to, options, inline)
    case 'text':
      return <DiffChunks chunks={entry.chunks} />
    case 'container': {
      const childrenAreInline = !BLOCK_CONTAINER_TAGS.has(entry.node.tagName)
      return renderContainer(
        entry.node,
        renderEntries(entry.children, options, childrenAreInline),
        options,
        entry.children,
      )
    }
    case 'list':
      return renderList(entry, options)
    case 'table':
      return renderTable(entry, options)
  }
}

function renderMarkdown(value: string) {
  return <MarkdownDisplay>{value}</MarkdownDisplay>
}

export type InlineMarkdownDiffProps = {
  from?: string
  to?: string
}

export default function InlineMarkdownDiff({ from = '', to = '' }: InlineMarkdownDiffProps) {
  const theme = useTheme()
  // Unique per field, so footnote links stay within this diff
  const clobberPrefix = `user-content-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}-`

  const result = useMemo(() => {
    if (from === to || !from || !to) {
      return undefined
    }

    // Matches react-markdown's options
    const options: JsxOptions = {
      Fragment,
      jsx,
      jsxs,
      components: createMarkdownComponents(theme) as JsxOptions['components'],
      ignoreInvalidStyle: true,
      passKeys: true,
      passNode: true,
    }

    const fromNodes = getMarkdownNodes(markdownToHast(from, { clobberPrefix }))
    const toNodes = getMarkdownNodes(markdownToHast(to, { clobberPrefix }))
    return { diff: diffMarkdown(fromNodes, toNodes), options }
  }, [from, to, theme, clobberPrefix])

  if (!result) {
    return <WholeValueDiff from={from} to={to} render={renderMarkdown} />
  }

  return (
    <Box data-diff-markdown sx={{ overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
      {renderEntries(result.diff, result.options, false)}
    </Box>
  )
}
