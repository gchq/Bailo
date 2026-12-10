import dayjs, { type Dayjs } from '@dayjs'
import { Container, Stack, TableCell, Typography } from '@mui/material'
import { BarChart } from '@mui/x-charts/BarChart'
import { useGetDeploymentAssessmentMetrics } from 'actions/metrics'
import { useState } from 'react'
import renderQueryState from 'src/common/renderQueryState'
import UserDisplay from 'src/common/UserDisplay'
import Link from 'src/Link'
import { metricsBarChartStyle } from 'src/metrics/components/MetricsBarChart'
import { type CellRenderFunction, MetricsBreakdownTable } from 'src/metrics/components/MetricsBreakdownTable'
import { MonthlyUploadsSelector } from 'src/metrics/components/MonthlyUploadsSelector'
import { type DeploymentAssessmentSummary } from 'types/types'
import { formatDateString } from 'utils/dateUtils'
import { countByCreatedMonth, dateFormat } from 'utils/metricsUtils'

const headers = ['Name', 'Date Created', 'Deployment Risk Owner', 'Draft Status']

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
  const { deploymentAssessmentMetrics, isDeploymentAssessmentMetricsLoading, isDeploymentAssessmentMetricsError } =
    useGetDeploymentAssessmentMetrics()
  const [startDate, setStartDate] = useState<Dayjs | null>(dayjs().subtract(1, 'year'))
  const [endDate, setEndDate] = useState<Dayjs | null>(dayjs())

  const queryState = renderQueryState([isDeploymentAssessmentMetricsError], isDeploymentAssessmentMetricsLoading)

  if (queryState) {
    return queryState
  }
  return (
    <Container maxWidth='lg'>
      <Stack spacing={4} sx={{ mt: 2, mb: 4 }}>
        <Stack spacing={2}>
          <MonthlyUploadsSelector
            title='Monthly deployment assessments between'
            startDate={startDate}
            endDate={endDate}
            onStartDateChange={setStartDate}
            onEndDateChange={setEndDate}
          />
          <BarChart
            dataset={countByCreatedMonth(
              deploymentAssessmentMetrics,
              (startDate ?? dayjs()).format(dateFormat),
              (endDate ?? dayjs()).format(dateFormat),
            )}
            xAxis={[{ dataKey: 'label' }]}
            series={[{ dataKey: 'count', label: 'Deployment assessments created' }]}
            axisHighlight={{ x: 'band' }}
            hideLegend
            sx={metricsBarChartStyle.sx}
            {...metricsBarChartStyle.config}
          />
        </Stack>
        <MetricsBreakdownTable
          headers={headers}
          data={deploymentAssessmentMetrics}
          cellRenderFunctions={tableRowFormat}
        />
      </Stack>
    </Container>
  )
}
