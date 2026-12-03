import { describe, expect, test, vi } from 'vitest'

import audit from '../../../../src/connectors/audit/__mocks__/index.js'
import { AuditInfo, AuditKind } from '../../../../src/connectors/audit/Base.js'
import { postImportModelCardTextSchema } from '../../../../src/routes/v2/model/modelcard/postImportModelCardText.js'
import { createFixture, testPost } from '../../../testUtils/routes.js'

vi.mock('../../../../src/utils/user.js')
vi.mock('../../../../src/connectors/audit/index.js')

vi.mock('../../../../src/services/modelCardImport.js', () => ({
  extractModelCardFromText: vi.fn(() => ({ metadata: { overview: { name: 'My Model' } }, warnings: [] })),
}))

describe('routes > model > modelcard > postImportModelCardText', () => {
  test('200 > ok', async () => {
    const fixture = createFixture(postImportModelCardTextSchema)
    const res = await testPost(`/api/v2/model/${fixture.params.modelId}/import-model-card-text`, fixture)

    expect(res.statusCode).toBe(200)
    expect(res.body).matchSnapshot()
  })

  test('audit > expected call', async () => {
    const fixture = createFixture(postImportModelCardTextSchema)
    const res = await testPost(`/api/v2/model/${fixture.params.modelId}/import-model-card-text`, fixture)

    expect(res.statusCode).toBe(200)
    expect(audit.onImportModelCardText).toHaveBeenCalled()
    expect(audit.onImportModelCardText.mock.calls.at(0)?.at(0).audit).toEqual(AuditInfo.ImportModelCardText)
    expect(audit.onImportModelCardText.mock.calls.at(0)?.at(1)).toEqual(fixture.params.modelId)
  })

  test('audit > recorded as a view as no data is written', () => {
    expect(AuditInfo.ImportModelCardText.auditKind).toBe(AuditKind.View)
  })

  test('400 > missing text', async () => {
    const fixture = createFixture(postImportModelCardTextSchema) as any
    delete fixture.body.text

    const res = await testPost(`/api/v2/model/${fixture.params.modelId}/import-model-card-text`, fixture)

    expect(res.statusCode).toBe(400)
    expect(res.body).matchSnapshot()
    expect(audit.onImportModelCardText).not.toHaveBeenCalled()
  })
})
