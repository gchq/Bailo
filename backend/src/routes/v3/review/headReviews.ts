import { type Request, type Response } from 'express'

import { z } from '../../../lib/zod.js'
import { registerPath } from '../../../services/specification.js'
import { countReviewsForUser } from '../../../services/v3/review.js'
import { ReviewKind } from '../../../types/enums.js'
import { coerceArray, parse, strictCoerceBoolean } from '../../../utils/validate.js'

export const headReviewsSchema = z.object({
  query: z
    .object({
      kind: coerceArray(z.array(z.enum(ReviewKind))).optional(),
      open: strictCoerceBoolean(z.boolean()).optional(),
    })
    .strict(),
})

registerPath(
  {
    method: 'head',
    path: '/api/v3/reviews',
    tags: ['review'],
    description:
      'Count the reviews the current user is a reviewer on. Returns the count in the x-count header with no body.',
    schema: headReviewsSchema,
    responses: {
      200: {
        description: 'The number of matching reviews.',
        headers: z.object({
          'x-count': z.number().int().nonnegative().openapi({ description: 'Number of matching reviews.' }),
        }),
      },
    },
  },
  'v3',
)

export const headReviews = [
  async (req: Request, res: Response): Promise<void> => {
    const {
      query: { kind, open },
    } = parse(req, headReviewsSchema)

    const count = await countReviewsForUser(req.user, { kinds: kind, open })

    res.setHeader('x-count', count)
    res.end()
  },
]
