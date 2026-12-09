import querystring from 'node:querystring'

import { describe, expect, test, vi } from 'vitest'

import audit from '../../../src/connectors/audit/__mocks__/index.js'
import { getModelsSearchSchema } from '../../../src/routes/v2/model/getModelsSearch.js'
import { createFixture, testGet } from '../../testUtils/routes.js'

vi.mock('../../../src/connectors/audit/index.js')

vi.mock('../../../src/services/model.js', () => ({
  searchModels: vi.fn(() => {
    return { models: [{ id: 'test', name: 'name', description: 'description', tags: ['tag'] }] }
  }),
}))

describe('routes > model > getModelsSearch', () => {
  test('200 > ok', async () => {
    const fixture = createFixture(getModelsSearchSchema, {
      query: { allowTemplating: 'true', titleOnly: 'false', adminAccess: 'false' },
    })
    const res = await testGet(`/api/v2/models/search?${querystring.stringify(fixture.query)}`)

    expect(res.statusCode).toBe(200)
    expect(res.body).matchSnapshot()
  })

  test('audit > expected call', async () => {
    const fixture = createFixture(getModelsSearchSchema, {
      query: { allowTemplating: 'true', titleOnly: 'false', adminAccess: 'false' },
    })
    const res = await testGet(`/api/v2/models/search?${querystring.stringify(fixture.query)}`)

    expect(res.statusCode).toBe(200)
    expect(audit.onSearchModel).toHaveBeenCalled()
    expect(audit.onSearchModel.mock.calls.at(0)?.at(1)).toMatchSnapshot()
  })
})
