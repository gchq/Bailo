import { type Request, type Response } from 'express'

import { AuditInfo } from '../../../connectors/audit/Base.js'
import audit from '../../../connectors/audit/index.js'
import { z } from '../../../lib/zod.js'
import { type SchemaInterface } from '../../../models/Schema.js'
import { updateSchema } from '../../../services/schema.js'
import { registerPath, schemaInterfaceSchema } from '../../../services/specification.js'
import { parse } from '../../../utils/validate.js'

export const patchSchemaSchema = z.object({
  params: z.object({
    schemaId: z.string({
      error: (issue) => (issue.input === undefined ? 'Must specify schema id as URL parameter' : undefined),
    }),
  }),
  body: z
    .object({
      active: z.boolean().openapi({ example: true }).optional(),
      hidden: z.boolean().openapi({ example: false }).optional(),
      name: z.string().openapi({ example: 'Test Schema v1' }).optional(),
      description: z.string().openapi({ example: 'This is an example of schema description' }).optional(),
      reviewRoles: z
        .array(z.string())
        .optional()
        .openapi({ example: ['reviewer'] }),
      jsonSchema: z
        .record(z.string(), z.unknown())
        .optional()
        .openapi({
          example: {
            $schema: 'http://json-schema.org/draft-07/schema#',
            type: 'object',
            properties: {
              overview: {
                title: 'Overview',
                description: 'Summary of the model functionality.',
                type: 'object',
                properties: {
                  modelSummary: {
                    title: 'What does the model do?',
                    description: 'A description of what the model does.',
                    type: 'string',
                    minLength: 1,
                    maxLength: 5000,
                  },
                },
              },
            },
          },
        }),
    })
    .strict(),
})

registerPath({
  method: 'patch',
  path: '/api/v2/schema/{schemaId}',
  tags: ['schema'],
  description: 'Update partial fields for an existing schema.',
  schema: patchSchemaSchema,
  responses: {
    200: {
      description: 'The updated schema instance.',
      content: {
        'application/json': {
          schema: z.object({
            schema: schemaInterfaceSchema,
          }),
        },
      },
    },
  },
})

interface PatchSchemaResponse {
  schema: SchemaInterface
}

export const patchSchema = [
  async (req: Request, res: Response<PatchSchemaResponse>): Promise<void> => {
    req.audit = AuditInfo.UpdateSchema
    const { body, params } = parse(req, patchSchemaSchema)
    const schema = await updateSchema(req.user, params.schemaId, body)
    await audit.onUpdateSchema(req, schema)

    res.json({
      schema,
    })
  },
]
