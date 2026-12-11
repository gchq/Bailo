import supertest from 'supertest'
import { describe, expect, test, vi } from 'vitest'

import audit from '../../../src/connectors/audit/__mocks__/index.js'
import { server } from '../../../src/routes.js'
import { bailoErrorGuard, expressErrorHandler } from '../../../src/routes/middleware/expressErrorHandler.js'
import log, { httpLog } from '../../../src/services/__mocks__/log.js'

vi.mock('../../../src/connectors/audit/index.js')
vi.mock('../../../src/services/log.js')

describe('middleware > expressErrorHandler', () => {
  test('bailoErrorGuard', () => {
    const error = { code: 500 }
    expect(bailoErrorGuard(error)).toBe(true)

    expect(bailoErrorGuard(undefined)).toBe(false)
    expect(bailoErrorGuard({})).toBe(false)
    expect(bailoErrorGuard({ code: 999 })).toBe(false)
  })

  test('bad error', async () => {
    const req: any = {}
    const res: any = {}

    await expect(() => expressErrorHandler({}, req, res, vi.fn() as any)).rejects.toThrow()
  })

  test('good error', async () => {
    const error = { code: 299, name: 'test', message: 'message', context: { fake: true } }
    const req: any = { log: { warn: vi.fn() } }

    const json = vi.fn()
    const res: any = { status: vi.fn(() => ({ json })) }
    await expressErrorHandler(error, req, res, vi.fn() as any)

    expect(res.status).toHaveBeenCalledWith(error.code)
    expect(json).toHaveBeenCalled()
    expect(json.mock.calls.at(-1)).toMatchSnapshot()
  })

  test('audit > expected call', async () => {
    const error = { code: 299, name: 'test', message: 'message', context: { fake: true } }
    const req: any = { log: { warn: vi.fn() } }

    const json = vi.fn()
    const res: any = { status: vi.fn(() => ({ json })) }
    await expressErrorHandler(error, req, res, vi.fn() as any)

    expect(audit.onError).toHaveBeenCalled()
    expect(audit.onError.mock.calls.at(0)?.at(1)).toMatchSnapshot()
  })

  test('bailo error > client error > logs at warn level', async () => {
    const error = { code: 404, name: 'test', message: 'message', context: { fake: true } }
    const req: any = { log: { warn: vi.fn(), error: vi.fn() } }
    const res: any = { status: vi.fn(() => ({ json: vi.fn() })) }

    await expressErrorHandler(error, req, res, vi.fn() as any)

    expect(req.log.warn).toHaveBeenCalledWith(error.context, error.message)
    expect(req.log.error).not.toHaveBeenCalled()
  })

  test('bailo error > server error > logs at error level', async () => {
    const error = { code: 500, name: 'test', message: 'message', context: { fake: true } }
    const req: any = { log: { warn: vi.fn(), error: vi.fn() } }
    const res: any = { status: vi.fn(() => ({ json: vi.fn() })) }

    await expressErrorHandler(error, req, res, vi.fn() as any)

    expect(req.log.error).toHaveBeenCalledWith(error.context, error.message)
    expect(req.log.warn).not.toHaveBeenCalled()
  })

  test('bailo error > no request logger > falls back to the global logger', async () => {
    const error = { code: 400, name: 'test', message: 'message' }
    const req: any = {}
    const res: any = { status: vi.fn(() => ({ json: vi.fn() })) }

    await expressErrorHandler(error, req, res, vi.fn() as any)

    expect(log.warn).toHaveBeenCalledWith(error.message)
  })

  test('generic error > logs at error level with the request logger', async () => {
    const error = new Error('unexpected')
    const req: any = { log: { warn: vi.fn(), error: vi.fn() } }
    const json = vi.fn()
    const res: any = { status: vi.fn(() => ({ json })) }

    await expressErrorHandler(error, req, res, vi.fn() as any)

    expect(res.status).toHaveBeenCalledWith(500)
    expect(req.log.error).toHaveBeenCalledWith(
      { err: { name: 'Error', stack: error.stack } },
      expect.stringContaining('Generic Javascript error'),
    )
    expect(log.error).not.toHaveBeenCalled()
  })

  test('body parser > malformed json > logs request and returns 400', async () => {
    const res = await supertest(server)
      .post('/api/v2/model')
      .set('Content-Type', 'application/json')
      .send('{"name": "bad\ncontrol"}')

    expect(res.status).toBe(400)
    expect(res.body.error.message).toContain('Bad control character')
    // The request logger runs before the body parser, so parser errors are logged against the request
    expect(httpLog).toHaveBeenCalled()
    expect(log.warn).toHaveBeenCalledWith(
      { method: 'POST', url: '/api/v2/model' },
      expect.stringContaining('Bad control character'),
    )
  })
})
