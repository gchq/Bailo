import { type PipelineStage } from 'mongoose'

import { type ModelInterface } from '../models/Model.js'
import ReviewModel from '../models/Review.js'
import { type ReviewKindKeys } from '../types/enums.js'

export interface CountReviewsByModelParams {
  kinds: ReviewKindKeys[]
  /** Only reviews whose role is held by one of these entities on the review's model. */
  reviewerEntities: string[]
  /** true: reviews without any responses, false: reviews with at least one response. */
  open?: boolean
}

export interface ModelReviewCount {
  /** Projected to exactly the fields authorisation needs, so rows can be passed to `authorisation.models`. */
  model: Pick<ModelInterface, 'id' | 'kind' | 'visibility' | 'collaborators'>
  count: number
}

function reviewerModelLookup(reviewerEntities: string[]): PipelineStage.Lookup {
  return {
    $lookup: {
      from: 'v2_models',
      let: { modelId: '$modelId', role: '$role' },
      pipeline: [
        {
          $match: {
            $expr: {
              $and: [
                { $eq: ['$id', '$$modelId'] },
                {
                  $gt: [
                    {
                      $size: {
                        $filter: {
                          input: { $ifNull: ['$collaborators', []] },
                          as: 'collaborator',
                          cond: {
                            $and: [
                              { $in: ['$$collaborator.entity', reviewerEntities] },
                              { $in: ['$$role', '$$collaborator.roles'] },
                            ],
                          },
                        },
                      },
                    },
                    0,
                  ],
                },
              ],
            },
          },
        },
        { $project: { _id: 0, id: 1, kind: 1, visibility: 1, collaborators: 1 } },
      ],
      as: 'model',
    },
  }
}

function openFilterStages(open: boolean): PipelineStage[] {
  return [
    {
      $lookup: {
        from: 'v2_responses',
        let: { reviewId: '$_id' },
        pipeline: [
          { $match: { $expr: { $eq: ['$parentId', '$$reviewId'] } } },
          { $limit: 1 },
          { $project: { _id: 1 } },
        ],
        as: 'responses',
      },
    },
    { $match: { responses: open ? { $size: 0 } : { $ne: [] } } },
  ]
}

/**
 * Counts reviews per model where one of the reviewer entities holds the review's role on the model.
 * Returns one row per model so the caller can authorise each model before summing.
 */
export async function countReviewsByModel(params: CountReviewsByModelParams): Promise<ModelReviewCount[]> {
  if (!params.kinds.length || !params.reviewerEntities.length) {
    return []
  }

  const stages: PipelineStage[] = [
    { $match: { kind: { $in: params.kinds } } },
    reviewerModelLookup(params.reviewerEntities),
    { $unwind: '$model' },
    ...(params.open !== undefined ? openFilterStages(params.open) : []),
    { $group: { _id: '$model.id', model: { $first: '$model' }, count: { $sum: 1 } } },
    { $project: { _id: 0, model: 1, count: 1 } },
  ]

  return ReviewModel.aggregate<ModelReviewCount>(stages)
}
