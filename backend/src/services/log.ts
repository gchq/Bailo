import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import { type IncomingMessage, type ServerResponse } from 'node:http'

import { type NextFunction, type Request, type Response } from 'express'
import pino from 'pino'
import { pinoHttp } from 'pino-http'

import config from '../utils/config.js'

interface RequestContext {
  reqId: string
}

// Lets logs from services and background work started by a request carry that request's ID
export const requestContext = new AsyncLocalStorage<RequestContext>()

export function requestContextMixin(): Partial<RequestContext> {
  const context = requestContext.getStore()
  return context ? { reqId: context.reqId } : {}
}

const targets: pino.TransportTargetOptions<Record<string, any>>[] = []

if (process.env.NODE_ENV !== 'production') {
  targets.push({
    level: config.log.level,
    target: 'pino-pretty',
    options: {
      colorize: !process.env.NO_COLOR,
      singleLine: true,
    },
  })
} else {
  // In production environments output plain JSON logs
  targets.push({
    level: config.log.level,
    target: 'pino/file',
    options: { destination: 1 },
  })
}

if (config.instrumentation.enabled) {
  targets.push({
    target: 'pino-opentelemetry-transport',
  })
}

const log = pino({
  name: 'bailo',
  level: config.log.level,
  transport: {
    targets,
  },
  // pino only serialises errors under `err` by default, so `{ error }` would otherwise log as `{}`
  serializers: { error: pino.stdSerializers.err },
  mixin: requestContextMixin,
})

export default log

export const httpLog = pinoHttp({
  wrapSerializers: false,
  logger: log,
  customLogLevel: httpLogLevel,
  // The serializers are bound by the middleware order whereas this function is not.
  customSuccessObject(req: Request, res, originalLog) {
    return {
      ...originalLog,
      user: req.user,
    }
  },
  serializers: {
    req: function customReqSerializer(req) {
      return {
        id: req.id,
        method: req.method,
        url: req.url,
        clientIp: req.headers['x-forwarded-for'] || req.remoteAddress,
        ...(req.headers['user-agent'] && { agent: req.headers['user-agent'] }),
        // trim each value in body to 128 characters maximum
        ...(req.body && {
          body: Object.fromEntries(
            Object.entries(req.body).map(([k, v]) => [
              k,
              typeof v === 'string' ? v.substring(0, 128) : JSON.stringify(v).substring(0, 128),
            ]),
          ),
        }),
      }
    },
    res: function customResSerializer(res) {
      return {
        id: res.id,
        statusCode: res.statusCode,
      }
    },
  },
  genReqId: generateRequestId,
})

// Always generated server-side, as a client-supplied `x-request-id` is not guaranteed to be unique
export function generateRequestId(_req: IncomingMessage, res: ServerResponse): string {
  const id = randomUUID()
  res.setHeader('x-request-id', id)
  return id
}

export function httpLogLevel(_req: IncomingMessage, res: ServerResponse, err?: Error): pino.Level {
  return err || res.statusCode >= 500 ? 'error' : 'info'
}

export function requestContextMiddleware(req: Request, _res: Response, next: NextFunction) {
  requestContext.run({ reqId: String(req.id) }, next)
}
