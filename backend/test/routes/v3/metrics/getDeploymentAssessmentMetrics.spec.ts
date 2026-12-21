import { describe, expect, test, vi } from 'vitest'

import audit from '../../../../src/connectors/audit/__mocks__/index.js'
import { testGet } from '../../../testUtils/routes.js'

vi.mock('../../../../src/connectors/audit/index.js')

const mockMetricsConnector = vi.hoisted(() => ({
  getDeploymentAssessmentMetrics: vi.fn(),
}))

vi.mock('../../../../src/connectors/metrics/index.js', () => ({
  default: mockMetricsConnector,
}))

describe('routes > metrics > getDeploymentAssessmentMetrics', () => {
  test('200 > returns all deployment assessments', async () => {
    const deploymentAssessments = [{ id: 'da-1', name: 'DA', draft: true }]
    mockMetricsConnector.getDeploymentAssessmentMetrics.mockResolvedValueOnce(deploymentAssessments)

    const res = await testGet('/api/v3/metrics/compliance/deployment-assessments')

    expect(res.statusCode).toBe(200)
    expect(res.body).toStrictEqual({ deploymentAssessments })
    expect(mockMetricsConnector.getDeploymentAssessmentMetrics).toHaveBeenCalledWith(expect.anything(), {})
    expect(audit.onViewMetric).toHaveBeenCalled()
  })

  test('200 > passes filters to the connector', async () => {
    mockMetricsConnector.getDeploymentAssessmentMetrics.mockResolvedValueOnce([])

    const res = await testGet(
      '/api/v3/metrics/compliance/deployment-assessments?draft=false&schemaId=schema&modelIds=model-1&riskOwner=user:owner&createdBy=user:creator',
    )

    expect(res.statusCode).toBe(200)
    expect(mockMetricsConnector.getDeploymentAssessmentMetrics).toHaveBeenLastCalledWith(expect.anything(), {
      draft: false,
      schemaId: 'schema',
      modelIds: ['model-1'],
      riskOwner: 'user:owner',
      createdBy: 'user:creator',
    })
  })
})
