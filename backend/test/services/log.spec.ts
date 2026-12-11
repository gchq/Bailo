import { beforeEach, describe, expect, test, vi } from 'vitest'

import { setTestConfig } from '../testUtils/setupTestConfig.js'

vi.mock('pino', () => ({
  default: Object.assign(
    vi.fn(() => ({
      info: vi.fn(),
      levels: {
        values: {},
      },
    })),
    { stdSerializers: { err: vi.fn() } },
  ),
}))

vi.mock('pino-http', () => ({
  pinoHttp: vi.fn(() => {}),
}))

beforeEach(() => {
  vi.resetModules()
})

describe('services > log', () => {
  test('targets > no_color', async () => {
    vi.stubEnv('NO_COLOR', '1')
    vi.stubEnv('NODE_ENV', 'development')

    await import('../../src/services/log.js')
    const pino = (await import('pino')).default

    expect(pino).toHaveBeenCalledWith(
      expect.objectContaining({
        transport: {
          targets: expect.arrayContaining([
            expect.objectContaining({
              target: 'pino-pretty',
              options: expect.objectContaining({
                colorize: false,
              }),
            }),
          ]),
        },
      }),
    )
  })
  test('targets > instrumentation', async () => {
    setTestConfig({ instrumentation: { enabled: true } })

    await import('../../src/services/log.js')
    const pino = (await import('pino')).default

    expect(pino).toHaveBeenCalledWith(
      expect.objectContaining({
        transport: {
          targets: expect.arrayContaining([
            expect.objectContaining({
              target: 'pino-opentelemetry-transport',
            }),
          ]),
        },
      }),
    )
  })

  test('serializers > error key uses the error serializer', async () => {
    await import('../../src/services/log.js')
    const pino = (await import('pino')).default

    expect(pino).toHaveBeenCalledWith(expect.objectContaining({ serializers: { error: pino.stdSerializers.err } }))
  })

  test('targets > production', async () => {
    vi.stubEnv('NODE_ENV', 'production')

    await import('../../src/services/log.js')
    const pino = (await import('pino')).default

    expect(pino).toHaveBeenCalledWith(
      expect.objectContaining({
        transport: {
          targets: expect.arrayContaining([
            expect.objectContaining({
              target: 'pino/file',
            }),
          ]),
        },
      }),
    )
  })

  test('mixin > adds the request ID inside a request context', async () => {
    const { requestContext, requestContextMixin } = await import('../../src/services/log.js')

    expect(requestContext.run({ reqId: 'abc' }, requestContextMixin)).toEqual({ reqId: 'abc' })
  })

  test('mixin > adds nothing outside a request context', async () => {
    const { requestContextMixin } = await import('../../src/services/log.js')

    expect(requestContextMixin()).toEqual({})
  })

  test('mixin > is passed to pino', async () => {
    const { requestContextMixin } = await import('../../src/services/log.js')
    const pino = (await import('pino')).default

    expect(pino).toHaveBeenCalledWith(expect.objectContaining({ mixin: requestContextMixin }))
  })

  test('requestContextMiddleware > exposes the request ID to code run by next', async () => {
    const { requestContextMiddleware, requestContextMixin } = await import('../../src/services/log.js')
    let mixinResult = {}

    requestContextMiddleware({ id: 'req-1' } as any, {} as any, async () => {
      await Promise.resolve()
      mixinResult = requestContextMixin()
    })
    await vi.waitFor(() => expect(mixinResult).toEqual({ reqId: 'req-1' }))
  })

  test('httpLogLevel > maps responses to levels', async () => {
    const { httpLogLevel } = await import('../../src/services/log.js')

    const req = {} as any

    expect(httpLogLevel(req, { statusCode: 200 } as any)).toBe('info')
    expect(httpLogLevel(req, { statusCode: 404 } as any)).toBe('info')
    expect(httpLogLevel(req, { statusCode: 500 } as any)).toBe('error')
    expect(httpLogLevel(req, { statusCode: 200 } as any, new Error('aborted'))).toBe('error')
  })

  test('httpLogLevel > is passed to pino-http', async () => {
    const { httpLogLevel } = await import('../../src/services/log.js')
    const { pinoHttp } = await import('pino-http')

    expect(pinoHttp).toHaveBeenCalledWith(expect.objectContaining({ customLogLevel: httpLogLevel }))
  })

  test('generateRequestId > ignores a client-supplied x-request-id', async () => {
    const { generateRequestId } = await import('../../src/services/log.js')
    const req = { headers: { 'x-request-id': 'client-id' } } as any
    const res = { setHeader: vi.fn() } as any

    const id = generateRequestId(req, res)

    expect(id).not.toBe('client-id')
    expect(id).toMatch(/^[0-9a-f-]{36}$/)
    expect(res.setHeader).toHaveBeenCalledWith('x-request-id', id)
  })

  test('generateRequestId > returns a unique ID per request', async () => {
    const { generateRequestId } = await import('../../src/services/log.js')
    const res = { setHeader: vi.fn() } as any

    expect(generateRequestId({} as any, res)).not.toBe(generateRequestId({} as any, res))
  })

  test('generateRequestId > is passed to pino-http', async () => {
    const { generateRequestId } = await import('../../src/services/log.js')
    const { pinoHttp } = await import('pino-http')

    expect(pinoHttp).toHaveBeenCalledWith(expect.objectContaining({ genReqId: generateRequestId }))
  })
})
