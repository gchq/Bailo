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

// Matches the maximum page size accepted by the v3 search route
const peerSearchPageLimit = 100

function searchPath(query: URLSearchParams, offset: number | undefined, limit: number | null | undefined) {
  const pageQuery = new URLSearchParams(query)
  if (offset !== undefined) {
    pageQuery.append('offset', offset.toString())
  }
  if (limit !== undefined && limit !== null) {
    pageQuery.append('limit', limit.toString())
  }
  return `/models/search?${pageQuery.toString()}`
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

    const results = await this.searchV3(user, query, opts.offset, opts.limit).catch(async (err) => {
      // Older Bailo peers have no v3 search route, and v2 ignores sort, offset and limit
      if (err.context?.status === 404) {
        const v2Results = await this.request<EntrySearchResultWithErrors>(
          `/api/v2${searchPath(query, opts.offset, opts.limit)}`,
          user,
        )
        const start = opts.offset ?? 0
        const end = opts.limit === undefined || opts.limit === null ? undefined : start + opts.limit
        return {
          ...v2Results,
          models: v2Results.models.slice(start, end),
          hasMore: end === undefined ? undefined : v2Results.models.length > end,
        }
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

  private async searchV3(
    user: UserInterface,
    query: URLSearchParams,
    offset: number | undefined,
    limit: number | null | undefined,
  ): Promise<EntrySearchResultWithErrors> {
    const results: EntrySearchResultWithErrors = { models: [] }
    let pageOffset = offset

    do {
      const pageLimit =
        limit === undefined || limit === null ? limit : Math.min(limit - results.models.length, peerSearchPageLimit)
      const page = await this.request<EntrySearchResultWithErrors>(
        `/api/v3${searchPath(query, pageOffset, pageLimit)}`,
        user,
      )
      results.models.push(...page.models)
      results.errors = page.errors ? { ...results.errors, ...page.errors } : results.errors
      results.hasMore = page.hasMore
      pageOffset = (pageOffset ?? 0) + page.models.length

      if (page.models.length === 0 || page.models.length !== pageLimit) {
        break
      }
    } while (limit !== undefined && limit !== null && results.hasMore && results.models.length < limit)

    return results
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
