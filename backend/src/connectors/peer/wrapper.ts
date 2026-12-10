import { type UserInterface } from '../../models/User.js'
import {
  type EntrySearchOptionsParams,
  type EntrySearchResultWithErrors,
  type PeerConfigStatus,
  type ServiceCheck,
} from '../../types/types.js'
import { InternalError } from '../../utils/error.js'
import { type BasePeerConnector } from './base.js'

export class PeerConnectorWrapper {
  peers: Map<string, BasePeerConnector>
  peerIds: Array<string>

  constructor(peers: Map<string, BasePeerConnector>) {
    this.peers = peers
    this.peerIds = Array.from(peers.keys())
  }

  async init() {
    await Promise.all(Array.from(this.peers.values()).map((peer) => peer.init()))
  }

  async status(peersToQuery: Array<string> = this.peerIds): Promise<Map<string, PeerConfigStatus>> {
    if (!peersToQuery.every((q) => this.peers.has(q))) {
      throw InternalError('Invalid peer IDs provided to wrapper')
    }
    const entries = await Promise.all(
      peersToQuery.map(async (id) => {
        const peer = this.peers.get(id)!
        return [
          id,
          {
            status: await peer.getPeerStatus(),
            config: peer.getConfig(),
          } as PeerConfigStatus,
        ] as [string, PeerConfigStatus]
      }),
    )
    return new Map<string, PeerConfigStatus>(entries)
  }

  getServiceChecks(): ServiceCheck[] {
    return Array.from(this.peers.values()).flatMap((peer) => peer.getServiceChecks())
  }

  async searchEntries(
    user: UserInterface,
    opts: EntrySearchOptionsParams,
  ): Promise<Array<EntrySearchResultWithErrors>> {
    if (!opts.peers) {
      return []
    }
    if (!opts.peers.every((q) => this.peers.has(q))) {
      throw InternalError('Invalid peer IDs provided to wrapper')
    }
    const results = await Promise.all(
      opts.peers.map((id) => {
        const peer = this.peers.get(id)!
        return peer.searchEntries(user, opts)
      }),
    )
    return results.flat()
  }
}
