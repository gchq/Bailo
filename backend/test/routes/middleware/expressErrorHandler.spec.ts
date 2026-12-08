import supertest from 'supertest'
import { describe, expect, test, vi } from 'vitest'

import audit from '../../../src/connectors/audit/__mocks__/index.js'
import { server } from '../../../src/routes.js'
import { bailoErrorGuard, expressErrorHandler } from '../../../src/routes/middleware/expressErrorHandler.js'
import log from '../../../src/services/__mocks__/log.js'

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

  test('body parser > malformed json > logs request and returns 400', async () => {
    const res = await supertest(server)
      .post('/api/v2/model')
      .set('Content-Type', 'application/json')
      .send('{"name": "bad\ncontrol"}')

    expect(res.status).toBe(400)
    expect(res.body.error.message).toContain('Bad control character')
    expect(log.warn).toHaveBeenCalledWith(
      { method: 'POST', url: '/api/v2/model' },
      expect.stringContaining('Bad control character'),
    )
  })
})
