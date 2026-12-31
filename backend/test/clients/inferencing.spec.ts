import { describe, expect, test, vi } from 'vitest'

import { createInferenceService, inferenceServiceCheck, updateInferenceService } from '../../src/clients/inferencing.js'
import { setTestConfig } from '../testUtils/setupTestConfig.js'

const fetchMock = vi.hoisted(() =>
  vi.fn(function () {
    return {
      ok: true,
      text: vi.fn(),
      json: vi.fn(),
    }
  }),
)
vi.stubGlobal('fetch', fetchMock)

describe('clients > inferencing', () => {
  test('createInferencing > success', async () => {
    fetchMock.mockReturnValueOnce({
      ok: true,
      text: vi.fn(),
      json: vi.fn(function () {
        return {
          message: 'ok',
        }
      }),
    })
    const response = await createInferenceService({} as any)

    expect(fetchMock).toHaveBeenCalled()
    expect(fetchMock.mock.calls).toMatchSnapshot()
    expect(response).toStrictEqual({ message: 'ok' })
  })

  test('createInferencing > bad response', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      text: vi.fn(function () {
        return 'Unrecognised response'
      }),
      json: vi.fn(),
    })
    await expect(() => createInferenceService({} as any)).rejects.toThrow(
      /^Unrecognised response returned by the inferencing service./,
    )
  })

  test('createInferencing > rejected', async () => {
    fetchMock.mockRejectedValueOnce('Unable to communicate with the inferencing service.')

    await expect(() => createInferenceService({} as any)).rejects.toThrow(
      /^Unable to communicate with the inferencing service./,
    )
  })

  test('createInferencing > no authorization token', async () => {
    setTestConfig({ inference: { authorisationToken: '' } })

    await expect(() => createInferenceService({} as any)).rejects.toThrow(/^No authentication key exists./)
  })

  test('updateInferencing > success', async () => {
    fetchMock.mockReturnValueOnce({
      ok: true,
      text: vi.fn(),
      json: vi.fn(function () {
        return {
          message: 'ok',
        }
      }),
    })
    const response = await updateInferenceService({} as any)

    expect(fetchMock).toHaveBeenCalled()
    expect(fetchMock.mock.calls).toMatchSnapshot()
    expect(response).toStrictEqual({ message: 'ok' })
  })

  test('updateInferencing > bad response', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      text: vi.fn(function () {
        return 'Unrecognised response'
      }),
      json: vi.fn(),
    })
    await expect(() => updateInferenceService({} as any)).rejects.toThrow(
      /^Unrecognised response returned by the inferencing service./,
    )
  })

  test('updateInferencing > rejected', async () => {
    fetchMock.mockRejectedValueOnce('Unable to communicate with the inferencing service.')

    await expect(() => updateInferenceService({} as any)).rejects.toThrow(
      /^Unable to communicate with the inferencing service./,
    )
  })

  test('updateInferencing > no authorization token', async () => {
    setTestConfig({ inference: { authorisationToken: '' } })

    await expect(() => updateInferenceService({} as any)).rejects.toThrow(/^No authentication key exists./)
  })

  test('inferenceServiceCheck > enabled only when inference is enabled', () => {
    setTestConfig({ ui: { inference: { enabled: false } } })
    expect(inferenceServiceCheck.isEnabled()).toBe(false)

    setTestConfig({ ui: { inference: { enabled: true } } })
    expect(inferenceServiceCheck.isEnabled()).toBe(true)
  })

  test('inferenceServiceCheck > requests the inference host', async () => {
    setTestConfig({ ui: { inference: { connection: { host: 'http://inference.example' } } } })

    await inferenceServiceCheck.check(new AbortController().signal)

    expect(fetchMock).toHaveBeenCalledWith('http://inference.example', expect.objectContaining({ method: 'GET' }))
  })
})
