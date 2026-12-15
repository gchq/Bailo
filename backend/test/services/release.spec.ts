import { describe, expect, test, vi } from 'vitest'

import { ReleaseAction } from '../../src/connectors/authorisation/actions.js'
import authorisation from '../../src/connectors/authorisation/index.js'
import { type SemverObject } from '../../src/models/Release.js'
import { type UserInterface } from '../../src/models/User.js'
import { listModelImages } from '../../src/services/registry.js'
import {
  createRelease,
  deleteRelease,
  deleteReleases,
  findAndDeleteImageFromReleases,
  getAllFileIds,
  getFileByReleaseFileName,
  getModelReleases,
  getReleaseBySemver,
  getReleasesForExport,
  isReleaseDoc,
  newReleaseComment,
  removeFileFromReleases,
  semverObjectToString,
  updateRelease,
  validateRelease,
} from '../../src/services/release.js'
import { NotFound } from '../../src/utils/error.js'
import { getTypedModelMock } from '../testUtils/setupMongooseModelMocks.js'

vi.mock('../../src/connectors/authorisation/index.js')

const ResponseModelMock = getTypedModelMock('ResponseModel')
const ReleaseModelMock = getTypedModelMock('ReleaseModel')
const ReviewModelMock = getTypedModelMock('ReviewModel')

const modelMocks = vi.hoisted(() => ({
  getModelById: vi.fn(() => ({
    id: 'test_model_id',
    card: { version: 1 },
    kind: 'model',
  })),
  getModelCardRevision: vi.fn(),
}))
vi.mock('../../src/services/model.js', () => modelMocks)

const registryMocks = vi.hoisted(() => ({
  listModelImages: vi.fn(),
}))
vi.mock('../../src/services/registry.js', () => registryMocks)

const mongoUtilsMocks = vi.hoisted(() => ({
  isMongoServerError: vi.fn(() => false),
}))
vi.mock('../../src/utils/mongo.js', () => mongoUtilsMocks)

const fileMocks = vi.hoisted(() => ({
  getFileById: vi.fn(),
  getFilesByIds: vi.fn(),
}))
vi.mock('../../src/services/file.js', () => fileMocks)

const mockReviewService = vi.hoisted(() => {
  return {
    createReleaseReviews: vi.fn(),
    removeReleaseReviews: vi.fn(),
  }
})
vi.mock('../../src/services/review.js', () => mockReviewService)

const mockResponseService = vi.hoisted(() => {
  return {
    removeResponsesByParentIds: vi.fn(),
  }
})
vi.mock('../../src/services/response.js', () => mockResponseService)

const mockWebhookService = vi.hoisted(() => {
  return {
    dispatchWebhooks: vi.fn(),
  }
})
vi.mock('../../src/services/webhook.js', () => mockWebhookService)

describe('services > release', () => {
  test('createRelease > simple', async () => {
    ReleaseModelMock.findOne.mockResolvedValue(null)

    await createRelease({} as any, { semver: 'v1.0.0', minor: false } as any)

    expect(ReleaseModelMock.save).toHaveBeenCalled()
    expect(ReleaseModelMock).toHaveBeenCalled()
    expect(mockReviewService.createReleaseReviews).toHaveBeenCalled()
    expect(mockWebhookService.dispatchWebhooks).toHaveBeenCalled()
  })

  test('createRelease > minor release', async () => {
    ReleaseModelMock.findOne.mockResolvedValue(null)

    await createRelease({} as any, { semver: 'v1.0.0', minor: true } as any)

    expect(ReleaseModelMock.save).toHaveBeenCalled()
    expect(ReleaseModelMock).toHaveBeenCalled()
    expect(mockReviewService.createReleaseReviews).not.toHaveBeenCalled()
  })

  test('createRelease > release with image', async () => {
    const existingImages = [{ repository: 'mockRep', name: 'image', tags: ['latest'] }]
    registryMocks.listModelImages.mockResolvedValueOnce(existingImages)

    ReleaseModelMock.findOne.mockResolvedValue(null)

    await createRelease(
      {} as any,
      {
        semver: 'v1.0.0',
        images: existingImages.flatMap(({ tags, ...rest }) => tags.map((tag) => ({ tag, ...rest }))),
      } as any,
    )

    expect(ReleaseModelMock.save).toHaveBeenCalled()
    expect(ReleaseModelMock).toHaveBeenCalled()
    expect(mockReviewService.createReleaseReviews).toHaveBeenCalled()
  })

  test('createRelease > missing images in the registry', async () => {
    const existingImages = [{ repository: 'mockRep', name: 'image', tags: ['latest'] }]
    registryMocks.listModelImages.mockResolvedValueOnce(existingImages)
    ReleaseModelMock.findOne.mockResolvedValue(null)

    await expect(() =>
      createRelease(
        {} as any,
        {
          semver: 'v1.0.0',
          modelCardVersion: 999,
          images: [
            { repository: 'fake', name: 'fake', tag: 'fake1' },
            { repository: 'fake', name: 'fake', tag: 'fake2' },
          ].concat(existingImages.flatMap(({ tags, ...rest }) => tags.map((tag) => ({ tag, ...rest })))),
        } as any,
      ),
    ).rejects.toThrow(/^The following images do not exist in the registry/)
    expect(ReleaseModelMock.save).not.toHaveBeenCalled()
    expect(mockReviewService.createReleaseReviews).not.toHaveBeenCalled()
  })

  test('createRelease > release with bad files', async () => {
    fileMocks.getFileById.mockResolvedValueOnce({ modelId: 'random_model' })
    ReleaseModelMock.findOne.mockResolvedValue(null)

    await expect(() =>
      createRelease(
        {} as any,
        {
          semver: 'v1.0.0',
          modelCardVersion: 999,
          fileIds: ['test'],
        } as any,
      ),
    ).rejects.toThrow(/^The file 'test' comes from the model/)

    expect(ReleaseModelMock.save).not.toHaveBeenCalled()
  })

  test('createRelease > release with bailo error', async () => {
    fileMocks.getFileById.mockRejectedValueOnce(NotFound('File not found.'))
    ReleaseModelMock.findOne.mockResolvedValue(null)

    await expect(() =>
      createRelease(
        {} as any,
        {
          semver: 'v1.0.0',
          modelCardVersion: 999,
          fileIds: ['test'],
        } as any,
      ),
    ).rejects.toThrow(/^Unable to create release as the file cannot be found./)

    expect(ReleaseModelMock.save).not.toHaveBeenCalled()
  })

  test('createRelease > release with generic error', async () => {
    fileMocks.getFileById.mockRejectedValueOnce(Error('File not found.'))
    ReleaseModelMock.findOne.mockResolvedValue(null)

    await expect(() =>
      createRelease(
        {} as any,
        {
          semver: 'v1.0.0',
          modelCardVersion: 999,
          fileIds: ['test'],
        } as any,
      ),
    ).rejects.toThrow(/^File not found./)

    expect(ReleaseModelMock.save).not.toHaveBeenCalled()
  })

  test('createRelease > release with duplicate file names', async () => {
    fileMocks.getFileById.mockResolvedValue({ modelId: 'test_model_id', name: 'test_file.png' })
    modelMocks.getModelById.mockResolvedValue({
      id: 'test_model_id',
      card: { version: 1 },
      kind: 'model',
    })
    ReleaseModelMock.findOne.mockResolvedValue(null)

    await expect(
      async () =>
        await createRelease(
          {} as any,
          {
            semver: 'v1.0.0',
            modelCardVersion: 999,
            fileIds: ['test', 'test2'],
          } as any,
        ),
    ).rejects.toThrow(/^Releases cannot have multiple files with the same name/)

    expect(ReleaseModelMock.save).not.toHaveBeenCalled()
  })

  test('createRelease > release with bad semver', async () => {
    ReleaseModelMock.findOne.mockResolvedValue(null)
    const result = createRelease(
      {} as any,
      {
        semver: 'bad semver',
        modelCardVersion: 999,
      } as any,
    )
    await expect(result).rejects.toThrow(/is not a valid semver value./)

    expect(ReleaseModelMock.save).not.toHaveBeenCalled()
  })

  test('createRelease > bad authorisation', async () => {
    vi.mocked(authorisation.release).mockResolvedValue({ info: 'You do not have permission', success: false, id: '' })

    ReleaseModelMock.findOne.mockResolvedValue(null)
    await expect(() => createRelease({} as any, { semver: 'v1.0.0' } as any)).rejects.toThrow(
      /^You do not have permission/,
    )
  })

  test('createRelease > automatic model card version', async () => {
    modelMocks.getModelById.mockResolvedValueOnce({
      id: 'test_model_id',
      card: { version: 999 },
      kind: 'model',
    })
    ReleaseModelMock.findOne.mockResolvedValue(null)

    await createRelease({} as any, { semver: 'v1.0.0' } as any)

    expect(ReleaseModelMock.save).toHaveBeenCalled()
    expect(ReleaseModelMock.mock.calls.at(0)?.at(0)?.modelCardVersion).toBe(999)
  })

  test('createRelease > no model card', async () => {
    modelMocks.getModelById.mockResolvedValueOnce({
      id: 'test_model_id',
      card: undefined as any,
      kind: 'model',
    })

    await expect(() => createRelease({} as any, { semver: 'v1.0.0' } as any)).rejects.toThrow(
      /^This model does not have a model card associated with it/,
    )

    expect(ReleaseModelMock.save).not.toHaveBeenCalled()
  })

  test('createRelease > should throw Bad Req if the user tries to alter a mirrored model card', async () => {
    modelMocks.getModelById.mockResolvedValueOnce({
      id: 'test_model_id',
      card: { version: 1 },
      kind: 'mirrored-model',
    })

    await expect(() => createRelease({} as any, { semver: 'v1.0.0' } as any)).rejects.toThrow(
      /^Cannot create a release from a mirrored model/,
    )
  })

  test('createRelease > release with previously deleted semver', async () => {
    ReleaseModelMock.findOne.mockResolvedValue({ id: 'id' })
    const result = createRelease(
      {} as any,
      {
        semver: 'used semver',
        modelCardVersion: 999,
      } as any,
    )
    await expect(result).rejects.toThrow(
      /^A release using this semver has been deleted. Please use a different semver or contact an admin to restore the deleted release./,
    )

    expect(ReleaseModelMock.save).not.toHaveBeenCalled()
  })

  test('createRelease > save generic error', async () => {
    ReleaseModelMock.findOne.mockResolvedValue(null)
    ReleaseModelMock.save.mockRejectedValueOnce(new Error('err'))

    await expect(createRelease({} as any, { semver: 'v1.0.0', minor: false } as any)).rejects.toThrow('err')

    expect(ReleaseModelMock.save).toHaveBeenCalled()
    expect(ReleaseModelMock).toHaveBeenCalled()
    expect(mockReviewService.createReleaseReviews).not.toHaveBeenCalled()
  })

  test('createRelease > save mongo server error', async () => {
    ReleaseModelMock.findOne.mockResolvedValue(null)
    const error = new Error('err')
    error['code'] = 11000
    ReleaseModelMock.save.mockRejectedValueOnce(error)
    mongoUtilsMocks.isMongoServerError.mockReturnValueOnce(true)

    await expect(createRelease({} as any, { semver: 'v1.0.0', minor: false } as any)).rejects.toThrow(
      /^A release with this semver already exists for this model./,
    )

    expect(ReleaseModelMock.save).toHaveBeenCalled()
    expect(ReleaseModelMock).toHaveBeenCalled()
    expect(mockReviewService.createReleaseReviews).not.toHaveBeenCalled()
  })

  test('updateRelease > bad authorisation', async () => {
    vi.mocked(authorisation.release).mockResolvedValue({ info: 'You do not have permission', success: false, id: '' })
    await expect(() => updateRelease({} as any, 'model-id', 'v1.0.0', {} as any)).rejects.toThrow(
      /^You do not have permission/,
    )
  })

  test('updateRelease > release with bad files', async () => {
    fileMocks.getFileById.mockResolvedValueOnce({ modelId: 'random_model' })

    await expect(() =>
      updateRelease({} as any, 'model-id', 'v1.0.0', {
        semver: 'v1.0.0',
        fileIds: ['test'],
      } as any),
    ).rejects.toThrow(/^The file 'test' comes from the model/)
  })

  test('updateRelease > success', async () => {
    ReleaseModelMock.findOne.mockResolvedValue({ semver: 'v1.0.0' })

    await updateRelease({} as any, 'model-id', 'v1.0.0', { notes: 'New notes' } as any)

    expect(ReleaseModelMock.findOneAndUpdate).toHaveBeenCalled()
  })

  test('updateRelease > should throw Bad Req when attempting to update a release on a mirrored model ', async () => {
    modelMocks.getModelById.mockResolvedValueOnce({
      id: 'test_model_id',
      card: { version: 1 },
      kind: 'mirrored-model',
    })

    await expect(() => updateRelease({} as any, 'model-id', 'v1.0.0', {} as any)).rejects.toThrow(
      /^Cannot update a release on a mirrored model./,
    )
  })

  test('validateRelease > should not call listModelImages', async () => {
    registryMocks.listModelImages.mockResolvedValueOnce([{ repository: 'mockRep', name: 'image', tags: ['latest'] }])

    await validateRelease({ dn: 'dn' }, {} as any, { semver: '1.1.1', images: [], modelId: 'test-modelId' } as any)

    expect(listModelImages).not.toHaveBeenCalled()
  })

  test('newReleaseComment > success', async () => {
    ReleaseModelMock.findOneAndUpdate.mockResolvedValue({})

    await newReleaseComment({} as any, 'model', '1.0.0', 'This is a new comment')

    expect(ResponseModelMock.save).toHaveBeenCalled()
  })

  test('newReleaseComment > should throw bad request when attempting to create a release comment on a mirrored model', async () => {
    modelMocks.getModelById.mockResolvedValueOnce({
      id: 'test_model_id',
      card: { version: 1 },
      kind: 'mirrored-model',
    })

    await expect(() => newReleaseComment({} as any, 'model', '1.0.0', 'This is a new comment')).rejects.toThrow(
      /^Cannot create a new comment on a mirrored model./,
    )
    expect(ReleaseModelMock.findOneAndUpdate).not.toHaveBeenCalled()
  })

  test('getModelReleases > good', async () => {
    vi.mocked(ReleaseModelMock.append).mockReturnValueOnce([])
    await getModelReleases({ dn: 'user' } as UserInterface, 'modelId')

    expect(ReleaseModelMock.match).toHaveBeenCalledWith({ modelId: 'modelId' })
    expect(ReleaseModelMock.sort).toHaveBeenCalledWith({ draft: -1, updatedAt: -1 })
    expect(ReleaseModelMock.lookup).toHaveBeenCalledWith({
      from: 'v2_models',
      let: { modelId: '$modelId' },
      pipeline: [{ $match: { $expr: { $eq: ['$id', '$$modelId'] } } }, { $project: { searchGrams: 0 } }],
      as: 'model',
    })
    expect(ReleaseModelMock.append).toHaveBeenCalledWith({
      $set: {
        model: {
          $arrayElemAt: ['$model', 0],
        },
      },
    })
  })

  test('semverObjectToString > deals with edge cases', () => {
    const semObj: SemverObject = {
      major: 1,
      minor: 1,
      patch: 1,
      metadata: 'test',
    }
    const semObj2: SemverObject = {
      major: 1,
      minor: 1,
      patch: 1,
    }
    expect(semverObjectToString(semObj)).toBe('1.1.1-test')
    expect(semverObjectToString(undefined as any)).toBe('')
    expect(semverObjectToString(semObj2)).toBe('1.1.1')
  })

  test('getModelReleases > convertSemverQueryToMongoQuery functions', async () => {
    vi.mocked(ReleaseModelMock.append).mockReturnValueOnce([])
    await getModelReleases({ dn: 'user' } as UserInterface, 'modelId', '2.2.X')
    expect(ReleaseModelMock.match).toHaveBeenCalledWith({
      $and: [
        {
          $or: [
            { 'semver.major': { $gte: 2 }, 'semver.minor': { $gte: 2 }, 'semver.patch': { $gte: 0 } },
            { 'semver.major': { $gt: 2 } },
            { 'semver.major': { $gte: 2 }, 'semver.minor': { $gt: 2 } },
          ],
        },
        {
          $or: [
            { 'semver.major': { $lte: 2 }, 'semver.minor': { $lte: 3 }, 'semver.patch': { $lt: 0 } },
            { 'semver.major': { $lt: 2 } },
            { 'semver.major': { $lte: 2 }, 'semver.minor': { $lt: 3 } },
          ],
        },
      ],
      modelId: 'modelId',
    })
  })

  test('getModelReleases > convertSemverQueryToMongoQuery functions with less than', async () => {
    vi.mocked(ReleaseModelMock.append).mockReturnValueOnce([])
    await getModelReleases({ dn: 'user' } as UserInterface, 'modelID', '<2.2.2')
    expect(ReleaseModelMock.match).toHaveBeenCalledWith({
      $and: [
        {
          $or: [
            { 'semver.major': { $lte: 2 }, 'semver.minor': { $lte: 2 }, 'semver.patch': { $lt: 2 } },
            { 'semver.major': { $lt: 2 } },
            { 'semver.major': { $lte: 2 }, 'semver.minor': { $lt: 2 } },
          ],
        },
      ],
      modelId: 'modelID',
    })
  })

  test('convertSemverQueryToMongoQuery > convertSemverQueryToMongoQuery handles bad semver', async () => {
    await expect(
      async () => await getModelReleases({ dn: 'user' } as UserInterface, 'test', '^2.2v.x'),
    ).rejects.toThrow(/^Semver range is invalid./)
  })

  test('getReleaseBySemver > good', async () => {
    const mockRelease = { _id: 'release' }

    ReleaseModelMock.findOne.mockResolvedValue(mockRelease)

    expect(await getReleaseBySemver({} as any, 'test', 'test')).toBe(mockRelease)
  })

  test('getReleaseBySemver > no release', async () => {
    ReleaseModelMock.findOne.mockResolvedValue(undefined)

    await expect(() => getReleaseBySemver({} as any, 'test', 'test')).rejects.toThrow(
      /^The requested release was not found./,
    )
  })

  test('getReleaseBySemver > no permission', async () => {
    const mockRelease = { _id: 'release' }

    ReleaseModelMock.findOne.mockResolvedValue(mockRelease)
    vi.mocked(authorisation.release).mockResolvedValue({
      info: 'You do not have permission to view this release.',
      success: false,
      id: '',
    })

    await expect(() => getReleaseBySemver({} as any, 'test', 'test')).rejects.toThrow(
      /^You do not have permission to view this release./,
    )
  })

  test('deleteRelease > success', async () => {
    ReviewModelMock.find.mockResolvedValue([])
    const result = await deleteRelease({} as any, 'test', 'test')
    expect(result.id).toBe('mock-id')
    expect(ReleaseModelMock.delete).toHaveBeenCalled()
  })

  describe('deleteReleases', () => {
    test('success', async () => {
      ReviewModelMock.find.mockResolvedValue([])

      const result = await deleteReleases({} as any, 'test', ['test1', 'test2'])
      expect(result).toHaveLength(2)
      expect(result[0].id).toBe('mock-id')
      expect(result[1].id).toBe('mock-id')
      expect(ReleaseModelMock.delete).toHaveBeenCalledTimes(2)
    })

    test('no permission', async () => {
      const mockRelease = { _id: 'release' }

      ReleaseModelMock.findOne.mockResolvedValue(mockRelease)

      vi.mocked(authorisation.release).mockImplementation(async (_user, _model, action, _release) => {
        if (action === ReleaseAction.View) {
          return { success: true, id: '' }
        }
        if (action === ReleaseAction.Delete) {
          return { success: false, info: 'You do not have permission to delete this release.', id: '' }
        }

        return { success: false, info: 'Unknown action.', id: '' }
      })

      await expect(() => deleteReleases({} as any, 'test', ['test'])).rejects.toThrow(
        /^You do not have permission to delete this release./,
      )
      expect(ReleaseModelMock.save).not.toHaveBeenCalled()
    })

    test('success bypass mirrored model check', async () => {
      modelMocks.getModelById.mockResolvedValueOnce({
        id: 'test_model_id',
        card: { version: 1 },
        kind: 'mirrored-model',
      })
      ReviewModelMock.find.mockResolvedValue([])

      const result = await deleteReleases({} as any, 'test', ['test1', 'test2'], true)
      expect(result).toHaveLength(2)
      expect(result[0].id).toBe('mock-id')
      expect(result[1].id).toBe('mock-id')
      expect(ReleaseModelMock.delete).toHaveBeenCalledTimes(2)
    })

    test('throw on mirrored model', async () => {
      modelMocks.getModelById.mockResolvedValueOnce({
        id: 'test_model_id',
        card: { version: 1 },
        kind: 'mirrored-model',
      })

      await expect(() => deleteReleases({} as any, 'test', ['test'])).rejects.toThrow(
        /^Cannot delete a release on a mirrored model./,
      )
    })
  })

  test('removeFileFromReleases > no permission', async () => {
    const mockUser: any = { dn: 'test' }
    const mockModel: any = { id: 'test' }
    const mockRelease = { _id: 'release' }

    vi.mocked(authorisation.releases).mockResolvedValue([
      {
        success: false,
        info: 'You do not have permission to update these releases.',
        id: '',
      },
    ])

    ReleaseModelMock.find.mockResolvedValueOnce([mockRelease, mockRelease])

    const result = removeFileFromReleases(mockUser, mockModel, '')

    await expect(result).rejects.toThrow(/^You do not have permission to update these releases./)
    expect(ReleaseModelMock.updateMany).not.toHaveBeenCalled()
  })

  test('removeFileFromReleases > success', async () => {
    const mockUser: any = { dn: 'test' }
    const mockModel: any = { id: 'test' }
    const mockRelease = { _id: 'release' }
    const resultObject = { modifiedCount: 2, matchedCount: 2 }

    ReleaseModelMock.find.mockResolvedValueOnce([mockRelease, mockRelease])
    ReleaseModelMock.updateMany.mockResolvedValueOnce(resultObject)

    const result = await removeFileFromReleases(mockUser, mockModel, '')

    expect(result).toEqual(resultObject)
  })

  test('removeFileFromReleases > enrols the release update in the transaction session', async () => {
    const mockUser: any = { dn: 'test' }
    const mockModel: any = { id: 'test' }
    const mockRelease = { _id: 'release' }
    // A marker value, so the assertion cannot pass against an empty options object by accident.
    const mockSession: any = { marker: 'session' }

    ReleaseModelMock.find.mockResolvedValueOnce([mockRelease])
    ReleaseModelMock.updateMany.mockResolvedValueOnce({ modifiedCount: 1, matchedCount: 1 })

    await removeFileFromReleases(mockUser, mockModel, 'fileId', false, mockSession)

    // `updateMany` is native Mongoose, not a softDeletionPlugin static, so the session belongs
    // inside the options object. Passed positionally it is silently ignored and the $pull is
    // never rolled back with the rest of the transaction.
    expect(ReleaseModelMock.updateMany).toHaveBeenCalledWith(
      expect.anything(),
      { $pull: { fileIds: 'fileId' } },
      { session: mockSession },
    )
  })

  test('removeFileFromReleases > should throw a bad req when attempting to remove a file from a mirrored model', async () => {
    const mockUser: any = { dn: 'test' }
    const mockModel: any = { id: 'test', kind: 'mirrored-model' }

    await expect(() => removeFileFromReleases(mockUser, mockModel, '123')).rejects.toThrow(
      /^Cannot remove a file from a mirrored model./,
    )
    expect(ReleaseModelMock.delete).not.toHaveBeenCalled()
  })

  test('removeFileFromReleases > allow removing a file from a mirrored model with arg', async () => {
    const mockUser: any = { dn: 'test' }
    const mockModel: any = { id: 'test', kind: 'mirrored-model' }
    const mockRelease = { _id: 'release' }
    const resultObject = { modifiedCount: 2, matchedCount: 2 }

    ReleaseModelMock.find.mockResolvedValueOnce([mockRelease, mockRelease])
    ReleaseModelMock.updateMany.mockResolvedValueOnce(resultObject)

    const result = await removeFileFromReleases(mockUser, mockModel, '', true)

    expect(result).toEqual(resultObject)
  })

  test('getFileByReleaseFileName > success', async () => {
    const mockUser: any = { dn: 'test' }
    const modelId = 'example'
    const semver = '1.0.0'
    const fileName = 'test.png'

    fileMocks.getFilesByIds.mockResolvedValueOnce([{ name: 'test.png' }])

    const file = await getFileByReleaseFileName(mockUser, modelId, semver, fileName)

    expect(file.name).toBe('test.png')
  })

  test('getFileByReleaseFileName > file not found', async () => {
    const mockUser: any = { dn: 'test' }
    const modelId = 'example'
    const semver = '1.0.0'
    const fileName = 'test.png'

    fileMocks.getFilesByIds.mockResolvedValueOnce([{ name: 'not_test.png' }])

    const result = getFileByReleaseFileName(mockUser, modelId, semver, fileName)
    await expect(result).rejects.toThrow(/^The requested file name was not found on the release./)
  })

  test('getReleasesForExport > release not found', async () => {
    const mockUser: any = { dn: 'test' }
    const modelId = 'example'
    const semvers = ['1.0.0']
    ReleaseModelMock.find.mockResolvedValueOnce([])

    const result = getReleasesForExport(mockUser, modelId, semvers)

    await expect(result).rejects.toThrow(/^The following releases were not found./)
  })

  test('getReleasesForExport > release not found', async () => {
    const mockUser: any = { dn: 'test' }
    const modelId = 'example'
    const semvers = ['1.0.0']
    ReleaseModelMock.find.mockResolvedValueOnce([{ semver: '1.0.0' }])
    vi.mocked(authorisation.releases).mockResolvedValue([
      { info: 'You do not have permission', success: false, id: '' },
    ])

    const result = getReleasesForExport(mockUser, modelId, semvers)

    await expect(result).rejects.toThrow(/^You do not have the necessary permissions to export these releases./)
  })

  test('getReleasesForExport > draft release', async () => {
    const mockUser: any = { dn: 'test' }
    const modelId = 'example'
    const semvers = ['1.0.0', '2.0.0']
    ReleaseModelMock.find.mockResolvedValueOnce([
      { semver: '1.0.0', draft: false },
      { semver: '2.0.0', draft: true },
    ])

    const result = getReleasesForExport(mockUser, modelId, semvers)

    await expect(result).rejects.toThrow(/^Draft releases cannot be exported./)
  })

  test('getReleasesForExport > return releases', async () => {
    const mockUser: any = { dn: 'test' }
    const modelId = 'example'
    const semvers = ['1.0.0']
    const releases = [{ semver: '1.0.0' }]
    ReleaseModelMock.find.mockResolvedValueOnce(releases)

    const result = await getReleasesForExport(mockUser, modelId, semvers)

    expect(result).toBe(releases)
  })

  test('getTotalFileSize > returns fileIds', async () => {
    ReleaseModelMock.group.mockResolvedValueOnce([{ fileIds: [42] }])
    const size = await getAllFileIds('example', ['1', '2', '3'])

    expect(size).toStrictEqual([42])
  })

  test('getTotalFileSize > returns empty list if no file Ids', async () => {
    ReleaseModelMock.group.mockResolvedValueOnce([])
    const size = await getAllFileIds('example', ['1', '2', '3'])

    expect(size).toStrictEqual([])
  })

  test('isReleaseDoc > success', () => {
    const result = isReleaseDoc({
      modelId: '',
      modelCardVersion: 1,
      semver: '',
      notes: '',
      minor: false,
      draft: false,
      fileIds: ['id1'],
      images: [{ repository: 'repo', name: 'name', tag: 'tag', _id: '' }],
      deleted: false,
      createdBy: '',
      createdAt: '',
      updatedAt: '',
      _id: '',
    })

    expect(result).toBe(true)
  })

  test('isReleaseDoc > missing property', () => {
    const result = isReleaseDoc({
      modelId: '',
      modelCardVersion: 1,
      notes: '',
      minor: false,
      draft: false,
      fileIds: ['id1'],
      images: [{ repository: 'repo', name: 'name', tag: 'tag', _id: '' }],
      deleted: false,
      createdBy: '',
      createdAt: '',
      updatedAt: '',
      _id: '',
    })

    expect(result).toBe(false)
  })

  test('isReleaseDoc > wrong type', () => {
    const result = isReleaseDoc(null)

    expect(result).toBe(false)
  })

  test('findAndDeleteImageFromReleases > success', async () => {
    const mockUser: any = { dn: 'test' }
    const modelId = 'example'
    const imageRef = { repository: 'repository', name: 'name', tag: 'tag' }

    await findAndDeleteImageFromReleases(mockUser, modelId, imageRef)

    expect(modelMocks.getModelById).toHaveBeenCalledWith(mockUser, modelId)
    expect(ReleaseModelMock.updateMany).toHaveBeenCalledWith(
      { modelId },
      {
        $pull: {
          images: { ...imageRef },
        },
      },
      {
        session: undefined,
      },
    )
  })
})
