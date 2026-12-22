import { fileURLToPath } from 'node:url'

import { type Logger } from 'pino'

import { type BailoError, isBailoError } from '../types/error.js'
import { type RegistryError } from '../types/RegistryError.js'
import { type RegistryErrorResponseBody } from './registryResponseTypes.js'

// Stack frames may reference this module by URL or by path depending on the runtime
const thisModuleLocations = [import.meta.url, fileURLToPath(import.meta.url)]

export function GenericError(code: number, message: string, context?: BailoError['context'], logger?: Logger) {
  const err = Error(message) as BailoError

  err.name = 'Bailo Error'

  if (err.stack) {
    // Remove this file from stack traces.
    err.stack = err.stack
      .split('\n')
      .filter((line) => !thisModuleLocations.some((location) => line.includes(location)))
      .join('\n')
  }

  err.code = code
  err.context = context

  Object.defineProperty(err, 'logger', {
    value: logger,
    enumerable: false,
  })

  Object.defineProperty(err, 'message', {
    value: message,
    enumerable: true,
  })

  return err
}

export function BadReq(message: string, context?: BailoError['context'], logger?: Logger) {
  return GenericError(400, message, context, logger)
}

export function Unauthorized(message: string, context?: BailoError['context'], logger?: Logger) {
  return GenericError(401, message, context, logger)
}

export function Forbidden(message: string, context?: BailoError['context'], logger?: Logger) {
  return GenericError(403, message, context, logger)
}

export function NotFound(message: string, context?: BailoError['context'], logger?: Logger) {
  return GenericError(404, message, context, logger)
}

export function Conflict(message: string, context?: BailoError['context'], logger?: Logger) {
  return GenericError(409, message, context, logger)
}

export function ContentTooLarge(message: string, context?: BailoError['context'], logger?: Logger) {
  return GenericError(413, message, context, logger)
}

export function UnsatisfiableRange(message: string, context?: BailoError['context'], logger?: Logger) {
  return GenericError(416, message, context, logger)
}

export function InternalError(message: string, context?: BailoError['context'], logger?: Logger) {
  return GenericError(500, message, context, logger)
}

export function NotImplemented(message: string, context?: BailoError['context'], logger?: Logger) {
  return GenericError(501, message, context, logger)
}

export function UnprocessableContent(message: string, context?: BailoError['context'], logger?: Logger) {
  return GenericError(422, message, context, logger)
}

export function ConfigurationError(message: string, context?: BailoError['context'], logger?: Logger) {
  return GenericError(503, `BAILO configuration error: ${message}`, context, logger)
}

export function RegistryError(error: RegistryErrorResponseBody, context?: BailoError['context'], logger?: Logger) {
  const registryError = GenericError(500, `Error response received from registry.`, context, logger) as RegistryError
  registryError.name = 'Registry Error'
  registryError.errors = error.errors

  return registryError
}

export function toBailoError(err: unknown, context?: BailoError['context'], code: number = 500): BailoError {
  if (isBailoError(err)) {
    return err
  } else if (Error.isError(err)) {
    return InternalError(err.message, { ...context, err })
  }
  return GenericError(code, String(err), { ...context, cause: err })
}
