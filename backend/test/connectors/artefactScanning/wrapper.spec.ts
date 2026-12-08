import { beforeEach, describe, expect, test, vi } from 'vitest'

import {
  ArtefactScanState,
  BaseArtefactScanningConnector,
  type LayerRefInterface,
} from '../../../src/connectors/artefactScanning/Base.js'
import { ArtefactScanningWrapper } from '../../../src/connectors/artefactScanning/wrapper.js'
import { type FileInterface } from '../../../src/models/File.js'
import { ArtefactKind } from '../../../src/models/Scan.js'
import { setTestConfig } from '../../testUtils/setupTestConfig.js'

vi.mock('../../../src/services/log.js')

class TestFileScanner extends BaseArtefactScanningConnector {
  toolName = 'FileScanner'
  artefactType = ArtefactKind.FILE
  version = '1.0.0'
  queue = { size: 0, add: vi.fn((fn) => fn()) } as any

  init = vi.fn()
  ping = vi.fn()
  executeScan = vi.fn(async () => ({
    toolName: this.toolName,
    scannerVersion: this.version,
    artefactKind: this.artefactType,
    state: ArtefactScanState.Complete,
    lastRunAt: new Date(),
  }))
}

class TestImageScanner extends BaseArtefactScanningConnector {
  toolName = 'ImageScanner'
  artefactType = ArtefactKind.IMAGE
  version = '2.0.0'
  queue = { size: 0, add: vi.fn((fn) => fn()) } as any

  init = vi.fn()
  ping = vi.fn()
  executeScan = vi.fn(async () => ({
    toolName: this.toolName,
    scannerVersion: this.version,
    artefactKind: this.artefactType,
    state: ArtefactScanState.Complete,
    lastRunAt: new Date(),
  }))
}

describe('connectors > artefactScanning > wrapper', () => {
  beforeEach(() => {
    // Keep the retry tests fast
    setTestConfig({ connectors: { artefactScanners: { maxInitRetries: 2, initRetryDelay: 0 } } })
  })

  test('initialiseScanners() initialises all scanners', async () => {
    const scanner = new TestFileScanner()
    const wrapper = new ArtefactScanningWrapper(new Set([scanner]))

    await wrapper.initialiseScanners()

    expect(scanner.init).toHaveBeenCalled()
  })

  test('initialiseScanners() retries and then throws ServiceUnavailable', async () => {
    const scanner = new TestFileScanner()
    scanner.init.mockRejectedValue(new Error('init failed'))

    const wrapper = new ArtefactScanningWrapper(new Set([scanner]))

    await expect(wrapper.initialiseScanners()).rejects.toThrow(
      'Could not initialise scanner after max attempts, make sure that it is setup and configured correctly.',
    )
  })

  test('scannersInfo() returns info for all scanners', () => {
    const fileScanner = new TestFileScanner()
    const imageScanner = new TestImageScanner()
    const wrapper = new ArtefactScanningWrapper(new Set([fileScanner, imageScanner]))

    const info = wrapper.scannersInfo()

    expect(info).toEqual([
      {
        toolName: 'FileScanner',
        scannerVersion: '1.0.0',
        artefactKind: ArtefactKind.FILE,
      },
      {
        toolName: 'ImageScanner',
        scannerVersion: '2.0.0',
        artefactKind: ArtefactKind.IMAGE,
      },
    ])
  })

  test('startScans() runs only matching scanners for file artefact', async () => {
    const fileScanner = new TestFileScanner()
    const imageScanner = new TestImageScanner()

    const wrapper = new ArtefactScanningWrapper(new Set([fileScanner, imageScanner]))

    const artefact = { _id: 'file1', modelId: 'm1', name: 'file.bin' } as unknown as FileInterface

    const results = await wrapper.startScans({ file: artefact })

    expect(fileScanner.executeScan).toHaveBeenCalled()
    expect(imageScanner.executeScan).not.toHaveBeenCalled()
    expect(results).toHaveLength(1)
  })

  test('startScans() runs only matching scanners for image artefact', async () => {
    const fileScanner = new TestFileScanner()
    const imageScanner = new TestImageScanner()

    const wrapper = new ArtefactScanningWrapper(new Set([fileScanner, imageScanner]))

    const artefact = {
      repository: 'repository',
      name: 'name',
      tag: 'tag',
      layerDigest: 'sha256:1',
    } as unknown as LayerRefInterface

    const results = await wrapper.startScans({ layerRef: artefact })

    expect(fileScanner.executeScan).not.toHaveBeenCalled()
    expect(imageScanner.executeScan).toHaveBeenCalled()
    expect(results).toHaveLength(1)
  })
})
