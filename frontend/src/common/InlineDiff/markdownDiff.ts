import { type Element } from 'hast'
import { alignSequence, diffText } from 'src/common/InlineDiff/diffEngine'
import { alignByKey, alignByPosition, alignKeyedRows, type IndexPair } from 'src/common/InlineDiff/rowAlignment'
import { getMediaKind, type MarkdownNode } from 'utils/markdownUtils'

export type ListItemDiff = { node: Element; entries: RichDiff[] }

export type RichDiff =
  | { kind: 'equal'; node: MarkdownNode }
  | { kind: 'insert'; node: MarkdownNode }
  | { kind: 'delete'; node: MarkdownNode }
  | { kind: 'text'; chunks: ReturnType<typeof diffText> }
  | { kind: 'container'; node: Element; children: RichDiff[] }
  | { kind: 'list'; node: Element; items: ListItemDiff[] }
  | { kind: 'table'; node: Element; align: TableAlignment[]; header: RichDiff[][]; cells: RichDiff[][][] }
  | { kind: 'replace'; from: MarkdownNode; to: MarkdownNode }

type TableAlignment = string | undefined

type Cell = MarkdownNode[]

type Table = { header: Cell[]; align: TableAlignment[]; rows: Cell[][] }

// Replaced as a whole rather than diffed inside: code blocks, media and elements without content
const NOT_DIFFABLE_TAGS = new Set(['pre', 'img', 'br', 'hr', 'input'])

function isElement(node: MarkdownNode, ...tagNames: string[]): node is Element {
  return node.type === 'element' && (tagNames.length === 0 || tagNames.includes(node.tagName))
}

function isWhitespace(node: MarkdownNode): boolean {
  return node.type === 'text' && node.value.trim() === ''
}

function isLayoutOnlyNode(node: MarkdownNode): boolean {
  return isWhitespace(node) || isElement(node, 'br', 'hr')
}

/** Converts a node to JSON without the source positions, which differ even when the content is the same. */
function toKey(value: unknown): string {
  return JSON.stringify(value, (key, nested) => (key === 'position' ? undefined : nested))
}

function identical(from: MarkdownNode | MarkdownNode[], to: MarkdownNode | MarkdownNode[]): boolean {
  return toKey(from) === toKey(to)
}

/** Nodes of the same kind are aligned with each other, then diffed or replaced. */
function nodeKind(node: MarkdownNode): string {
  // Images pair up regardless of source, so a changed image is shown as a replacement
  const mediaKind = getMediaKind(node)
  if (mediaKind) {
    return `media:${mediaKind}`
  }

  if (node.type === 'text') {
    return isWhitespace(node) ? 'whitespace' : 'text'
  }

  if (node.type !== 'element') {
    return node.type
  }

  // Attributes such as a link target, list start or heading level must match. Ids are left out, as headings take
  // theirs from their text, so a heading whose text changes can still be diffed in place.
  const { id: _id, ...properties } = node.properties
  return `${node.tagName}:${toKey(properties)}`
}

function canAlign(from: MarkdownNode, to: MarkdownNode): boolean {
  return nodeKind(from) === nodeKind(to)
}

function withoutWhitespace(nodes: MarkdownNode[]): MarkdownNode[] {
  return nodes.filter((node) => !isWhitespace(node))
}

function canAlignListItem(from: Element, to: Element): boolean {
  const fromChildren = withoutWhitespace(from.children)
  const toChildren = withoutWhitespace(to.children)

  return (
    fromChildren.some((fromNode) => toChildren.some((toNode) => canAlign(fromNode, toNode))) ||
    identical(fromChildren, toChildren)
  )
}

function listItems(list: Element): Element[] {
  return list.children.filter((node): node is Element => isElement(node, 'li'))
}

function diffListItems(from: Element, to: Element): ListItemDiff[] {
  return alignSequence(listItems(from), listItems(to), canAlignListItem).map((edit) => {
    if (edit.operation === 'insert') {
      return { node: edit.to, entries: edit.to.children.map((node) => ({ kind: 'insert' as const, node })) }
    }

    if (edit.operation === 'delete') {
      return { node: edit.from, entries: edit.from.children.map((node) => ({ kind: 'delete' as const, node })) }
    }

    return { node: edit.to, entries: diffMarkdown(edit.from.children, edit.to.children) }
  })
}

function childElements(node: Element, tagName: string): Element[] {
  return node.children.filter((child): child is Element => isElement(child, tagName))
}

/** Reads a GFM table, which always has a header row in a `thead` and any other rows in a `tbody`. */
function readTable(table: Element): Table {
  const [headerRow] = childElements(table, 'thead').flatMap((head) => childElements(head, 'tr'))
  const headerCells = headerRow ? childElements(headerRow, 'th') : []
  const rows = childElements(table, 'tbody').flatMap((body) => childElements(body, 'tr'))

  return {
    header: headerCells.map((cell) => cell.children),
    align: headerCells.map((cell) => (typeof cell.properties.align === 'string' ? cell.properties.align : undefined)),
    rows: rows.map((row) => childElements(row, 'td').map((cell) => cell.children)),
  }
}

function cellKey(cell: Cell | undefined): string {
  return toKey(cell ?? []).toLowerCase()
}

function sharesCell(from: Cell[], to: Cell[]): boolean {
  const emptyKey = cellKey([])
  const fromKeys = new Set(from.map(cellKey))

  return to.map(cellKey).some((key) => key !== emptyKey && fromKeys.has(key))
}

/** Columns are matched by header. Returns undefined when the tables share no columns and cannot be compared. */
function alignColumns(from: Table, to: Table): IndexPair[] | undefined {
  const getColumn = (table: Table, index: number) => table.rows.map((row) => row[index])
  const columns = alignByKey(from.header.map(cellKey), to.header.map(cellKey), (fromIndex, toIndex) =>
    sharesCell(getColumn(from, fromIndex), getColumn(to, toIndex)),
  )

  if (columns.some((column) => column.from !== undefined && column.to !== undefined)) {
    return columns
  }

  return from.header.length === to.header.length ? alignByPosition(from.header.length, to.header.length) : undefined
}

/** Rows are matched by their first cell when it uniquely identifies each row, otherwise by position. */
function alignRows(from: Table, to: Table): IndexPair[] {
  return alignKeyedRows(
    from.rows.map((row) => cellKey(row[0])),
    to.rows.map((row) => cellKey(row[0])),
    (fromIndex, toIndex) => sharesCell(from.rows[fromIndex], to.rows[toIndex]),
  )
}

function diffTableCell(from: Cell | undefined, to: Cell | undefined): RichDiff[] {
  if (!from) {
    return (to ?? []).map((node) => ({ kind: 'insert', node }))
  }

  if (!to) {
    return from.map((node) => ({ kind: 'delete', node }))
  }

  return diffMarkdown(from, to)
}

function diffTable(fromNode: Element, toNode: Element): RichDiff | undefined {
  const from = readTable(fromNode)
  const to = readTable(toNode)
  const columns = alignColumns(from, to)

  if (!columns) {
    return undefined
  }

  const getCell = (rows: Cell[][], row: number | undefined, column: number | undefined) =>
    row === undefined || column === undefined ? undefined : rows[row]?.[column]

  return {
    kind: 'table',
    node: toNode,
    align: columns.map((column) => (column.to === undefined ? from.align[column.from!] : to.align[column.to])),
    header: columns.map((column) =>
      diffTableCell(
        column.from === undefined ? undefined : from.header[column.from],
        column.to === undefined ? undefined : to.header[column.to],
      ),
    ),
    cells: alignRows(from, to).map((row) =>
      columns.map((column) =>
        diffTableCell(getCell(from.rows, row.from, column.from), getCell(to.rows, row.to, column.to)),
      ),
    ),
  }
}

/** Returns the children of containers whose content can be diffed in place, keeping the container itself. */
function diffableChildren(node: MarkdownNode): MarkdownNode[] | undefined {
  if (node.type !== 'element' || NOT_DIFFABLE_TAGS.has(node.tagName)) {
    return undefined
  }

  return node.children
}

export function diffMarkdown(from: MarkdownNode[], to: MarkdownNode[]): RichDiff[] {
  return alignSequence(from, to, canAlign).flatMap<RichDiff>((edit) => {
    if (edit.operation !== 'equal') {
      const node = edit.operation === 'insert' ? edit.to : edit.from
      return isLayoutOnlyNode(node) ? [] : [{ kind: edit.operation, node }]
    }

    if (identical(edit.from, edit.to)) {
      return [{ kind: 'equal', node: edit.to }]
    }

    if (edit.from.type === 'text' && edit.to.type === 'text') {
      return [{ kind: 'text', chunks: diffText(edit.from.value, edit.to.value) }]
    }

    if (isElement(edit.from, 'ul', 'ol') && isElement(edit.to, 'ul', 'ol')) {
      return [{ kind: 'list', node: edit.to, items: diffListItems(edit.from, edit.to) }]
    }

    if (isElement(edit.from, 'table') && isElement(edit.to, 'table')) {
      const table = diffTable(edit.from, edit.to)
      if (table) {
        return [table]
      }
    }

    const fromChildren = diffableChildren(edit.from)
    const toChildren = diffableChildren(edit.to)

    if (edit.to.type === 'element' && fromChildren && toChildren) {
      return [{ kind: 'container', node: edit.to, children: diffMarkdown(fromChildren, toChildren) }]
    }

    return [{ kind: 'replace', from: edit.from, to: edit.to }]
  })
}
