import { type Request, type Response } from 'express'
import { type Schema as JsonSchema } from 'jsonschema'

import { AuditInfo } from '../../../connectors/audit/Base.js'
import audit from '../../../connectors/audit/index.js'
import { z } from '../../../lib/zod.js'
import { type SchemaInterface } from '../../../models/Schema.js'
import { getRawSchemaById, getSchemaById } from '../../../services/schema.js'
import { registerPath, schemaInterfaceSchema } from '../../../services/specification.js'
import config from '../../../utils/config.js'
import { parse, strictCoerceBoolean } from '../../../utils/validate.js'

export const getSchemaSchema = z.object({
  params: z.object({
    schemaId: z.string(),
  }),
  query: z.object({
    modelState: z.enum(config.ui.modelDetails.states as [string, ...string[]]).optional(),
    raw: strictCoerceBoolean(z.boolean()).optional(),
  }),
})

registerPath({
  method: 'get',
  path: '/api/v2/schema/{schemaId}',
  tags: ['schema'],
  description: 'Get a specific schema instance.',
  schema: getSchemaSchema,
  responses: {
    200: {
      description: 'A schema instance.',
      content: {
        'application/json': {
          schema: z
            .object({
              schema: schemaInterfaceSchema,
            })
            .or(z.object({}).loose()),
        },
      },
    },
  },
})

interface GetSchemaResponse {
  schema: SchemaInterface
}

export const getSchema = [
  async (req: Request, res: Response<GetSchemaResponse | JsonSchema>): Promise<void> => {
    req.audit = AuditInfo.ViewSchema
    const {
      query: { modelState, raw },
      params: { schemaId },
    } = parse(req, getSchemaSchema)

    const schema = raw ? await getRawSchemaById(schemaId) : await getSchemaById(schemaId, modelState)
    await audit.onViewSchema(req, schema)

    res.json({ schema })
  },
]
