import humanInterval from 'human-interval'
import { type PipelineStage, Types } from 'mongoose'

import authentication from '../../connectors/authentication/index.js'
import { ModelAction } from '../../connectors/authorisation/actions.js'
import authorisation from '../../connectors/authorisation/index.js'
import { type ModelInterface, SystemRoles } from '../../models/Model.js'
import ReviewModel, { type ReviewDoc, type ReviewInterface } from '../../models/Review.js'
import { type UserInterface } from '../../models/User.js'
import { countReviewsByModel } from '../../repositories/review.js'
import { ReviewKind, type ReviewKindKeys } from '../../types/enums.js'
import config from '../../utils/config.js'
import { BadReq, ConfigurationError, Forbidden, InternalError, NotFound } from '../../utils/error.js'
import log from '../log.js'
import { getModelById, getModelByIdNoAuth } from '../model.js'
import { scheduleLifeCycleReviewEmails } from '../schedule/scheduler.js'
import { notifyReviewRoleOfAdditionalReview } from '../smtp/smtp.js'

type ReviewWithModel = ReviewDoc & {
  model: ModelInterface
}

const dateInterval = humanInterval(config.ui.lifecycle.maxReviewInterval)

export function isLifecycleReviewDateValid(dueDate: Date): boolean {
  // `dueDate` must be set
  // `dateInterval` must either be unset (any future date case) or `dueDate` must be within `dateInterval` (if set)
  return Boolean(dueDate && (!dateInterval || (dateInterval && dueDate.getTime() <= Date.now() + dateInterval)))
}

// v3 function for retrieving a review using the id
export async function findReviewById(
  user: UserInterface,
  reviewId: string,
  requireReviewRole = true,
): Promise<ReviewWithModel> {
  if (!Types.ObjectId.isValid(reviewId)) {
    throw BadReq('Invalid reviewId', { reviewId })
  }

  const aggregate = ReviewModel.aggregate<ReviewWithModel>()
    .match({
      _id: new Types.ObjectId(reviewId),
    })
    // Populate model entries
    .lookup({
      from: 'v2_models',
      let: { modelId: '$modelId' },
      pipeline: [{ $match: { $expr: { $eq: ['$id', '$$modelId'] } } }, { $project: { searchGrams: 0 } }],
      as: 'model',
    })
    // Populate model as value instead of array
    .unwind({ path: '$model' })
  if (requireReviewRole) {
    aggregate.match(await findUserInCollaborators(user))
  }
  const review: ReviewWithModel | undefined = (await aggregate.limit(1)).at(0)
  if (!review) {
    throw NotFound(`Unable to find Review to respond to.`, { reviewId })
  }

  // Authorisation check to make sure the user can access a model
  await getModelById(user, review.modelId)

  return review
}

/**
 * Requires the model attribute.
 * Return the models where one of the user's entities is in the model's collaborators
 * and the role in the review is in the list of roles in that collaborator entry.
 */
export async function findUserInCollaborators(user: UserInterface) {
  const entities = await authentication.getEntities(user)
  return {
    $expr: {
      $gt: [
        {
          $size: {
            $filter: {
              input: '$model.collaborators',
              as: 'item',
              cond: {
                $and: [
                  {
                    $in: ['$$item.entity', entities],
                  },
                  {
                    $in: ['$role', '$$item.roles'],
                  },
                ],
              },
            },
          },
        },
        0,
      ],
    },
  }
}

export async function countReviewsForUser(
  user: UserInterface,
  { kinds = Object.values(ReviewKind), open }: { kinds?: ReviewKindKeys[]; open?: boolean },
): Promise<number> {
  const reviewerEntities = await authentication.getEntities(user)
  const modelCounts = await countReviewsByModel({ kinds, reviewerEntities, open })
  if (!modelCounts.length) {
    return 0
  }

  const auths = await authorisation.models(
    user,
    modelCounts.map(({ model }) => model),
    ModelAction.View,
  )

  return modelCounts.reduce((total, { count }, i) => (auths[i].success ? total + count : total), 0)
}

type CreateLifecycleReviewContent = {
  kind: 'lifecycle'
  dueDate: Date
}
type CreateReleaseReviewContent = {
  kind: 'release'
  semver: string
}
type CreateAccessReviewContent = {
  kind: 'access'
  accessRequestId: string
}

export async function createReview(
  user: UserInterface,
  modelId: string,
  reviewContent: CreateLifecycleReviewContent | CreateReleaseReviewContent | CreateAccessReviewContent,
) {
  switch (reviewContent.kind) {
    case ReviewKind.Lifecycle:
      return await createLifecycleReview(user, modelId, reviewContent.dueDate)
    case ReviewKind.Release:
    case ReviewKind.Access:
      throw BadReq(`Creating ${reviewContent.kind} reviews is not supported yet in V3.`)

    default:
      throw BadReq('Unknown review kind')
  }
}

export async function createLifecycleReview(
  user: UserInterface,
  modelId: string,
  dueDate: Date,
): Promise<ReviewInterface> {
  // Authorisation check to make sure the user can access a model
  const model = await getModelById(user, modelId)
  const auth = await authorisation.model(user, model, ModelAction.Update)
  if (!auth.success) {
    throw Forbidden(auth.info, { userDn: user.dn, modelId })
  }

  const stages: PipelineStage[] = [
    {
      $match: {
        modelId,
        kind: ReviewKind.Lifecycle,
      },
    },
    {
      $lookup: {
        from: 'v2_responses',
        localField: '_id',
        foreignField: 'parentId',
        as: 'responses',
      },
    },
    {
      $match: {
        responses: { $size: 0 },
      },
    },
    {
      $limit: 1,
    },
  ]

  // If there any existing open reviews then we throw a 400
  const existingReviews = await ReviewModel.aggregate(stages)

  if (existingReviews.length > 0) {
    throw BadReq('This model has an open lifecycle review.', { modelId })
  }

  const newReview = new ReviewModel({
    modelId,
    role: SystemRoles.Owner,
    kind: ReviewKind.Lifecycle,
    dueDate,
  })
  await newReview.save()

  await scheduleLifeCycleReviewEmails(modelId, newReview._id.toString(), dueDate)

  return newReview
}

export async function notifyReviewer(user: UserInterface, reviewId: string) {
  // The requester is may not be a reviewer, so don't require them to hold the review role
  const review = await findReviewById(user, reviewId, false)
  const model = await getModelByIdNoAuth(review.modelId)
  // `getModelById` would only determine view access to a model, we must make sure the user has write access too
  const auth = await authorisation.model(user, model, ModelAction.Write)
  if (!auth.success) {
    throw Forbidden(auth.info, { userDn: user.dn, modelId: model.id })
  }

  if (!config.smtp.enabled) {
    log.info('Not sending email due to SMTP disabled')
    throw ConfigurationError('Email service currently unavailable.', { reviewId })
  }

  try {
    await notifyReviewRoleOfAdditionalReview(user, review)
  } catch (err) {
    log.error({ err, reviewId, modelId: model.id }, 'Failed to notify reviewer')
    throw InternalError('Notification to reviewer(s) could not be sent', { modelId: model.id, err })
  }
  return
}
