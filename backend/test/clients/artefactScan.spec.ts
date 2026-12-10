import { Readable } from 'node:stream'

import { beforeEach, describe, expect, test, vi } from 'vitest'

import { setTestConfig } from '../testUtils/setupTestConfig.js'

const fetchMock = vi.hoisted(() => vi.fn())
vi.stubGlobal('fetch', fetchMock)

const logMock = vi.hoisted(() => ({ warn: vi.fn() }))
vi.mock('../../src/services/log.js', () => ({ default: logMock }))

// Read a request body built from an async iterable back into a string
async function readBody(body: AsyncIterable<Buffer>) {
  const chunks: Buffer[] = []
  for await (const chunk of body) {
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString()
}

const expectedInfoResponse = {
  apiName: 'Bailo ArtefactScan API',
  apiVersion: '4.0.0',
  modelscanScannerName: 'modelscan',
  modelscanVersion: '0.8.8',
  trivyScannerName: 'trivy',
  trivyVersion: '0.69.1',
}

async function loadClient() {
  return await import('../../src/clients/artefactScan.js')
}

describe('clients > artefactScan', () => {
  beforeEach(() => {
    // required due to cached `getCachedArtefactScanInfo` function
    vi.resetModules()
  })

  test('getCachedArtefactScanInfo > success', async () => {
    const { getCachedArtefactScanInfo } = await loadClient()
    fetchMock.mockReturnValueOnce({
      ok: true,
      text: vi.fn(),
      json: vi.fn(function () {
        return expectedInfoResponse
      }),
    })
    const response = await getCachedArtefactScanInfo()

    expect(fetchMock).toHaveBeenCalled()
    expect(fetchMock.mock.calls).toMatchSnapshot()
    expect(response).toStrictEqual(expectedInfoResponse)
  })

  test('getCachedArtefactScanInfo > uses cached value within TTL', async () => {
    const { getCachedArtefactScanInfo } = await loadClient()

    fetchMock.mockReturnValueOnce({
      ok: true,
      text: vi.fn(),
      json: vi.fn(() => expectedInfoResponse),
    })

    const first = await getCachedArtefactScanInfo()
    const second = await getCachedArtefactScanInfo()

    expect(first).toStrictEqual(expectedInfoResponse)
    expect(second).toStrictEqual(expectedInfoResponse)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  test('getCachedArtefactScanInfo > inFlight prevents duplicate fetches', async () => {
    let resolveJson: (v: any) => void
    const jsonPromise = new Promise((resolve) => {
      resolveJson = resolve
    })
    fetchMock.mockResolvedValueOnce({
      ok: true,
      text: vi.fn(),
      json: vi.fn(() => jsonPromise),
    })

    const { getCachedArtefactScanInfo } = await loadClient()

    const p1 = getCachedArtefactScanInfo()
    const p2 = getCachedArtefactScanInfo()

    expect(fetchMock).toHaveBeenCalledOnce()

    resolveJson!(expectedInfoResponse)

    const [r1, r2] = await Promise.all([p1, p2])
    expect(r1).toStrictEqual(expectedInfoResponse)
    expect(r2).toStrictEqual(expectedInfoResponse)
  })

  test('getCachedArtefactScanInfo > refreshes cache after TTL expiry', async () => {
    const { getCachedArtefactScanInfo } = await loadClient()

    const response1 = {
      apiName: 'API',
      apiVersion: '1',
      modelscanScannerName: 'modelscan',
      modelscanVersion: '1',
      trivyScannerName: 'trivy',
      trivyVersion: '1',
    }

    const response2 = {
      apiName: 'API',
      apiVersion: '2',
      modelscanScannerName: 'modelscan',
      modelscanVersion: '2',
      trivyScannerName: 'trivy',
      trivyVersion: '2',
    }

    fetchMock
      .mockReturnValueOnce({
        ok: true,
        text: vi.fn(),
        json: vi.fn(() => response1),
      })
      .mockReturnValueOnce({
        ok: true,
        text: vi.fn(),
        json: vi.fn(() => response2),
      })

    vi.setSystemTime(new Date(0))
    const first = await getCachedArtefactScanInfo()

    // advance time beyond 5 min TTL
    vi.setSystemTime(new Date(6 * 60 * 1000))
    const second = await getCachedArtefactScanInfo()

    expect(first).toStrictEqual(response1)
    expect(second).toStrictEqual(response2)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  test('getCachedArtefactScanInfo > bad response', async () => {
    const { getCachedArtefactScanInfo } = await loadClient()
    fetchMock.mockResolvedValueOnce({
      ok: false,
      text: vi.fn(function () {
        return 'Unrecognised response'
      }),
      json: vi.fn(),
      headers: new Headers(),
    })

    await expect(() => getCachedArtefactScanInfo()).rejects.toThrow(
      /^Unrecognised response returned by the ArtefactScan service./,
    )
  })

  test('getCachedArtefactScanInfo > rejected', async () => {
    const { getCachedArtefactScanInfo } = await loadClient()
    fetchMock.mockRejectedValueOnce('Unable to communicate with the inferencing service.')

    await expect(() => getCachedArtefactScanInfo()).rejects.toThrow(
      /^Unable to communicate with the ArtefactScan service./,
    )
  })

  test('scanFileStream > success', async () => {
    const { scanFileStream } = await loadClient()
    const expectedResponse = {
      summary: {
        total_issues: 0,
        total_issues_by_severity: {
          LOW: 0,
          MEDIUM: 0,
          HIGH: 0,
          CRITICAL: 0,
        },
        input_path: '/foo/bar/safe_model.h5',
        absolute_path: '/foo/bar',
        modelscan_version: '0.8.1',
        timestamp: '2024-11-27T12:00:00.000000',
        scanned: {
          total_scanned: 1,
          scanned_files: ['safe_model.h5'],
        },
        skipped: {
          total_skipped: 0,
          skipped_files: [],
        },
      },
      issues: [],
      errors: [],
    }
    fetchMock.mockReturnValueOnce({
      ok: true,
      text: vi.fn(),
      json: vi.fn(function () {
        return expectedResponse
      }),
    })
    // force lastModified to be 0
    const date = new Date(1970, 0, 1, 0)
    vi.setSystemTime(date)

    const response = await scanFileStream(Readable.from([Buffer.from('model bytes')]), 'safe_model.h5')

    expect(fetchMock).toHaveBeenCalledOnce()
    const [url, init] = fetchMock.mock.calls[0]
    const boundary = init.headers['content-type'].match(/^multipart\/form-data; boundary=(\S+)$/)?.[1]
    expect(url).toBe('http://127.0.0.1:3311/scan/file')
    expect(init).toMatchObject({ method: 'POST', duplex: 'half', headers: { accept: 'application/json' } })
    expect(boundary).toBeDefined()
    expect(await readBody(init.body)).toBe(
      `--${boundary}\r\n` +
        'Content-Disposition: form-data; name="in_file"; filename="safe_model.h5"\r\n' +
        'Content-Type: application/octet-stream\r\n' +
        '\r\n' +
        'model bytes' +
        `\r\n--${boundary}--\r\n`,
    )
    expect(response).toStrictEqual(expectedResponse)
  })

  test('scanFileStream > invalid response fails schema validation', async () => {
    const { scanFileStream } = await loadClient()

    fetchMock.mockReturnValueOnce({
      ok: true,
      text: vi.fn(),
      json: vi.fn(() => ({ invalid: 'payload' })),
    })

    await expect(() => scanFileStream({} as Readable, 'file.bin')).rejects.toThrow()
  })

  test('scanFileStream > bad response', async () => {
    const { scanFileStream } = await loadClient()
    fetchMock.mockResolvedValueOnce({
      ok: false,
      text: vi.fn(function () {
        return 'Unrecognised response'
      }),
      json: vi.fn(),
      headers: new Headers(),
    })

    await expect(() => scanFileStream({} as Readable, 'safe_model.h5')).rejects.toThrow(
      /^Unrecognised response returned by the ArtefactScan service./,
    )
  })

  test('scanFileStream > rejected', async () => {
    const { scanFileStream } = await loadClient()
    fetchMock.mockRejectedValueOnce('Unable to communicate with the ArtefactScan service.')

    // use a real Readable to make sure `.destroy()` is also called
    await expect(() => scanFileStream(Readable.from(''), 'safe_model.h5')).rejects.toThrow(
      /^Unable to communicate with the ArtefactScan service./,
    )
  })

  test('scanImageBlobStream > success', async () => {
    const { scanImageBlobStream } = await loadClient()

    const expectedResponse = {
      SchemaVersion: 2,
      CreatedAt: '2024-11-27T12:00:00Z',
      ArtifactName: 'sha256:abc',
      ArtifactType: 'container_image',
      Metadata: {
        OS: { Family: 'debian', Name: '12' },
      },
      Results: [],
    }

    fetchMock.mockReturnValueOnce({
      ok: true,
      text: vi.fn(),
      json: vi.fn(() => expectedResponse),
    })

    const response = await scanImageBlobStream({} as Readable, 'sha256:abc')

    expect(fetchMock).toHaveBeenCalledOnce()
    expect(fetchMock.mock.calls[0][0]).toBe('http://127.0.0.1:3311/scan/image')
    expect(response).toStrictEqual(expectedResponse)
  })

  test('scanImageBlobStream > accepts fields matching the Trivy report specification', async () => {
    const { scanImageBlobStream } = await loadClient()

    const expectedResponse = {
      SchemaVersion: 2,
      Trivy: { Version: '0.77.0' },
      ReportID: 'report-id',
      CreatedAt: '2024-11-27T12:00:00Z',
      ArtifactName: 'sha256:abc',
      ArtifactType: 'cyclonedx',
      Metadata: {
        OS: { Family: 'debian', Name: '12', EOSL: false, Supplier: 'seal' },
        Layers: [{ Size: 10, Digest: 'sha256:layer', DiffID: 'sha256:diff', CreatedBy: 'RUN true' }],
      },
      Results: [
        {
          Target: 'debian 12',
          Vulnerabilities: [
            {
              VulnerabilityID: 'CVE-2024-0001',
              VendorIDs: ['DSA-1'],
              PkgName: 'libc6',
              PkgPath: 'usr/lib/libc.so',
              PkgIdentifier: { PURL: 'pkg:deb/debian/libc6@2.36', UID: 'uid', BOMRef: 'ref' },
              Status: 'will_not_fix',
              Layer: { Digest: 'sha256:layer', DiffID: 'sha256:diff' },
              SeveritySource: 'nvd',
              PrimaryURL: 'https://avd.aquasec.com/nvd/cve-2024-0001',
              DataSource: { ID: 'debian', Name: 'Debian', URL: 'https://salsa.debian.org', BaseID: 'debian' },
              Fingerprint: 'fingerprint',
              Severity: 'HIGH',
              VendorSeverity: { nvd: 3, debian: 0 },
              CVSS: { nvd: { V2Vector: 'AV:N', V2Score: 5, V40Vector: 'CVSS:4.0/AV:N', V40Score: 8.7 } },
              References: ['https://example.com/advisory', 'openwall.com/lists/oss-security/2024/01/01/1', ''],
            },
          ],
        },
      ],
    }

    fetchMock.mockReturnValueOnce({
      ok: true,
      text: vi.fn(),
      json: vi.fn(() => expectedResponse),
    })

    const response = await scanImageBlobStream({} as Readable, 'sha256:abc')

    expect(response).toStrictEqual(expectedResponse)
  })

  test('scanImageBlobStream > accepts unrecognised status and severity values', async () => {
    const { scanImageBlobStream } = await loadClient()

    const expectedResponse = {
      SchemaVersion: 2,
      Results: [
        {
          Target: 'debian 12',
          Vulnerabilities: [{ VulnerabilityID: 'CVE-1', Status: 'new_status', VendorSeverity: { nvd: 5 } }],
        },
      ],
    }
    fetchMock.mockReturnValueOnce({
      ok: true,
      text: vi.fn(),
      json: vi.fn(() => expectedResponse),
    })

    const response = await scanImageBlobStream({} as Readable, 'sha256:abc')

    expect(response).toStrictEqual(expectedResponse)
    expect(logMock.warn).not.toHaveBeenCalled()
  })

  test('scanImageBlobStream > returns the raw body and logs when the schema does not match', async () => {
    const { scanImageBlobStream } = await loadClient()

    const rawResponse = { SchemaVersion: 2, Results: [{ Target: 1 }] }
    fetchMock.mockReturnValueOnce({
      ok: true,
      text: vi.fn(),
      json: vi.fn(() => rawResponse),
    })

    const response = await scanImageBlobStream({} as Readable, 'sha256:abc')

    expect(response).toStrictEqual(rawResponse)
    expect(logMock.warn).toHaveBeenCalledWith(
      expect.objectContaining({ blobDigest: 'sha256:abc', issues: expect.any(Array) }),
      'Trivy scan result does not match the expected schema.',
    )
  })

  test('scanImageBlobStream > bad response', async () => {
    const { scanImageBlobStream } = await loadClient()

    fetchMock.mockResolvedValueOnce({
      ok: false,
      text: vi.fn(() => 'Bad response'),
      json: vi.fn(),
      headers: new Headers(),
    })

    await expect(() => scanImageBlobStream({} as Readable, 'sha256:abc')).rejects.toThrow(
      /^Unrecognised response returned by the ArtefactScan service./,
    )
  })

  test('scanImageBlobStream > rejected fetch destroys stream', async () => {
    const { scanImageBlobStream } = await loadClient()

    fetchMock.mockRejectedValueOnce(new Error('network error'))

    const stream = Readable.from('data')
    const destroySpy = vi.spyOn(stream, 'destroy')
    const signal = new AbortController().signal

    await expect(() => scanImageBlobStream(stream, 'sha256:abc', signal)).rejects.toThrow(
      /^Unable to communicate with the ArtefactScan service./,
    )

    expect(fetchMock.mock.calls[0][1].signal).toBe(signal)
    expect(destroySpy).toHaveBeenCalled()
  })

  test('artefactScanServiceCheck > enabled only when ModelScan or Trivy is configured', async () => {
    const { artefactScanServiceCheck } = await loadClient()

    setTestConfig({ connectors: { artefactScanners: { kinds: ['clamAV'] } } })
    expect(artefactScanServiceCheck.isEnabled()).toBe(false)

    setTestConfig({ connectors: { artefactScanners: { kinds: ['trivy'] } } })
    expect(artefactScanServiceCheck.isEnabled()).toBe(true)
  })

  test('artefactScanServiceCheck > reports the scanner versions', async () => {
    const { artefactScanServiceCheck } = await loadClient()
    fetchMock.mockReturnValueOnce({ ok: true, json: vi.fn(() => expectedInfoResponse) })

    const result = await artefactScanServiceCheck.check(new AbortController().signal)

    expect(result).toEqual({ message: 'API 4.0.0, ModelScan 0.8.8, Trivy 0.69.1' })
  })
})
