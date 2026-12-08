import { PassThrough } from 'node:stream'

import NodeClam from 'clamscan'
import PQueue from 'p-queue'

import { getObjectStream } from '../../clients/s3.js'
import { type FileInterfaceDoc } from '../../models/File.js'
import { ArtefactKind, type ArtefactKindKeys, type ClamAVSummary } from '../../models/Scan.js'
import log from '../../services/log.js'
import { isBailoError } from '../../types/error.js'
import { parseBytes } from '../../utils/bytes.js'
import config from '../../utils/config.js'
import { InternalError } from '../../utils/error.js'
import { type ArtefactScanResult, ArtefactScanState, BaseArtefactScanningConnector } from './Base.js'

function safeParseVersion(versionStr: string): string {
  // extract 'x.y.z' from 'ClamAV x.y.z/abc'
  const match = versionStr.match(/ClamAV\s([\d.]+)/)
  if (match && match[1]) {
    return match[1]
  }
  return versionStr
}

export class ClamAvFileScanningConnector extends BaseArtefactScanningConnector {
  readonly queue: PQueue = new PQueue({ concurrency: config.artefactScanning.clamdscan.concurrency })
  readonly artefactType: ArtefactKindKeys = ArtefactKind.FILE
  readonly toolName = 'Clam AV'
  protected av: NodeClam | undefined = undefined

  constructor() {
    super()
  }

  async init(): Promise<void> {
    this.av = await new NodeClam().init({ clamdscan: config.artefactScanning.clamdscan })
    const scannerVersion = await this.av.getVersion()
    this.version = safeParseVersion(scannerVersion)
    const configuredSize = config.artefactScanning.clamdscan.streamMaxLength
    // clamd treats K/M/G suffixes as binary multiples, so '2G' means 2GiB.
    const sizeString = /[kmgtp]$/i.test(configuredSize)
      ? `${configuredSize}iB`
      : configuredSize.endsWith('B')
        ? configuredSize
        : `${configuredSize}B`
    const streamMaxLength = parseBytes(sizeString)
    if (streamMaxLength === null || streamMaxLength > Number.MAX_SAFE_INTEGER) {
      throw InternalError('Invalid ClamAV size value.', { sizeString })
    }
    this.maxSize = Number(streamMaxLength)
    log.debug({ ...this.getConnectorInfo() }, 'Initialised Clam AV scanner')
  }

  protected async ping(): Promise<void> {
    if (!this.av) {
      throw InternalError(`${this.toolName} has not been initialised.`)
    }
    const socket = await this.av.ping()
    socket.end()
  }

  protected async executeScan(file: FileInterfaceDoc, signal: AbortSignal): Promise<ArtefactScanResult> {
    const scannerInfo = this.getConnectorInfo()
    if (!this.av) {
      return this.buildErrorResult(`Could not use ${this.toolName} as it has not been correctly initialised.`, {
        ...scannerInfo,
      })
    }

    if (file.size > this.maxSize) {
      return this.buildSizeExceededResult(file, file.size)
    }

    const s3Stream = await getObjectStream(file.path, undefined, undefined, signal)

    const clamInput = new PassThrough()
    s3Stream.on('error', (error) => clamInput.destroy(error)).pipe(clamInput)
    const onAbort = () => {
      s3Stream.unpipe(clamInput)
      s3Stream.destroy()
      clamInput.end()
    }
    signal.addEventListener('abort', onAbort, { once: true })

    try {
      signal.throwIfAborted()
      const { viruses } = await this.av.scanStream(clamInput)
      signal.throwIfAborted()
      log.debug({ file, result: { viruses }, ...scannerInfo }, 'Scan complete.')
      const summary: ClamAVSummary[] = viruses.map((virus) => ({ virus }) as ClamAVSummary)

      return {
        ...scannerInfo,
        state: ArtefactScanState.Complete,
        summary,
        lastRunAt: new Date(),
      }
    } catch (error) {
      // Content too large
      if (isBailoError(error) && error.code === 413) {
        return this.buildSizeExceededResult(file, file.size)
      }
      return this.buildErrorResult(`This file could not be scanned due to an error caused by ${this.toolName}`, {
        error: Error.isError(error) ? { name: error.name, stack: error.stack } : error,
        file,
        ...scannerInfo,
      })
    } finally {
      signal.removeEventListener('abort', onAbort)
      if (s3Stream) {
        if (typeof s3Stream.destroy === 'function') {
          s3Stream.destroy()
        }
      }
    }
  }
}
