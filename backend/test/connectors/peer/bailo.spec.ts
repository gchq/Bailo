import { beforeEach, describe, expect, test, vi } from 'vitest'

import { BailoPeerConnector } from '../../../src/connectors/peer/bailo.js'
import { FederationState, type RemoteFederationConfig } from '../../../src/types/types.js'

vi.mock('../../../src/services/http.js', () => ({
  getHttpsDispatcher: vi.fn(() => 'mock dispatcher'),
}))

const fetchMock = vi.fn()
vi.stubGlobal('fetch', fetchMock)

const peerConfig: RemoteFederationConfig = {
  baseUrl: 'http://peer.example',
  kind: 'bailo',
  label: 'Peer',
  state: FederationState.ENABLED,
}

const user = { dn: 'alice' } as any

function jsonResponse(status: number, body: unknown = {}) {
  return { ok: status >= 200 && status < 300, status, statusText: '', url: '', json: async () => body }
}

describe('connectors > peer > bailo', () => {
  let connector: BailoPeerConnector

  beforeEach(() => {
    fetchMock.mockReset()
    connector = new BailoPeerConnector('peer', peerConfig)
  })

  test('searchEntries > calls v3 with pagination and returns hasMore', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { models: [{ id: 'model' }], hasMore: true }))

    const result = await connector.searchEntries(user, { search: 'abc', sort: 'createdAt', offset: 10, limit: 5 })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe(
      'http://peer.example/api/v3/models/search?search=abc&sort=createdAt&offset=10&limit=5',
    )
    expect(result).toEqual({ models: [{ id: 'model', peerId: 'peer' }], errors: undefined, hasMore: true })
  })

  test('searchEntries > falls back to v2 when v3 is not found', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(404))
      .mockResolvedValueOnce(jsonResponse(200, { models: [{ id: 'model' }] }))

    const result = await connector.searchEntries(user, { search: 'abc', offset: 0, limit: 5 })

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[1][0]).toBe('http://peer.example/api/v2/models/search?search=abc&offset=0&limit=5')
    expect(result.models).toEqual([{ id: 'model', peerId: 'peer' }])
    expect(result.hasMore).toBeUndefined()
  })

  test('searchEntries > does not fall back on other errors', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(500))

    await expect(connector.searchEntries(user, { search: 'abc' })).rejects.toThrow('Non-200 response from remote')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
