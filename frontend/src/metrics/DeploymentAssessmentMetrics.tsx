import { Container, Stack, TableCell, Typography } from '@mui/material'
import { useGetDeploymentAssessmentMetrics } from 'actions/metrics'
import renderQueryState from 'src/common/renderQueryState'
import UserDisplay from 'src/common/UserDisplay'
import Link from 'src/Link'
import { type CellRenderFunction, MetricsBreakdownTable } from 'src/metrics/components/MetricsBreakdownTable'
import { type DeploymentAssessmentSummary } from 'types/types'
import { formatDateString } from 'utils/dateUtils'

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

  const queryState = renderQueryState([isDeploymentAssessmentMetricsError], isDeploymentAssessmentMetricsLoading)

  if (queryState) {
    return queryState
  }
  return (
    <Container maxWidth='lg'>
      <Stack spacing={4} sx={{ mt: 2, mb: 4 }}>
        <MetricsBreakdownTable
          headers={headers}
          data={deploymentAssessmentMetrics}
          cellRenderFunctions={tableRowFormat}
        />
      </Stack>
    </Container>
  )
}
