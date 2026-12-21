import { Router } from 'express'

import { generateV3SwaggerSpec } from '../../services/specification.js'
import { getImageByDigest } from '../v3/model/images/getImage.js'
import { deleteDeploymentAssessment } from './deploymentAssessment/deleteDeploymentAssessment.js'
import { getDeploymentAssessment } from './deploymentAssessment/getDeploymentAssessment.js'
import { getDeploymentAssessmentCurrentUserPermissions } from './deploymentAssessment/getDeploymentAssessmentCurrentUserPermissions.js'
import { getDeploymentAssessmentHtml } from './deploymentAssessment/getDeploymentAssessmentHtml.js'
import { getDeploymentAssessments } from './deploymentAssessment/getDeploymentAssessments.js'
import { patchDeploymentAssessment } from './deploymentAssessment/patchDeploymentAssessment.js'
import { postDeploymentAssessment } from './deploymentAssessment/postDeploymentAssessment.js'
import { postDeploymentAssessmentComment } from './deploymentAssessment/postDeploymentAssessmentComment.js'
import { getCurrentUser } from './entities/getCurrentUser.js'
import { getDeploymentAssessmentMetrics } from './metrics/getDeploymentAssessmentMetrics.js'
import { getEntryVolume } from './metrics/getEntryVolume.js'
import { getLifecycleComplianceMetrics } from './metrics/getLifecycleComplianceMetrics.js'
import { getModelBreakdown } from './metrics/getModelBreakdown.js'
import { getNoReleasesComplianceMetrics } from './metrics/getNoReleasesComplianceMetrics.js'
import { getRoleComplianceMetrics } from './metrics/getRoleComplianceMetrics.js'
import { getUnapprovedComplianceMetrics } from './metrics/getUnapprovedComplianceMetrics.js'
import { getUsageMetrics } from './metrics/getUsageMetrics.js'
import { getModelsSearch } from './model/getModelsSearch.js'
import { getLatestResponse } from './response/getLatestResponseForReview.js'
import { headReviews } from './review/headReviews.js'
import { postNotifyReviewer } from './review/postNotifyReviewer.js'
import { postReview } from './review/postReview.js'
import { postReviewResponse } from './review/postReviewResponse.js'
import { getServiceStatus } from './system/getServiceStatus.js'

const router = Router()

router.get('/api-docs/swagger.json', (req, res) => res.json(generateV3SwaggerSpec()))

router.get('/models/search', ...getModelsSearch)
router.get('/model/:modelId/image/:name/:tag/:digest', ...getImageByDigest)

router.get('/deployment-assessments', ...getDeploymentAssessments)
router.post('/deployment-assessments', ...postDeploymentAssessment)
router.get('/deployment-assessments/:deploymentAssessmentId', ...getDeploymentAssessment)
router.delete('/deployment-assessments/:deploymentAssessmentId', ...deleteDeploymentAssessment)
router.post('/deployment-assessments/:deploymentAssessmentId/comments', ...postDeploymentAssessmentComment)
router.get(
  '/deployment-assessments/:deploymentAssessmentId/permissions/mine',
  ...getDeploymentAssessmentCurrentUserPermissions,
)
router.patch('/deployment-assessments/:deploymentAssessmentId', ...patchDeploymentAssessment)
router.get('/deployment-assessments/:deploymentAssessmentId/html', ...getDeploymentAssessmentHtml)

router.get('/metrics/usage', ...getUsageMetrics)
router.get('/metrics/compliance/no-releases', ...getNoReleasesComplianceMetrics)
router.get('/metrics/compliance/unapproved', ...getUnapprovedComplianceMetrics)
router.get('/metrics/compliance/roles', ...getRoleComplianceMetrics)
router.get('/metrics/compliance/lifecycle', ...getLifecycleComplianceMetrics)
router.get('/metrics/compliance/deployment-assessments', ...getDeploymentAssessmentMetrics)
router.get('/metrics/entryVolume', ...getEntryVolume)
router.get('/metrics/breakdown', ...getModelBreakdown)

router.head('/reviews', ...headReviews)
router.post('/review/:reviewId/response', ...postReviewResponse)
router.post('/review/:modelId', ...postReview)
router.get('/review/:reviewId/responses/latest', ...getLatestResponse)
router.post('/review/:reviewId/notify', ...postNotifyReviewer)

router.get('/entities/me', ...getCurrentUser)

router.get('/system/services', ...getServiceStatus)

export default router
