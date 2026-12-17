import { type RequestHandler } from 'express'
import type { PathParams } from 'express-serve-static-core'

import { type UserInterface } from '../../models/User.js'
import { checkAuthentication, getTokenFromAuthHeader } from '../../routes/middleware/defaultAuthentication.js'
import { type ServiceCheck } from '../../types/types.js'
import { type RoleKeys, type UserInformation } from './constants.js'

export abstract class BaseAuthenticationConnector {
  /** Health checks for upstream services used by this connector, shown on the admin service status page */
  getServiceChecks(): ServiceCheck[] {
    return []
  }

  abstract hasRole(user: UserInterface, role: RoleKeys): Promise<boolean>

  abstract queryEntities(query: string): Promise<Array<{ kind: string; id: string }>>
  abstract getEntities(user: UserInterface): Promise<Array<string>>
  abstract getUserInformation(userEntity: string): Promise<UserInformation>
  abstract getEntityMembers(entity: string): Promise<Array<string>>

  async getUserInformationList(entity: string): Promise<UserInformation[]> {
    const entities = await this.getEntityMembers(entity)
    return Promise.all(entities.map((member) => this.getUserInformation(member)))
  }

  authenticationMiddleware(): Array<{ path?: PathParams; middleware: Array<RequestHandler> }> {
    return [
      {
        path: '/api/v2/token',
        middleware: [getTokenFromAuthHeader],
      },
      {
        path: '/api/v2',
        middleware: [getTokenFromAuthHeader, checkAuthentication],
      },
      {
        path: '/api/v3/token',
        middleware: [getTokenFromAuthHeader],
      },
      {
        path: '/api/v3',
        middleware: [getTokenFromAuthHeader, checkAuthentication],
      },
    ]
  }
}
