import { beforeEach, describe, expect, test } from 'vitest'

import { countReviewsByModel } from '../../src/repositories/review.js'
import { getTypedModelMock } from '../testUtils/setupMongooseModelMocks.js'

const ReviewModelMock = getTypedModelMock('ReviewModel')

const reviewerModelLookup = (entities: string[]) => ({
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
                            { $in: ['$$collaborator.entity', entities] },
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
})

const responsesLookup = {
  $lookup: {
    from: 'v2_responses',
    let: { reviewId: '$_id' },
    pipeline: [{ $match: { $expr: { $eq: ['$parentId', '$$reviewId'] } } }, { $limit: 1 }, { $project: { _id: 1 } }],
    as: 'responses',
  },
}

const groupStages = [
  { $group: { _id: '$model.id', model: { $first: '$model' }, count: { $sum: 1 } } },
  { $project: { _id: 0, model: 1, count: 1 } },
]

describe('repositories > review', () => {
  describe('countReviewsByModel', () => {
    beforeEach(() => {
      ReviewModelMock.aggregate.mockResolvedValue([])
    })

    test('counts reviews per model the entities review, without an open filter', async () => {
      await countReviewsByModel({ kinds: ['release', 'access'], reviewerEntities: ['user:alice', 'group:devs'] })

      expect(ReviewModelMock.aggregate).toHaveBeenCalledTimes(1)
      expect(ReviewModelMock.aggregate).toHaveBeenCalledWith([
        { $match: { kind: { $in: ['release', 'access'] } } },
        reviewerModelLookup(['user:alice', 'group:devs']),
        { $unwind: '$model' },
        ...groupStages,
      ])
    })

    test('only keeps reviews without responses when open is true', async () => {
      await countReviewsByModel({ kinds: ['release'], reviewerEntities: ['user:alice'], open: true })

      expect(ReviewModelMock.aggregate).toHaveBeenCalledWith([
        { $match: { kind: { $in: ['release'] } } },
        reviewerModelLookup(['user:alice']),
        { $unwind: '$model' },
        responsesLookup,
        { $match: { responses: { $size: 0 } } },
        ...groupStages,
      ])
    })

    test('only keeps reviews with responses when open is false', async () => {
      await countReviewsByModel({ kinds: ['access'], reviewerEntities: ['user:alice'], open: false })

      expect(ReviewModelMock.aggregate).toHaveBeenCalledWith([
        { $match: { kind: { $in: ['access'] } } },
        reviewerModelLookup(['user:alice']),
        { $unwind: '$model' },
        responsesLookup,
        { $match: { responses: { $ne: [] } } },
        ...groupStages,
      ])
    })

    test('returns the per model counts from the aggregation', async () => {
      const rows = [
        { model: { id: 'model-a', kind: 'model', visibility: 'public', collaborators: [] }, count: 3 },
        { model: { id: 'model-b', kind: 'model', visibility: 'private', collaborators: [] }, count: 1 },
      ]
      ReviewModelMock.aggregate.mockResolvedValueOnce(rows)

      const result = await countReviewsByModel({ kinds: ['release'], reviewerEntities: ['user:alice'] })

      expect(result).toStrictEqual(rows)
    })

    test('returns no counts without querying when no kinds are given', async () => {
      const result = await countReviewsByModel({ kinds: [], reviewerEntities: ['user:alice'] })

      expect(ReviewModelMock.aggregate).not.toHaveBeenCalled()
      expect(result).toStrictEqual([])
    })

    test('returns no counts without querying when no reviewer entities are given', async () => {
      const result = await countReviewsByModel({ kinds: ['release'], reviewerEntities: [] })

      expect(ReviewModelMock.aggregate).not.toHaveBeenCalled()
      expect(result).toStrictEqual([])
    })
  })
})
