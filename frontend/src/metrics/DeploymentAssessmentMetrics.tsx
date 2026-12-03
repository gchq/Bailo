import { Container, Link, Stack, TableCell, Typography } from '@mui/material'
import { useGetDeploymentAssessments } from 'actions/deploymentAssessments'
import { useMemo } from 'react'
import renderQueryState from 'src/common/renderQueryState'
import UserDisplay from 'src/common/UserDisplay'
import { type CellRenderFunction, MetricsBreakdownTable } from 'src/metrics/components/MetricsBreakdownTable'
import { type DeploymentAssessmentSummary } from 'types/types'
import { formatDateStringWithMinutes } from 'utils/dateUtils'

const headers = ['Deployment Assessment ID', 'Name', 'Date Created', 'Deployment Risk Owner']

type DARowType = Pick<DeploymentAssessmentSummary, 'id' | 'name' | 'createdAt' | 'owner'>

const tableRowFormat: CellRenderFunction<DARowType>[] = [
  (row) => (
    <TableCell key={`${row.id}-id`} component='th' scope='row'>
      <Typography sx={{ maxWidth: '500px' }}>
        <Link
          href={`/deployment-assessments/${row.id}`}
          target='_blank'
          rel='noopener noreferrer'
          sx={{ wordBreak: 'break-word' }}
        >
          {row.id}
        </Link>
      </Typography>
    </TableCell>
  ),
  (row) => <TableCell key={`${row.id}-name`}>{row.name}</TableCell>,
  (row) => <TableCell key={`${row.id}-createdAt`}>{formatDateStringWithMinutes(row.createdAt)}</TableCell>,
  (row) => (
    <TableCell key={`${row.id}-owner`}>
      {row.owner && row.owner.length ? (
        row.owner.map((riskOwner) => <UserDisplay key={riskOwner} dn={riskOwner} />)
      ) : (
        <em>None</em>
      )}
    </TableCell>
  ),
]

export default function DeploymentAssessmentMetrics() {
  const { deploymentAssessments, isDeploymentAssessmentsLoading, isDeploymentAssessmentsError } =
    useGetDeploymentAssessments()

  const queryState = renderQueryState([isDeploymentAssessmentsError], isDeploymentAssessmentsLoading)

  const tableData: DARowType[] = useMemo(
    () =>
      (deploymentAssessments ?? []).map((da) => ({
        id: da.id,
        name: da.name,
        createdAt: da.createdAt,
        owner: da.owner,
      })),
    [deploymentAssessments],
  )

  if (queryState) {
    return queryState
  }
  return (
    <Container maxWidth='lg'>
      <Stack spacing={4} sx={{ mt: 2, mb: 4 }}>
        <MetricsBreakdownTable headers={headers} data={tableData} cellRenderFunctions={tableRowFormat} />
      </Stack>
    </Container>
  )
}
