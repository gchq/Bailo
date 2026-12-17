import { type UserInterface } from '../../models/User.js'
import { BAILO_ID_HEADER, USER_HEADER } from '../../routes/middleware/userEscalation.js'
import {
  type EntrySearchOptionsParams,
  type EntrySearchResultWithErrors,
  type SystemStatus,
} from '../../types/types.js'
import config from '../../utils/config.js'
import { InternalError, toBailoError } from '../../utils/error.js'
import { BasePeerConnector } from './base.js'

const emptyPing: SystemStatus = {
  ping: '',
}

export class BailoPeerConnector extends BasePeerConnector {
  init() {
    return Promise.resolve(true)
  }

  async searchEntries(user: UserInterface, opts: EntrySearchOptionsParams): Promise<EntrySearchResultWithErrors> {
    const query: URLSearchParams = new URLSearchParams()
    if (opts.search) {
      query.append('search', opts.search)
    }
    if (opts.kind?.length) {
      opts.kind.forEach((kind) => query.append('kind', kind))
    }
    if (opts.organisations?.length) {
      opts.organisations.forEach((organisation) => query.append('organisations', organisation))
    }
    if (opts.states?.length) {
      opts.states.forEach((state) => query.append('states', state))
    }
    if (opts.libraries?.length) {
      opts.libraries.forEach((library) => query.append('libraries', library))
    }
    if (opts.filters?.length) {
      opts.filters.forEach((filter) => query.append('filters', filter))
    }
    if (opts.sort) {
      query.append('sort', opts.sort)
    }
    if (opts.offset !== undefined) {
      query.append('offset', opts.offset.toString())
    }
    if (opts.limit !== undefined && opts.limit !== null) {
      query.append('limit', opts.limit.toString())
    }

    const path = `/models/search?${query.toString()}`
    const results = await this.request<EntrySearchResultWithErrors>(`/api/v3${path}`, user).catch((err) => {
      // Older Bailo peers have no v3 search route; v2 ignores sort/offset/limit and never returns hasMore
      if (err.context?.status === 404) {
        return this.request<EntrySearchResultWithErrors>(`/api/v2${path}`, user)
      }
      throw err
    })

    return {
      models: results.models.map((model) => ({
        ...model,
        peerId: this.getId(),
      })),
      errors: results.errors,
      hasMore: results.hasMore,
    }
  }

  async getPeerStatus(): Promise<SystemStatus> {
    if (this.isDisabled()) {
      return emptyPing
    }

    return this.request<SystemStatus>('/api/v2/system/status').catch((err) => {
      return {
        error: toBailoError(err),
        ...emptyPing,
      }
    })
  }

  async request<T>(path: string, user?: UserInterface) {
    let res: Response
    const requestUrl = this.config.baseUrl.concat(path)

    const headers = new Headers({
      [BAILO_ID_HEADER]: config.federation.id,
    })

    // If user is provided and escalation is enabled then add the user header
    if (user && user.dn !== '' && config.federation.isEscalationEnabled) {
      headers.set(USER_HEADER, user.dn)
    }

    try {
      res = await fetch(requestUrl, {
        dispatcher: this.getHttpsDispatcher(),
        headers,
      })
    } catch (err) {
      throw InternalError('Unable to communicate with peer.', {
        err,
      })
    }

    if (!res.ok) {
      const context = {
        url: res.url,
        status: res.status,
        statusText: res.statusText,
      }
      throw InternalError('Non-200 response from remote', context)
    }

    let body: T

    try {
      body = (await res.json()) as T
    } catch (err) {
      throw InternalError('Unexpected response from peer', { err })
    }

    return body
  }
}
