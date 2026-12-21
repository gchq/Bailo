import { type NextFunction, type Request, type Response } from 'express'

import audit from '../../connectors/audit/index.js'
import log from '../../services/log.js'
import { type BailoError } from '../../types/error.js'
import { GenericError, InternalError } from '../../utils/error.js'

export function bailoErrorGuard(err: unknown): err is BailoError {
  if (typeof err !== 'object' || err === null) {
    return false
  }

  if (!('code' in err) || typeof err.code !== 'number') {
    return false
  }

  if (err.code < 100 || err.code >= 600) {
    return false
  }

  // Internal and context are both unknown, so they could be any value.
  // Thus, we don't check them here.

  return true
}

// Body parser errors carry a 4xx status and `expose` but no Bailo code
function isBodyParserError(err: unknown): err is Error & { status: number } {
  return (
    Error.isError(err) &&
    'status' in err &&
    typeof err.status === 'number' &&
    err.status >= 400 &&
    err.status < 500 &&
    'expose' in err &&
    err.expose === true
  )
}

export async function expressErrorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): Promise<void> {
  // `req.log` is missing if the error was thrown before the request logger ran
  const requestLog = req.log || log

  if (isBodyParserError(err)) {
    // Log the request with the parser message, which is still returned to the caller
    err = GenericError(err.status, err.message, { method: req.method, url: req.url })
  }

  if (bailoErrorGuard(err)) {
    const logger = err.logger || requestLog
    // Client errors are expected, so only server errors are logged at error level
    const level = err.code >= 500 ? 'error' : 'warn'
    if (err.context) {
      logger[level](err.context, err.message)
    } else {
      logger[level](err.message)
    }

    delete err.context?.internal

    await audit.onError(req, err)

    res.status(err.code).json({
      error: {
        name: err.name,
        message: err.message,
        context: err.context,
      },
    })
    return
  } else if (Error.isError(err)) {
    requestLog.error(
      { err: { name: err.name, stack: err.stack } },
      'Generic Javascript error found, returning generic error to user.',
    )
    await audit.onError(req, InternalError('Internal Server Error'))
    res.status(500).json({
      error: {
        name: 'Internal Server Error',
        message: 'Unknown error - Please contact Bailo support',
      },
    })
    return
  }
  requestLog.error({ err }, 'Unknown error format was found, returning generic error to user.')
  throw err
}
