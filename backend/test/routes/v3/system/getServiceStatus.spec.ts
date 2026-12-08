import { describe, expect, test, vi } from 'vitest'

import audit from '../../../../src/connectors/audit/__mocks__/index.js'
import { Forbidden } from '../../../../src/utils/error.js'
import { testGet } from '../../../testUtils/routes.js'

vi.mock('../../../../src/connectors/audit/index.js')

const mockServiceStatus = vi.hoisted(() => ({
  getServiceStatuses: vi.fn(),
}))
vi.mock('../../../../src/services/serviceStatus/index.js', () => mockServiceStatus)

describe('routes > system > getServiceStatus', () => {
  test('200 > ok', async () => {
    mockServiceStatus.getServiceStatuses.mockResolvedValue({
      services: [
        { id: 'mongo', name: 'MongoDB', category: 'Database', state: 'up', responseTimeMs: 3 },
        { id: 'email', name: 'Email', category: 'Notifications', state: 'disabled' },
      ],
      checkedAt: '2026-12-08T00:00:00.000Z',
    })

    const res = await testGet('/api/v3/system/services')

    expect(res.statusCode).toBe(200)
    expect(res.body).matchSnapshot()
    expect(audit.onViewServiceStatus).toHaveBeenCalled()
    expect(mockServiceStatus.getServiceStatuses).toHaveBeenCalledWith(expect.anything(), { refresh: false })
  })

  test('200 > refresh', async () => {
    mockServiceStatus.getServiceStatuses.mockResolvedValue({ services: [], checkedAt: '2026-12-08T00:00:00.000Z' })

    const res = await testGet('/api/v3/system/services?refresh=true')

    expect(res.statusCode).toBe(200)
    expect(mockServiceStatus.getServiceStatuses).toHaveBeenCalledWith(expect.anything(), { refresh: true })
  })

  test('400 > invalid refresh value', async () => {
    const res = await testGet('/api/v3/system/services?refresh=maybe')

    expect(res.statusCode).toBe(400)
  })

  test('403 > non-admin', async () => {
    mockServiceStatus.getServiceStatuses.mockRejectedValue(Forbidden('You do not have the required role.'))

    const res = await testGet('/api/v3/system/services')

    expect(res.statusCode).toBe(403)
    expect(audit.onViewServiceStatus).not.toHaveBeenCalled()
  })
})
