import NodeCache from 'node-cache'

import audit from '../../connectors/audit/index.js'
import { Roles } from '../../connectors/authentication/constants.js'
import authentication from '../../connectors/authentication/index.js'
import authorisation from '../../connectors/authorisation/index.js'
import metrics from '../../connectors/metrics/index.js'
import peers from '../../connectors/peer/index.js'
import { type UserInterface } from '../../models/User.js'
import { type ServiceCheck, ServiceState, type ServiceStatus } from '../../types/types.js'
import config from '../../utils/config.js'
import { Forbidden, InternalError } from '../../utils/error.js'
import log from '../log.js'
import { builtInChecks } from './builtInChecks.js'

export type ServiceStatusResult = {
  services: ServiceStatus[]
  checkedAt: string
}

const CACHE_KEY = 'serviceStatus'

const registeredChecks: ServiceCheck[] = []
const statusCache = new NodeCache({ stdTTL: config.serviceStatus.cacheTtlSeconds, useClones: false })
let inFlight: Promise<ServiceStatusResult> | undefined

/**
 * Add a check for a service that is neither built-in nor provided by a connector.
 * Custom connectors should override `getServiceChecks()` instead.
 */
export function registerServiceCheck(check: ServiceCheck) {
  if (getAllChecks().some((existing) => existing.id === check.id)) {
    throw InternalError('A service check with this ID already exists.', { id: check.id })
  }
  registeredChecks.push(check)
}

function getConnectorChecks(): ServiceCheck[] {
  return [
    ...authentication.getServiceChecks(),
    ...authorisation.getServiceChecks(),
    ...audit.getServiceChecks(),
    ...metrics.getServiceChecks(),
    ...peers.getServiceChecks(),
  ]
}

function getAllChecks(): ServiceCheck[] {
  return [...builtInChecks, ...getConnectorChecks(), ...registeredChecks]
}

function getErrorMessage(error: unknown) {
  if (Error.isError(error)) {
    return error.message
  }
  return 'Unknown error.'
}

class CheckTimeoutError extends Error {}

/** Run a check, aborting its signal and rejecting with a `CheckTimeoutError` if it takes longer than `timeoutMs` */
async function runWithTimeout(check: ServiceCheck, timeoutMs: number) {
  const controller = new AbortController()
  const timeout = setTimeout(
    () => controller.abort(new CheckTimeoutError(`Check timed out after ${timeoutMs}ms.`)),
    timeoutMs,
  )
  const aborted = new Promise<never>((_resolve, reject) => {
    controller.signal.addEventListener('abort', () => reject(controller.signal.reason), { once: true })
  })
  try {
    return await Promise.race([check.check(controller.signal), aborted])
  } finally {
    clearTimeout(timeout)
  }
}

export async function runCheck(check: ServiceCheck): Promise<ServiceStatus> {
  const { id, name, category } = check

  const start = performance.now()
  try {
    if (!check.isEnabled()) {
      return { id, name, category, state: ServiceState.Disabled }
    }

    const result = await runWithTimeout(check, config.serviceStatus.checkTimeoutMs)
    return {
      id,
      name,
      category,
      state: ServiceState.Up,
      responseTimeMs: Math.round(performance.now() - start),
      ...(result?.message && { message: result.message }),
    }
  } catch (error) {
    log.warn({ id, error }, 'Service status check failed.')
    return {
      id,
      name,
      category,
      state: ServiceState.Down,
      // A timed out check only reports how long the timeout was, not how long the service took to respond
      ...(!(error instanceof CheckTimeoutError) && { responseTimeMs: Math.round(performance.now() - start) }),
      message: getErrorMessage(error),
    }
  }
}

async function runAllChecks(): Promise<ServiceStatusResult> {
  const services = await Promise.all(getAllChecks().map((check) => runCheck(check)))
  return { services, checkedAt: new Date().toISOString() }
}

export async function getServiceStatuses(
  user: UserInterface,
  { refresh = false }: { refresh?: boolean } = {},
): Promise<ServiceStatusResult> {
  if (!(await authentication.hasRole(user, Roles.Admin))) {
    throw Forbidden('You do not have the required role.', { userDn: user.dn, requiredRole: Roles.Admin })
  }

  const cached = statusCache.get<ServiceStatusResult>(CACHE_KEY)
  if (cached !== undefined && !refresh) {
    return cached
  }

  // Share one run between concurrent requests
  if (!inFlight) {
    inFlight = runAllChecks()
      .then((result) => {
        statusCache.set(CACHE_KEY, result)
        return result
      })
      .finally(() => {
        inFlight = undefined
      })
  }

  return inFlight
}
