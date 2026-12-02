import { describe, expect, test, vi } from 'vitest'

import audit from '../../../src/connectors/audit/__mocks__/index.js'
import { AuditInfo } from '../../../src/connectors/audit/Base.js'
import { patchResponseReactionSchema } from '../../../src/routes/v2/response/patchResponseReaction.js'
import { createFixture, testPatch } from '../../testUtils/routes.js'

vi.mock('../../../src/utils/user.js')
vi.mock('../../../src/connectors/audit/index.js')

vi.mock('../../../src/services/response.js', () => ({
  updateResponseReaction: vi.fn(() => ({ _id: 'test', comment: 'test comment', reactions: [] })),
}))

describe('routes > response > patchResponseReaction', () => {
  test('200 > ok', async () => {
    const fixture = createFixture(patchResponseReactionSchema)
    const res = await testPatch(`/api/v2/response/${fixture.params.responseId}/reaction/${fixture.params.kind}`, {})

    expect(res.statusCode).toBe(200)
    expect(res.body).matchSnapshot()
  })

  test('audit > expected call', async () => {
    const fixture = createFixture(patchResponseReactionSchema)
    const res = await testPatch(`/api/v2/response/${fixture.params.responseId}/reaction/${fixture.params.kind}`, {})

    expect(res.statusCode).toBe(200)
    expect(audit.onUpdateResponseReaction).toHaveBeenCalled()
    expect(audit.onUpdateResponseReaction.mock.calls.at(0)?.at(0).audit).toEqual(AuditInfo.UpdateResponseReaction)
    expect(audit.onUpdateResponseReaction.mock.calls.at(0)?.at(1)).toEqual(fixture.params.responseId)
    expect(audit.onUpdateResponseReaction.mock.calls.at(0)?.at(2)).toEqual(fixture.params.kind)
  })

  test('400 > invalid reaction kind', async () => {
    const fixture = createFixture(patchResponseReactionSchema)
    const res = await testPatch(`/api/v2/response/${fixture.params.responseId}/reaction/not-a-reaction`, {})

    expect(res.statusCode).toBe(400)
    expect(res.body).matchSnapshot()
    expect(audit.onUpdateResponseReaction).not.toHaveBeenCalled()
  })
})
