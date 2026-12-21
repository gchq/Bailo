import { type Request, type Response } from 'express'

import { AuditInfo } from '../../../connectors/audit/Base.js'
import audit from '../../../connectors/audit/index.js'
import metrics from '../../../connectors/metrics/index.js'
import { z } from '../../../lib/zod.js'
import { type DeploymentAssessmentSummary } from '../../../services/deploymentAssessment.js'
import { deploymentAssessmentSummarySchema, registerPath } from '../../../services/specification.js'
import { parse } from '../../../utils/validate.js'
import { getDeploymentAssessmentsSchema } from '../deploymentAssessment/getDeploymentAssessments.js'

// Same filters as the normal list so both endpoints stay in step
export const getDeploymentAssessmentMetricsSchema = getDeploymentAssessmentsSchema

registerPath(
  {
    method: 'get',
    path: '/api/v3/metrics/compliance/deployment-assessments',
    tags: ['metrics'],
    description: 'Retrieve all Deployment Assessments, including drafts, for compliance users.',
    schema: getDeploymentAssessmentMetricsSchema,
    responses: {
      200: {
        description: 'All Deployment Assessments.',
        content: {
          'application/json': {
            schema: z.object({ deploymentAssessments: z.array(deploymentAssessmentSummarySchema) }),
          },
        },
      },
    },
  },
  'v3',
)

interface GetDeploymentAssessmentMetricsResponse {
  deploymentAssessments: DeploymentAssessmentSummary[]
}

export const getDeploymentAssessmentMetrics = [
  async (req: Request, res: Response<GetDeploymentAssessmentMetricsResponse>): Promise<void> => {
    req.audit = AuditInfo.ViewMetric

    const { query } = parse(req, getDeploymentAssessmentMetricsSchema)

    const deploymentAssessments = await metrics.getDeploymentAssessmentMetrics(req.user, query)

    await audit.onViewMetric(req)

    res.json({ deploymentAssessments })
  },
]
