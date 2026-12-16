/**
 * Each Bailo instance is responsible for it's own authentication.
 * User escalation validation here is kept to a minimum, and only runs
 * if it is enabled in config.
 */

import { type NextFunction, type Request, type Response } from 'express'

import log from '../../services/log.js'
import config from '../../utils/config.js'

export const USER_HEADER = 'x-user'
export const BAILO_ID_HEADER = 'x-bailo-id'

/**
 * Checks if the provided user is in the allow list under an allowed bailo instance.
 * @param user The userId - This will be the system or system user.
 * @param instance The Bailo federation instanceId.
 */
export const isAuthorisedToEscalate = (userId: string, instanceId: string): boolean => {
  const peer = config.federation.peers[instanceId]
  if (!peer) {
    log.warn({ instanceId }, 'Not a known Bailo instance, please update the config if it is missing.')
    return false
  }

  const allowedUsers = peer.allowedSystemUserIds ?? []
  const isAuthorised = allowedUsers.includes(userId)

  if (!isAuthorised) {
    log.warn({ userId, instanceId }, 'The system user is not in the allow list for this instance.')
    return false
  }

  return true
}

/**
 * Check if a request needs escalation, and if authorised then escalate it
 * from the system system user to the original requesting user.
 */
export function escalateUser(req: Request, _res: Response, next: NextFunction) {
  // If escalation is enabled then check if the request requires escalating
  if (config.federation.isEscalationEnabled) {
    const requestingUser = req.header(USER_HEADER)
    const bailoId = req.header(BAILO_ID_HEADER)

    if (requestingUser && req.user.dn && bailoId && typeof bailoId === 'string') {
      // Check the requesting system user is authorised and part of an accepted Bailo instance
      const systemUser = req.user.dn
      const isAuthorised = isAuthorisedToEscalate(systemUser, bailoId)
      if (isAuthorised) {
        // Escalate from the system system user to the original requesting user
        req.user = { dn: requestingUser }
        log.info({ systemUser, requestingUser }, 'System user escalation applied.')
      }
    }
  }
  next()
}
