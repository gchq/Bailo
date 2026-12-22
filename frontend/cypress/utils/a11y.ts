export interface A11yRecord {
  page: string
  viewport: string
  rule: string
  impact: string
  criteria: string
  help: string
  helpUrl: string
  selector: string
  component: string
  dataTest: string
  html: string
  why: string
}

/** Turns axe tags such as `wcag143` into `WCAG 1.4.3`, or `best practice` when no criterion applies. */
export function wcagCriteria(tags: string[]) {
  const criteria = tags.flatMap((tag) => {
    const match = /^wcag(\d)(\d)(\d+)$/.exec(tag)
    return match ? [`${match[1]}.${match[2]}.${match[3]}`] : []
  })
  if (criteria.length > 0) {
    return `WCAG ${criteria.join(', ')}`
  }
  return tags.includes('best-practice') ? 'best practice' : tags.join(', ')
}

/** Removes the generated Emotion class names, which change between builds and are not in the source. */
export function cleanHtml(html: string, maxLength = 200) {
  const cleaned = html
    .replace(/\s*\bcss-[\w-]+/g, '')
    .replace(/ class="\s*"/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength)}...` : cleaned
}

/** Removes generated Emotion classes from an axe selector. The result is for reading and may match more than one element. */
export function cleanSelector(selector: string) {
  return selector
    .split(' > ')
    .map((part) => part.replace(/\.css-[\w-]+/g, ''))
    .filter((part) => part.length > 0)
    .join(' > ')
}

function indent(text: string, spaces: number) {
  return text.replace(/\n/g, `\n${' '.repeat(spaces)}`)
}

/** Formats violations on one page for terminal output. */
export function formatPageRecords(records: A11yRecord[]) {
  if (records.length === 0) {
    return ''
  }
  const { page, viewport } = records[0]
  const rules = [...new Set(records.map((record) => record.rule))]
  const lines = [
    `FAIL ${page} (${viewport}) - ${rules.length} rule${rules.length === 1 ? '' : 's'} broken, ${records.length} element${
      records.length === 1 ? '' : 's'
    }`,
  ]
  rules.forEach((rule) => {
    const ruleRecords = records.filter((record) => record.rule === rule)
    const { impact, criteria, help, helpUrl } = ruleRecords[0]
    lines.push('', `  ${rule} (${impact}, ${criteria}) - ${help}`, `  ${helpUrl}`)
    ruleRecords.forEach((record, index) => {
      lines.push(
        `    ${index + 1}. Component: ${record.component || '-'}`,
        `       data-test: ${record.dataTest || '-'}`,
        `       Selector:  ${record.selector}`,
        `       HTML:      ${record.html}`,
        `       Why:       ${indent(record.why, 11)}`,
      )
    })
  })
  return lines.join('\n')
}

/** One line per broken rule for the Cypress assertion message. */
export function summarisePageRecords(records: A11yRecord[]) {
  const byRule = new Map<string, Set<string>>()
  records.forEach(({ rule, component }) => {
    byRule.set(rule, (byRule.get(rule) ?? new Set()).add(component || 'unknown component'))
  })
  return [...byRule].map(([rule, components]) => `${rule} (${[...components].join(', ')})`).join('; ')
}
