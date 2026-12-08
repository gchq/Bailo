import PQueue from 'p-queue'
import semver from 'semver'

import { getArtefactScanInfo, getCachedArtefactScanInfo, scanFileStream } from '../../clients/artefactScan.js'
import { getObjectStream } from '../../clients/s3.js'
import { type FileInterfaceDoc } from '../../models/File.js'
import {
  ArtefactKind,
  type ArtefactKindKeys,
  type ArtefactScanSummary,
  type SeverityLevelKeys,
} from '../../models/Scan.js'
import log from '../../services/log.js'
import { isBailoError } from '../../types/error.js'
import config from '../../utils/config.js'
import { getFileBaseName } from '../../utils/fileUtils.js'
import { type ArtefactScanResult, ArtefactScanState, BaseArtefactScanningConnector } from './Base.js'

const UNSUPPORTED_FILE_TYPE_MESSAGE = 'File type is not compatible with this scanner.'
const TOOL_NAME = 'ModelScan'
// ArtefactScan API versions before this match file extensions case-sensitively
const CASE_INSENSITIVE_API_VERSION = '4.3.2'
export function isScanAllowedSkip(scan: ArtefactScanResult): boolean {
  return (
    (scan.state === ArtefactScanState.Skipped &&
      scan.toolName === TOOL_NAME &&
      scan.summary?.includes(UNSUPPORTED_FILE_TYPE_MESSAGE)) ||
    false
  )
}

export class ModelScanFileScanningConnector extends BaseArtefactScanningConnector {
  readonly queue: PQueue = new PQueue({ concurrency: config.artefactScanning.artefactscan.concurrency })
  readonly artefactType: ArtefactKindKeys = ArtefactKind.FILE
  readonly toolName: string = TOOL_NAME
  protected supportedExtensions: string[] = []
  protected lowercaseFileNames = true

  protected async ping(signal: AbortSignal): Promise<void> {
    await getArtefactScanInfo(signal)
  }

  async init(): Promise<void> {
    const artefactScanInfo = await getCachedArtefactScanInfo()

    this.version = artefactScanInfo.modelscanVersion
    this.supportedExtensions = artefactScanInfo.modelscanSupportedExtensions ?? this.supportedExtensions
    this.maxSize = artefactScanInfo.maxFileSizeBytes ?? this.maxSize
    const apiVersion = semver.valid(artefactScanInfo.apiVersion)
    this.lowercaseFileNames = !apiVersion || semver.lt(apiVersion, CASE_INSENSITIVE_API_VERSION)
  }

  protected async executeScan(file: FileInterfaceDoc, signal: AbortSignal): Promise<ArtefactScanResult> {
    const scannerInfo = this.getConnectorInfo()

    if (file.size > this.maxSize) {
      return this.buildSizeExceededResult(file, file.size)
    }

    const lowerFileName = file.name.toLowerCase()
    // Do not use `path.extname` as it will not handle compound extensions e.g. `.tar.gz`
    const isSupported = this.supportedExtensions.some((ext) => lowerFileName.endsWith(ext.toLowerCase()))
    if (this.supportedExtensions.length > 0 && !isSupported) {
      return this.buildUnsupportedFileType()
    }

    const s3Stream = await getObjectStream(file.path, undefined, undefined, signal)

    try {
      const scanFileName = getFileBaseName(this.lowercaseFileNames ? lowerFileName : file.name)
      const scanResults = await scanFileStream(s3Stream, scanFileName, signal)

      if (scanResults.errors.length !== 0) {
        return this.buildErrorResult(`This file could not be scanned due to an error caused by ${this.toolName}`, {
          errors: scanResults.errors,
          file,
          ...scannerInfo,
        })
      }

      if (scanResults.summary.skipped.total_skipped > 0) {
        return this.buildUnsupportedFileType()
      }

      const summary: ArtefactScanSummary[] = scanResults.issues.map(
        (issue) =>
          ({
            severity: issue.severity.toLowerCase() as SeverityLevelKeys,
            vulnerabilityDescription: `${issue.description}. (scanner: ${issue.scanner})`,
          }) as ArtefactScanSummary,
      )

      log.debug({ file, result: { summary }, ...scannerInfo }, 'Scan complete.')
      return {
        ...scannerInfo,
        state: ArtefactScanState.Complete,
        summary,
        additionalInfo: scanResults,
        lastRunAt: new Date(),
      }
    } catch (error) {
      // Content too large
      if (isBailoError(error) && error.code === 413) {
        return this.buildSizeExceededResult(file, file.size)
      }
      return this.buildErrorResult(`This file could not be scanned due to an error caused by ${this.toolName}`, {
        error,
        file,
      })
    } finally {
      if (s3Stream) {
        if (typeof s3Stream.destroy === 'function') {
          s3Stream.destroy()
        }
      }
    }
  }

  protected buildUnsupportedFileType(): ArtefactScanResult {
    return this.buildSkipResult([UNSUPPORTED_FILE_TYPE_MESSAGE])
  }
}
