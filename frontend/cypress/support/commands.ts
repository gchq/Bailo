/// <reference types="cypress" />
import type { ElementContext, NodeResult, Result } from 'axe-core'

import {
  type A11yRecord,
  cleanHtml,
  cleanSelector,
  formatPageRecords,
  summarisePageRecords,
  wcagCriteria,
} from '../utils/a11y'

// WCAG 2.2 levels A and AA only. Selecting by tag also runs `target-size` (2.5.8), which axe turns off by default.
const wcagLevels = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

interface Fiber {
  type: unknown
  return?: Fiber
  _debugOwner?: Fiber
  _debugStack?: Error
}

function fiberName(fiber?: Fiber) {
  const type = fiber?.type as { displayName?: string; name?: string; render?: { name?: string } } | string | undefined
  if (typeof type === 'string') {
    return type
  }
  return type?.displayName || type?.name || type?.render?.name || ''
}

/**
 * Finds the Bailo components that rendered an element, for example `Wrapper > TopNavigation > IconButton`.
 * shortcut: needs a React development build, which keeps `_debugStack` and component names. Production gives ''.
 */
function componentChain(element?: HTMLElement) {
  const fiberKey = element && Object.keys(element).find((key) => key.startsWith('__reactFiber$'))
  let fiber = fiberKey ? (element as unknown as Record<string, Fiber>)[fiberKey] : undefined
  // Elements written in Bailo source are created by `jsxDEV`. Library elements use `jsx`, `jsxs` or `createElement`.
  while (fiber && !fiber._debugStack?.stack?.split('\n')[1]?.includes('jsxDEV')) {
    fiber = fiber.return
  }
  // The element as written in Bailo source, then the components that rendered it
  const names: string[] = []
  for (let current = fiber; current && names.length < 3; current = current._debugOwner) {
    names.unshift(fiberName(current))
  }
  return names.join(' > ')
}

function toRecords(violations: Result[]): A11yRecord[] {
  return violations.flatMap((violation) =>
    violation.nodes.map((node: NodeResult) => {
      const view = node.element?.ownerDocument.defaultView
      return {
        page: view ? `${view.location.pathname}${view.location.search}` : '',
        viewport: view ? `${view.innerWidth}x${view.innerHeight}` : '',
        rule: violation.id,
        impact: violation.impact ?? '',
        criteria: wcagCriteria(violation.tags),
        help: violation.help,
        helpUrl: violation.helpUrl,
        selector: cleanSelector(node.target.join(' ')),
        component: componentChain(node.element),
        dataTest: node.element?.closest('[data-test]')?.getAttribute('data-test') ?? '',
        html: cleanHtml(node.html),
        why: node.failureSummary ?? '',
      }
    }),
  )
}

/**
 * Runs axe and prints each failing element with its component and selector.
 * Fails the test unless `skipFailures` is true. Yields the records.
 */
function checkA11yAndReport(context?: ElementContext, skipFailures = false) {
  let records: A11yRecord[] = []
  cy.checkA11y(
    context,
    // `elementRef` keeps the DOM element on each result, so the component and data-test can be found
    { elementRef: true, runOnly: { type: 'tag', values: wcagLevels } },
    (violations) => (records = toRecords(violations)),
    true,
  )
  return cy.then(() => {
    if (records.length > 0) {
      cy.task('log', formatPageRecords(records))
    }
    if (!skipFailures) {
      cy.then(() =>
        expect(records.length, `${records[0]?.page} has a11y violations: ${summarisePageRecords(records)}`).to.eq(0),
      )
    }
    return cy.wrap(records, { log: false })
  })
}

export { checkA11yAndReport }
