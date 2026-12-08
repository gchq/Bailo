import { describe, expect, test, vi } from 'vitest'

import { llmServiceCheck, pingLlm } from '../../src/clients/llm.js'
import { setTestConfig } from '../testUtils/setupTestConfig.js'

const fetchMock = vi.hoisted(() => vi.fn())
vi.stubGlobal('fetch', fetchMock)

const httpService = vi.hoisted(() => ({
  checkHttpReachable: vi.fn(),
}))
vi.mock('../../src/services/http.js', () => httpService)

function mockModelsResponse(status: number, body?: unknown) {
  fetchMock.mockResolvedValueOnce(new Response(body === undefined ? null : JSON.stringify(body), { status }))
}

function setLlmConfig(endpoint = 'https://llm.example/v1/chat/completions', apiKey = '') {
  setTestConfig({ llm: { endpoint, apiKey, model: 'gpt-4o' } })
}

describe('clients > llm', () => {
  test('llmServiceCheck > enabled only when LLM import is enabled', () => {
    setTestConfig({ ui: { llmImport: { enabled: false } } })
    expect(llmServiceCheck.isEnabled()).toBe(false)

    setTestConfig({ ui: { llmImport: { enabled: true } } })
    expect(llmServiceCheck.isEnabled()).toBe(true)
  })

  test('pingLlm > model available', async () => {
    setLlmConfig()
    mockModelsResponse(200, { object: 'list', data: [{ id: 'gpt-4o' }, { id: 'other' }] })

    const result = await pingLlm()

    expect(result).toEqual({ message: 'Model gpt-4o available' })
    expect(String(fetchMock.mock.calls[0][0])).toBe('https://llm.example/v1/models')
  })

  test('pingLlm > sends the API key and keeps the query string', async () => {
    setLlmConfig('https://llm.example/openai/chat/completions/?api-version=1', 'secret')
    mockModelsResponse(200, { data: [{ id: 'gpt-4o' }] })

    await pingLlm()

    expect(String(fetchMock.mock.calls[0][0])).toBe('https://llm.example/openai/models?api-version=1')
    expect(fetchMock.mock.calls[0][1].headers).toEqual({ Authorization: 'Bearer secret' })
  })

  test('pingLlm > model not found', async () => {
    setLlmConfig()
    mockModelsResponse(200, { data: [{ id: 'other' }] })

    await expect(pingLlm()).rejects.toThrow('Model gpt-4o not found.')
  })

  test('pingLlm > authentication failed', async () => {
    setLlmConfig()
    mockModelsResponse(401)

    await expect(pingLlm()).rejects.toThrow('LLM authentication failed.')
  })

  test('pingLlm > unexpected response', async () => {
    setLlmConfig()
    mockModelsResponse(500)

    await expect(pingLlm()).rejects.toThrow('LLM returned an unexpected response.')
  })

  test('pingLlm > invalid model list', async () => {
    setLlmConfig()
    mockModelsResponse(200, { models: ['gpt-4o'] })

    await expect(pingLlm()).rejects.toThrow('LLM returned an invalid model list.')
  })

  test('pingLlm > falls back to a reachability check for other endpoints', async () => {
    setLlmConfig('https://llm.example/generate')

    const result = await pingLlm()

    expect(fetchMock).not.toHaveBeenCalled()
    expect(httpService.checkHttpReachable).toHaveBeenCalledWith('https://llm.example/generate', expect.anything())
    expect(result.message).toBe('Model not verified, as the endpoint does not end with /chat/completions')
  })
})
