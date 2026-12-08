import { Readable } from 'node:stream'

import { describe, expect, test, vi } from 'vitest'

import { ArtefactScanState } from '../../../src/connectors/artefactScanning/Base.js'
import { TrivyImageScanningConnector } from '../../../src/connectors/artefactScanning/trivy.js'
import { ArtefactKind } from '../../../src/models/Scan.js'

vi.mock('../../../src/clients/artefactScan.js')
vi.mock('../../../src/clients/s3.js')
vi.mock('../../../src/clients/registry.js')
vi.mock('../../../src/routes/v1/registryAuth.js')
vi.mock('../../../src/services/log.js')

const artefactScanClientMocks = vi.hoisted(() => ({
  getCachedArtefactScanInfo: vi.fn(),
  scanImageBlobStream: vi.fn(),
}))
vi.mock('../../../src/clients/artefactScan.js', () => artefactScanClientMocks)

const registryMocks = vi.hoisted(() => ({
  getRegistryLayerStream: vi.fn(),
  headLayer: vi.fn(),
}))
vi.mock('../../../src/clients/registry.js', () => registryMocks)

const authMocks = vi.hoisted(() => ({
  issueAccessToken: vi.fn(),
}))
vi.mock('../../../src/routes/v1/registryAuth.js', () => authMocks)

const pendingJobs: Promise<any>[] = []
const exportQueueMock = vi.hoisted(() => {
  const exportQueueAddMock = vi.fn(function (job: () => Promise<any>) {
    const p = job()
    pendingJobs.push(p)
    return p
  })
  return {
    add: exportQueueAddMock,
    exportQueueAddMock,
  }
})
vi.mock('p-queue', () => ({
  default: vi.fn(function () {
    return exportQueueMock
  }),
}))

describe('connectors > artefactScanning > trivy > TrivyImageScanningConnector', () => {
  test('scan() success', async () => {
    artefactScanClientMocks.getCachedArtefactScanInfo.mockResolvedValueOnce({
      trivyVersion: '0.69.1',
    })
    authMocks.issueAccessToken.mockResolvedValueOnce('token')
    const stream = Readable.from('layer')
    registryMocks.getRegistryLayerStream.mockResolvedValueOnce({
      stream,
      abort: vi.fn(),
    })
    artefactScanClientMocks.scanImageBlobStream.mockResolvedValueOnce({
      Results: [
        {
          Vulnerabilities: [
            {
              VulnerabilityID: 'CVE-1',
              Severity: 'HIGH',
              Title: 'Test vuln',
            },
            {
              VulnerabilityID: 'CVE-2',
              Severity: 'HIGH',
              Title: 'Test vuln 2A',
            },
            {
              VulnerabilityID: 'CVE-2',
              Severity: 'HIGH',
              Title: 'Test vuln 2B',
            },
          ],
        },
        {},
      ],
    })
    const connector = new TrivyImageScanningConnector()
    await connector.init()

    const result = await connector.scan({
      repository: 'repo',
      name: 'image',
      layerDigest: 'sha256:abc',
    } as any)

    expect(result.state).toBe(ArtefactScanState.Complete)
    expect(result.summary).toHaveLength(2)
    expect(result.artefactKind).toBe(ArtefactKind.IMAGE)
  })

  test('scan() summarises each vulnerability without an ID', async () => {
    artefactScanClientMocks.getCachedArtefactScanInfo.mockResolvedValueOnce({
      trivyVersion: '0.77.0',
    })
    authMocks.issueAccessToken.mockResolvedValueOnce('token')
    registryMocks.getRegistryLayerStream.mockResolvedValueOnce({
      stream: Readable.from('layer'),
      abort: vi.fn(),
    })
    artefactScanClientMocks.scanImageBlobStream.mockResolvedValueOnce({
      Results: [
        {
          Target: 'debian 12',
          Vulnerabilities: [
            { PkgName: 'libc6', Title: 'No ID A' },
            { PkgName: 'openssl', Title: 'No ID B' },
          ],
        },
      ],
    })
    const connector = new TrivyImageScanningConnector()
    await connector.init()

    const result = await connector.scan({
      repository: 'repo',
      name: 'image',
      layerDigest: 'sha256:abc',
    } as any)

    expect(result.summary).toStrictEqual([
      { severity: 'unknown', vulnerabilityDescription: 'libc6: No ID A' },
      { severity: 'unknown', vulnerabilityDescription: 'openssl: No ID B' },
    ])
  })

  test('scan() abort registry stream on scan failure', async () => {
    artefactScanClientMocks.getCachedArtefactScanInfo.mockResolvedValueOnce({
      trivyVersion: '0.69.1',
    })
    authMocks.issueAccessToken.mockResolvedValueOnce('token')
    const abort = vi.fn()
    registryMocks.getRegistryLayerStream.mockResolvedValueOnce({
      stream: Readable.from('layer'),
      abort,
    })
    artefactScanClientMocks.scanImageBlobStream.mockRejectedValueOnce(new Error('scan failed'))
    const connector = new TrivyImageScanningConnector()
    await connector.init()

    const result = await connector.scan({
      repository: 'repo',
      name: 'image',
      layerDigest: 'sha256:abc',
    } as any)

    expect(result.state).toBe(ArtefactScanState.Error)
    expect(artefactScanClientMocks.scanImageBlobStream).toHaveBeenCalledWith(
      expect.anything(),
      'abc',
      expect.any(AbortSignal),
    )
    expect(abort).toHaveBeenCalled()
  })

  test('scan() skip too large image', async () => {
    artefactScanClientMocks.getCachedArtefactScanInfo.mockResolvedValueOnce({
      trivyVersion: '0.69.1',
      maxFileSizeBytes: 1,
    })
    authMocks.issueAccessToken.mockResolvedValueOnce('token')
    registryMocks.headLayer.mockResolvedValueOnce({
      headers: { 'content-length': 2 },
    })
    const connector = new TrivyImageScanningConnector()
    await connector.init()

    const result = await connector.scan({
      repository: 'repo',
      name: 'image',
      layerDigest: 'sha256:abc',
    } as any)

    expect(result).toMatchObject({
      toolName: 'Trivy',
      scannerVersion: '0.69.1',
      artefactKind: ArtefactKind.IMAGE,
      summary: ['Artefact exceeds configured scanner size limit.'],
      state: ArtefactScanState.Error,
    })
    expect(result.lastRunAt).toBeInstanceOf(Date)
    expect(registryMocks.headLayer).toHaveBeenCalled()
    expect(registryMocks.getRegistryLayerStream).not.toHaveBeenCalled()
    expect(artefactScanClientMocks.scanImageBlobStream).not.toHaveBeenCalled()
  })

  test('scan() return error when scannerVersion is undefined', async () => {
    artefactScanClientMocks.getCachedArtefactScanInfo.mockResolvedValueOnce({})
    const connector = new TrivyImageScanningConnector()

    const result = await connector.scan({
      repository: 'repo',
      name: 'image',
      layerDigest: 'sha256:abc',
    } as any)

    expect(result.state).toBe(ArtefactScanState.Error)
    expect(result.toolName).toBe('Trivy')
    expect(result.scannerVersion).toBeUndefined()
  })
})
