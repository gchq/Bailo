import { createHash } from 'node:crypto'
import { pipeline } from 'node:stream'

import { type Request, type Response } from 'express'

import { AuditInfo } from '../../../../connectors/audit/Base.js'
import audit from '../../../../connectors/audit/index.js'
import { z } from '../../../../lib/zod.js'
import { type FileWithScanResultsAggregate } from '../../../../models/File.js'
import { downloadFile, getFileById } from '../../../../services/file.js'
import log from '../../../../services/log.js'
import { getFileByReleaseFileName } from '../../../../services/release.js'
import { type PathConfig, registerPath } from '../../../../services/specification.js'
import { HttpHeader } from '../../../../types/enums.js'
import { type BailoError } from '../../../../types/error.js'
import { getFileBaseName, validateFileName } from '../../../../utils/fileUtils.js'
import { parseRangeHeaders } from '../../../../utils/range.js'
import { parse } from '../../../../utils/validate.js'

// Default cache response header
const cacheControl = 'no-store'

const responseHeaders = z.object({
  [HttpHeader.CONTENT_DISPOSITION]: z
    .string()
    .describe('Content disposition header, ensures correct filename and attachment download')
    .openapi({ example: 'attachment; filename="myfile.txt"' }),
  [HttpHeader.CACHE_CONTROL]: z
    .string()
    .describe(`Cache policy for downloads. Set to "${cacheControl}".`)
    .openapi({ example: cacheControl }),
  [HttpHeader.CONTENT_TYPE]: z
    .string()
    .describe('The type of the returned content')
    .openapi({ example: 'application/octet-stream' }),
  [HttpHeader.ETAG]: z.string().describe('A SHA256 hash of the file ID and modification time'),
  [HttpHeader.ACCEPT_RANGES]: z
    .string()
    .describe("Fixed to 'bytes' in this implementation.")
    .openapi({ example: 'bytes' }),
  [HttpHeader.CONTENT_LENGTH]: z.number().describe('Number of bytes in the file (or in the requested range)'),
})

const contentRangeResponseHeader = z.object({
  [HttpHeader.CONTENT_RANGE]: z
    .string()
    .describe(
      'Formatted string similar to bytes 0-10/1234 where bytes is the unit, 0-10 are the start and end bytes (inclusive), and 1234 is the max length',
    ),
})

const rangeRequestHeader = z.object({
  Range: z.string().optional().describe('Range of bytes to request from the content. Formatted like: bytes=0-10'),
})

const rangedResponseHeaders = responseHeaders.extend(contentRangeResponseHeader.shape)

// Binary response schema
const binaryContent = {
  'application/octet-stream': {
    schema: z.string().openapi({ format: 'binary' }),
  },
}

// Params
const modelIdParam = z.object({ modelId: z.string() })
const fileIdParam = z.object({ fileId: z.string() })
const semverParam = z.object({ semver: z.string() })
// Wildcard route (*fileName) returns path segments as an array, join them back into a slash-delimited filename
const fileNameParam = z.object({
  fileName: z
    .union([z.string(), z.array(z.string())])
    .transform((v) => (Array.isArray(v) ? v.join('/') : v))
    .transform((v) => validateFileName(v)),
})

const modelIdWithSemverAndFileName = modelIdParam.extend(semverParam.shape).extend(fileNameParam.shape)
const modelIdWithFileId = modelIdParam.extend(fileIdParam.shape)

const apiInfo: Omit<PathConfig, 'path' | 'schema'> = {
  method: 'get',
  tags: ['file'],
  responses: {
    200: {
      description: 'The contents of the file, or the entire file if no range requested.',
      content: binaryContent,
      headers: responseHeaders,
    },
    206: {
      description: 'Range of bytes specified by the incoming header',
      content: binaryContent,
      headers: rangedResponseHeaders,
    },
  },
}

registerPath({
  ...apiInfo,
  path: '/api/v2/model/{modelId}/release/{semver}/file/{fileName}/download',
  description: 'Download a file by file name and release. Supports fetching parts via standard range headers.',
  schema: z.object({
    params: modelIdWithSemverAndFileName,
    headers: rangeRequestHeader,
  }),
})

registerPath({
  ...apiInfo,
  path: '/api/v2/model/{modelId}/file/{fileId}/download',
  description: 'Download a file by file ID. Supports fetching parts via standard range headers.',
  schema: z.object({
    params: modelIdWithFileId,
    headers: rangeRequestHeader,
  }),
})

export const getDownloadFileSchema = z
  .object({ params: modelIdWithSemverAndFileName })
  .or(z.object({ params: modelIdWithFileId }))

export const getDownloadFile = [
  async (req: Request, res: Response): Promise<void> => {
    req.audit = AuditInfo.DownloadFile
    const { params } = parse(req, getDownloadFileSchema)
    let file: FileWithScanResultsAggregate
    if ('semver' in params) {
      file = await getFileByReleaseFileName(req.user, params.modelId, params.semver, params.fileName)
    } else {
      file = await getFileById(req.user, params.fileId)
    }

    const fileId = file.id

    // Naive approach to generating an ETag - this is needed for some download tools to consider a file resumable
    const etag = createHash('sha256').update(`${fileId}/${file.updatedAt.getTime()}`).digest('hex')

    res.set(HttpHeader.ETAG, etag)
    res.set(HttpHeader.ACCEPT_RANGES, 'bytes')
    res.set(HttpHeader.CACHE_CONTROL, cacheControl)

    // 304 support
    const clientEtag = req.header(HttpHeader.IF_NONE_MATCH)
    if (clientEtag === etag) {
      res.status(304).end()
      return
    }

    const fetchRange = parseRangeHeaders(req, res, file.size)

    const stream = await downloadFile(req.user, fileId, fetchRange)

    await audit.onViewFile(req, file)

    // Do NOT set status or success headers yet
    let headersCommitted = false

    // Attach error handler early
    stream.once('error', (err: unknown) => {
      // Handle stream errors BEFORE headers are committed
      const error: BailoError = {
        code: 500,
        name: 'File download error',
        message: 'Error occurred whilst streaming file',
        status: 500,
        cause: err instanceof Error ? err.message : String(err),
        context: { fileId, modelId: params.modelId },
      }

      if (!headersCommitted && !res.headersSent) {
        res.status(500).json(error)
      } else {
        res.destroy(err as Error)
      }

      log.error({ err, fileId, modelId: params.modelId }, 'Error occurred whilst streaming file.')
    })

    // Commit headers only when first byte is about to flow
    stream.once('readable', () => {
      if (headersCommitted) {
        return
      }
      headersCommitted = true

      // Required to support utf-8 file names
      // Use basename so browsers suggest "model.bin" not "weights/model.bin"
      res.attachment(getFileBaseName(file.name))
      res.set(HttpHeader.CONTENT_TYPE, file.mime)
      res.status(fetchRange ? 206 : 200)
    })

    // Client disconnect cleanup
    res.once('close', () => {
      if (!stream.readableEnded && !stream.destroyed) {
        log.debug(
          { fileId, modelId: params.modelId },
          'Response has been closed before file stream has finished. Destroying file stream.',
        )
        stream.destroy()
      }
    })

    // Finally, pipeline with no callback as handled by above error handler
    pipeline(stream, res, () => {
      /* NOOP */
    })
  },
]
