import { type Request, type Response } from 'express'

import { Roles } from '../../../connectors/authentication/constants.js'
import authentication from '../../../connectors/authentication/index.js'
import { z } from '../../../lib/zod.js'
import { type UserInterface } from '../../../models/User.js'
import { registerPath, userInterfaceSchema } from '../../../services/specification.js'
import { parse } from '../../../utils/validate.js'

export const getCurrentUserSchema = z.object({})

registerPath({
  method: 'get',
  path: '/api/v2/entities/me',
  tags: ['user'],
  description: 'Get the current user',
  schema: getCurrentUserSchema,
  responses: {
    200: {
      description: 'Details about the currently logged in user.',
      content: {
        'application/json': {
          schema: z.object({ user: userInterfaceSchema }),
        },
      },
    },
  },
  deprecated: true,
})

interface GetCurrentUserResponses {
  user: UserInterface
}

export const getCurrentUser = [
  async (req: Request, res: Response<GetCurrentUserResponses>): Promise<void> => {
    const _ = parse(req, getCurrentUserSchema)
    const isAdmin = await authentication.hasRole(req.user, Roles.Admin)
    res.json({ user: { ...req.user, isAdmin } })
  },
]
