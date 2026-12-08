import { type Readable } from 'node:stream'

import NodeCache from 'node-cache'

import { z } from '../lib/zod.js'
import { type ServiceCheck } from '../types/types.js'
import config from '../utils/config.js'
import { GenericError, InternalError } from '../utils/error.js'
import { createMultipartFileUpload } from '../utils/multipart.js'

const ArtefactScanInfoResponseSchema = z.object({
  apiName: z.string(),
  apiVersion: z.string(),
  maxFileSizeBytes: z.number().int().positive().optional(),
  modelscanScannerName: z.string(),
  modelscanSupportedExtensions: z.array(z.string()).optional(),
  modelscanVersion: z.string(),
  trivyScannerName: z.string(),
  trivyVersion: z.string(),
})

const ModelScanSeveritySchema = z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
const ModelScanSeverityCountMapSchema = z.partialRecord(ModelScanSeveritySchema, z.number().nonnegative())
export const ModelScanResponseSchema = z.object({
  summary: z.object({
    total_issues: z.number().nonnegative(),
    total_issues_by_severity: ModelScanSeverityCountMapSchema,
    input_path: z.string(),
    absolute_path: z.string(),
    modelscan_version: z.string(),
    timestamp: z.string(),
    scanned: z.object({
      total_scanned: z.number().nonnegative(),
      scanned_files: z.array(z.string()).optional(),
    }),
    skipped: z.object({
      total_skipped: z.number().nonnegative(),
      skipped_files: z
        .array(
          z.object({
            category: z.string(),
            description: z.string(),
            source: z.string(),
          }),
        )
        .optional(),
    }),
  }),
  issues: z.array(
    z.object({
      description: z.string(),
      operator: z.string(),
      module: z.string(),
      source: z.string(),
      scanner: z.string(),
      severity: ModelScanSeveritySchema,
    }),
  ),
  errors: z.array(
    z.object({
      category: z.string(),
      description: z.string(),
      source: z.string(),
    }),
  ),
})
export type ModelScanResponse = z.infer<typeof ModelScanResponseSchema>

// There's no formal definition of the JSON schema so this must be permissive
const ImageHistorySchema = z
  .object({
    created: z.string().optional(),
    created_by: z.string().optional(),
    comment: z.string().optional(),
    empty_layer: z.boolean().optional(),
  })
  .loose()

const ImageConfigSchema = z
  .object({
    architecture: z.string().optional(),
    created: z.string().optional(),
    history: z.array(ImageHistorySchema).optional(),
    os: z.string().optional(),
    rootfs: z
      .object({
        type: z.string().optional(),
        diff_ids: z.array(z.string()).optional(),
      })
      .loose()
      .optional(),
    config: z
      .object({
        Cmd: z.array(z.string()).optional(),
        Env: z.array(z.string()).optional(),
        WorkingDir: z.string().optional(),
        ArgsEscaped: z.boolean().optional(),
      })
      .loose()
      .optional(),
  })
  .loose()

const VulnerabilitySchema = z
  .object({
    VulnerabilityID: z.string(),
    PkgID: z.string().optional(),
    PkgName: z.string(),
    PkgIdentifier: z
      .object({
        PURL: z.string(),
        UID: z.string(),
      })
      .loose()
      .optional(),
    InstalledVersion: z.string().optional(),
    FixedVersion: z.string().optional(),
    Status: z.string().optional(),
    Layer: z
      .object({
        DiffID: z.string().optional(),
      })
      .loose()
      .optional(),
    PrimaryURL: z.url().optional(),
    DataSource: z
      .object({
        ID: z.string().optional(),
        Name: z.string().optional(),
        URL: z.url().optional(),
      })
      .loose()
      .optional(),
    Title: z.string().optional(),
    Description: z.string().optional(),
    Severity: z.string().optional(),
    CweIDs: z.array(z.string()).optional(),
    VendorSeverity: z.record(z.string(), z.number()).optional(),
    CVSS: z
      .record(
        z.string(),
        z
          .object({
            V3Vector: z.string().optional(),
            V3Score: z.number().optional(),
          })
          .loose()
          .optional(),
      )
      .optional(),
    References: z.array(z.url()).optional(),
    PublishedDate: z.string().optional(),
    LastModifiedDate: z.string().optional(),
  })
  .loose()

const ResultSchema = z
  .object({
    Target: z.string(),
    Class: z.string().optional(),
    Type: z.string(),
    Vulnerabilities: z.array(VulnerabilitySchema).optional(),
    Misconfigurations: z.array(z.unknown()).optional(),
    Secrets: z.array(z.unknown()).optional(),
    Licenses: z.array(z.unknown()).optional(),
  })
  .loose()

export const TrivyScanResultResponseSchema = z
  .object({
    SchemaVersion: z.literal(2),
    CreatedAt: z.string().optional(),
    ArtifactName: z.string(),
    ArtifactType: z.string().optional(),
    Metadata: z
      .object({
        OS: z
          .object({
            Family: z.string().optional(),
            Name: z.string().optional(),
          })
          .loose()
          .optional(),
        ImageID: z.string().optional(),
        DiffIDs: z.array(z.string()).optional(),
        RepoTags: z.array(z.string()).optional(),
        RepoDigests: z.array(z.string()).optional(),
        ImageConfig: ImageConfigSchema.optional(),
      })
      .loose()
      .optional(),
    Results: z.array(ResultSchema).optional(),
  })
  .loose()
export type TrivyScanResultResponse = z.infer<typeof TrivyScanResultResponseSchema>

async function handleBadResponse(res: Response, context?: Record<string, unknown>) {
  const contentType = res.headers.get('content-type') ?? ''
  let responseBody: unknown

  try {
    responseBody = contentType.includes('application/json') ? await res.json() : await res.text()
  } catch {
    responseBody = '<unable to parse response body>'
  }

  throw GenericError(res.status, 'Unrecognised response returned by the ArtefactScan service.', {
    ...context,
    status: res.status,
    statusText: res.statusText,
    responseBody,
  })
}

export async function getArtefactScanInfo(signal?: AbortSignal) {
  const url = `${config.artefactScanning.artefactscan.protocol}://${config.artefactScanning.artefactscan.host}:${config.artefactScanning.artefactscan.port}`
  let res: Response

  try {
    res = await fetch(`${url}/info`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
      ...(signal && { signal }),
    })
  } catch (err) {
    throw InternalError('Unable to communicate with the ArtefactScan service.', { err })
  }
  if (!res.ok) {
    await handleBadResponse(res, { url })
  }

  return ArtefactScanInfoResponseSchema.parse(await res.json())
}

async function scanStream(stream: Readable, fileName: string, endpoint: 'file' | 'image', signal?: AbortSignal) {
  const url = `${config.artefactScanning.artefactscan.protocol}://${config.artefactScanning.artefactscan.host}:${config.artefactScanning.artefactscan.port}`
  let res: Response

  try {
    const upload = createMultipartFileUpload('in_file', fileName, stream)

    res = await fetch(`${url}/scan/${endpoint}`, {
      method: 'POST',
      headers: {
        'content-type': upload.contentType,
        accept: 'application/json',
      },
      body: upload.body,
      duplex: 'half',
      signal,
    })
  } catch (err) {
    stream.destroy()
    throw InternalError('Unable to communicate with the ArtefactScan service.', { err })
  }
  if (!res.ok) {
    await handleBadResponse(res, { endpoint, fileName })
  }

  return await res.json()
}

export async function scanFileStream(
  stream: Readable,
  fileName: string,
  signal?: AbortSignal,
): Promise<ModelScanResponse> {
  return ModelScanResponseSchema.parse(await scanStream(stream, fileName, 'file', signal))
}

export async function scanImageBlobStream(
  stream: Readable,
  blobDigest: string,
  signal?: AbortSignal,
): Promise<TrivyScanResultResponse> {
  return TrivyScanResultResponseSchema.parse(await scanStream(stream, blobDigest, 'image', signal))
}

// 5 mins
const CACHE_TTL_SECONDS = 5 * 60
const CACHE_KEY = 'artefactScanInfo'

const artefactScanCache = new NodeCache({
  stdTTL: CACHE_TTL_SECONDS,
  checkperiod: CACHE_TTL_SECONDS,
  useClones: false,
})

let inFlight: Promise<z.infer<typeof ArtefactScanInfoResponseSchema>> | undefined

export async function getCachedArtefactScanInfo() {
  const cached = artefactScanCache.get<z.infer<typeof ArtefactScanInfoResponseSchema>>(CACHE_KEY)
  if (cached !== undefined) {
    return cached
  }

  // Prevent stampede
  if (!inFlight) {
    inFlight = (async () => {
      const value = await getArtefactScanInfo()
      artefactScanCache.set(CACHE_KEY, value)
      return value
    })().finally(() => {
      inFlight = undefined
    })
  }

  return inFlight
}

export const artefactScanServiceCheck = {
  id: 'artefactscan',
  name: 'ArtefactScan (ModelScan and Trivy)',
  category: 'Artefact scanning',
  isEnabled: () => config.connectors.artefactScanners.kinds.some((kind) => kind === 'modelScan' || kind === 'trivy'),
  check: async (signal) => {
    const info = await getArtefactScanInfo(signal)
    return {
      message: `API ${info.apiVersion}, ModelScan ${info.modelscanVersion}, Trivy ${info.trivyVersion}`,
    }
  },
} satisfies ServiceCheck
