import { type PieChartData } from 'src/metrics/components/MetricsPieChart'
import { type SchemaInterface } from 'types/types'
import { formatDateStringAsMonthAndYear, utcDate } from 'utils/dateUtils'

export const dateFormat = 'YYYY-MM'

/** Counts items per UTC creation month for every month from startMonth to endMonth (both 'YYYY-MM', inclusive). */
export function countByCreatedMonth(
  items: { createdAt: string }[],
  startMonth: string,
  endMonth: string,
): { month: string; label: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const item of items) {
    const month = utcDate(item.createdAt).format(dateFormat)
    counts.set(month, (counts.get(month) ?? 0) + 1)
  }
  const end = utcDate(endMonth)
  const result: { month: string; label: string; count: number }[] = []
  for (let current = utcDate(startMonth); !current.isAfter(end); current = current.add(1, 'month')) {
    const month = current.format(dateFormat)
    result.push({ month, label: formatDateStringAsMonthAndYear(month), count: counts.get(month) ?? 0 })
  }
  return result
}

export const filterSelectTypes = {
  ALL: 'All',
  NONE: 'none',
  UNSET: 'unset',
}

export const breakdownQueryTypes = ['byState', 'bySchema', 'totalEntries', 'withReleases', 'withAccessRequest'] as const
export type BreakdownQueryType = (typeof breakdownQueryTypes)[number]

export const filterIncludeTypes = {
  WITH: 'with',
  WITHOUT: 'without',
}

type ModelBreakdownRequest = {
  organisation: string
  state?: string
  schemaId?: string
  release?: string
  accessRequest?: string
}

export type EntriesFilterQuery = {
  organisation?: string
  state?: string
  schemaId?: string
  release?: string
  accessRequest?: string
  startMonth?: string
  endMonth?: string
}

type BreakdownContext = {
  organisation: string
  schemas: SchemaInterface[]
}

function resolveSchemaId(schemaName: string, schemas: SchemaInterface[]): string {
  return schemas.find((schema) => schema.name === schemaName)?.id ?? 'none'
}

function buildBreakdownQuery(
  type: BreakdownQueryType,
  value: string,
  context: BreakdownContext,
): ModelBreakdownRequest {
  switch (type) {
    case 'byState':
      return {
        organisation: context.organisation,
        state: value,
      }
    case 'bySchema':
      return {
        organisation: context.organisation,
        schemaId: resolveSchemaId(value, context.schemas),
      }
    case 'totalEntries':
      return {
        organisation: context.organisation,
      }
    case 'withReleases':
      return {
        organisation: context.organisation,
        release: filterIncludeTypes.WITH,
      }
    case 'withAccessRequest':
      return {
        organisation: context.organisation,
        accessRequest: filterIncludeTypes.WITH,
      }
    default: {
      const exhaustiveCheck: never = type
      throw new Error(`Unhandled breakdown type: ${exhaustiveCheck}`)
    }
  }
}

/**
 * Constructs the URL with any optional query parameters provided.
 */
export function buildEntriesHref(filters: EntriesFilterQuery): string {
  const params = new URLSearchParams()
  if (filters.organisation && filters.organisation !== 'All') {
    params.set('organisation', filters.organisation)
  }
  if (filters.state) {
    params.set('state', filters.state)
  }
  if (filters.schemaId) {
    params.set('schemaId', filters.schemaId)
  }
  if (filters.release) {
    params.set('release', filters.release)
  }
  if (filters.accessRequest) {
    params.set('accessRequest', filters.accessRequest)
  }
  if (filters.startMonth) {
    params.set('startMonth', filters.startMonth)
  }
  if (filters.endMonth) {
    params.set('endMonth', filters.endMonth)
  }
  const queryString = params.toString()
  return `/metrics?tab=entries${queryString ? `&${queryString}` : ''}`
}

/**
 * Builds a deep link to the Entries tab pre-filtered based on a chart or
 * stat-panel selection on the Overview page.
 */
export function buildEntriesTabHref(type: BreakdownQueryType, value: string, context: BreakdownContext): string {
  const request = buildBreakdownQuery(type, value, context)
  return buildEntriesHref({
    organisation: request.organisation,
    state: request.state,
    schemaId: request.schemaId,
    release: request.release,
    accessRequest: request.accessRequest,
  })
}

/**
 * Sort the pie chart data to ensure the 'None' count is always last.
 */
export function sortPieData<T extends PieChartData>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const aIsNone = a.label.toLowerCase() === 'none'
    const bIsNone = b.label.toLowerCase() === 'none'

    return Number(aIsNone) - Number(bIsNone)
  })
}

/**
 * Convert data into the format expected by the pie chart
 * utilising a specific colour for 'none' values.
 */
export function toPieData(items: { label: string; value: number }[], noneColour: string): PieChartData[] {
  return items.map(({ label, value }) => ({
    label,
    value,
    color: label.toLowerCase() === filterSelectTypes.NONE ? noneColour : undefined,
  }))
}
