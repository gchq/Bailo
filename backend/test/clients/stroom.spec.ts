import { PassThrough, type Readable } from 'node:stream'

import { describe, expect, test, vi } from 'vitest'

import { sendEvents, stroomServiceCheck } from '../../src/clients/stroom.js'
import { setTestConfig } from '../testUtils/setupTestConfig.js'

const fetchMock = vi.hoisted(() => vi.fn())
vi.stubGlobal('fetch', fetchMock)

const fsMock = vi.hoisted(() => ({
  readFile: vi.fn(),
}))
vi.mock('fs/promises', async () => ({ default: fsMock }))

const httpService = vi.hoisted(() => ({
  getHttpsDispatcher: vi.fn(),
  checkHttpReachable: vi.fn(),
}))
vi.mock('../../src/services/http.js', async () => httpService)

const zlibMock = vi.hoisted(() => ({
  createGzip: vi.fn(() => new PassThrough()),
}))
vi.mock('node:zlib', () => ({ default: zlibMock }))

let requestBody: Readable
// Stub the next `fetch` call and capture the request body
function mockFetchResponse(ok: boolean, body: string) {
  fetchMock.mockImplementationOnce((_url: string, init: { body: Readable }) => {
    requestBody = init.body
    return { ok, text: async () => body }
  })
}

// Read the captured request body back into the text that was sent
async function readRequestBody() {
  let body = ''
  for await (const chunk of requestBody) {
    body += chunk
  }
  return body
}

describe('clients > stroom', () => {
  // string generator to be configged
  const events =
    '<?xml version="1.0"?><Events xmlns="file://xml/schema/accounting/events" xmlns:stroom="stroom" xmlns:xsi="https://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="file://xml/schema/accounting/events file://events-v3.5.0.xsd" Version="3.5.0"><Event><EventTime><TimeCreated>2024-02-06T14:15:08.048Z</TimeCreated></EventTime><EventSource><System><Name>bailo</Name><Environment>local</Environment></System><Generator>Generator</Generator><Device><IPAddress>172.26.0.7</IPAddress></Device><Client><IPAddress>172.26.0.1</IPAdress></Client><User><Id>dn=Joe Bloggs</Id></User></EventSource><EventDetail><TypeId>ViewUserToken</TypeId><View><Object><Id>tjbu90c78o</Id><Name>token</Name><Description>Token Viewed</Description></Object></View></EventDetail></Event></Events>'
  test('sendEvents > success', async () => {
    mockFetchResponse(true, 'success')

    const resp = await sendEvents(events)

    expect(fetchMock).toHaveBeenCalled()
    expect(resp).toBe('success')
    expect(await readRequestBody()).toBe(events)
    expect(zlibMock.createGzip).toHaveBeenCalled()
    expect(fetchMock.mock.lastCall?.[1].headers).toEqual({ 'Content-Encoding': 'gzip' })
  })

  test('sendEvents > bad 200 response', async () => {
    mockFetchResponse(false, 'bad')

    const resp = sendEvents(events)

    await expect(resp).rejects.toThrow('Failed to send logs to STROOM - Non-200 response')
  })

  test('stroomServiceCheck > enabled only with the stroom audit connector and sending events', () => {
    setTestConfig({ connectors: { audit: { kind: 'silly' } }, stroom: { sendEvents: true } })
    expect(stroomServiceCheck.isEnabled()).toBe(false)

    setTestConfig({ connectors: { audit: { kind: 'stroom' } }, stroom: { sendEvents: false } })
    expect(stroomServiceCheck.isEnabled()).toBe(false)

    setTestConfig({ connectors: { audit: { kind: 'stroom' } }, stroom: { sendEvents: true } })
    expect(stroomServiceCheck.isEnabled()).toBe(true)
  })

  test('stroomServiceCheck > checks the STROOM URL is reachable', async () => {
    const signal = new AbortController().signal

    await stroomServiceCheck.check(signal)

    expect(httpService.checkHttpReachable).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ signal }))
  })
})
