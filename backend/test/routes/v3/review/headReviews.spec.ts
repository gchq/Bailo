import { describe, expect, test, vi } from 'vitest'

import audit from '../../../../src/connectors/audit/__mocks__/index.js'
import { testGet, testHead } from '../../../testUtils/routes.js'

vi.mock('../../../../src/connectors/audit/index.js')

const mockReviewService = vi.hoisted(() => ({
  countReviewsForUser: vi.fn(() => Promise.resolve(4)),
}))
vi.mock('../../../../src/services/v3/review.js', () => mockReviewService)

describe('routes > review > headReviews', () => {
  test('200 > returns the count in the x-count header without a body', async () => {
    const res = await testHead('/api/v3/reviews?open=true&kind=release&kind=access')

    expect(res.statusCode).toBe(200)
    expect(res.header['x-count']).toBe('4')
    expect(res.body).toStrictEqual({})
    expect(res.text).toBeUndefined()
  })

  test('parses the kinds and open filter for the service', async () => {
    await testHead('/api/v3/reviews?open=true&kind=release&kind=access')

    expect(mockReviewService.countReviewsForUser).toHaveBeenCalledWith(expect.anything(), {
      kinds: ['release', 'access'],
      open: true,
    })
  })

  test('accepts a single kind', async () => {
    await testHead('/api/v3/reviews?kind=lifecycle&open=false')

    expect(mockReviewService.countReviewsForUser).toHaveBeenCalledWith(expect.anything(), {
      kinds: ['lifecycle'],
      open: false,
    })
  })

  test('leaves the filters unset when none are given', async () => {
    const res = await testHead('/api/v3/reviews')

    expect(res.statusCode).toBe(200)
    expect(mockReviewService.countReviewsForUser).toHaveBeenCalledWith(expect.anything(), {
      kinds: undefined,
      open: undefined,
    })
  })

  test('400 > rejects an unknown kind', async () => {
    const res = await testHead('/api/v3/reviews?kind=unknown')

    expect(res.statusCode).toBe(400)
    expect(mockReviewService.countReviewsForUser).not.toHaveBeenCalled()
  })

  test('400 > rejects a non boolean open value', async () => {
    const res = await testHead('/api/v3/reviews?open=yes')

    expect(res.statusCode).toBe(400)
  })

  test('400 > rejects unknown query parameters', async () => {
    const res = await testHead('/api/v3/reviews?mine=false')

    expect(res.statusCode).toBe(400)
    expect(mockReviewService.countReviewsForUser).not.toHaveBeenCalled()
  })

  test('does not audit the count', async () => {
    await testHead('/api/v3/reviews?open=true')

    expect(audit.onSearchReviews).not.toHaveBeenCalled()
  })

  test('404 > GET is not supported', async () => {
    const res = await testGet('/api/v3/reviews')

    expect(res.statusCode).toBe(404)
    expect(mockReviewService.countReviewsForUser).not.toHaveBeenCalled()
  })
})
