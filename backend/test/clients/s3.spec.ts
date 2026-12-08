import { Agent as HttpsAgent } from 'node:https'

import { describe, expect, test, vi } from 'vitest'

import {
  completeMultipartUpload,
  deleteObject,
  ensureBucketExists,
  getObjectStream,
  headObject,
  objectExists,
  putObjectPartStream,
  putObjectStream,
  s3RegistryServiceCheck,
  s3UploadsServiceCheck,
  startMultipartUpload,
} from '../../src/clients/s3.js'
import { setTestConfig } from '../testUtils/setupTestConfig.js'

const s3Mocks = vi.hoisted(() => {
  const send = vi.fn(function () {
    return 'response'
  })

  return {
    send,
    GetObjectCommand: vi.fn(function () {
      return {}
    }),
    HeadObjectCommand: vi.fn(function () {
      return {}
    }),
    DeleteObjectCommand: vi.fn(function () {
      return {}
    }),
    HeadBucketCommand: vi.fn(function () {
      return {}
    }),
    CreateBucketCommand: vi.fn(function () {
      return {}
    }),
    CreateMultipartUploadCommand: vi.fn(function () {
      return {}
    }),
    CompleteMultipartUploadCommand: vi.fn(function () {
      return {}
    }),
    UploadPartCommand: vi.fn(function () {
      return {}
    }),
    S3Client: vi.fn(function () {
      return {
        send,
      }
    }),
  }
})
vi.mock('@aws-sdk/client-s3', () => s3Mocks)

const s3UploadMocks = vi.hoisted(() => {
  return {
    Upload: vi.fn(function () {
      return {
        on: vi.fn(),
        done: vi.fn(),
      }
    }),
  }
})
vi.mock('@aws-sdk/lib-storage', () => s3UploadMocks)

const nodeHttpHandlerMocks = vi.hoisted(() => {
  return {
    NodeHttpHandler: vi.fn(function (_options: { httpsAgent: HttpsAgent }) {
      return {}
    }),
  }
})
vi.mock('@smithy/node-http-handler', () => nodeHttpHandlerMocks)

describe('clients > s3', () => {
  test('getS3Client > uses a native HTTPS agent with environment proxy settings', async () => {
    setTestConfig({ s3: { rejectUnauthorized: false } })

    await deleteObject('test-key', 'test-bucket')

    const handlerOptions = nodeHttpHandlerMocks.NodeHttpHandler.mock.lastCall?.[0]
    expect(handlerOptions?.httpsAgent).toBeInstanceOf(HttpsAgent)
    expect(handlerOptions?.httpsAgent.options).toMatchObject({
      rejectUnauthorized: false,
      proxyEnv: process.env,
    })
    expect(s3Mocks.S3Client).toHaveBeenCalledWith(
      expect.objectContaining({ requestHandler: nodeHttpHandlerMocks.NodeHttpHandler.mock.results.at(-1)?.value }),
    )
  })

  test('putObjectStream > success', async () => {
    const bucket = 'test-bucket'
    const key = 'test-key'
    const body = { destroy: vi.fn() } as any

    await putObjectStream(key, body, bucket)

    expect(s3UploadMocks.Upload).toHaveBeenCalledWith(
      expect.objectContaining({
        params: {
          Bucket: bucket,
          Key: key,
          Body: body,
        },
      }),
    )
    expect(s3UploadMocks.Upload).toHaveBeenCalled()
  })

  test('putObjectStream > error', async () => {
    const bucket = 'test-bucket'
    const key = 'test-key'
    const body = { destroy: vi.fn() } as any
    s3UploadMocks.Upload.mockRejectedValueOnce('Error')

    const response = putObjectStream(key, body, bucket)

    await expect(response).rejects.toThrow('Unable to upload the object to the S3 service.')
  })

  test('putObjectPartStream > success', async () => {
    const key = 'test-key'
    const uploadId = 'uploadId'
    const partNumber = 1
    const body = { destroy: vi.fn() } as any
    const bodySize = 1024
    const bucket = 'test-bucket'
    s3Mocks.send.mockResolvedValueOnce({ ETag: 'ETag' } as any)

    const response = await putObjectPartStream(key, uploadId, partNumber, body, bodySize, bucket)

    expect(s3Mocks.UploadPartCommand).toHaveBeenCalledWith({
      Bucket: bucket,
      Key: key,
      UploadId: uploadId,
      PartNumber: partNumber,
      Body: body,
      ContentLength: bodySize,
    })
    expect(s3Mocks.send).toHaveBeenCalled()
    expect(response).toMatchSnapshot()
  })

  test('putObjectPartStream > error', async () => {
    const key = 'test-key'
    const uploadId = 'uploadId'
    const partNumber = 1
    const bodySize = 1024
    const bucket = 'test-bucket'
    const body = { destroy: vi.fn() } as any
    s3Mocks.UploadPartCommand.mockRejectedValueOnce('Error')

    const response = putObjectPartStream(key, uploadId, partNumber, body, bodySize, bucket)

    await expect(response).rejects.toThrow('Unable to upload the multipart object to the S3 service.')
  })

  test('getObjectStream > success', async () => {
    s3Mocks.send.mockResolvedValueOnce({ Body: 'response' } as any)
    const bucket = 'test-bucket'
    const key = 'test-key'
    const range = { start: 0, end: 100 }

    const response = await getObjectStream(key, bucket, range)

    expect(s3Mocks.GetObjectCommand).toHaveBeenCalledWith({
      Bucket: bucket,
      Key: key,
      Range: `bytes=${range.start}-${range.end}`,
    })
    expect(s3Mocks.send).toHaveBeenCalled()
    expect(response).toBe('response')
  })

  test('getObjectStream > error', async () => {
    const bucket = 'test-bucket'
    const key = 'test-key'
    const range = { start: 0, end: 100 }
    s3Mocks.send.mockRejectedValueOnce({ name: '', message: '', $fault: {}, $metadata: { httpStatusCode: 404 } })

    const response = getObjectStream(bucket, key, range)

    await expect(response).rejects.toThrow('Unable to retrieve the object from the S3 service.')
  })

  test('startMultipartUpload > success', async () => {
    const bucket = 'test-bucket'
    const key = 'test-key'
    const contentType = 'application/octet-stream'
    s3Mocks.send.mockResolvedValueOnce({ UploadId: 'uploadId' } as any)

    const response = await startMultipartUpload(key, contentType, bucket)

    expect(s3Mocks.CreateMultipartUploadCommand).toHaveBeenCalledWith({
      Bucket: bucket,
      Key: key,
      ContentType: contentType,
    })
    expect(s3Mocks.send).toHaveBeenCalled()
    expect(response).toEqual({ uploadId: 'uploadId' })
  })

  test('startMultipartUpload > error', async () => {
    const bucket = 'test-bucket'
    const key = 'test-key'
    const contentType = 'application/octet-stream'
    s3Mocks.send.mockRejectedValueOnce({ name: '', message: '', $fault: {}, $metadata: { httpStatusCode: 404 } })

    const response = startMultipartUpload(key, contentType, bucket)

    await expect(response).rejects.toThrow()
  })

  test('completeMultipartUpload > success', async () => {
    const bucket = 'test-bucket'
    const key = 'test-key'
    const uploadId = 'test-upload-id'
    const parts = [
      { ETag: '0123456789abcdef', PartNumber: 1 },
      { ETag: 'fedcba9876543210', PartNumber: 2 },
    ]

    const response = await completeMultipartUpload(key, uploadId, parts, bucket)

    expect(s3Mocks.CompleteMultipartUploadCommand).toHaveBeenCalledWith({
      Bucket: bucket,
      Key: key,
      UploadId: uploadId,
      MultipartUpload: { Parts: parts },
    })
    expect(s3Mocks.send).toHaveBeenCalled()
    expect(response).toEqual('response')
  })

  test('completeMultipartUpload > error', async () => {
    const bucket = 'test-bucket'
    const key = 'test-key'
    const uploadId = 'test-upload-id'
    const parts = [
      { ETag: '0123456789abcdef', PartNumber: 1 },
      { ETag: 'fedcba9876543210', PartNumber: 2 },
    ]
    s3Mocks.send.mockRejectedValueOnce({
      name: '',
      message: '',
      $fault: {},
      $metadata: { httpStatusCode: 404 },
    })

    const response = completeMultipartUpload(key, uploadId, parts, bucket)

    await expect(response).rejects.toThrow()
  })

  test('deleteObject > success', async () => {
    const bucket = 'test-bucket'
    const key = 'test-key'

    const response = await deleteObject(key, bucket)

    expect(s3Mocks.DeleteObjectCommand).toHaveBeenCalledWith({
      Bucket: bucket,
      Key: key,
    })
    expect(s3Mocks.send).toHaveBeenCalled()
    expect(response).toEqual('response')
  })

  test('deleteObject > error', async () => {
    const bucket = 'test-bucket'
    const key = 'test-key'
    s3Mocks.send.mockRejectedValueOnce({
      name: '',
      message: '',
      $fault: {},
      $metadata: { httpStatusCode: 404 },
    })

    const response = deleteObject(key, bucket)

    await expect(response).rejects.toThrow()
  })

  test('objectExists > success', async () => {
    const bucket = 'test-bucket'
    const key = 'test-key'

    const response = await objectExists(key, bucket)

    expect(s3Mocks.HeadObjectCommand).toHaveBeenCalledWith({
      Bucket: bucket,
      Key: key,
    })
    expect(s3Mocks.send).toHaveBeenCalled()
    expect(response).toBe(true)
  })

  test('objectExists > no object', async () => {
    const bucket = 'test-bucket'
    const key = 'test-key'
    s3Mocks.send.mockRejectedValueOnce({ name: '', message: '', $fault: {}, $metadata: { httpStatusCode: 404 } })

    const response = await objectExists(key, bucket)

    expect(s3Mocks.HeadObjectCommand).toHaveBeenCalledWith({
      Bucket: bucket,
      Key: key,
    })
    expect(s3Mocks.send).toHaveBeenCalled()
    expect(response).toBe(false)
  })

  test('objectExists > error', async () => {
    const bucket = 'test-bucket'
    const key = 'test-key'
    s3Mocks.send.mockRejectedValueOnce({ name: '', message: '', $fault: {}, $metadata: { httpStatusCode: 500 } })

    const response = objectExists(key, bucket)

    await expect(response).rejects.toThrow('Unable to get object metadata from the S3 service.')
  })

  test('ensureBucketExists > create new bucket', async () => {
    const bucket = 'test-bucket'
    s3Mocks.send.mockRejectedValueOnce({ name: '', message: '', $fault: {}, $metadata: { httpStatusCode: 404 } })

    const response = await ensureBucketExists(bucket)

    expect(s3Mocks.HeadBucketCommand).toHaveBeenCalledWith({
      Bucket: bucket,
    })
    expect(s3Mocks.HeadBucketCommand).toHaveBeenCalledWith({
      Bucket: bucket,
    })
    expect(s3Mocks.send).toHaveBeenCalled()
    expect(response).toBe('response')
  })

  test('ensureBucketExists > head bucket error', async () => {
    const bucket = 'test-bucket'
    s3Mocks.send.mockRejectedValueOnce({ name: '', message: '', $fault: {}, $metadata: { httpStatusCode: 500 } })

    const response = ensureBucketExists(bucket)

    await expect(response).rejects.toThrow('There was a problem ensuring this bucket exists.')
  })

  test('ensureBucketExists > create bucket error', async () => {
    const bucket = 'test-bucket'
    s3Mocks.send.mockRejectedValueOnce({ name: '', message: '', $fault: {}, $metadata: { httpStatusCode: 404 } })
    s3Mocks.send.mockRejectedValueOnce({ name: '', message: '', $fault: {}, $metadata: { httpStatusCode: 500 } })

    const response = ensureBucketExists(bucket)

    await expect(response).rejects.toThrow('Unable to create a new bucket.')
  })

  test('headObject > success', async () => {
    const bucket = 'test-bucket'
    const key = 'test-key'

    const response = await headObject(key, bucket)

    expect(s3Mocks.HeadObjectCommand).toHaveBeenCalledWith({
      Bucket: bucket,
      Key: key,
    })
    expect(s3Mocks.send).toHaveBeenCalled()
    expect(response).toEqual('response')
  })

  test('headObject > no object', async () => {
    const bucket = 'test-bucket'
    const key = 'test-key'
    s3Mocks.send.mockRejectedValueOnce({ name: '', message: '', $fault: {}, $metadata: { httpStatusCode: 404 } })

    const response = headObject(key, bucket)

    await expect(response).rejects.toThrow()
    expect(s3Mocks.HeadObjectCommand).toHaveBeenCalledWith({
      Bucket: bucket,
      Key: key,
    })
    expect(s3Mocks.send).toHaveBeenCalled()
  })

  test('s3UploadsServiceCheck > checks the uploads bucket', async () => {
    const signal = new AbortController().signal

    await s3UploadsServiceCheck.check(signal)

    expect(s3Mocks.HeadBucketCommand).toHaveBeenCalledWith({ Bucket: 'uploads' })
    expect(s3Mocks.send).toHaveBeenCalledWith(expect.anything(), { abortSignal: signal })
  })

  test('s3RegistryServiceCheck > checks the registry bucket', async () => {
    await s3RegistryServiceCheck.check(new AbortController().signal)

    expect(s3Mocks.HeadBucketCommand).toHaveBeenCalledWith({ Bucket: 'registry' })
  })
})
