import { describe, expect, test, vi } from 'vitest'

import audit from '../../../src/connectors/audit/__mocks__/index.js'
import { NotFound } from '../../../src/utils/error.js'
import { testGet } from '../../testUtils/routes.js'
import { testModelSchema } from '../../testUtils/testModels.js'

vi.mock('../../../src/connectors/audit/index.js')

const mockSchemaService = vi.hoisted(() => {
  return {
    addDefaultSchemas: vi.fn(),
    getRawSchemaById: vi.fn(),
    getSchemaById: vi.fn(),
  }
})
vi.mock('../../../src/services/schema.js', () => mockSchemaService)

describe('routes > schema > getSchema', () => {
  test('returns the schema with the matching ID', async () => {
    mockSchemaService.getSchemaById.mockReturnValueOnce(testModelSchema)
    const res = await testGet(`/api/v2/schema/${testModelSchema.id}`)

    expect(res.statusCode).toBe(200)
    expect(res.body).matchSnapshot()
  })

  test('audit > expected call', async () => {
    mockSchemaService.getSchemaById.mockReturnValueOnce(testModelSchema)
    const res = await testGet(`/api/v2/schema/${testModelSchema.id}`)

    expect(res.statusCode).toBe(200)
    expect(audit.onViewSchema).toHaveBeenCalled()
    expect(audit.onViewSchema.mock.calls.at(0)?.at(1)).toMatchSnapshot()
  })

  test('returns only the raw JSON schema when requested', async () => {
    const rawSchema = { type: 'object', properties: { state: { type: 'string' } } }
    const schema = { ...testModelSchema, jsonSchema: rawSchema }
    mockSchemaService.getRawSchemaById.mockReturnValueOnce(schema)

    const res = await testGet(`/api/v2/schema/${testModelSchema.id}?raw=true`)

    expect(res.statusCode).toBe(200)
    expect(res.body.schema).toEqual({
      ...schema,
      createdAt: schema.createdAt.toISOString(),
      updatedAt: schema.updatedAt.toISOString(),
    })
    expect(res.body.schema.jsonSchema).toEqual(rawSchema)
    expect(res.body.schema.jsonSchema.stateList).toBeUndefined()
    expect(mockSchemaService.getSchemaById).not.toHaveBeenCalled()
  })

  test('returns the schema with the matching ID', async () => {
    mockSchemaService.getSchemaById.mockRejectedValueOnce(NotFound('Schema not found.'))
    const res = await testGet(`/api/v2/schema/does-not-exist`)

    expect(res.statusCode).toBe(404)
    expect(res.body).matchSnapshot()
  })
})
