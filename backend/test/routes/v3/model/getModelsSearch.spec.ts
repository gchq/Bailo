import querystring from 'node:querystring'

import { describe, expect, test, vi } from 'vitest'

import audit from '../../../../src/connectors/audit/__mocks__/index.js'
import { getModelsSearchSchema } from '../../../../src/routes/v3/model/getModelsSearch.js'
import { searchModels } from '../../../../src/services/model.js'
import { createFixture, testGet } from '../../../testUtils/routes.js'

vi.mock('../../../../src/connectors/audit/index.js')

vi.mock('../../../../src/services/model.js', () => ({
  searchModels: vi.fn(() => {
    return { models: [{ id: 'test', name: 'name', description: 'description', tags: ['tag'] }] }
  }),
}))

describe('routes > v3 > model > getModelsSearch', () => {
  test('200 > ok', async () => {
    const fixture = createFixture(getModelsSearchSchema, {
      query: { allowTemplating: 'true', adminAccess: 'false' },
    })
    // Empty generated arrays are serialised as empty strings, which the route rejects.
    fixture.query = { search: fixture.query.search }
    const res = await testGet(`/api/v3/models/search?${querystring.stringify(fixture.query)}`)

    expect(res.statusCode).toBe(200)
    expect(res.body).matchSnapshot()
  })

  test('audit > expected call', async () => {
    const fixture = createFixture(getModelsSearchSchema, {
      query: { allowTemplating: 'true', adminAccess: 'false' },
    })
    // Empty generated arrays are serialised as empty strings, which the route rejects.
    fixture.query = { search: fixture.query.search }
    const res = await testGet(`/api/v3/models/search?${querystring.stringify(fixture.query)}`)

    expect(res.statusCode).toBe(200)
    expect(audit.onSearchModel).toHaveBeenCalled()
    expect(audit.onSearchModel.mock.calls.at(0)?.at(1)).toMatchSnapshot()
  })

  test('accepts pagination options', async () => {
    const fixture = createFixture(getModelsSearchSchema, { query: { search: 'model' } })
    fixture.query = { search: fixture.query.search, limit: 5, offset: 10, sort: 'updatedAt' }

    const res = await testGet(`/api/v3/models/search?${querystring.stringify(fixture.query)}`)

    expect(res.statusCode).toBe(200)
  })

  test('ignores the removed cursor pagination option', async () => {
    const res = await testGet('/api/v3/models/search?cursor=10&limit=5')

    expect(res.statusCode).toBe(200)
    expect(vi.mocked(searchModels).mock.lastCall?.[1]).not.toHaveProperty('cursor')
  })

  test('drops the v2-only titleOnly option', async () => {
    const res = await testGet('/api/v3/models/search?search=yolo&titleOnly=true')

    expect(res.statusCode).toBe(200)
    expect(vi.mocked(searchModels).mock.lastCall?.[1]).not.toHaveProperty('titleOnly')
  })

  test('rejects an invalid sort option', async () => {
    const res = await testGet('/api/v3/models/search?sort=name')

    expect(res.statusCode).toBe(400)
  })
})
