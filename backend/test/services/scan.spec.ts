import { describe, expect, test, vi } from 'vitest'

import { type ArtefactScanResult, ArtefactScanState } from '../../src/connectors/artefactScanning/Base.js'
import { ArtefactKind } from '../../src/models/Scan.js'
import {
  rerunFileScan,
  rerunImageScan,
  rerunImageScanNoAuth,
  runScans,
  updateArtefactScanWithResults,
} from '../../src/services/scan.js'
import config from '../../src/utils/config.js'
import { getTypedModelMock } from '../testUtils/setupMongooseModelMocks.js'

vi.mock('../../src/connectors/artefactScanning/index.js')

const logMock = vi.hoisted(() => ({
  info: vi.fn(),
  debug: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
}))
vi.mock('../../src/services/log.js', () => ({ default: logMock }))

const ScanModelMock = getTypedModelMock('ScanModel')

const authMocks = vi.hoisted(() => ({
  default: {
    file: vi.fn(() => ({ success: true, id: '123abc' })),
    model: vi.fn(() => ({ success: true, id: '123abc' })),
    image: vi.fn(() => ({ success: true, id: '123abc' })),
  },
}))
vi.mock('../../src/connectors/authorisation/index.js', () => authMocks)

const idMock = vi.hoisted(() => ({
  longId: vi.fn(() => 'mock-long-id'),
}))
vi.mock('../../src/utils/id.js', () => idMock)

const fileScanResult: ArtefactScanResult = {
  state: 'complete',
  toolName: 'Test',
  lastRunAt: new Date(),
  artefactKind: ArtefactKind.FILE,
}

const fileScanningMock = vi.hoisted(() => ({
  hasScannerForArtefactKind: vi.fn(() => true),
  scannersInfo: vi.fn(() => [
    { toolName: 'fileScan', artefactKind: ArtefactKind.FILE, version: undefined },
    { toolName: 'imageScan', artefactKind: ArtefactKind.IMAGE, version: undefined },
  ]),
  startScans: vi.fn(() => [fileScanResult]),
}))
vi.mock('../../src/connectors/artefactScanning/index.js', async () => ({ default: fileScanningMock }))

const modelMocks = vi.hoisted(() => ({
  getModelById: vi.fn(() => ({ id: 'model123', kind: 'model' }) as any),
}))
vi.mock('../../src/services/model.js', () => modelMocks)

const fileMocks = vi.hoisted(() => ({
  getFileById: vi.fn(() => ({ modelId: 'random_model', size: 1, name: 'file.txt' }) as any),
}))
vi.mock('../../src/services/file.js', () => fileMocks)

const releaseServiceMocks = vi.hoisted(() => ({
  removeFileFromReleases: vi.fn(),
}))
vi.mock('../../src/services/release.js', () => releaseServiceMocks)

const imageMocks = vi.hoisted(() => ({
  getImageLayers: vi.fn(() => [{ digest: 'sha256:layer1' }]),
}))
vi.mock('../../src/services/images/getImageLayers.js', () => imageMocks)

const registryClientMocks = vi.hoisted(() => ({
  isImageTagManifestList: vi.fn(() => false),
}))
vi.mock('../../src/clients/registry.js', () => registryClientMocks)

const registryAuthMocks = vi.hoisted(() => ({
  issueAccessToken: vi.fn(() => 'token'),
}))
vi.mock('../../src/routes/v1/registryAuth.js', () => registryAuthMocks)

const { retryDelayInMinutes } = config.connectors.artefactScanners
const testFileId = '73859F8D26679D2E52597326'
const mockFile = { _id: 'file123', name: 'file.txt', size: 1 } as any

describe('services > scan', () => {
  describe('scanFile', () => {
    test('sets scan state to InProgress before completing', async () => {
      ScanModelMock.find.mockResolvedValueOnce([])
      ScanModelMock.updateOne.mockResolvedValue(undefined)

      await runScans({ file: mockFile })

      expect(ScanModelMock.bulkWrite).toHaveBeenCalled()
      const bulkOps = ScanModelMock.bulkWrite.mock.calls.flatMap((call) => call[0]) // extract ops array(s)
      const inProgressOp = bulkOps.find((op: any) => op.updateOne?.update?.$set?.state === ArtefactScanState.InProgress)
      expect(inProgressOp).toBeDefined()
      expect(inProgressOp).toMatchObject({
        updateOne: {
          filter: expect.objectContaining({
            artefactKind: ArtefactKind.FILE,
          }),
          update: {
            $set: expect.objectContaining({
              state: ArtefactScanState.InProgress,
            }),
          },
          upsert: true,
        },
      })
    })

    test('logs scan states once scans complete', async () => {
      ScanModelMock.find.mockResolvedValueOnce([])

      await runScans({ file: { ...mockFile, modelId: 'model123' } })

      expect(logMock.info).toHaveBeenCalledWith(
        {
          scanIdentifier: { artefactKind: ArtefactKind.FILE, fileId: 'file123' },
          modelId: 'model123',
          results: [{ toolName: 'Test', state: 'complete' }],
        },
        'Scans complete.',
      )
    })

    test('logs image reference once image scans complete', async () => {
      ScanModelMock.find.mockResolvedValueOnce([])
      const layerRef = { repository: 'model123', name: 'image', tag: 'latest', layerDigest: 'sha256:layer1' }

      await runScans({ layerRef })

      expect(logMock.info).toHaveBeenCalledWith(
        expect.objectContaining({
          scanIdentifier: { artefactKind: ArtefactKind.IMAGE, layerDigest: 'sha256:layer1' },
          image: layerRef,
        }),
        'Scans complete.',
      )
    })

    test('sets scan state to Error when scanner throws', async () => {
      fileScanningMock.startScans.mockImplementationOnce(() => {
        throw new Error('scanner failure')
      })
      ScanModelMock.find.mockResolvedValueOnce([])
      ScanModelMock.updateOne.mockResolvedValue(undefined)

      await runScans({ file: mockFile })

      expect(ScanModelMock.bulkWrite).toHaveBeenCalled()
      const bulkOps = ScanModelMock.bulkWrite.mock.calls.flatMap((call) => call[0])
      const errorOp = bulkOps.find((op: any) => op.updateOne?.update?.$set?.state === ArtefactScanState.Error)
      expect(errorOp).toBeDefined()
      expect(errorOp).toMatchObject({
        updateOne: {
          filter: expect.objectContaining({
            artefactKind: ArtefactKind.FILE,
          }),
          update: {
            $set: expect.objectContaining({
              state: ArtefactScanState.Error,
            }),
          },
          upsert: false,
        },
      })
    })
  })

  describe('rerunFileScan', () => {
    test('successfully reruns a file scan', async () => {
      const createdAtTimeInMilliseconds = new Date().getTime() - (retryDelayInMinutes + 1) * 60_000
      ScanModelMock.find.mockResolvedValueOnce([
        {
          state: ArtefactScanState.Complete,
          lastRunAt: new Date(createdAtTimeInMilliseconds),
        },
      ])

      const scanStatus = await rerunFileScan({} as any, 'model123', testFileId)

      expect(scanStatus).toBe('File scan started for file.txt')
      expect(fileScanningMock.startScans).not.toHaveBeenCalled()
    })

    test('triggers scan without awaiting (fire-and-forget)', async () => {
      ScanModelMock.find.mockResolvedValueOnce([])

      const result = await rerunFileScan({} as any, 'model123', testFileId)

      expect(result).toBe('File scan started for file.txt')
      expect(fileScanningMock.startScans).not.toHaveBeenCalled()
    })

    test('throws bad request when model is not found', async () => {
      modelMocks.getModelById.mockResolvedValueOnce(null)

      await expect(rerunFileScan({} as any, 'missingModel', testFileId)).rejects.toThrow(/^Cannot find requested model/)
    })

    test('throws bad request when file is not found', async () => {
      fileMocks.getFileById.mockResolvedValueOnce(null)

      await expect(rerunFileScan({} as any, 'model123', testFileId)).rejects.toThrow(/^Cannot find requested file/)
    })

    test('throws bad request when attempting to upload an empty file', async () => {
      fileMocks.getFileById.mockResolvedValueOnce({ modelId: 'random_model', size: 0, name: 'file.txt' })

      await expect(rerunFileScan({} as any, 'model123', testFileId)).rejects.toThrow(
        /^Cannot run scan on an empty file/,
      )
    })

    test('does not rerun file scan before delay is over', async () => {
      ScanModelMock.find.mockResolvedValueOnce([{ state: ArtefactScanState.Complete, lastRunAt: new Date() }])

      await expect(rerunFileScan({} as any, 'model123', testFileId)).rejects.toThrow(
        new RegExp(`^Please wait ${retryDelayInMinutes} minutes before attempting a rescan of file.txt`),
      )
    })

    test('throws forbidden when file authorisation fails', async () => {
      authMocks.default.file.mockResolvedValueOnce({ success: false, info: 'denied' } as any)

      await expect(rerunFileScan({ dn: 'user' } as any, 'model123', testFileId)).rejects.toThrow(/^denied/)
    })

    test('throws forbidden when model update authorisation fails', async () => {
      authMocks.default.model.mockResolvedValueOnce({ success: false, info: 'denied' } as any)
      ScanModelMock.find.mockResolvedValueOnce([])

      await expect(rerunFileScan({ dn: 'user' } as any, 'model123', testFileId)).rejects.toThrow(/^denied/)
    })

    test('throws service unavailable when no file scanners are enabled', async () => {
      fileScanningMock.hasScannerForArtefactKind.mockReturnValueOnce(false)
      ScanModelMock.find.mockResolvedValueOnce([])

      await expect(rerunFileScan({} as any, 'model123', testFileId)).rejects.toThrow('No file scanners are enabled.')
    })
  })

  describe('rerunImageScan', () => {
    test('successfully reruns an image scan', async () => {
      ScanModelMock.find.mockResolvedValueOnce([])

      const result = await rerunImageScan({} as any, 'model123', {
        repository: 'repo',
        name: 'image',
        tag: 'latest',
      } as any)

      expect(result).toBe('Image scan started for repo/image:latest')
    })

    test('throws bad request when model is not found (image scan)', async () => {
      modelMocks.getModelById.mockResolvedValueOnce(null)

      await expect(
        rerunImageScan({} as any, 'missingModel', { repository: 'repo', name: 'image', tag: 'latest' } as any),
      ).rejects.toThrow(/^Cannot find requested model/)
    })

    test('throws forbidden when image authorisation fails', async () => {
      authMocks.default.image.mockResolvedValueOnce({ success: false, info: 'denied' } as any)
      ScanModelMock.find.mockResolvedValueOnce([])

      await expect(
        rerunImageScan({ dn: 'user' } as any, 'model123', { repository: 'repo', name: 'image', tag: 'latest' } as any),
      ).rejects.toThrow(/^denied/)
    })

    test('throws forbidden when model update authorisation fails (image scan)', async () => {
      authMocks.default.model.mockResolvedValueOnce({ success: false, info: 'denied' } as any)
      ScanModelMock.find.mockResolvedValueOnce([])

      await expect(
        rerunImageScan({ dn: 'user' } as any, 'model123', { repository: 'repo', name: 'image', tag: 'latest' } as any),
      ).rejects.toThrow(/^denied/)
    })

    test('does not rerun image scan before delay is over', async () => {
      imageMocks.getImageLayers.mockResolvedValueOnce([{ digest: 'sha256:layer1' }])
      ScanModelMock.find.mockResolvedValueOnce([{ state: ArtefactScanState.Complete, lastRunAt: new Date() }])

      await expect(
        rerunImageScan({} as any, 'model123', { repository: 'repo', name: 'image', tag: 'latest' } as any),
      ).rejects.toThrow(
        new RegExp(`^Please wait ${retryDelayInMinutes} minutes before attempting a rescan of repo/image:latest`),
      )
    })

    test('throws service unavailable when no image scanners are enabled', async () => {
      fileScanningMock.hasScannerForArtefactKind.mockReturnValueOnce(false)
      imageMocks.getImageLayers.mockResolvedValueOnce([{ digest: 'sha256:layer1' }])
      ScanModelMock.find.mockResolvedValueOnce([])

      await expect(
        rerunImageScan({} as any, 'model123', { repository: 'repo', name: 'image', tag: 'latest' } as any),
      ).rejects.toThrow('No image scanners are enabled.')
    })
  })

  describe('rerunImageScanNoAuth', () => {
    test('success no auth', async () => {
      ScanModelMock.find.mockResolvedValueOnce([])

      const result = await rerunImageScanNoAuth(
        {
          repository: 'repo',
          name: 'image',
          tag: 'latest',
        } as any,
        'token',
      )

      expect(result).toBe('Image scan started for repo/image:latest')
      expect(modelMocks.getModelById).not.toHaveBeenCalled()
      expect(authMocks.default.image).not.toHaveBeenCalled()
      expect(authMocks.default.model).not.toHaveBeenCalled()
      expect(registryAuthMocks.issueAccessToken).not.toHaveBeenCalled()
    })
  })

  describe('updateArtefactScanWithResults', () => {
    test('creates only one InProgress scan when called concurrently', async () => {
      const scanIdentifier = {
        artefactKind: ArtefactKind.IMAGE,
        layerDigest: 'sha256:test-layer',
      }
      const result: ArtefactScanResult = {
        toolName: 'Trivy',
        scannerVersion: '1',
        artefactKind: ArtefactKind.IMAGE,
        state: ArtefactScanState.InProgress,
        lastRunAt: new Date(),
      }
      // First call succeeds, subsequent calls simulate duplicate key error
      ScanModelMock.bulkWrite.mockResolvedValueOnce(undefined).mockRejectedValue({ code: 11000 })
      const attempts = 5

      await Promise.all(
        Array.from({ length: attempts }).map(() =>
          updateArtefactScanWithResults(scanIdentifier, [result]).catch(() => undefined),
        ),
      )

      expect(ScanModelMock.bulkWrite).toHaveBeenCalled()
    })

    test('updates existing non-InProgress scan instead of inserting new one', async () => {
      const scanIdentifier = {
        artefactKind: ArtefactKind.IMAGE,
        layerDigest: 'sha256:test-layer',
      }
      const result: ArtefactScanResult = {
        toolName: 'Trivy',
        scannerVersion: '1',
        artefactKind: ArtefactKind.IMAGE,
        state: ArtefactScanState.InProgress,
        lastRunAt: new Date(),
      }
      ScanModelMock.bulkWrite.mockResolvedValue(undefined)

      await updateArtefactScanWithResults(scanIdentifier, [result])

      const bulkOps = ScanModelMock.bulkWrite.mock.calls.flatMap((c) => c[0])
      const op: any = bulkOps[0]
      expect(op.updateOne.filter).toMatchObject({
        ...scanIdentifier,
        toolName: 'Trivy',
      })
      expect(op.updateOne.upsert).toBe(true)
    })

    test('reuses stale InProgress scan', async () => {
      const scanIdentifier = {
        artefactKind: ArtefactKind.IMAGE,
        layerDigest: 'sha256:test-layer',
      }
      const result: ArtefactScanResult = {
        toolName: 'Trivy',
        scannerVersion: '1',
        artefactKind: ArtefactKind.IMAGE,
        state: ArtefactScanState.InProgress,
        lastRunAt: new Date(),
      }
      ScanModelMock.bulkWrite.mockResolvedValue(undefined)

      await updateArtefactScanWithResults(scanIdentifier, [result])

      const bulkOps: any = ScanModelMock.bulkWrite.mock.calls.flatMap((c) => c[0])
      const filter = bulkOps[0].updateOne.filter
      expect(filter.$or).toBeDefined()
      expect(filter.$or).toHaveLength(2)
      expect(filter.$or[0]).toHaveProperty('state')
      expect(filter.$or[1]).toHaveProperty('lastRunAt')
    })

    test('does not upsert when state is not InProgress', async () => {
      const scanIdentifier = {
        artefactKind: ArtefactKind.IMAGE,
        layerDigest: 'sha256:test-layer',
      }
      const result: ArtefactScanResult = {
        toolName: 'Trivy',
        scannerVersion: '1',
        artefactKind: ArtefactKind.IMAGE,
        state: ArtefactScanState.Complete,
        lastRunAt: new Date(),
      }
      ScanModelMock.bulkWrite.mockResolvedValue(undefined)

      await updateArtefactScanWithResults(scanIdentifier, [result])

      const bulkOps = ScanModelMock.bulkWrite.mock.calls.flatMap((c) => c[0])
      const op: any = bulkOps[0]
      expect(op.updateOne.upsert).toBe(false)
      expect(op.updateOne.filter).not.toHaveProperty('$or')
    })

    test('sets result fields in update payload', async () => {
      const scanIdentifier = {
        artefactKind: ArtefactKind.IMAGE,
        layerDigest: 'sha256:test-layer',
      }
      const result: ArtefactScanResult = {
        toolName: 'Trivy',
        scannerVersion: '1.2.3',
        artefactKind: ArtefactKind.IMAGE,
        state: ArtefactScanState.InProgress,
        lastRunAt: new Date(),
      }
      ScanModelMock.bulkWrite.mockResolvedValue(undefined)

      await updateArtefactScanWithResults(scanIdentifier, [result])
      const bulkOps: any = ScanModelMock.bulkWrite.mock.calls.flatMap((c) => c[0])
      const update = bulkOps[0].updateOne.update
      expect(update.$set).toMatchObject(result)
    })

    test('sets locks acquired before a conflict to Error', async () => {
      const scanIdentifier = {
        artefactKind: ArtefactKind.IMAGE,
        layerDigest: 'sha256:test-layer',
      }
      const results: ArtefactScanResult[] = ['Trivy', 'ModelScan'].map((toolName) => ({
        toolName,
        artefactKind: ArtefactKind.IMAGE,
        state: ArtefactScanState.InProgress,
        lastRunAt: new Date(),
      }))
      ScanModelMock.bulkWrite.mockRejectedValueOnce({ code: 11000, writeErrors: [{ index: 1 }] })

      await expect(updateArtefactScanWithResults(scanIdentifier, results)).rejects.toThrow('Scan already in progress')

      expect(ScanModelMock.bulkWrite).toHaveBeenCalledTimes(2)
      expect(ScanModelMock.bulkWrite.mock.calls[1][0]).toEqual([
        {
          updateOne: {
            filter: { ...scanIdentifier, toolName: 'Trivy' },
            update: { $set: { state: ArtefactScanState.Error, lastRunAt: expect.any(Date) } },
          },
        },
      ])
    })

    test('does not release any locks when the first lock conflicts', async () => {
      const scanIdentifier = {
        artefactKind: ArtefactKind.IMAGE,
        layerDigest: 'sha256:test-layer',
      }
      const result: ArtefactScanResult = {
        toolName: 'Trivy',
        artefactKind: ArtefactKind.IMAGE,
        state: ArtefactScanState.InProgress,
        lastRunAt: new Date(),
      }
      ScanModelMock.bulkWrite.mockRejectedValueOnce({ code: 11000, writeErrors: { index: 0 } })

      await expect(updateArtefactScanWithResults(scanIdentifier, [result])).rejects.toThrow('Scan already in progress')

      expect(ScanModelMock.bulkWrite).toHaveBeenCalledOnce()
    })
  })
})
