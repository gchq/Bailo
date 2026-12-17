import NodeCache from 'node-cache'

import { type UserInterface } from '../../models/User.js'
import { getHttpsDispatcher } from '../../services/http.js'
import {
  type EntrySearchOptionsParams,
  type EntrySearchResultWithErrors,
  FederationState,
  type FederationStateKeys,
  type RemoteFederationConfig,
  type ServiceCheck,
  type SystemStatus,
} from '../../types/types.js'

export abstract class BasePeerConnector {
  id: string
  config: RemoteFederationConfig
  queryCache: NodeCache | undefined

  constructor(id: string, config: RemoteFederationConfig) {
    this.id = id
    this.config = config
  }

  getQueryCache(): NodeCache | undefined {
    const queryTtl = this.config.cache?.query
    if (queryTtl && queryTtl > -1 && !this.queryCache) {
      this.queryCache = new NodeCache({ stdTTL: queryTtl })
    }
    return this.queryCache
  }

  getHttpsDispatcher() {
    return getHttpsDispatcher({
      ...this.config.httpConfig,
      proxy: this.config.proxy,
    })
  }

  /**
   * The *internal* configuration ID for this peer
   */
  getId(): string {
    return this.id
  }

  /**
   * The config object for this peer
   */
  getConfig(): RemoteFederationConfig {
    return Object.freeze(this.config)
  }

  /**
   * The internal state for this peer {@see {@link FederationStateKeys}}
   */
  getConfiguredState(): FederationStateKeys {
    return this.config.state
  }

  isDisabled() {
    return FederationState.DISABLED === this.getConfiguredState()
  }

  abstract init(): Promise<boolean>

  /**
   * Fetch the peer's system status
   */
  abstract getPeerStatus(): Promise<SystemStatus>

  getServiceChecks(): ServiceCheck[] {
    return [
      {
        id: `peer-${this.id}`,
        name: this.config.label || this.id,
        category: 'Federation',
        isEnabled: () => !this.isDisabled(),
        check: async () => {
          const status = await this.getPeerStatus()
          if (status.ping !== 'pong') {
            throw status.error ?? new Error('Peer did not respond to the status check.')
          }
        },
      },
    ]
  }

  abstract searchEntries(user: UserInterface, opts: EntrySearchOptionsParams): Promise<EntrySearchResultWithErrors>

  /**
   * Provide a formatted key of: `peerId:userDn:key`
   *
   * Both userDn and key are independently Base64 encoded
   *
   * @param user to extract the DN from
   * @param key to use as the remainder of the key (such as a query string)
   * @returns a key based on peer ID, user DN, and provided key
   */
  buildCacheKey(user: UserInterface, key: string): string {
    const b64Dn = Buffer.from(user.dn).toString('base64')
    const b64Key = Buffer.from(key).toString('base64')
    return [this.id, b64Dn, b64Key].join(':')
  }
}
