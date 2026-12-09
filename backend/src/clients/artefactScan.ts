import { type Readable } from 'node:stream'

import NodeCache from 'node-cache'

import { z } from '../lib/zod.js'
import { type ServiceCheck } from '../types/types.js'
import log from '../services/log.js'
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

// Mirrors Trivy v0.77.0 Go structs https://github.com/aquasecurity/trivy/tree/v0.77.0/pkg/types

// There's no formal definition of the JSON schema so this must be permissive
const ImageHistorySchema = z
  .object({
    author: z.string().optional(),
    created: z.string().optional(),
    created_by: z.string().optional(),
    comment: z.string().optional(),
    empty_layer: z.boolean().optional(),
  })
  .loose()

const ImageConfigSchema = z
  .object({
    architecture: z.string().optional(),
    author: z.string().optional(),
    container: z.string().optional(),
    created: z.string().optional(),
    docker_version: z.string().optional(),
    history: z.array(ImageHistorySchema).optional(),
    os: z.string().optional(),
    'os.version': z.string().optional(),
    variant: z.string().optional(),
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

const PkgIdentifierSchema = z
  .object({
    UID: z.string().optional(),
    PURL: z.string().optional(),
    BOMRef: z.string().optional(),
  })
  .loose()

const LayerSchema = z
  .object({
    Size: z.number().int().optional(),
    Digest: z.string().optional(),
    DiffID: z.string().optional(),
    CreatedBy: z.string().optional(),
  })
  .loose()

const DataSourceSchema = z
  .object({
    ID: z.string().optional(),
    Name: z.string().optional(),
    URL: z.string().optional(),
    BaseID: z.string().optional(),
  })
  .loose()

const CvssSchema = z
  .object({
    V2Vector: z.string().optional(),
    V3Vector: z.string().optional(),
    V40Vector: z.string().optional(),
    V2Score: z.number().optional(),
    V3Score: z.number().optional(),
    V40Score: z.number().optional(),
  })
  .loose()

const VulnerabilitySchema = z
  .object({
    VulnerabilityID: z.string().optional(),
    VendorIDs: z.array(z.string()).optional(),
    PkgID: z.string().optional(),
    PkgName: z.string().optional(),
    PkgPath: z.string().optional(),
    PkgIdentifier: PkgIdentifierSchema.optional(),
    InstalledVersion: z.string().optional(),
    FixedVersion: z.string().optional(),
    Status: z.string().optional(),
    Layer: LayerSchema.optional(),
    SeveritySource: z.string().optional(),
    PrimaryURL: z.string().optional(),
    DataSource: DataSourceSchema.optional(),
    Fingerprint: z.string().optional(),
    Custom: z.unknown().optional(),
    Title: z.string().optional(),
    Description: z.string().optional(),
    Severity: z.string().optional(),
    CweIDs: z.array(z.string()).optional(),
    // Values index into UNKNOWN, LOW, MEDIUM, HIGH, CRITICAL
    VendorSeverity: z.record(z.string(), z.number().int()).optional(),
    CVSS: z.record(z.string(), CvssSchema).optional(),
    References: z.array(z.string()).optional(),
    PublishedDate: z.string().optional(),
    LastModifiedDate: z.string().optional(),
  })
  .loose()

// Only the vuln scanner runs, so other findings are untyped
const ResultSchema = z
  .object({
    Target: z.string(),
    Class: z.string().optional(),
    Type: z.string().optional(),
    Packages: z.array(z.unknown()).optional(),
    Vulnerabilities: z.array(VulnerabilitySchema).optional(),
    MisconfSummary: z.object({ Successes: z.number().int(), Failures: z.number().int() }).loose().optional(),
    Misconfigurations: z.array(z.unknown()).optional(),
    Secrets: z.array(z.unknown()).optional(),
    Licenses: z.array(z.unknown()).optional(),
    CryptoAssets: z.array(z.unknown()).optional(),
    CryptoFindings: z.array(z.unknown()).optional(),
    CustomResources: z.array(z.unknown()).optional(),
    ExperimentalModifiedFindings: z.array(z.unknown()).optional(),
  })
  .loose()

export const TrivyScanResultResponseSchema = z
  .object({
    SchemaVersion: z.literal(2),
    Trivy: z
      .object({
        Version: z.string().optional(),
        Server: z.unknown().optional(),
      })
      .loose()
      .optional(),
    ReportID: z.string().optional(),
    CreatedAt: z.string().optional(),
    ArtifactID: z.string().optional(),
    ArtifactName: z.string().optional(),
    ArtifactType: z.string().optional(),
    Metadata: z
      .object({
        Size: z.number().int().optional(),
        OS: z
          .object({
            Family: z.string(),
            Name: z.string(),
            EOSL: z.boolean().optional(),
            Supplier: z.string().optional(),
            extended: z.boolean().optional(),
          })
          .loose()
          .optional(),
        ImageID: z.string().optional(),
        DiffIDs: z.array(z.string()).optional(),
        RepoTags: z.array(z.string()).optional(),
        RepoDigests: z.array(z.string()).optional(),
        Reference: z.unknown().optional(),
        ImageConfig: ImageConfigSchema.optional(),
        Layers: z.array(LayerSchema).optional(),
        RepoURL: z.string().optional(),
        Branch: z.string().optional(),
        Tags: z.array(z.string()).optional(),
        Commit: z.string().optional(),
        CommitMsg: z.string().optional(),
        Author: z.string().optional(),
        Committer: z.string().optional(),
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
  const body = await scanStream(stream, blobDigest, 'image', signal)
  const result = TrivyScanResultResponseSchema.safeParse(body)
  if (!result.success) {
    // Keep the scan rather than discard it when Trivy's output drifts from the schema
    log.warn({ blobDigest, issues: result.error.issues }, 'Trivy scan result does not match the expected schema.')
    return body as TrivyScanResultResponse
  }
  return result.data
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
