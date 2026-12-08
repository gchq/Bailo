import { type Request, type Response } from 'express'

import { AuditInfo } from '../../../connectors/audit/Base.js'
import audit from '../../../connectors/audit/index.js'
import { z } from '../../../lib/zod.js'
import { getServiceStatuses } from '../../../services/serviceStatus/index.js'
import { registerPath } from '../../../services/specification.js'
import { ServiceState } from '../../../types/types.js'
import { parse, strictCoerceBoolean } from '../../../utils/validate.js'

export const getServiceStatusSchema = z.object({
  query: z
    .object({
      refresh: strictCoerceBoolean(z.boolean())
        .optional()
        .default(false)
        .openapi({ description: 'Run the checks again instead of returning cached results' }),
    })
    .strict(),
})

export const ServiceStatusSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  state: z.enum(ServiceState),
  message: z.string().optional(),
  responseTimeMs: z.number().optional(),
})

export const GetServiceStatusResponseSchema = z.object({
  services: z.array(ServiceStatusSchema),
  checkedAt: z.string(),
})

registerPath(
  {
    method: 'get',
    path: '/api/v3/system/services',
    tags: ['system'],
    description: 'Check whether the services Bailo connects to are up, down or disabled. Admin only.',
    schema: getServiceStatusSchema,
    responses: {
      200: {
        description: 'The status of each connected service.',
        content: {
          'application/json': {
            schema: GetServiceStatusResponseSchema,
          },
        },
      },
    },
  },
  'v3',
)

export type GetServiceStatusResponse = z.infer<typeof GetServiceStatusResponseSchema>

export const getServiceStatus = [
  async (req: Request, res: Response<GetServiceStatusResponse>): Promise<void> => {
    req.audit = AuditInfo.ViewServiceStatus

    const {
      query: { refresh },
    } = parse(req, getServiceStatusSchema)

    const serviceStatus = await getServiceStatuses(req.user, { refresh })

    await audit.onViewServiceStatus(req)

    res.json(serviceStatus)
  },
]
