import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { type ServiceCheck } from '../../src/types/types.js'
import { setTestConfig } from '../testUtils/setupTestConfig.js'

const authenticationMock = vi.hoisted(() => ({
  hasRole: vi.fn(),
  getServiceChecks: vi.fn(() => [] as ServiceCheck[]),
}))
vi.mock('../../src/connectors/authentication/index.js', () => ({ default: authenticationMock }))

vi.mock('../../src/connectors/authorisation/index.js', () => ({ default: { getServiceChecks: () => [] } }))
vi.mock('../../src/connectors/audit/index.js', () => ({ default: { getServiceChecks: () => [] } }))
vi.mock('../../src/connectors/metrics/index.js', () => ({ default: { getServiceChecks: () => [] } }))

const peersMock = vi.hoisted(() => ({
  getServiceChecks: vi.fn(() => [] as ServiceCheck[]),
}))
vi.mock('../../src/connectors/peer/index.js', () => ({ default: peersMock }))

const builtInChecksMock = vi.hoisted(() => ({
  builtInChecks: [] as ServiceCheck[],
}))
vi.mock('../../src/services/serviceStatus/builtInChecks.js', () => builtInChecksMock)

function buildCheck(overrides: Partial<ServiceCheck> = {}): ServiceCheck {
  return {
    id: 'test',
    name: 'Test service',
    category: 'Testing',
    isEnabled: () => true,
    check: vi.fn(async () => undefined),
    ...overrides,
  }
}

async function importService() {
  return import('../../src/services/serviceStatus/index.js')
}

const adminUser = { dn: 'admin' } as any

describe('services > serviceStatus', () => {
  beforeEach(() => {
    vi.resetModules()
    authenticationMock.hasRole.mockResolvedValue(true)
    builtInChecksMock.builtInChecks = []
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test('getServiceStatuses > non-admin is forbidden', async () => {
    authenticationMock.hasRole.mockResolvedValue(false)
    const { getServiceStatuses } = await importService()

    await expect(getServiceStatuses({ dn: 'user' } as any)).rejects.toThrow('You do not have the required role.')
  })

  test('getServiceStatuses > reports up, down and disabled services', async () => {
    builtInChecksMock.builtInChecks = [
      buildCheck({ id: 'up', check: async () => ({ message: 'API version 2.0' }) }),
      buildCheck({
        id: 'down',
        check: async () => {
          throw new Error('Connection refused.')
        },
      }),
      buildCheck({ id: 'disabled', isEnabled: () => false }),
    ]
    const { getServiceStatuses } = await importService()

    const { services, checkedAt } = await getServiceStatuses(adminUser)

    expect(checkedAt).toBeDefined()
    expect(services.map(({ id, state, message }) => ({ id, state, message }))).toEqual([
      { id: 'up', state: 'up', message: 'API version 2.0' },
      { id: 'down', state: 'down', message: 'Connection refused.' },
      { id: 'disabled', state: 'disabled', message: undefined },
    ])
  })

  test('getServiceStatuses > disabled checks are not run', async () => {
    const check = vi.fn()
    builtInChecksMock.builtInChecks = [buildCheck({ isEnabled: () => false, check })]
    const { getServiceStatuses } = await importService()

    await getServiceStatuses(adminUser)

    expect(check).not.toHaveBeenCalled()
  })

  test('getServiceStatuses > includes connector checks', async () => {
    authenticationMock.getServiceChecks.mockReturnValue([buildCheck({ id: 'custom-auth' })])
    peersMock.getServiceChecks.mockReturnValue([buildCheck({ id: 'peer-a' })])
    const { getServiceStatuses } = await importService()

    const { services } = await getServiceStatuses(adminUser)

    expect(services.map((service) => service.id)).toEqual(['custom-auth', 'peer-a'])
  })

  test('getServiceStatuses > reports a check that times out as down', async () => {
    setTestConfig({ serviceStatus: { checkTimeoutMs: 10 } })
    builtInChecksMock.builtInChecks = [buildCheck({ check: () => new Promise(() => {}) })]
    const { getServiceStatuses } = await importService()

    const { services } = await getServiceStatuses(adminUser)

    expect(services[0]).toMatchObject({ state: 'down', message: 'Check timed out after 10ms.' })
  })

  test('getServiceStatuses > omits the response time of a check that times out', async () => {
    setTestConfig({ serviceStatus: { checkTimeoutMs: 10 } })
    builtInChecksMock.builtInChecks = [buildCheck({ check: () => new Promise(() => {}) })]
    const { getServiceStatuses } = await importService()

    const { services } = await getServiceStatuses(adminUser)

    expect(services[0]).not.toHaveProperty('responseTimeMs')
  })

  test('getServiceStatuses > omits the response time of a check that rejects with its aborted signal', async () => {
    setTestConfig({ serviceStatus: { checkTimeoutMs: 10 } })
    builtInChecksMock.builtInChecks = [
      buildCheck({
        check: (signal) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(signal.reason))
          }),
      }),
    ]
    const { getServiceStatuses } = await importService()

    const { services } = await getServiceStatuses(adminUser)

    expect(services[0]).toMatchObject({ state: 'down', message: 'Check timed out after 10ms.' })
    expect(services[0]).not.toHaveProperty('responseTimeMs')
  })

  test('getServiceStatuses > keeps the response time of a check that fails with its own timeout error', async () => {
    builtInChecksMock.builtInChecks = [
      buildCheck({
        check: async () => {
          throw new DOMException('The operation timed out.', 'TimeoutError')
        },
      }),
    ]
    const { getServiceStatuses } = await importService()

    const { services } = await getServiceStatuses(adminUser)

    expect(services[0]).toMatchObject({ state: 'down', responseTimeMs: expect.any(Number) })
  })

  test('getServiceStatuses > includes the response time of up and failed checks', async () => {
    builtInChecksMock.builtInChecks = [
      buildCheck({ id: 'up' }),
      buildCheck({
        id: 'down',
        check: async () => {
          throw new Error('Connection refused.')
        },
      }),
    ]
    const { getServiceStatuses } = await importService()

    const { services } = await getServiceStatuses(adminUser)

    expect(services).toMatchObject([
      { id: 'up', responseTimeMs: expect.any(Number) },
      { id: 'down', responseTimeMs: expect.any(Number) },
    ])
  })

  test('getServiceStatuses > reports a check whose isEnabled throws as down', async () => {
    builtInChecksMock.builtInChecks = [
      buildCheck({
        id: 'broken',
        isEnabled: () => {
          throw new Error('Missing configuration.')
        },
      }),
      buildCheck({ id: 'working' }),
    ]
    const { getServiceStatuses } = await importService()

    const { services } = await getServiceStatuses(adminUser)

    expect(services.map(({ id, state }) => ({ id, state }))).toEqual([
      { id: 'broken', state: 'down' },
      { id: 'working', state: 'up' },
    ])
  })

  test('getServiceStatuses > aborts the signal of a check that times out', async () => {
    setTestConfig({ serviceStatus: { checkTimeoutMs: 10 } })
    let checkSignal: AbortSignal | undefined
    builtInChecksMock.builtInChecks = [
      buildCheck({
        check: (signal) => {
          checkSignal = signal
          return new Promise(() => {})
        },
      }),
    ]
    const { getServiceStatuses } = await importService()

    await getServiceStatuses(adminUser)

    expect(checkSignal?.aborted).toBe(true)
  })

  test('getServiceStatuses > refresh during a run shares that run', async () => {
    const check = vi.fn(async () => undefined)
    builtInChecksMock.builtInChecks = [buildCheck({ check })]
    const { getServiceStatuses } = await importService()

    await Promise.all([getServiceStatuses(adminUser), getServiceStatuses(adminUser, { refresh: true })])

    expect(check).toHaveBeenCalledTimes(1)
  })

  test('getServiceStatuses > serves repeat and concurrent calls from one run', async () => {
    const check = vi.fn(async () => undefined)
    builtInChecksMock.builtInChecks = [buildCheck({ check })]
    const { getServiceStatuses } = await importService()

    await Promise.all([getServiceStatuses(adminUser), getServiceStatuses(adminUser)])
    await getServiceStatuses(adminUser)

    expect(check).toHaveBeenCalledTimes(1)
  })

  test('getServiceStatuses > refresh bypasses the cache', async () => {
    const check = vi.fn(async () => undefined)
    builtInChecksMock.builtInChecks = [buildCheck({ check })]
    const { getServiceStatuses } = await importService()

    await getServiceStatuses(adminUser)
    await getServiceStatuses(adminUser, { refresh: true })
    await getServiceStatuses(adminUser)

    expect(check).toHaveBeenCalledTimes(2)
  })

  test('getServiceStatuses > runs the checks again after the cache expires', async () => {
    vi.useFakeTimers()
    setTestConfig({ serviceStatus: { cacheTtlSeconds: 30 } })
    const check = vi.fn(async () => undefined)
    builtInChecksMock.builtInChecks = [buildCheck({ check })]
    const { getServiceStatuses } = await importService()

    await getServiceStatuses(adminUser)
    vi.advanceTimersByTime(31 * 1000)
    await getServiceStatuses(adminUser)

    expect(check).toHaveBeenCalledTimes(2)
  })

  test('registerServiceCheck > registered checks are included', async () => {
    const { getServiceStatuses, registerServiceCheck } = await importService()

    registerServiceCheck(buildCheck({ id: 'custom' }))
    const { services } = await getServiceStatuses(adminUser)

    expect(services.map((service) => service.id)).toEqual(['custom'])
  })

  test('registerServiceCheck > duplicate ID throws', async () => {
    builtInChecksMock.builtInChecks = [buildCheck({ id: 'mongo' })]
    const { registerServiceCheck } = await importService()

    expect(() => registerServiceCheck(buildCheck({ id: 'mongo' }))).toThrow(
      'A service check with this ID already exists.',
    )
  })
})
