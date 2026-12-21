import dayjs, { type Dayjs } from '@dayjs'
import { Box, Button, Container, Stack, TableCell, Typography } from '@mui/material'
import { BarChart } from '@mui/x-charts/BarChart'
import { type DeploymentAssessmentMetricsFilters, useGetDeploymentAssessmentMetrics } from 'actions/metrics'
import { useGetSchemas } from 'actions/schema'
import { useState } from 'react'
import DeploymentModelFilter from 'src/common/DeploymentModelFilter'
import { dnToEntity } from 'src/common/EntityAutocomplete'
import EntityAutocompleteFilter from 'src/common/EntityAutocompleteFilter'
import { FilterMenuButton } from 'src/common/FilterMenuButton'
import renderQueryState from 'src/common/renderQueryState'
import UserDisplay from 'src/common/UserDisplay'
import Link from 'src/Link'
import { metricsBarChartStyle } from 'src/metrics/components/MetricsBarChart'
import { type CellRenderFunction, MetricsBreakdownTable } from 'src/metrics/components/MetricsBreakdownTable'
import { MonthlyUploadsSelector } from 'src/metrics/components/MonthlyUploadsSelector'
import { type DeploymentAssessmentSummary, SchemaKind } from 'types/types'
import { formatDateString } from 'utils/dateUtils'
import { countByCreatedMonth, dateFormat, filterSelectTypes } from 'utils/metricsUtils'

const headers = ['Name', 'Date Created', 'Deployment Risk Owner', 'Draft Status']

const statusOptions = [
  { value: filterSelectTypes.ALL, label: filterSelectTypes.ALL },
  { value: 'draft', label: 'Draft' },
  { value: 'published', label: 'Published' },
]

type DARowType = Pick<DeploymentAssessmentSummary, 'id' | 'draft' | 'name' | 'createdAt' | 'owner'>

const tableRowFormat: CellRenderFunction<DARowType>[] = [
  (row) => (
    <TableCell key={`${row.id}-id-name`} component='th' scope='row'>
      <Typography sx={{ maxWidth: '500px' }}>
        {row.draft ? (
          row.name
        ) : (
          <Link
            href={`/deployment-assessments/${row.id}`}
            target='_blank'
            rel='noopener noreferrer'
            sx={{ wordBreak: 'break-word' }}
          >
            {row.name}
          </Link>
        )}
      </Typography>
    </TableCell>
  ),
  (row) => <TableCell key={`${row.id}-createdAt`}>{formatDateString(row.createdAt)}</TableCell>,
  (row) => (
    <TableCell key={`${row.id}-owner`}>
      {row.owner?.length ? row.owner.map((riskOwner) => <UserDisplay key={riskOwner} dn={riskOwner} />) : <em>None</em>}
    </TableCell>
  ),
  (row) => <TableCell key={`${row.id}-draft`}>{row.draft ? 'Draft' : 'Published'}</TableCell>,
]

export default function DeploymentAssessmentMetrics() {
  // Local state, not useDeploymentAssessmentFilters: that hook writes to the /deployment-assessments URL
  const [filters, setFilters] = useState<DeploymentAssessmentMetricsFilters>({})
  const updateFilters = (updates: DeploymentAssessmentMetricsFilters) =>
    setFilters((current) => ({ ...current, ...updates }))
  const [createdAfter, setCreatedAfter] = useState<Dayjs | null>(dayjs().subtract(1, 'year'))
  const [createdBefore, setCreatedBefore] = useState<Dayjs | null>(dayjs())

  const dateFilters: DeploymentAssessmentMetricsFilters = {
    createdAfter: createdAfter?.startOf('month').format('YYYY-MM-DD'),
    createdBefore: createdBefore?.endOf('month').format('YYYY-MM-DD'),
  }
  const { deploymentAssessmentMetrics, isDeploymentAssessmentMetricsLoading, isDeploymentAssessmentMetricsError } =
    useGetDeploymentAssessmentMetrics({ ...filters, ...dateFilters })
  const { schemas, isSchemasLoading, isSchemasError } = useGetSchemas(SchemaKind.DEPLOYMENT_ASSESSMENT)

  const status = filters.draft === undefined ? filterSelectTypes.ALL : filters.draft ? 'draft' : 'published'
  const count = deploymentAssessmentMetrics.length
  const queryState = renderQueryState([isDeploymentAssessmentMetricsError, isSchemasError], isSchemasLoading)

  if (queryState) {
    return queryState
  }
  return (
    <Container maxWidth='lg'>
      <Stack spacing={4} sx={{ mt: 2, mb: 4 }}>
        <Stack spacing={2}>
          <MonthlyUploadsSelector
            title='Monthly deployment assessments between'
            startDate={createdAfter}
            endDate={createdBefore}
            onStartDateChange={setCreatedAfter}
            onEndDateChange={setCreatedBefore}
          />
          <BarChart
            dataset={countByCreatedMonth(
              deploymentAssessmentMetrics,
              (createdAfter ?? dayjs()).format(dateFormat),
              (createdBefore ?? dayjs()).format(dateFormat),
            )}
            xAxis={[{ dataKey: 'label' }]}
            series={[{ dataKey: 'count', label: 'Deployment assessments created' }]}
            axisHighlight={{ x: 'band' }}
            hideLegend
            sx={metricsBarChartStyle.sx}
            {...metricsBarChartStyle.config}
          />
        </Stack>
        <Stack spacing={2}>
          <Stack direction='row' spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
            <FilterMenuButton
              label='Status'
              options={statusOptions}
              selectedValue={status}
              onSelect={(value) =>
                updateFilters({ draft: value === filterSelectTypes.ALL ? undefined : value === 'draft' })
              }
            />
            <FilterMenuButton
              label='Schema'
              options={[
                { value: filterSelectTypes.ALL, label: filterSelectTypes.ALL },
                ...schemas.map((schema) => ({ value: schema.id, label: schema.name })),
              ]}
              selectedValue={filters.schemaId ?? filterSelectTypes.ALL}
              onSelect={(value) => updateFilters({ schemaId: value === filterSelectTypes.ALL ? undefined : value })}
            />
            <Box sx={{ width: { xs: '100%', sm: 340 } }}>
              <DeploymentModelFilter
                selectedModelIds={filters.modelIds ?? []}
                onChange={(modelIds) => updateFilters({ modelIds })}
              />
            </Box>
            <Box sx={{ width: { xs: '100%', sm: 260 } }}>
              <EntityAutocompleteFilter
                label='Deployment Risk Owner'
                value={filters.riskOwner}
                onChange={(riskOwner) => updateFilters({ riskOwner })}
                dataTest='deploymentAssessmentMetricsRiskOwnerFilter'
              />
            </Box>
            <Box sx={{ width: { xs: '100%', sm: 260 } }}>
              <EntityAutocompleteFilter
                label='Created by'
                value={filters.createdBy && `user:${filters.createdBy}`}
                onChange={(createdBy) => updateFilters({ createdBy: createdBy && dnToEntity(createdBy).id })}
                dataTest='deploymentAssessmentMetricsCreatedByFilter'
              />
            </Box>
            <Button
              disabled={Object.values(filters).every((value) => value === undefined || value?.length === 0)}
              onClick={() => setFilters({})}
            >
              Clear filters
            </Button>
          </Stack>
          <Typography variant='body2' color='text.secondary' aria-live='polite'>
            {isDeploymentAssessmentMetricsLoading
              ? 'Loading assessments…'
              : `${count} ${count === 1 ? 'assessment' : 'assessments'}`}
          </Typography>
          <MetricsBreakdownTable
            headers={headers}
            data={deploymentAssessmentMetrics}
            isLoading={isDeploymentAssessmentMetricsLoading}
            cellRenderFunctions={tableRowFormat}
          />
        </Stack>
      </Stack>
    </Container>
  )
}
