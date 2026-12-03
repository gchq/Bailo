import { type Request, type Response } from 'express'

import { AuditInfo } from '../../../connectors/audit/Base.js'
import audit from '../../../connectors/audit/index.js'
import { z } from '../../../lib/zod.js'
import { ReactionKind, type ResponseInterface } from '../../../models/Response.js'
import { updateResponseReaction } from '../../../services/response.js'
import { registerPath, responseInterfaceSchema } from '../../../services/specification.js'
import { parse } from '../../../utils/validate.js'

export const patchResponseReactionSchema = z.object({
  params: z.object({
    responseId: z.string(),
    kind: z.enum(ReactionKind),
  }),
})

registerPath({
  method: 'patch',
  path: '/api/v2/response/{responseId}/reaction/{kind}',
  tags: ['response'],
  description: `Update a response's reactions`,
  schema: patchResponseReactionSchema,
  responses: {
    200: {
      description: 'A response instance.',
      content: {
        'application/json': {
          schema: z.object({
            review: responseInterfaceSchema,
          }),
        },
      },
    },
  },
})

interface PatchResponseReactionResponse {
  response: ResponseInterface
}

export const patchResponseReaction = [
  async (req: Request, res: Response<PatchResponseReactionResponse>): Promise<void> => {
    req.audit = AuditInfo.UpdateResponseReaction
    const {
      params: { responseId, kind },
    } = parse(req, patchResponseReactionSchema)

    const response = await updateResponseReaction(req.user, responseId, kind)
    await audit.onUpdateResponseReaction(req, responseId, kind)

    res.json({
      response,
    })
  },
]
