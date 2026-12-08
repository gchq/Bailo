import { Agent as HttpsAgent } from 'node:https'
import { type PassThrough, type Readable } from 'node:stream'

import {
  CompleteMultipartUploadCommand,
  CreateBucketCommand,
  type CreateBucketRequest,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  type GetObjectRequest,
  HeadBucketCommand,
  type HeadBucketRequest,
  HeadObjectCommand,
  type HeadObjectRequest,
  S3Client,
  type S3ServiceException,
  UploadPartCommand,
} from '@aws-sdk/client-s3'
import { Upload } from '@aws-sdk/lib-storage'
import { NodeHttpHandler } from '@smithy/node-http-handler'

import log from '../services/log.js'
import { isBailoError } from '../types/error.js'
import { type ServiceCheck } from '../types/types.js'
import { formatBytes } from '../utils/bytes.js'
import config from '../utils/config.js'
import { InternalError } from '../utils/error.js'

function getS3Client() {
  return new S3Client({
    ...(config.s3.credentials.accessKeyId &&
      config.s3.credentials.secretAccessKey && { credentials: { ...config.s3.credentials } }),
    endpoint: config.s3.endpoint,
    region: config.s3.region,
    forcePathStyle: config.s3.forcePathStyle,
    requestHandler: new NodeHttpHandler({
      // The AWS SDK needs a Node HTTPS agent rather than an undici dispatcher
      httpsAgent: new HttpsAgent({
        ...config.httpClient.defaultOpts,
        rejectUnauthorized: config.s3.rejectUnauthorized,
        // Use HTTP_PROXY, HTTPS_PROXY and NO_PROXY from the environment
        proxyEnv: process.env,
      }),
    }),
    ...(config.s3.responseChecksumValidation && { responseChecksumValidation: config.s3.responseChecksumValidation }),
  })
}

export async function putObjectStream(
  key: string,
  body: PassThrough | Readable,
  bucket: string = config.s3.buckets.uploads,
  metadata?: Record<string, string>,
) {
  try {
    const upload = new Upload({
      client: getS3Client(),
      params: { Bucket: bucket, Key: key, Body: body, ...(metadata && { Metadata: metadata }) },
      queueSize: 4,
      leavePartsOnError: false,
    })
    log.debug({ key, bucket, metadata }, 'Upload created.')

    let fileSize = 0

    upload.on('httpUploadProgress', (progress) => {
      log.debug(
        {
          ...progress,
          ...(progress.loaded && { loaded: formatBytes(progress.loaded), loadedBytes: progress.loaded }),
          ...(progress.total && { total: formatBytes(progress.total), totalBytes: progress.total }),
        },
        'Object upload is in progress',
      )
      if (progress.loaded) {
        fileSize = progress.loaded
      }
    })

    const s3Response = await upload.done()
    log.debug(s3Response, 'Object upload complete')

    return {
      fileSize,
    }
  } catch (error) {
    throw InternalError('Unable to upload the object to the S3 service.', {
      internal: { error, bucket, key, metadata },
    })
  } finally {
    // cleanup the stream
    if (!body?.destroyed) {
      body.destroy()
    }
  }
}

export async function putObjectPartStream(
  key: string,
  uploadId: string,
  partNumber: number,
  body: PassThrough | Readable,
  bodySize: number,
  bucket: string = config.s3.buckets.uploads,
) {
  try {
    const client = getS3Client()
    const command = new UploadPartCommand({
      Bucket: bucket,
      Key: key,
      UploadId: uploadId,
      PartNumber: Number(partNumber),
      Body: body,
      ContentLength: bodySize,
    })
    const upload = await client.send(command)
    if (!upload || !upload.ETag) {
      throw InternalError('Failed to Upload Part.', { key, bucket, uploadId, partNumber, upload })
    }
    log.debug({ key, bucket, uploadId, partNumber }, 'Upload part completed.')

    return upload.ETag
  } catch (error) {
    throw InternalError('Unable to upload the multipart object to the S3 service.', {
      internal: { error, bucket, key, uploadId, partNumber },
    })
  } finally {
    // cleanup the stream
    if (!body?.destroyed) {
      body.destroy()
    }
  }
}

export async function getObjectStream(
  key: string,
  bucket: string = config.s3.buckets.uploads,
  range?: { start: number; end: number },
  signal?: AbortSignal,
) {
  const client = getS3Client()

  const input: GetObjectRequest = {
    Bucket: bucket,
    Key: key,
  }

  if (range) {
    input.Range = `bytes=${range.start}-${range.end}`
  }

  try {
    const command = new GetObjectCommand(input)
    const response = await client.send(command, { abortSignal: signal })

    if (!response.Body) {
      throw InternalError('Stream for object unavailable from the S3 service.', {
        internal: { bucket, key, range },
      })
    }
    // The AWS library doesn't seem to properly type 'Body' as being pipeable?
    return response.Body as Readable
  } catch (error) {
    throw InternalError('Unable to retrieve the object from the S3 service.', {
      internal: { error, bucket, key, range },
    })
  }
}

export async function startMultipartUpload(
  key: string,
  contentType: string,
  bucket: string = config.s3.buckets.uploads,
) {
  const client = getS3Client()
  const command = new CreateMultipartUploadCommand({
    Bucket: bucket,
    Key: key,
    ContentType: contentType,
  })
  const result = await client.send(command)
  if (result.UploadId === undefined) {
    throw InternalError('Failed to create Multipart Upload.', { key, contentType, bucket, result })
  }
  return { uploadId: result.UploadId }
}

export async function completeMultipartUpload(
  key: string,
  uploadId: string,
  parts: Array<{ ETag: string; PartNumber: number }>,
  bucket: string = config.s3.buckets.uploads,
) {
  const client = getS3Client()
  const command = new CompleteMultipartUploadCommand({
    Bucket: bucket,
    Key: key,
    UploadId: uploadId,
    MultipartUpload: { Parts: parts },
  })
  return client.send(command)
}

export async function deleteObject(key: string, bucket: string = config.s3.buckets.uploads) {
  const client = getS3Client()
  const command = new DeleteObjectCommand({
    Bucket: bucket,
    Key: key,
  })
  return client.send(command)
}

export async function objectExists(key: string, bucket: string = config.s3.buckets.uploads) {
  try {
    log.info({ bucket, key }, `Searching for ${key} in ${bucket}`)
    await headObject(key, bucket)
    return true
  } catch (error) {
    if (isS3ServiceException(error) && error.$metadata.httpStatusCode === 404) {
      log.info({ bucket, key }, `Failed to find ${key} in ${bucket}`)
      return false
    } else {
      throw InternalError('Unable to get object metadata from the S3 service.', { error, bucket, key })
    }
  }
}

export async function ensureBucketExists(bucket: string) {
  try {
    log.info({ bucket }, `Ensuring ${bucket} exists`)
    await headBucket(bucket)
    log.info({ bucket }, `Bucket ${bucket} already exists`)
  } catch (error) {
    if (
      isBailoError(error) &&
      isS3ServiceException(error.context?.error) &&
      error.context.error.$metadata.httpStatusCode === 404
    ) {
      log.info({ bucket }, `Bucket does not exist, creating ${bucket}`)
      return await createBucket(bucket)
    }
    throw InternalError('There was a problem ensuring this bucket exists.', { internal: { error } })
  }
}

export async function checkBucketExists(bucket: string, signal?: AbortSignal) {
  await headBucket(bucket, signal)
}

export const s3UploadsServiceCheck = {
  id: 's3-uploads',
  name: 'Object storage (uploads bucket)',
  category: 'Storage',
  isEnabled: () => true,
  check: (signal) => checkBucketExists(config.s3.buckets.uploads, signal),
} satisfies ServiceCheck

export const s3RegistryServiceCheck = {
  id: 's3-registry',
  name: 'Object storage (registry bucket)',
  category: 'Storage',
  isEnabled: () => true,
  check: (signal) => checkBucketExists(config.s3.buckets.registry, signal),
} satisfies ServiceCheck

export async function headObject(key: string, bucket: string = config.s3.buckets.uploads) {
  const client = getS3Client()

  const input: HeadObjectRequest = {
    Bucket: bucket,
    Key: key,
  }

  const command = new HeadObjectCommand(input)
  const response = await client.send(command)
  return response
}

async function headBucket(bucket: string, signal?: AbortSignal) {
  const client = getS3Client()

  const input: HeadBucketRequest = {
    Bucket: bucket,
  }

  try {
    const command = new HeadBucketCommand(input)
    const response = await client.send(command, { abortSignal: signal })
    return response
  } catch (error) {
    throw InternalError('Unable to retrieve bucket metadata from the S3 service.', { error, bucket })
  }
}

async function createBucket(bucket: string) {
  const client = getS3Client()

  const input: CreateBucketRequest = {
    Bucket: bucket,
  }

  try {
    const command = new CreateBucketCommand(input)
    const response = await client.send(command)
    return response
  } catch (error) {
    throw InternalError('Unable to create a new bucket.', { error, bucket })
  }
}

function isS3ServiceException(value: unknown): value is S3ServiceException {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  if (!('name' in value) || !('message' in value) || !('$fault' in value) || !('$metadata' in value)) {
    return false
  }
  return true
}
