import { type Mock, vi } from 'vitest'

// Minimal pino-like logger mock
const log: Record<string, Mock> = {
  fatal: vi.fn(),
  error: vi.fn(),
  warn: vi.fn(),
  info: vi.fn(),
  debug: vi.fn(),
  trace: vi.fn(),
  child: vi.fn(() => log),
}

export default log

// Minimal pino-http mock
export const httpLog: Mock = vi.fn((req: any, _res: any, next?: () => void) => {
  // simulate req.id and req.log behaviour
  if (!req.id) {
    req.id = 'test-request-id'
  }
  if (!req.log) {
    req.log = log
  }
  if (next) {
    next()
  }
})

export const requestContextMiddleware: Mock = vi.fn((_req: any, _res: any, next: () => void) => next())
