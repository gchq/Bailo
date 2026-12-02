import { describe, expect, test, vi } from 'vitest'

import audit from '../../../src/connectors/audit/__mocks__/index.js'
import { AuditInfo } from '../../../src/connectors/audit/Base.js'
import { postMigrateModelSchemaSchema } from '../../../src/routes/v2/model/postMigrateModelSchema.js'
import { createFixture, testPost } from '../../testUtils/routes.js'

vi.mock('../../../src/utils/user.js')
vi.mock('../../../src/connectors/audit/index.js')

const schemaMigrationMock = vi.hoisted(() => ({
  runModelSchemaMigration: vi.fn(() => ({ _id: 'test', id: 'test-model=', card: {} }) as object),
}))
vi.mock('../../../src/services/schemaMigration.js', () => schemaMigrationMock)

describe('routes > model > postModel', () => {
  test('200 > ok', async () => {
    const fixture = createFixture(postMigrateModelSchemaSchema)
    const res = await testPost(
      `/api/v2/model/${fixture.params.modelId}/migrate-schema/${fixture.params.migrationId}`,
      fixture,
    )

    expect(res.statusCode).toBe(200)
    expect(res.body).matchSnapshot()
  })

  test('audit > expected call', async () => {
    const fixture = createFixture(postMigrateModelSchemaSchema)
    const res = await testPost(
      `/api/v2/model/${fixture.params.modelId}/migrate-schema/${fixture.params.migrationId}`,
      fixture,
    )

    expect(res.statusCode).toBe(200)
    expect(audit.onUpdateModelCard).toHaveBeenCalled()
    expect(audit.onUpdateModelCard.mock.calls.at(0)?.at(0).audit).toEqual(AuditInfo.UpdateModelCard)
    expect(audit.onUpdateModelCard.mock.calls.at(0)?.at(1)).toEqual(fixture.params.modelId)
    expect(audit.onUpdateModelCard.mock.calls.at(0)?.at(2)).toMatchSnapshot()
  })

  test('500 > migrated model has no model card', async () => {
    schemaMigrationMock.runModelSchemaMigration.mockReturnValueOnce({ _id: 'test', id: 'test-model=' })
    const fixture = createFixture(postMigrateModelSchemaSchema)
    const res = await testPost(
      `/api/v2/model/${fixture.params.modelId}/migrate-schema/${fixture.params.migrationId}`,
      fixture,
    )

    expect(res.statusCode).toBe(500)
    expect(audit.onUpdateModelCard).not.toHaveBeenCalled()
  })
})
