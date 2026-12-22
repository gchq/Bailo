import nodemailer, { type Transporter } from 'nodemailer'

import { createSesTransporter } from '../../clients/ses.js'
import authentication from '../../connectors/authentication/index.js'
import AccessRequestModel, { type AccessRequestDoc } from '../../models/AccessRequest.js'
import { type DeploymentAssessmentInterface } from '../../models/DeploymentAssessment.js'
import { type ModelInterface, SystemRoles } from '../../models/Model.js'
import ReleaseModel, { type ReleaseDoc } from '../../models/Release.js'
import { type ResponseInterface } from '../../models/Response.js'
import { type ReviewDoc, type ReviewInterface } from '../../models/Review.js'
import { type UserInterface } from '../../models/User.js'
import { ReviewKind } from '../../types/enums.js'
import { type ServiceCheck } from '../../types/types.js'
import config, { type TransportOption } from '../../utils/config.js'
import { toEntity } from '../../utils/entity.js'
import { BadReq, NotFound } from '../../utils/error.js'
import { entryKindForRedirect } from '../../utils/routerUtils.js'
import { resolveKindToUrl, toTitleCase } from '../../utils/string.js'
import log from '../log.js'
import { type BaseMirrorMetadata } from '../mirroredModel/importers/base.js'
import { getModelByIdNoAuth, getRoleEntities } from '../model.js'
import { checkAccessRequestsApproved } from '../response.js'
import { buildEmail, type EmailContent, type Info } from './emailBuilder.js'

const appBaseUrl = `${config.app.protocol}://${config.app.host}:${config.app.port}`
const transporter = await generateTransporter(config.smtp.transporter)
const LINE_BREAK = '<br />'

/**
 * Generates a Node Mailer Transporter.
 * This dictates how the email is sent - e.g directly using SMTP or via a dedicated email service.
 *
 * @param transportOption {TransportOption} the option to use depending on the environment
 * @returns the transporter to use
 */
async function generateTransporter(transportOption: TransportOption): Promise<Transporter> {
  if (transportOption === 'aws') {
    // If deployed to AWS then use AWS SES as our transport medium
    log.info('Generating transporter: Using AWS SES')
    return createSesTransporter()
  } else {
    // In all other environments simply use Node Mailers Simple Mail Protocol
    log.info('Generating transporter: Using SMTP')
    return nodemailer.createTransport({
      host: config.smtp.connection.host,
      port: config.smtp.connection.port,
      secure: config.smtp.connection.secure,
      auth: config.smtp.connection.auth,
      tls: config.smtp.connection.tls,
    })
  }
}

export async function verifyTransporter() {
  await transporter.verify()
}

export const emailServiceCheck = {
  id: 'email',
  name: 'Email',
  category: 'Notifications',
  isEnabled: () => config.smtp.enabled,
  check: verifyTransporter,
} satisfies ServiceCheck

async function dispatchEmail(entities: string[], emailContent: EmailContent) {
  const userInfoLists = await Promise.all(
    entities.map(async (entity) => Promise.all(await authentication.getUserInformationList(entity))),
  )

  const uniqueEmails = [
    ...new Set(
      userInfoLists
        .flat()
        .map((userInfo) => userInfo.email)
        .filter((email) => email !== undefined),
    ),
  ]

  if (uniqueEmails.length === 0) {
    log.warn({ entities }, 'No valid recipients found; skipping email dispatch')
    return
  }

  const email = {
    from: config.smtp.from,
    bcc: uniqueEmails,
    ...emailContent,
  }
  try {
    const info = await transporter.sendMail(email)
    log.info({ messageId: info.messageId }, 'Email sent')
  } catch (error) {
    const content = { bcc: email.bcc, subject: email.subject, text: email.text }
    log.warn({ content, error }, `Unable to send email`)
    return Promise.reject(`Unable to send email: ${JSON.stringify(content)}`)
  }
}

export async function getApprovedAccessRequests(modelId: string) {
  const accessRequests = await AccessRequestModel.find({
    modelId,
  })
  const approvalResults = await Promise.all(
    accessRequests.map((accessRequest) => checkAccessRequestsApproved([accessRequest.id])),
  )
  const approvedAccessRequests = accessRequests.filter((_, index) => approvalResults[index])
  return approvedAccessRequests.flatMap((accessRequest) => accessRequest.metadata.overview.entities)
}

export async function notifyRiskOwnerOfDeploymentAssessment(
  riskOwner: string,
  deployment: DeploymentAssessmentInterface,
  creatorName: string,
) {
  if (!config.smtp.enabled) {
    log.debug({ notification: 'notifyRiskOwnerOfDeploymentAssessment' }, 'Not sending email due to SMTP disabled')
    return
  }

  const emailContent = buildEmail(
    `You have been allocated as a Deployment Risk Owner for a Deployment Assessment`,
    [
      { title: 'Deployment Assessment Name', data: deployment.name },
      { title: 'Deployment Assessment ID', data: deployment.id },
      {
        title: 'Created By',
        data: creatorName,
      },
    ],
    [
      {
        name: 'Open Deployment Assessment',
        url: `${appBaseUrl}/deployment-assessments/${encodeURIComponent(deployment.id)}`,
      },
      { name: 'View Deployment Assessments', url: `${appBaseUrl}/deployment-assessments` },
    ],
  )

  await dispatchEmail([riskOwner], emailContent)
}

export async function notifyModelOwnersOfDeploymentAssessment(
  entities: string[],
  deployment: DeploymentAssessmentInterface,
  model: ModelInterface,
  creatorName: string,
) {
  if (!config.smtp.enabled) {
    log.debug({ notification: 'notifyModelOwnersOfDeploymentAssessment' }, 'Not sending email due to SMTP disabled')
    return
  }

  const modelUrl = `${appBaseUrl}/${entryKindForRedirect(model.kind)}` + `/${encodeURIComponent(model.id)}`

  const emailContent = buildEmail(
    `A Deployment Assessment has been created for a model you own`,
    [
      { title: 'Deployment Assessment ID', data: deployment.id },
      { title: 'Model Name', data: model.name },
      { title: 'Model ID', data: model.id },
      {
        title: 'Created By',
        data: creatorName,
      },
    ],
    [
      {
        name: 'View Deployment Assessment',
        url: `${appBaseUrl}/deployment-assessments/${encodeURIComponent(deployment.id)}`,
      },
      {
        name: 'View Deployment Assessments',
        url: `${appBaseUrl}/deployment-assessments?tab=all-assessments&models=${model.id}`,
      },
      { name: 'Open Model', url: modelUrl },
    ],
    false,
  )

  await dispatchEmail(entities, emailContent)
}

export async function requestReviewForRelease(entities: string[], review: ReviewDoc, release: ReleaseDoc) {
  if (!config.smtp.enabled) {
    log.debug({ notification: 'requestReviewForRelease' }, 'Not sending email due to SMTP disabled')
    return
  }

  const emailContent = buildEmail(
    `Release ${release.semver} for model ${release.modelId} is ready for your review`,
    [
      { title: 'Model ID', data: release.modelId },
      { title: 'Semver', data: release.semver },
      { title: 'Your Role', data: review.role.toUpperCase() },
      {
        title: 'Created By',
        data: (await authentication.getUserInformation(toEntity('user', release.createdBy))).name || release.createdBy,
      },
    ],
    [
      { name: 'Open Release', url: getReleaseUrl(release) },
      { name: 'See Reviews', url: `${appBaseUrl}/review?category=release` },
    ],
    true,
  )

  await dispatchEmail(entities, emailContent)
}

const requestingEntitiesText = (value: number) => {
  return `${value} ${value === 1 ? `user/group is` : `users/groups are`}`
}

export async function requestReviewForAccessRequest(
  entities: string[],
  review: ReviewDoc,
  accessRequest: AccessRequestDoc,
) {
  if (!config.smtp.enabled) {
    log.debug({ notification: 'requestReviewForAccessRequest' }, 'Not sending email due to SMTP disabled')
    return
  }

  const emailContent = buildEmail(
    `${requestingEntitiesText(accessRequest.metadata.overview.entities.length)} requesting access to model ${accessRequest.modelId}`,
    [
      { title: 'Model ID', data: accessRequest.modelId },
      { title: 'Your Role', data: review.role.toUpperCase() },
      {
        title: 'Created By',
        data:
          (await authentication.getUserInformation(toEntity('user', accessRequest.createdBy))).name ||
          accessRequest.createdBy,
      },
    ],
    [
      {
        name: 'Open Access Request',
        url: getAccessRequestUrl(accessRequest),
      },
      { name: 'See Reviews', url: `${appBaseUrl}/review?category=access` },
    ],
    true,
  )

  await dispatchEmail(entities, emailContent)
}

export async function notifyReviewResponseForRelease(reviewResponse: ResponseInterface, release: ReleaseDoc) {
  if (!config.smtp.enabled) {
    log.debug({ notification: 'notifyReviewResponseForRelease' }, 'Not sending email due to SMTP disabled')
    return
  }

  const logData = { modelId: release.modelId, semver: release.semver }
  if (!reviewResponse) {
    log.warn(logData, 'Not sending release review response email: response not found.')
    return
  }

  if (!reviewResponse.role) {
    log.warn(logData, 'Not sending release review response email: response role not found.')
    return
  }

  if (!reviewResponse.decision) {
    log.warn(logData, 'Not sending release review response email: response decision not found.')
    return
  }

  const emailContent = buildEmail(
    `Release ${release.semver} has been reviewed by ${
      (await authentication.getUserInformation(reviewResponse.entity)).name
    }`,
    [
      { title: 'Model ID', data: release.modelId },
      { title: 'Reviewer Role', data: reviewResponse.role.toUpperCase() },
      { title: 'Decision', data: reviewResponse.decision.replace(/_/g, ' ') },
    ],
    [
      { name: 'Open Release', url: getReleaseUrl(release) },
      { name: 'See Reviews', url: `${appBaseUrl}/review?category=release` },
    ],
  )

  const model = await getModelByIdNoAuth(release.modelId)
  const reviewRoleEntities = getRoleEntities([reviewResponse.role], model.collaborators)[reviewResponse.role]
  await dispatchEmail([toEntity('user', release.createdBy), ...reviewRoleEntities], emailContent)
}

export async function notifyLifeCycleReview(modelId: string, reviewId: string, dueIn?: string) {
  if (!config.smtp.enabled) {
    log.debug({ notification: 'notifyLifeCycleReview' }, 'Not sending email due to SMTP disabled')
    return
  }

  const model = await getModelByIdNoAuth(modelId)
  const emailContent = buildEmail(
    dueIn
      ? `A lifecycle review for ${model.name} is due in ${dueIn}`
      : `A lifecycle review for ${model.name} has passed its due date`,
    [],
    [
      { name: `See ${toTitleCase(model.kind, '-')}`, url: `${appBaseUrl}/${resolveKindToUrl(model.kind)}/${modelId}` },
      {
        name: 'Review Lifecycle',
        url: `${appBaseUrl}/${model.kind}/${modelId}/lifecycle/${reviewId}/review?role=owner`,
      },
    ],
  )

  const ownerEntities = getRoleEntities(['owner'], model.collaborators).owner
  await dispatchEmail(ownerEntities, emailContent)
}

export async function notifyReviewResponseForAccess(
  reviewResponse: ResponseInterface,
  accessRequest: AccessRequestDoc,
) {
  if (!config.smtp.enabled) {
    log.debug({ notification: 'notifyReviewResponseForAccess' }, 'Not sending email due to SMTP disabled')
    return
  }

  const logData = { modelId: accessRequest.modelId, accessRequestId: accessRequest.id }
  if (!reviewResponse) {
    log.warn(logData, 'Not sending access request review response email: response not found.')
    return
  }

  if (!reviewResponse.role) {
    log.warn(logData, 'Not sending access request review response email: response role not found.')
    return
  }

  if (!reviewResponse.decision) {
    log.warn(logData, 'Not sending access request review response email: response decision not found.')
    return
  }
  const emailContent = buildEmail(
    `Access request for model ${accessRequest.modelId} has been reviewed by ${
      (await authentication.getUserInformation(reviewResponse.entity)).name
    }`,
    [
      { title: 'Model ID', data: accessRequest.modelId },
      { title: 'Reviewer Role', data: reviewResponse.role.toUpperCase() },
      { title: 'Decision', data: reviewResponse.decision.replace(/_/g, ' ') },
    ],
    [
      { name: 'Open Access Request', url: getAccessRequestUrl(accessRequest) },
      { name: 'See Reviews', url: `${appBaseUrl}/review?category=access` },
    ],
  )
  const model = await getModelByIdNoAuth(accessRequest.modelId)
  const reviewRoleEntities = getRoleEntities([reviewResponse.role], model.collaborators)[reviewResponse.role]
  await dispatchEmail([toEntity('user', accessRequest.createdBy), ...reviewRoleEntities], emailContent)
}

export async function dispatchEmailToModelRole(modelId: string, role: string, emailContent: EmailContent) {
  const model = await getModelByIdNoAuth(modelId)
  const reviewRoleEntities = getRoleEntities([role], model.collaborators)[role]
  await dispatchEmail(reviewRoleEntities, await emailContent)
}

async function notifyRole(review: ReviewInterface, title: string, fields: Info[], actionUrl: string) {
  const emailContent = buildEmail(title, fields, [
    { name: 'Open item', url: actionUrl },
    { name: 'See Reviews', url: `${appBaseUrl}/review?category=access` },
  ])
  await dispatchEmailToModelRole(review.modelId, review.role, emailContent)
}

export async function notifyReviewRoleOfAdditionalReview(user: UserInterface, review: ReviewInterface) {
  if (review.kind === ReviewKind.Release) {
    const release = await ReleaseModel.findOne({
      modelId: review.modelId,
      semver: review.semver,
    })

    if (!release) {
      throw NotFound(`The requested release was not found.`, { modelId: review.modelId, semver: review.semver })
    }
    await notifyRole(
      review,
      `${user.dn} has requested an additional review on a release.`,
      [
        { title: 'Model ID', data: review.modelId },
        { title: 'Release version', data: review.semver },
        { title: 'Review Role', data: review.role.toUpperCase() },
      ],
      getReleaseUrl(release),
    )
  } else if (review.kind === ReviewKind.Access) {
    const accessRequest = await AccessRequestModel.findOne({ id: review.accessRequestId })
    if (!accessRequest) {
      throw NotFound('The requested access request was not found.', { accessRequestId: review.accessRequestId })
    }
    await notifyRole(
      review,
      `${user.dn} has requested an additional review on an access request.`,
      [
        { title: 'Model ID', data: review.modelId },
        { title: 'Access request ID', data: review.accessRequestId },
        { title: 'Review Role', data: review.role.toUpperCase() },
      ],
      getAccessRequestUrl(accessRequest),
    )
  } else {
    throw BadReq('Unknown review kind given, unable to notify reviewer.', { kind: review.kind })
  }
  return
}

export async function startImportNotification(metadata: BaseMirrorMetadata) {
  if (!config.smtp.enabled) {
    log.debug({ notification: 'startImportNotification' }, 'Not sending email due to SMTP disabled')
    return
  }

  const mirroredModelId = metadata.mirroredModelId
  const mirroredModel = await getModelByIdNoAuth(mirroredModelId)

  const infoArray: Info[] = [
    { title: 'Export ID', data: metadata.exportId },
    { title: 'Mirrored Model ID', data: mirroredModelId },
    { title: 'Source Model ID', data: metadata.sourceModelId },
    { title: 'Exported By', data: metadata.exporter },
  ]
  if (metadata.semvers && metadata.semvers.length > 0) {
    infoArray.push({ title: 'Releases', data: metadata.semvers.join(LINE_BREAK) })
  }

  const emailContent = buildEmail(`${mirroredModel.name} has begun importing`, infoArray, [
    { name: 'See Model', url: `${appBaseUrl}/model/${mirroredModelId}` },
    { name: 'See Releases', url: `${appBaseUrl}/model/${mirroredModelId}?tab=releases` },
  ])

  const ownerEntities = getRoleEntities(['owner'], mirroredModel.collaborators).owner
  await dispatchEmail(ownerEntities, emailContent)
}

export async function notifyReleaseOnApproval(modelId: string, release: ReleaseDoc) {
  if (!config.smtp.enabled) {
    log.debug({ notification: 'notifyReleaseOnApproval' }, 'Not sending email due to SMTP disabled')
    return
  }

  const emailContent = buildEmail(
    `A new release has been approved`,
    [
      { title: 'Model ID', data: release.modelId },
      { title: 'Semver', data: release.semver },
    ],
    [
      { name: 'See Model', url: `${appBaseUrl}/model/${modelId}` },
      { name: 'See Release', url: getReleaseUrl(release) },
    ],
  )
  const model = await getModelByIdNoAuth(modelId)
  const entries = Object.values(
    getRoleEntities([SystemRoles.Consumer, SystemRoles.Owner, SystemRoles.Contributor], model.collaborators),
  )
    .flat()
    .concat(await getApprovedAccessRequests(modelId))
  await dispatchEmail(entries, emailContent)
}

export async function transferCompleteNotification(
  modelId: string,
  failed: boolean,
  artefacts: Record<string, string[]>,
) {
  if (!config.smtp.enabled) {
    log.debug({ notification: 'transferCompleteNotification' }, 'Not sending email due to SMTP disabled')
    return
  }

  const mirroredModel = await getModelByIdNoAuth(modelId)

  const title = failed
    ? `There was a problem importing ${mirroredModel.name}`
    : `${mirroredModel.name} has finished importing`

  const infoArray: Info[] = []
  for (const [key, values] of Object.entries(artefacts)) {
    if (values.length > 0) {
      infoArray.push({ title: key, data: values.join(LINE_BREAK) })
    }
  }

  const actions = [
    { name: 'See Model', url: `${appBaseUrl}/model/${modelId}` },
    { name: 'See Releases', url: `${appBaseUrl}/model/${modelId}?tab=releases` },
  ]

  if (failed) {
    actions.push({ name: 'Contact Support', url: config.ui.issues.contactHref })
  }

  const emailContent = buildEmail(title, infoArray, actions)

  const model = await getModelByIdNoAuth(modelId)
  const ownerEntities = getRoleEntities(['owner'], model.collaborators).owner
  await dispatchEmail(ownerEntities, emailContent)
}

function getReleaseUrl(release: ReleaseDoc) {
  return `${appBaseUrl}/model/${release.modelId}/release/${release.semver}`
}

function getAccessRequestUrl(accessRequest: AccessRequestDoc) {
  return `${appBaseUrl}/model/${accessRequest.modelId}/access-request/${accessRequest.id}`
}
