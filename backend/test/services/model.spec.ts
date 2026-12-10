import { beforeEach, describe, expect, test, vi } from 'vitest'

import { ModelAction } from '../../src/connectors/authorisation/actions.js'
import authorisation from '../../src/connectors/authorisation/index.js'
import { EntryKind, EntryVisibility } from '../../src/models/Model.js'
import {
  _setModelCard,
  canUserActionModelById,
  createModel,
  createModelCardFromSchema,
  createModelCardFromTemplate,
  getCurrentUserPermissionsByModel,
  getModelById,
  getModelByIdNoAuth,
  getModelCardRevision,
  getModelsByIds,
  getModelsByIdsNoAuth,
  getModelSystemRoles,
  getRoleEntities,
  isModelCardRevisionDoc,
  popularTagsForEntries,
  removeModel,
  saveImportedModelCard,
  searchModels,
  setLatestImportedModelCard,
  updateModel,
  updateModelCard,
} from '../../src/services/model.js'
import type * as SchemaService from '../../src/services/schema.js'
import { SchemaKind } from '../../src/types/enums.js'
import { type EntryUserPermissions } from '../../src/types/types.js'
import { getTypedModelMock } from '../testUtils/setupMongooseModelMocks.js'

vi.mock('../../src/connectors/authorisation/index.js')

const peerMocks = vi.hoisted(() => ({
  searchEntries: vi.fn(() => Promise.resolve([])),
}))
vi.mock('../../src/connectors/peer/index.js', () => ({ default: peerMocks }))

const repositoryMocks = vi.hoisted(() => ({
  findModels: vi.fn(),
  findModelsCursor: vi.fn(() => undefined),
}))
vi.mock('../../src/repositories/model.js', () => repositoryMocks)

const ModelModelMock = getTypedModelMock('ModelModel')
const ModelCardRevisionModelMock = getTypedModelMock('ModelCardRevisionModel')
const ReviewModelMock = getTypedModelMock('ReviewModel')
const ReviewRoleModelMock = getTypedModelMock('ReviewRoleModel')

const accessRequestMock = vi.hoisted(() => ({
  getAccessRequestsByModel: vi.fn(() => [] as any[]),
  removeAccessRequests: vi.fn(),
}))
vi.mock('../../src/services/accessRequest.js', async () => accessRequestMock)

const fileMock = vi.hoisted(() => ({
  getFilesByModel: vi.fn(() => [] as any[]),
  removeFiles: vi.fn(),
}))
vi.mock('../../src/services/file.js', async () => fileMock)

const inferenceMock = vi.hoisted(() => ({
  getInferencesByModel: vi.fn(() => [] as any[]),
  removeInferences: vi.fn(),
}))
vi.mock('../../src/services/inference.js', async () => inferenceMock)

const registryMock = vi.hoisted(() => ({
  listModelImages: vi.fn(() => [] as any[]),
  softDeleteImage: vi.fn(),
}))
vi.mock('../../src/services/registry.js', async () => registryMock)

const releaseMock = vi.hoisted(() => ({
  deleteReleases: vi.fn((_user, modelId, semvers, _session?) => ({ modelId, semvers })),
  getModelReleases: vi.fn(() => [] as any[]),
}))
vi.mock('../../src/services/release.js', async () => releaseMock)

const reviewMock = vi.hoisted(() => ({
  findReviews: vi.fn(() => [] as any[]),
}))
vi.mock('../../src/services/review.js', async () => reviewMock)

const schemaMock = vi.hoisted(() => ({
  getSchemaById: vi.fn(() => ({ jsonschema: {}, reviewRoles: [] as string[], kind: 'model' })),
  validateContentAgainstSchema: vi.fn(() => ({ valid: true, errors: [] as string[] })),
}))
vi.mock('../../src/services/schema.js', async (importOriginal) => {
  const { checkSchemaKind, getSchemaKindForEntryKind } = await importOriginal<typeof SchemaService>()
  return { ...schemaMock, checkSchemaKind, getSchemaKindForEntryKind }
})

const tokenMock = vi.hoisted(() => ({
  dropModelIdFromTokens: vi.fn(),
  getTokensForModel: vi.fn(() => [] as any[]),
}))
vi.mock('../../src/services/token.js', async () => tokenMock)

const webhookMock = vi.hoisted(() => ({
  getWebhooksByModel: vi.fn(() => [] as any[]),
}))
vi.mock('../../src/services/webhook.js', async () => webhookMock)

const schedulerMock = vi.hoisted(() => ({
  cancelLifecycleJobsForModel: vi.fn(() => {}),
}))
vi.mock('../../src/services/schedule/scheduler.js', async () => schedulerMock)

const idMocks = vi.hoisted(() => ({ convertStringToId: vi.fn(() => 'model-id') }))
vi.mock('../../src/utils/id.js', () => ({
  convertStringToId: idMocks.convertStringToId,
}))

vi.mock('../../src/utils/database.js', async () => ({
  isTransactionsEnabled: vi.fn(() => false),
}))

const authenticationMocks = vi.hoisted(() => ({
  getEntities: vi.fn(() => ['user']),
  getEntityMembers: vi.fn((entity: string) => Promise.resolve([entity])),
  getUserInformation: vi.fn(() => ({ name: 'user', email: 'user@example.com' })),
  hasRole: vi.fn(function () {
    return {}
  }),
}))
vi.mock('../../src/connectors/authentication/index.js', async () => ({
  default: authenticationMocks,
}))

describe('services > model', () => {
  test('createModel > simple', async () => {
    await createModel({} as any, {} as any)

    expect(ModelModelMock.save).toHaveBeenCalled()
    expect(ModelModelMock).toHaveBeenCalled()
  })

  test('createModel > bad authorisation', async () => {
    vi.mocked(authorisation.model).mockResolvedValueOnce({ info: 'You do not have permission', success: false, id: '' })

    await expect(() => createModel({} as any, {} as any)).rejects.toThrow(/^You do not have permission/)
    expect(ModelModelMock.save).not.toHaveBeenCalled()
  })

  test('createModel > bad request is thrown when attempting to set both source and destinationModelId simultaneously', async () => {
    vi.mocked(authorisation.model).mockResolvedValueOnce({
      info: 'You cannot select both settings simultaneously.',
      success: false,
      id: '',
    })

    await expect(() => createModel({} as any, {} as any)).rejects.toThrow(
      /^You cannot select both settings simultaneously./,
    )
    expect(ModelModelMock.save).not.toHaveBeenCalled()
  })

  test('createModel > should throw an internal error if getUserInformation fails due to invalid user', async () => {
    authenticationMocks.getUserInformation.mockImplementation(() => {
      throw new Error('Unable to find user user:unknown_user')
    })
    await expect(() =>
      createModel({} as any, { collaborators: [{ entity: 'user:unknown_user', roles: [] }] } as any),
    ).rejects.toThrow(/^Unable to find user user:unknown_user/)
  })

  test('createModel > throws an error when attempting to create a public untrusted model', async () => {
    const testModel = {
      name: 'untrusted model',
      kind: EntryKind.UntrustedModel,
      description: 'test',
      visibility: EntryVisibility.Public,
      collaborators: [],
      settings: { mirror: {}, ungovernedAccess: false, allowTemplating: false },
    }

    await expect(() => createModel({} as any, testModel)).rejects.toThrow(/^Untrusted models cannot be made public./)
    expect(ModelModelMock.save).not.toHaveBeenCalled()
  })

  test('getModelByIdNoAuth > good', async () => {
    ModelModelMock.findOne.mockResolvedValueOnce('mocked')

    const model = await getModelByIdNoAuth({} as any, {} as any)

    expect(ModelModelMock.findOne).toHaveBeenCalled()
    expect(model).toBe('mocked')
  })

  test('getModelByIdNoAuth > no model', async () => {
    ModelModelMock.findOne.mockResolvedValueOnce(undefined)

    await expect(() => getModelByIdNoAuth({} as any, {} as any)).rejects.toThrow(/^The requested entry was not found/)
  })

  test('getModelById > bad authorisation', async () => {
    ModelModelMock.findOne.mockResolvedValueOnce({})
    vi.mocked(authorisation.model).mockResolvedValue({ info: 'You do not have permission', success: false, id: '' })

    await expect(() => getModelById({} as any, {} as any)).rejects.toThrow(/^You do not have permission/)
  })

  test('getModelsByIdsNoAuth > good', async () => {
    ModelModelMock.find.mockResolvedValueOnce([{ id: 'model-1' }])

    const models = await getModelsByIdsNoAuth(['model-1'])

    expect(ModelModelMock.find).toHaveBeenCalled()
    expect(models).toEqual([{ id: 'model-1' }])
  })

  test('getModelsByIdsNoAuth > no model', async () => {
    ModelModelMock.find.mockResolvedValueOnce([])

    await expect(getModelsByIdsNoAuth(['model-1'])).rejects.toThrow('Some requested entries were not found.')
  })

  test('getModelsByIds > filters out unauthorised models', async () => {
    ModelModelMock.find.mockResolvedValueOnce([{ id: 'model-1' }])

    vi.mocked(authorisation.models).mockResolvedValueOnce([
      {
        id: 'model-1',
        success: false,
        info: 'You do not have permission',
      },
    ])

    const models = await getModelsByIds({} as any, ['model-1'])

    expect(models).toEqual([])
  })

  describe('removeModel', () => {
    test('success empty', async () => {
      ModelCardRevisionModelMock.find.mockResolvedValueOnce([])

      const result = await removeModel({} as any, 'modelId')

      expect(result.id).toBe('mock-id')
      expect(result.delete).toHaveBeenCalledWith(undefined)
      expect(reviewMock.findReviews).toHaveBeenCalled()
      expect(registryMock.listModelImages).toHaveBeenCalled()
      expect(releaseMock.getModelReleases).toHaveBeenCalled()
      expect(tokenMock.getTokensForModel).toHaveBeenCalled()
      expect(webhookMock.getWebhooksByModel).toHaveBeenCalled()
      expect(ModelCardRevisionModelMock.find).toHaveBeenCalled()
      expect(fileMock.getFilesByModel).toHaveBeenCalled()
      expect(inferenceMock.getInferencesByModel).toHaveBeenCalled()
      expect(accessRequestMock.getAccessRequestsByModel).toHaveBeenCalled()

      expect(releaseMock.deleteReleases).toHaveBeenCalled()
      expect(accessRequestMock.removeAccessRequests).toHaveBeenCalled()
      expect(tokenMock.dropModelIdFromTokens).toHaveBeenCalled()
      expect(fileMock.removeFiles).toHaveBeenCalled()
      expect(inferenceMock.removeInferences).toHaveBeenCalled()
      expect(ModelModelMock.delete).toHaveBeenCalled()
    })

    test('no model', async () => {
      ModelModelMock.findOne.mockResolvedValueOnce(undefined)

      await expect(() => removeModel({} as any, 'modelId')).rejects.toThrow(/^The requested entry was not found./)
    })

    test('bad authorisation', async () => {
      ModelModelMock.findOne.mockResolvedValueOnce({})
      vi.mocked(authorisation.model).mockResolvedValue({ info: 'You do not have permission', success: false, id: '' })

      await expect(() => removeModel({} as any, 'modelId')).rejects.toThrow(/^You do not have permission/)
    })

    test('success entries', async () => {
      const itemsFound = 3
      const user = {} as any
      const modelId = 'modelId'
      const _id = '6776901b879d08e34b599d7e'
      const semver = '1.2.3'
      const accessRequestId = 'accessRequestId'
      const fileId = 'fileId'
      const modelCardRevisionMockDelete = vi.fn(() => Promise.resolve())
      const webhookMockDelete = vi.fn(() => Promise.resolve())

      reviewMock.findReviews.mockResolvedValueOnce(Array(itemsFound).fill({ _id }))
      registryMock.listModelImages.mockResolvedValueOnce(
        Array(itemsFound).fill({ tags: ['tag1', 'tag2'], repository: 'repository', name: 'name' }),
      )
      releaseMock.getModelReleases.mockResolvedValueOnce(Array(itemsFound).fill({ semver }))
      tokenMock.getTokensForModel.mockResolvedValueOnce(Array(itemsFound).fill({}))
      webhookMock.getWebhooksByModel.mockResolvedValueOnce(
        Array.from({ length: itemsFound }, () => ({
          delete: webhookMockDelete,
        })),
      )
      ModelCardRevisionModelMock.find.mockResolvedValueOnce(
        Array.from({ length: itemsFound }, () => ({
          delete: modelCardRevisionMockDelete,
        })),
      )
      fileMock.getFilesByModel.mockResolvedValueOnce(Array(itemsFound).fill({ id: fileId }))
      inferenceMock.getInferencesByModel.mockResolvedValueOnce(
        Array(itemsFound).fill({ modelId, image: 'image', tag: 'tag' }),
      )
      accessRequestMock.getAccessRequestsByModel.mockResolvedValueOnce(Array(itemsFound).fill({ id: accessRequestId }))

      const result = await removeModel(user, modelId)

      expect(result.id).toBe('mock-id')
      expect(result.delete).toHaveBeenCalledWith(undefined)
      expect(reviewMock.findReviews).toHaveBeenCalled()
      expect(registryMock.listModelImages).toHaveBeenCalled()
      expect(releaseMock.getModelReleases).toHaveBeenCalled()
      expect(tokenMock.getTokensForModel).toHaveBeenCalled()
      expect(webhookMock.getWebhooksByModel).toHaveBeenCalled()
      expect(ModelCardRevisionModelMock.find).toHaveBeenCalled()
      expect(fileMock.getFilesByModel).toHaveBeenCalled()
      expect(inferenceMock.getInferencesByModel).toHaveBeenCalled()
      expect(accessRequestMock.getAccessRequestsByModel).toHaveBeenCalled()

      expect(releaseMock.deleteReleases).toHaveBeenCalledWith(
        user,
        modelId,
        Array(itemsFound).fill(semver),
        true,
        undefined,
      )
      expect(modelCardRevisionMockDelete).toHaveBeenCalledTimes(itemsFound)
      expect(accessRequestMock.removeAccessRequests).toHaveBeenCalledWith(
        user,
        Array(itemsFound).fill(accessRequestId),
        undefined,
      )
      expect(ReviewModelMock.findByIdAndDelete).toHaveBeenCalledTimes(itemsFound)
      expect(ReviewModelMock.findByIdAndDelete.mock.calls.at(0)).toEqual([_id, undefined])
      expect(tokenMock.dropModelIdFromTokens).toHaveBeenCalledWith(user, modelId, Array(itemsFound).fill({}), undefined)
      expect(webhookMockDelete).toHaveBeenCalledTimes(itemsFound)
      expect(fileMock.removeFiles).toHaveBeenCalledWith(
        user,
        modelId,
        Array(itemsFound).fill(fileId),
        true,
        undefined,
        undefined,
      )
      expect(registryMock.softDeleteImage).toHaveBeenCalledTimes(itemsFound * 2)
      expect(registryMock.softDeleteImage.mock.calls.at(0)).toEqual([
        user,
        { repository: 'repository', name: 'name', tag: 'tag1' },
        true,
        undefined,
      ])
      expect(inferenceMock.removeInferences).toHaveBeenCalledWith(
        user,
        Array(itemsFound).fill({ modelId, image: 'image', tag: 'tag' }),
        undefined,
      )
      expect(ModelModelMock.delete).toHaveBeenCalled()
    })
  })

  test('canUserActionModelById > allowed', async () => {
    ModelModelMock.findOne.mockResolvedValueOnce({} as any)

    expect(await canUserActionModelById({} as any, 'example', {} as any)).toStrictEqual({ success: true })
  })

  test('canUserActionModelById > not allowed', async () => {
    // getModelById call should initially succeed
    vi.mocked(authorisation.model).mockResolvedValueOnce({ success: true, id: '' })
    // But then the action trigger should fail
    vi.mocked(authorisation.model).mockResolvedValueOnce({ info: 'You do not have permission', success: false, id: '' })

    ModelModelMock.findOne.mockResolvedValueOnce({} as any)

    expect(await canUserActionModelById({} as any, 'example', {} as any)).toStrictEqual({
      success: false,
      info: 'You do not have permission',
      id: '',
    })
  })

  describe('searchModels', () => {
    beforeEach(() => {
      repositoryMocks.findModels.mockResolvedValue([])
    })

    test('passes the filters to the repository', async () => {
      const user: any = { dn: 'test' }

      await searchModels(user, {
        kind: ['model', 'data-card'],
        libraries: ['library'],
        organisations: ['example organisation'],
        states: ['development'],
        search: 'search',
        task: 'task',
        schemaId: 'schema',
        allowTemplating: true,
        visibility: 'public',
        cursor: 0,
        limit: 20,
      })

      expect(repositoryMocks.findModels).toHaveBeenCalledWith({
        kind: ['model', 'data-card'],
        libraries: ['library'],
        organisations: ['example organisation'],
        states: ['development'],
        search: 'search',
        task: 'task',
        schemaId: 'schema',
        allowTemplating: true,
        visibility: 'public',
        collaboratorEntities: undefined,
        collaboratorGroups: undefined,
        collaboratorMatch: undefined,
        titleOnly: undefined,
        sort: undefined,
        cursor: 0,
        limit: 20,
      })
    })

    test('passes titleOnly to the repository', async () => {
      await searchModels({ dn: 'test' } as any, { search: 'search', titleOnly: true, cursor: 0, limit: 20 })

      expect(repositoryMocks.findModels).toHaveBeenCalledWith(expect.objectContaining({ titleOnly: true }))
    })

    test('maps results to entry summaries', async () => {
      const user: any = { dn: 'test' }
      repositoryMocks.findModels.mockResolvedValueOnce([
        { id: 'a', name: 'A', description: 'desc', tags: ['tag'], settings: { mirror: { sourceModelId: 'source' } } },
      ])
      vi.mocked(authorisation.models).mockResolvedValueOnce([{ success: true } as any])

      const result = await searchModels(user, { search: 'a', cursor: 0, limit: 20 })

      expect(result.models).toMatchObject([{ id: 'a', name: 'A', tags: ['tag'], sourceModelId: 'source' }])
    })

    test('handles a limit of 10000 models without exceeding the call stack', async () => {
      const models = Array.from({ length: 10000 }, (_, i) => ({ id: `${i}`, settings: { mirror: {} } }))
      repositoryMocks.findModels.mockResolvedValueOnce(models)
      vi.mocked(authorisation.models).mockResolvedValueOnce(
        Array.from({ length: 10000 }, () => ({ success: true })) as any,
      )

      const result = await searchModels({ dn: 'test' } as any, { cursor: 0, limit: 10000 })

      expect(result.models).toHaveLength(10000)
      expect(result.hasMore).toBe(false)
    })

    test('removes results the user is not authorised to view', async () => {
      const user: any = { dn: 'test' }
      repositoryMocks.findModels.mockResolvedValueOnce([
        { id: 'allowed', settings: { mirror: {} } },
        { id: 'denied', settings: { mirror: {} } },
      ])
      vi.mocked(authorisation.models).mockResolvedValueOnce([{ success: true }, { success: false }] as any)
      const result = await searchModels(user, { cursor: 0, limit: 20 })

      expect(result.models.map((model) => model.id)).toStrictEqual(['allowed'])
    })

    test('omits hasMore for an unbounded search', async () => {
      repositoryMocks.findModels.mockResolvedValueOnce([{ id: 'allowed', settings: { mirror: {} } }])
      vi.mocked(authorisation.models).mockResolvedValueOnce([{ success: true }] as any)

      const result = await searchModels({ dn: 'test' } as any, { cursor: 0, limit: null })

      expect(result).not.toHaveProperty('hasMore')
    })

    test('sets hasMore when a peer has another page', async () => {
      peerMocks.searchEntries.mockResolvedValueOnce([
        {
          models: [{ id: 'peer-model' }],
          hasMore: true,
        },
      ] as any)

      const result = await searchModels({ dn: 'test' } as any, { peers: ['peer'], cursor: 0, limit: 20 })

      expect(result.models.map((model) => model.id)).toStrictEqual(['peer-model'])
      expect(result.hasMore).toBe(true)
    })

    test('sets hasMore when either local or peer results have another page', async () => {
      repositoryMocks.findModels.mockResolvedValueOnce([{ id: 'local-model', settings: { mirror: {} } }])
      vi.mocked(authorisation.models).mockResolvedValueOnce([{ success: true }] as any)
      peerMocks.searchEntries.mockResolvedValueOnce([
        {
          models: [{ id: 'peer-model' }],
          hasMore: false,
        },
      ] as any)

      const result = await searchModels({ dn: 'test' } as any, { peers: ['peer'], cursor: 0, limit: 20 })

      expect(result.models.map((model) => model.id)).toEqual(expect.arrayContaining(['local-model', 'peer-model']))
      expect(result.hasMore).toBe(false)
    })

    test('applies the limit to the combined local and peer results', async () => {
      repositoryMocks.findModels.mockResolvedValueOnce([{ id: 'local-model', settings: { mirror: {} } }])
      vi.mocked(authorisation.models).mockResolvedValueOnce([{ success: true }] as any)
      peerMocks.searchEntries.mockResolvedValueOnce([
        {
          models: [{ id: 'peer-model' }],
          hasMore: false,
        },
      ] as any)

      const result = await searchModels({ dn: 'test' } as any, { peers: ['peer'], cursor: 0, limit: 1 })

      expect(result.models).toHaveLength(1)
      expect(result.hasMore).toBe(true)
    })

    test('does not add hasMore for an unbounded peer search', async () => {
      peerMocks.searchEntries.mockResolvedValueOnce([
        {
          models: [{ id: 'peer-model' }],
          hasMore: true,
        },
      ] as any)

      const result = await searchModels({ dn: 'test' } as any, { peers: ['peer'], limit: null })

      expect(result).not.toHaveProperty('hasMore')
    })

    test('returns the requested page and next cursor', async () => {
      repositoryMocks.findModels.mockResolvedValueOnce([
        { id: 'a', settings: { mirror: {} } },
        { id: 'b', settings: { mirror: {} } },
        { id: 'c', settings: { mirror: {} } },
        { id: 'd', settings: { mirror: {} } },
        { id: 'e', settings: { mirror: {} } },
      ])
      vi.mocked(authorisation.models).mockResolvedValueOnce([
        { success: true },
        { success: true },
        { success: true },
        { success: true },
        { success: true },
      ] as any)
      repositoryMocks.findModels.mockResolvedValueOnce([{ id: 'f', settings: { mirror: {} } }])
      vi.mocked(authorisation.models).mockResolvedValueOnce([{ success: true }] as any)

      const result = await searchModels({ dn: 'test' } as any, { cursor: 1, limit: 2 })

      expect(result.models.map((model) => model.id)).toStrictEqual(['c', 'd'])
      expect(result.hasMore).toBe(true)
    })

    test('applies the cursor after removing results the user cannot view', async () => {
      repositoryMocks.findModels.mockResolvedValueOnce([
        { id: '9', settings: { mirror: {} } },
        { id: '8', settings: { mirror: {} } },
      ])
      repositoryMocks.findModels.mockResolvedValueOnce([
        { id: '7', settings: { mirror: {} } },
        { id: '6', settings: { mirror: {} } },
      ])
      repositoryMocks.findModels.mockResolvedValueOnce([{ id: '5', settings: { mirror: {} } }])
      vi.mocked(authorisation.models)
        .mockResolvedValueOnce([{ success: false }, { success: true }] as any)
        .mockResolvedValueOnce([{ success: true }, { success: true }] as any)
        .mockResolvedValueOnce([{ success: true }] as any)

      const result = await searchModels({ dn: 'test' } as any, { cursor: 0, limit: 2 })

      expect(result.models.map((model) => model.id)).toStrictEqual(['8', '7'])
      expect(result.hasMore).toBe(true)

      repositoryMocks.findModels.mockResolvedValueOnce([
        { id: '9', settings: { mirror: {} } },
        { id: '8', settings: { mirror: {} } },
      ])
      repositoryMocks.findModels.mockResolvedValueOnce([
        { id: '7', settings: { mirror: {} } },
        { id: '6', settings: { mirror: {} } },
      ])
      repositoryMocks.findModels.mockResolvedValueOnce([
        { id: '5', settings: { mirror: {} } },
        { id: '4', settings: { mirror: {} } },
      ])
      vi.mocked(authorisation.models)
        .mockResolvedValueOnce([{ success: false }, { success: true }] as any)
        .mockResolvedValueOnce([{ success: true }, { success: true }] as any)
        .mockResolvedValueOnce([{ success: true }, { success: true }] as any)

      const nextPage = await searchModels({ dn: 'test' } as any, { cursor: 1, limit: 2 })

      expect(nextPage.models.map((model) => model.id)).toStrictEqual(['6', '5'])
    })

    test('returns a null cursor on the last page', async () => {
      repositoryMocks.findModels.mockResolvedValueOnce([{ id: 'a', settings: { mirror: {} } }])
      vi.mocked(authorisation.models).mockResolvedValueOnce([{ success: true }] as any)

      const result = await searchModels({ dn: 'test' } as any, { cursor: 0, limit: 1 })

      expect(result.hasMore).toBe(false)
    })

    test('returns a null cursor when the final batch contains an unauthorised model', async () => {
      repositoryMocks.findModels.mockResolvedValueOnce([
        { id: 'a', settings: { mirror: {} } },
        { id: 'b', settings: { mirror: {} } },
      ])
      repositoryMocks.findModels.mockResolvedValueOnce([])
      vi.mocked(authorisation.models).mockResolvedValueOnce([{ success: true }, { success: false }] as any)

      const result = await searchModels({ dn: 'test' } as any, { cursor: 0, limit: 2 })

      expect(result.models.map((model) => model.id)).toStrictEqual(['a'])
      expect(result.hasMore).toBe(false)
    })

    test('keeps a next cursor when an unauthorised model makes the final batch short', async () => {
      repositoryMocks.findModels.mockResolvedValueOnce([
        { id: '0', settings: { mirror: {} } },
        { id: '1', settings: { mirror: {} } },
        { id: '2', settings: { mirror: {} } },
        { id: '3', settings: { mirror: {} } },
      ])
      repositoryMocks.findModels.mockResolvedValueOnce([
        { id: '4', settings: { mirror: {} } },
        { id: '5', settings: { mirror: {} } },
        { id: '6', settings: { mirror: {} } },
        { id: '7', settings: { mirror: {} } },
      ])
      repositoryMocks.findModels.mockResolvedValueOnce([
        { id: '8', settings: { mirror: {} } },
        { id: '9', settings: { mirror: {} } },
        { id: '10', settings: { mirror: {} } },
      ])
      vi.mocked(authorisation.models)
        .mockResolvedValueOnce([{ success: false }, { success: true }, { success: true }, { success: true }] as any)
        .mockResolvedValueOnce([{ success: true }, { success: true }, { success: true }, { success: true }] as any)
        .mockResolvedValueOnce([{ success: true }, { success: true }, { success: false }] as any)

      const result = await searchModels({ dn: 'test' } as any, { cursor: 1, limit: 4 })

      expect(result.models.map((model) => model.id)).toStrictEqual(['5', '6', '7', '8'])
      expect(result.hasMore).toBe(true)
    })

    test('treats the cursor as a page when the page size is ten', async () => {
      repositoryMocks.findModels.mockResolvedValueOnce(
        Array.from({ length: 10 }, (_, i) => ({ id: `${i}`, settings: { mirror: {} } })),
      )
      repositoryMocks.findModels.mockResolvedValueOnce([])
      vi.mocked(authorisation.models).mockResolvedValueOnce(
        Array.from({ length: 10 }, () => ({ success: true })) as any,
      )

      const result = await searchModels({ dn: 'test' } as any, { cursor: 1, limit: 10 })

      expect(result.models).toStrictEqual([])
      expect(result.hasMore).toBe(false)
    })

    test('mine filter matches the current user entities with no roles', async () => {
      const user: any = { dn: 'test' }
      authenticationMocks.getEntities.mockReturnValueOnce(['user:test', 'group:devs'])

      await searchModels(user, { filters: ['mine'], cursor: 0, limit: 20 })

      expect(repositoryMocks.findModels).toHaveBeenCalledWith(
        expect.objectContaining({
          collaboratorMatch: { entities: ['user:test', 'group:devs'], roles: undefined },
        }),
      )
    })

    test('role filters match the current user entities holding those roles', async () => {
      const user: any = { dn: 'test' }
      authenticationMocks.getEntities.mockReturnValueOnce(['user:test'])

      await searchModels(user, { filters: ['owner', 'consumer'], cursor: 0, limit: 20 })

      expect(repositoryMocks.findModels).toHaveBeenCalledWith(
        expect.objectContaining({
          collaboratorMatch: { entities: ['user:test'], roles: ['owner', 'consumer'] },
        }),
      )
    })

    test('users filter with users only does not look up members', async () => {
      const user: any = { dn: 'test' }

      await searchModels(user, { users: ['user:alice', 'user:bob'], cursor: 0, limit: 20 })

      expect(authenticationMocks.getEntityMembers).not.toHaveBeenCalled()
      expect(repositoryMocks.findModels).toHaveBeenCalledWith(
        expect.objectContaining({ collaboratorEntities: ['user:alice', 'user:bob'], collaboratorGroups: [] }),
      )
    })

    test('users filter with user and group', async () => {
      const user: any = { dn: 'test' }
      authenticationMocks.getEntityMembers.mockResolvedValueOnce(['user:bob', 'user:carol'])

      await searchModels(user, { users: ['user:alice', 'group:devs'], cursor: 0, limit: 20 })

      expect(authenticationMocks.getEntityMembers).toHaveBeenCalledTimes(1)
      expect(authenticationMocks.getEntityMembers).toHaveBeenCalledWith('group:devs')
      expect(repositoryMocks.findModels).toHaveBeenCalledWith(
        expect.objectContaining({
          collaboratorEntities: ['user:alice'],
          collaboratorGroups: [['group:devs', 'user:bob', 'user:carol']],
        }),
      )
    })

    test('users filter keeps each group separate so every group must be matched', async () => {
      const user: any = { dn: 'test' }
      authenticationMocks.getEntityMembers.mockImplementation((entity: string) =>
        Promise.resolve(entity === 'group:a' ? ['user:x'] : ['user:y']),
      )

      await searchModels(user, { users: ['user:alice', 'group:a', 'group:b'], cursor: 0, limit: 20 })

      expect(repositoryMocks.findModels).toHaveBeenCalledWith(
        expect.objectContaining({
          collaboratorEntities: ['user:alice'],
          collaboratorGroups: [
            ['group:a', 'user:x'],
            ['group:b', 'user:y'],
          ],
        }),
      )
    })

    test('users filter with group that has no members matches the group only', async () => {
      const user: any = { dn: 'test' }
      authenticationMocks.getEntityMembers.mockResolvedValueOnce([])

      await searchModels(user, { users: ['group:empty'], cursor: 0, limit: 20 })

      expect(repositoryMocks.findModels).toHaveBeenCalledWith(
        expect.objectContaining({ collaboratorEntities: [], collaboratorGroups: [['group:empty']] }),
      )
    })

    test('users filter combined with mine filter keeps both conditions', async () => {
      const user: any = { dn: 'test' }
      authenticationMocks.getEntityMembers.mockResolvedValueOnce(['user:bob'])
      authenticationMocks.getEntities.mockReturnValueOnce(['user'])

      await searchModels(user, {
        users: ['user:alice', 'group:devs'],
        filters: ['mine'],
        cursor: 0,
        limit: 20,
      })

      expect(repositoryMocks.findModels).toHaveBeenCalledWith(
        expect.objectContaining({
          collaboratorEntities: ['user:alice'],
          collaboratorGroups: [['group:devs', 'user:bob']],
          collaboratorMatch: { entities: ['user'], roles: undefined },
        }),
      )
    })

    test('users filter throws when group members cannot be retrieved', async () => {
      const user: any = { dn: 'test' }
      authenticationMocks.getEntityMembers.mockRejectedValueOnce(new Error('Unable to get members'))

      await expect(searchModels(user, { users: ['group:devs'], cursor: 0, limit: 20 })).rejects.toThrow(
        'Unable to get members',
      )
      expect(repositoryMocks.findModels).not.toHaveBeenCalled()
    })

    test('admin access without auth', async () => {
      const user = { dn: 'not admin' }
      authenticationMocks.hasRole.mockImplementation(() => false)

      await expect(searchModels(user as any, { adminAccess: true })).rejects.toThrow(
        'You do not have the required role.',
      )
      expect(repositoryMocks.findModels).not.toHaveBeenCalled()
    })

    test('admin access with auth skips the authorisation filter', async () => {
      const user: any = { dn: 'admin' }
      authenticationMocks.hasRole.mockImplementation(() => true)
      repositoryMocks.findModels.mockResolvedValueOnce([{ id: 'a', settings: { mirror: {} } }])

      const result = await searchModels(user, { adminAccess: true, cursor: 0, limit: 20 })

      expect(authorisation.models).not.toHaveBeenCalled()
      expect(result.models.map((model) => model.id)).toStrictEqual(['a'])
    })
  })

  test('getModelCardRevision > should throw NotFound if modelCard does not exist', async () => {
    const mockUser = { dn: 'testUser' } as any
    const mockModelId = '123'
    const mockVersion = 1

    ModelCardRevisionModelMock.findOne.mockResolvedValueOnce(undefined)

    await expect(getModelCardRevision(mockUser, mockModelId, mockVersion)).rejects.toThrow(
      /^Version '.*' does not exist/,
    )
  })

  test('getModelCardRevision > should throw Forbidden if user does not have permission to view modelCard', async () => {
    const mockUser = { dn: 'testUser' } as any
    const mockModelId = '123'
    const mockVersion = 1
    const mockModelCard = { modelId: mockModelId, version: mockVersion }

    ModelCardRevisionModelMock.findOne.mockResolvedValueOnce(mockModelCard)
    vi.mocked(authorisation.model).mockResolvedValue({ info: 'You do not have permission', success: false, id: '' })

    await expect(getModelCardRevision(mockUser, mockModelId, mockVersion)).rejects.toThrow(
      /^You do not have permission/,
    )
  })

  test('getModelCardRevision > should return modelCard if it exists and user has permission to view it', async () => {
    const mockUser = { dn: 'testUser' } as any
    const mockModelId = '123'
    const mockVersion = 1
    const mockModelCard = { modelId: mockModelId, version: mockVersion }

    ModelCardRevisionModelMock.findOne.mockResolvedValueOnce(mockModelCard)

    const result = await getModelCardRevision(mockUser, mockModelId, mockVersion)

    expect(result).toEqual(mockModelCard)
  })

  test('_setModelCard > should throw Forbidden if user does not have write permission', async () => {
    ModelModelMock.findOne.mockResolvedValueOnce({ settings: { mirror: {} } })
    const mockUser = { dn: 'testUser' } as any
    const mockModelId = '123'
    const mockSchemaId = 'abc'
    const mockVersion = 1
    const mockMetadata = { key: 'value' }

    vi.mocked(authorisation.model).mockImplementation(async (_user, _model, action) => {
      if (action === ModelAction.View) {
        return { success: true, id: '' }
      }
      if (action === ModelAction.Write) {
        return { success: false, info: 'You do not have permission to update this model card', id: '' }
      }

      return { success: false, info: 'Unknown action.', id: '' }
    })

    await expect(_setModelCard(mockUser, mockModelId, mockSchemaId, mockVersion, mockMetadata)).rejects.toThrow(
      /^You do not have permission to update this model card/,
    )
    expect(ModelCardRevisionModelMock.save).not.toHaveBeenCalled()
  })

  test('_setModelCard > should throw BadReq if the user tries to alter a mirrored model card', async () => {
    ModelModelMock.findOne.mockResolvedValueOnce({ settings: { mirror: { sourceModelId: 'abc' } } })
    const mockUser = { dn: 'testUser' } as any
    const mockModelId = '123'
    const mockSchemaId = 'abc'
    const mockVersion = 1
    const mockMetadata = { key: 'value' }

    vi.mocked(authorisation.model).mockImplementation(async (_user, _model, action) => {
      if (action === ModelAction.View) {
        return { success: true, id: '' }
      }
      if (action === ModelAction.Write) {
        return { success: false, info: 'Cannot alter a mirrored model.', id: '' }
      }
      if (action === ModelAction.Update) {
        return { success: false, info: 'Cannot alter a mirrored model.', id: '' }
      }

      return { success: false, info: 'Unknown action.', id: '' }
    })

    await expect(_setModelCard(mockUser, mockModelId, mockSchemaId, mockVersion, mockMetadata)).rejects.toThrow(
      /^Cannot alter a mirrored model./,
    )
    expect(ModelCardRevisionModelMock.save).not.toHaveBeenCalled()
  })

  test('_setModelCard > should save and update model card if user has write permission', async () => {
    ModelModelMock.findOne.mockResolvedValueOnce({ settings: { mirror: {} } })
    const mockUser = { dn: 'testUser' } as any
    const mockModelId = '123'
    const mockSchemaId = 'abc'
    const mockVersion = 1
    const mockMetadata = { key: 'value' }

    const result = await _setModelCard(mockUser, mockModelId, mockSchemaId, mockVersion, mockMetadata)

    expect(result).toBeDefined()
    expect(ModelCardRevisionModelMock.save).toHaveBeenCalled()
  })

  test('updateModelCard > should throw forbidden when user does not have permission to view the model', async () => {
    vi.mocked(authorisation.model).mockResolvedValue({
      info: 'Cannot alter a mirrored model.',
      success: false,
      id: '',
    })
    await expect(() => updateModelCard({} as any, '123', {} as any)).rejects.toThrow(/^Cannot alter a mirrored model./)
  })

  test('updateModelCard > should throw bad request when model has no card', async () => {
    ModelModelMock.findOne.mockResolvedValueOnce({ settings: { mirror: {} } })
    await expect(() => updateModelCard({} as any, '123', {} as any)).rejects.toThrow(
      /^This model must first be instantiated/,
    )
  })

  test('updateModelCard > should throw bad request when metadata fails schema validation', async () => {
    const mockModel = { settings: { mirror: {} }, card: { schemaId: 'test-schema', version: 1 } }
    ModelModelMock.findOne.mockResolvedValueOnce(mockModel)
    schemaMock.validateContentAgainstSchema.mockResolvedValueOnce({ valid: false, errors: [] })

    await expect(() => updateModelCard({} as any, '123', {} as any)).rejects.toThrow(
      /^Model metadata could not be validated against the schema./,
    )
  })

  test('updateModelCard > should throw bad request when metadata fails schema validation for a state', async () => {
    const mockModel = { state: 'Production', settings: { mirror: {} }, card: { schemaId: 'test-schema', version: 1 } }
    ModelModelMock.findOne.mockResolvedValueOnce(mockModel)
    schemaMock.validateContentAgainstSchema.mockResolvedValueOnce({ valid: false, errors: [] })

    await expect(() => updateModelCard({} as any, '123', {} as any)).rejects.toThrow(
      'Model metadata could not be validated against the schema, for Production state.',
    )
  })

  test('updateModelCard > should successfully update model card', async () => {
    const mockModel = { settings: { mirror: {} }, card: { schemaId: 'test-schema', version: 1 } }
    ModelModelMock.findOne.mockResolvedValueOnce(mockModel).mockResolvedValueOnce(mockModel)

    const result = await updateModelCard({} as any, '123', { key: 'value' })

    expect(result).toBeDefined()
    expect(ModelCardRevisionModelMock.save).toHaveBeenCalled()
  })

  test('updateModel > should throw bad request when setting sourceModelId on a non-mirrored model', async () => {
    const testModel = {
      kind: EntryKind.Model,
      settings: { mirror: {}, ungovernedAccess: false, allowTemplating: false },
      collaborators: [],
    }
    ModelModelMock.findOne.mockResolvedValueOnce(testModel)
    vi.mocked(authorisation.model).mockResolvedValue({ success: true, id: '' })

    await expect(() =>
      updateModel({} as any, '123', { settings: { mirror: { sourceModelId: 'some-source' } } }),
    ).rejects.toThrow(/^Cannot set a source model ID on a non-mirrored model./)
  })

  test('updateModel > should throw bad request when changing sourceModelId on an already-imported mirrored model', async () => {
    const testModel = {
      kind: EntryKind.MirroredModel,
      mirroredCard: { schemaId: 'test-schema', version: 1, metadata: {} },
      settings: { mirror: { sourceModelId: 'old-source' }, ungovernedAccess: false, allowTemplating: false },
      collaborators: [],
    }
    ModelModelMock.findOne.mockResolvedValueOnce(testModel)
    vi.mocked(authorisation.model).mockResolvedValue({ success: true, id: '' })

    await expect(() =>
      updateModel({} as any, '123', { settings: { mirror: { sourceModelId: 'new-source' } } }),
    ).rejects.toThrow(/^Cannot change the source model ID after the model has been imported./)
  })

  test('updateModel > should allow changing sourceModelId on a mirrored model that has not been imported', async () => {
    const saveMock = vi.fn()
    const testModel = {
      kind: EntryKind.MirroredModel,
      mirroredCard: undefined,
      settings: { mirror: { sourceModelId: 'old-source' }, ungovernedAccess: false, allowTemplating: false },
      collaborators: [],
      save: saveMock,
    }
    ModelModelMock.findOne.mockResolvedValueOnce(testModel)
    vi.mocked(authorisation.model).mockResolvedValue({ success: true, id: '' })

    const result = await updateModel({} as any, '123', { settings: { mirror: { sourceModelId: 'new-source' } } })

    expect(saveMock).toHaveBeenCalled()
    expect(result.settings.mirror.sourceModelId).toBe('new-source')
  })

  test('updateModel > should throw bad request when attempting to change a destinationModel ID on a mirrored model', async () => {
    const testModel = {
      kind: EntryKind.MirroredModel,
      settings: { mirror: { sourceModelId: 'abc' }, ungovernedAccess: false, allowTemplating: false },
      collaborators: [],
    }
    ModelModelMock.findOne.mockResolvedValueOnce(testModel)
    vi.mocked(authorisation.model).mockResolvedValue({ success: true, id: '' })

    await expect(() =>
      updateModel({} as any, '123', { settings: { mirror: { destinationModelId: '123' } } }),
    ).rejects.toThrow(/^Cannot set a destination model ID for a mirrored model./)
  })

  test('updateModel > should throw a bad request when attempting to select both mirror settings simultaneously', async () => {
    const testModel = {
      kind: EntryKind.MirroredModel,
      settings: { mirror: {}, ungovernedAccess: false, allowTemplating: false },
      collaborators: [],
    }
    ModelModelMock.findOne.mockResolvedValueOnce(testModel)
    vi.mocked(authorisation.model).mockResolvedValue({ success: true, id: '' })

    await expect(() =>
      updateModel({} as any, '123', { settings: { mirror: { sourceModelId: '123', destinationModelId: '234' } } }),
    ).rejects.toThrow(/^You cannot select both mirror settings simultaneously./)
  })

  test('updateModel > should throw an internal error if getUserInformation fails due to invalid user', async () => {
    ModelModelMock.findOne.mockResolvedValueOnce({ settings: { mirror: { sourceModelId: 'abc' } } })
    authenticationMocks.getUserInformation.mockImplementation(() => {
      throw new Error('Unable to find user user:unknown_user')
    })
    await expect(() =>
      updateModel({} as any, '123', { collaborators: [{ entity: 'user:unknown_user', roles: [] }] }),
    ).rejects.toThrow(/^Unable to find user user:unknown_user/)
  })

  test('updateModel > throws an error when attempting to update an untrusted model to be public', async () => {
    const testModel = {
      name: 'untrusted model',
      kind: EntryKind.UntrustedModel,
      description: 'test',
      visibility: EntryVisibility.Private,
      collaborators: [],
      settings: { mirror: {}, ungovernedAccess: false, allowTemplating: false },
    }
    ModelModelMock.findOne.mockResolvedValueOnce(testModel)

    await expect(() => updateModel({} as any, 'test123', { visibility: EntryVisibility.Public })).rejects.toThrow(
      /^Untrusted models cannot be made public./,
    )
  })

  test('updateModel > throws an error when model card fails validation for new state', async () => {
    const testModel = {
      name: 'test model',
      kind: EntryKind.Model,
      card: {
        schemaId: 'test-schema',
        version: 1,
        metadata: { overview: { name: 'Test' } },
      },
    }
    ModelModelMock.findOne.mockResolvedValueOnce(testModel)
    schemaMock.validateContentAgainstSchema.mockResolvedValueOnce({ valid: false, errors: [] })

    await expect(() => updateModel({} as any, 'test123', { state: 'Production' })).rejects.toThrow(
      'Model metadata could not be validated against the schema, for Production state.',
    )
  })

  test('updateModel > validates mirrored model state against merged card and mirroredCard metadata', async () => {
    const saveMock = vi.fn()
    const testModel = {
      name: 'mirrored model',
      kind: EntryKind.MirroredModel,
      card: {
        schemaId: 'test-schema',
        version: 1,
        metadata: { overview: { name: 'Local Name' } },
      },
      mirroredCard: {
        schemaId: 'test-schema',
        version: 1,
        metadata: { overview: { description: 'Mirrored Description' } },
      },
      collaborators: [],
      settings: { mirror: { sourceModelId: 'source' }, ungovernedAccess: false, allowTemplating: false },
      save: saveMock,
    }
    ModelModelMock.findOne.mockResolvedValueOnce(testModel)
    vi.mocked(authorisation.model).mockResolvedValue({ success: true, id: '' })
    schemaMock.validateContentAgainstSchema.mockResolvedValueOnce({ valid: true, errors: [] })

    await updateModel({} as any, 'test123', { state: 'Production' })

    expect(schemaMock.validateContentAgainstSchema).toHaveBeenCalledWith(
      'test-schema',
      { overview: { name: 'Local Name', description: 'Mirrored Description' } },
      { modelState: 'Production' },
    )
    expect(saveMock).toHaveBeenCalled()
  })

  test('updateModel > throws when mirrored model combined card fails state validation', async () => {
    const testModel = {
      name: 'mirrored model',
      kind: EntryKind.MirroredModel,
      card: {
        schemaId: 'test-schema',
        version: 1,
        metadata: {},
      },
      mirroredCard: {
        schemaId: 'test-schema',
        version: 1,
        metadata: {},
      },
      collaborators: [],
      settings: { mirror: { sourceModelId: 'source' }, ungovernedAccess: false, allowTemplating: false },
    }
    ModelModelMock.findOne.mockResolvedValueOnce(testModel)
    vi.mocked(authorisation.model).mockResolvedValue({ success: true, id: '' })
    schemaMock.validateContentAgainstSchema.mockResolvedValueOnce({ valid: false, errors: [] })

    await expect(() => updateModel({} as any, 'test123', { state: 'Production' })).rejects.toThrow(
      'Model metadata could not be validated against the schema, for Production state.',
    )
  })

  test('updateModel > validates mirrored model with missing mirroredCard using only local card', async () => {
    const saveMock = vi.fn()
    const testModel = {
      name: 'mirrored model',
      kind: EntryKind.MirroredModel,
      card: {
        schemaId: 'test-schema',
        version: 1,
        metadata: { overview: { name: 'Local' } },
      },
      mirroredCard: undefined,
      collaborators: [],
      settings: { mirror: { sourceModelId: 'source' }, ungovernedAccess: false, allowTemplating: false },
      save: saveMock,
    }
    ModelModelMock.findOne.mockResolvedValueOnce(testModel)
    vi.mocked(authorisation.model).mockResolvedValue({ success: true, id: '' })
    schemaMock.validateContentAgainstSchema.mockResolvedValueOnce({ valid: true, errors: [] })

    await updateModel({} as any, 'test123', { state: 'Production' })

    expect(schemaMock.validateContentAgainstSchema).toHaveBeenCalledWith(
      'test-schema',
      { overview: { name: 'Local' } },
      { modelState: 'Production' },
    )
  })

  test('createModelCardFromSchema > should throw an error when attempting to change a model from mirrored to standard', async () => {
    vi.mocked(authorisation.model).mockResolvedValue({
      info: 'Cannot alter a mirrored model.',
      success: false,
      id: '',
    })

    await expect(() => createModelCardFromSchema({} as any, '123', 'abc')).rejects.toThrow(
      /^Cannot alter a mirrored model./,
    )
    expect(ModelModelMock.save).not.toHaveBeenCalled()
  })

  test('createModelCardFromSchema > can create a model card from a model schema', async () => {
    ReviewRoleModelMock.find.mockResolvedValueOnce([])
    ModelModelMock.findOne.mockResolvedValue({
      kind: EntryKind.Model,
      collaborators: [],
      settings: { mirror: {} },
      save: vi.fn(),
    })

    await createModelCardFromSchema({} as any, 'test-model', 'model-schema')

    expect(ModelCardRevisionModelMock.save).toHaveBeenCalled()
  })

  test('createModelCardFromSchema > can create a data card from a data card schema', async () => {
    ReviewRoleModelMock.find.mockResolvedValueOnce([])
    ModelModelMock.findOne.mockResolvedValue({
      kind: EntryKind.DataCard,
      collaborators: [],
      settings: { mirror: {} },
      save: vi.fn(),
    })
    schemaMock.getSchemaById.mockReturnValueOnce({ jsonschema: {}, reviewRoles: [], kind: SchemaKind.DataCard })

    await createModelCardFromSchema({} as any, 'test-data-card', 'data-card-schema')

    expect(ModelCardRevisionModelMock.save).toHaveBeenCalled()
  })

  test('createModelCardFromSchema > throws when using an access request schema for a model', async () => {
    ModelModelMock.findOne.mockResolvedValue({ kind: EntryKind.Model, collaborators: [], settings: { mirror: {} } })
    schemaMock.getSchemaById.mockReturnValueOnce({ jsonschema: {}, reviewRoles: [], kind: SchemaKind.AccessRequest })

    await expect(() => createModelCardFromSchema({} as any, 'test-model', 'access-schema')).rejects.toThrow(
      /^The schema kind does not match the expected kind./,
    )
    expect(ModelCardRevisionModelMock.save).not.toHaveBeenCalled()
  })

  test('createModelCardFromSchema > throws when using a model schema for a data card', async () => {
    ModelModelMock.findOne.mockResolvedValue({ kind: EntryKind.DataCard, collaborators: [], settings: { mirror: {} } })

    await expect(() => createModelCardFromSchema({} as any, 'test-data-card', 'model-schema')).rejects.toThrow(
      /^The schema kind does not match the expected kind./,
    )
    expect(ModelCardRevisionModelMock.save).not.toHaveBeenCalled()
  })

  describe('saveImportedModelCard', () => {
    const modelCardRevision = {
      modelId: 'test-model',
      schemaId: 'test-schema',
      version: 2,
      metadata: { key: 'value' },
      createdBy: 'user',
      createdAt: new Date(),
      updatedAt: new Date(),
    }

    test('validate metadata against schema and save a new model card revision', async () => {
      ModelCardRevisionModelMock.findOne.mockResolvedValueOnce(undefined)

      const result = await saveImportedModelCard(modelCardRevision as any)

      expect(schemaMock.validateContentAgainstSchema).toHaveBeenCalledWith('test-schema', { key: 'value' })
      expect(ModelCardRevisionModelMock.save).toHaveBeenCalled()
      expect(result).toEqual(modelCardRevision)
    })

    test('throw BadReq when metadata fails schema validation', async () => {
      schemaMock.validateContentAgainstSchema.mockResolvedValueOnce({ valid: false, errors: ['invalid field'] })

      await expect(() => saveImportedModelCard(modelCardRevision as any)).rejects.toThrow(
        /^Model metadata could not be validated against the schema./,
      )
      expect(ModelCardRevisionModelMock.save).not.toHaveBeenCalled()
    })

    test('skip validation for version 1 with undefined metadata', async () => {
      // create from schema has v1 be undefined
      const revisionV1 = { ...modelCardRevision, version: 1, metadata: undefined }
      ModelCardRevisionModelMock.findOne.mockResolvedValueOnce(undefined)

      await saveImportedModelCard(revisionV1 as any)

      expect(schemaMock.validateContentAgainstSchema).not.toHaveBeenCalled()
    })

    test('not save when a mirrored revision already exists', async () => {
      ModelCardRevisionModelMock.findOne.mockResolvedValueOnce({ modelId: 'test-model', version: 2 })

      const result = await saveImportedModelCard(modelCardRevision as any)

      expect(result).toBeUndefined()
      expect(ModelCardRevisionModelMock.save).not.toHaveBeenCalled()
    })

    test('save version 1 with undefined metadata', async () => {
      // create from schema has v1 be undefined
      const revisionV1 = { ...modelCardRevision, version: 1, metadata: undefined }
      ModelCardRevisionModelMock.findOne.mockResolvedValueOnce(undefined)

      const result = await saveImportedModelCard(revisionV1 as any)

      expect(schemaMock.validateContentAgainstSchema).not.toHaveBeenCalled()
      expect(ModelCardRevisionModelMock.save).toHaveBeenCalled()
      expect(result).toEqual(revisionV1)
    })

    test('should validate version 1 with defined metadata', async () => {
      // create from template has v1 be populated
      const revisionV1WithMeta = { ...modelCardRevision, version: 1 }
      ModelCardRevisionModelMock.findOne.mockResolvedValueOnce(undefined)

      const result = await saveImportedModelCard(revisionV1WithMeta as any)

      expect(schemaMock.validateContentAgainstSchema).toHaveBeenCalledWith('test-schema', { key: 'value' })
      expect(ModelCardRevisionModelMock.save).toHaveBeenCalled()
      expect(result).toEqual(revisionV1WithMeta)
    })
  })

  test('setLatestImportedModelCard > success', async () => {
    const mockModelCard = { modelId: '123', version: 1 }
    const testModelForImport = { settings: { mirror: { sourceModelId: 'abc' } }, save: vi.fn() }
    ModelModelMock.findOne.mockResolvedValue(testModelForImport)
    ModelCardRevisionModelMock.findOne.mockResolvedValue(mockModelCard)
    await setLatestImportedModelCard('abc')

    expect(testModelForImport.save).toHaveBeenCalledOnce()
  })

  test('setLatestImportedModelCard > cannot find latest model card', async () => {
    ModelCardRevisionModelMock.findOne.mockResolvedValue(undefined)
    const result = setLatestImportedModelCard('abc')

    await expect(result).rejects.toThrow(/^Cannot find latest model card./)
  })

  test('setLatestImportedModelCard > cannot update model', async () => {
    ModelModelMock.findOne.mockResolvedValueOnce(undefined)
    const result = setLatestImportedModelCard('abc')

    await expect(result).rejects.toThrow(/^Unable to set latest model card of mirrored model./)
  })

  test('isModelCardRevisionDoc > success', async () => {
    const result = isModelCardRevisionDoc({
      modelId: '',
      schemaId: '',
      version: '',
      createdBy: '',
      updatedAt: '',
      createdAt: '',
      _id: '',
    })

    expect(result).toBe(true)
  })

  test('isModelCardRevisionDoc > missing property', async () => {
    const result = isModelCardRevisionDoc({
      schemaId: '',
      version: '',
      createdBy: '',
      updatedAt: '',
      createdAt: '',
      _id: '',
    })

    expect(result).toBe(false)
  })

  test('isModelCardRevisionDoc > wrong type', async () => {
    const result = isModelCardRevisionDoc(null)

    expect(result).toBe(false)
  })

  test('createModelCardFromTemplate > can create a model using a template', async () => {
    const testModel = {
      name: 'test model',
      kind: EntryKind.Model,
      settings: {
        mirror: {},
      },
    }
    const testTemplate = {
      name: 'test template',
      settings: {
        mirror: {},
      },
      card: {
        schemaId: 'test-schema',
        version: '1',
        createdBy: 'User',
        metadata: {
          overview: {
            questionOne: 'test',
          },
        },
      },
    }
    ModelModelMock.findOne.mockResolvedValueOnce(testModel).mockResolvedValue(testTemplate)
    await createModelCardFromTemplate({} as any, 'testModel', 'testTemplateModel')
    expect(ModelCardRevisionModelMock.save).toHaveBeenCalled()
    expect(ModelModelMock.updateOne).toHaveBeenCalled()
  })

  test('createModelCardFromTemplate > throws when the template uses a schema of a different kind', async () => {
    const testModel = { name: 'test model', kind: EntryKind.Model, settings: { mirror: {} } }
    const testTemplate = {
      name: 'test template',
      kind: EntryKind.DataCard,
      settings: { mirror: {} },
      card: { schemaId: 'data-card-schema', version: '1', createdBy: 'User', metadata: {} },
    }
    ModelModelMock.findOne.mockResolvedValueOnce(testModel).mockResolvedValue(testTemplate)
    schemaMock.getSchemaById.mockReturnValueOnce({ jsonschema: {}, reviewRoles: [], kind: SchemaKind.DataCard })

    await expect(() => createModelCardFromTemplate({} as any, 'testModel', 'testTemplate')).rejects.toThrow(
      /^The schema kind does not match the expected kind./,
    )
    expect(ModelCardRevisionModelMock.save).not.toHaveBeenCalled()
  })

  test('createModelCardFromTemplate > requesting to use a template without a model card will throw an error', async () => {
    const testModel = {
      name: 'test model',
      settings: {
        mirror: {},
      },
    }
    ModelModelMock.findOne.mockResolvedValue(testModel)
    await expect(() => createModelCardFromTemplate({} as any, 'testModel', 'testTemplateModel')).rejects.toThrow(
      /^The template model is missing a model card/,
    )
  })

  test('createModelCardFromTemplate > throw bad request when supplying the same template and model id', async () => {
    await expect(() => createModelCardFromTemplate({} as any, 'testModel', 'testModel')).rejects.toThrow(
      'The model and template ID must be different',
    )
  })

  test('createModelCardFromTemplate > throw forbidden when user does not have access to template', async () => {
    vi.mocked(authorisation.model).mockResolvedValue({
      info: 'User does not have access to model',
      success: false,
      id: '',
    })
    await expect(() => createModelCardFromTemplate({} as any, 'testModel', 'testTemplateModel')).rejects.toThrow(
      'User does not have access to model',
    )
  })

  test('getCurrentUserPermissionsByModel > current user has all model permissions', async () => {
    const mockUser = { dn: 'testUser' } as any
    const mockModelId = '123'
    const mockPermissions: EntryUserPermissions = {
      editEntry: { hasPermission: true },
      editEntryCard: { hasPermission: true },
      createRelease: { hasPermission: true },
      editRelease: { hasPermission: true },
      deleteRelease: { hasPermission: true },
      pushModelImage: { hasPermission: true },
      createInferenceService: { hasPermission: true },
      editInferenceService: { hasPermission: true },
      exportMirroredModel: { hasPermission: true },
    }

    ModelModelMock.findOne.mockResolvedValueOnce('mocked')
    vi.mocked(authorisation.model)
      .mockResolvedValueOnce({ success: true, id: '' })
      .mockResolvedValueOnce({ success: true, id: '' })
      .mockResolvedValueOnce({ success: true, id: '' })
      .mockResolvedValueOnce({ success: true, id: '' })
      .mockResolvedValueOnce({ success: true, id: '' })
      .mockResolvedValueOnce({ success: true, id: '' })
    vi.mocked(authorisation.release)
      .mockResolvedValueOnce({ success: true, id: '' })
      .mockResolvedValueOnce({ success: true, id: '' })
      .mockResolvedValueOnce({ success: true, id: '' })
    vi.mocked(authorisation.image).mockResolvedValueOnce({ success: true, id: '' })

    const permissions = await getCurrentUserPermissionsByModel(mockUser, mockModelId)

    expect(ModelModelMock.findOne).toHaveBeenCalled()
    expect(permissions).toEqual(mockPermissions)
  })

  test('getCurrentUserPermissionsByModel > current user has no model permissions', async () => {
    const mockUser = { dn: 'testUser' } as any
    const mockModelId = '123'
    const mockPermissions: EntryUserPermissions = {
      editEntry: { hasPermission: false, info: 'mocked' },
      editEntryCard: { hasPermission: false, info: 'mocked' },
      createRelease: { hasPermission: false, info: 'mocked' },
      editRelease: { hasPermission: false, info: 'mocked' },
      deleteRelease: { hasPermission: false, info: 'mocked' },
      pushModelImage: { hasPermission: false, info: 'mocked' },
      createInferenceService: { hasPermission: false, info: 'mocked' },
      editInferenceService: { hasPermission: false, info: 'mocked' },
      exportMirroredModel: { hasPermission: false, info: 'mocked' },
    }

    ModelModelMock.findOne.mockResolvedValueOnce('mocked')
    vi.mocked(authorisation.model)
      .mockResolvedValueOnce({ success: true, id: '' })
      .mockResolvedValueOnce({ success: false, info: 'mocked', id: '' })
      .mockResolvedValueOnce({ success: false, info: 'mocked', id: '' })
      .mockResolvedValueOnce({ success: false, info: 'mocked', id: '' })
      .mockResolvedValueOnce({ success: false, info: 'mocked', id: '' })
      .mockResolvedValueOnce({ success: false, info: 'mocked', id: '' })
    vi.mocked(authorisation.release)
      .mockResolvedValueOnce({ success: false, info: 'mocked', id: '' })
      .mockResolvedValueOnce({ success: false, info: 'mocked', id: '' })
      .mockResolvedValueOnce({ success: false, info: 'mocked', id: '' })
    vi.mocked(authorisation.image).mockResolvedValueOnce({ success: false, info: 'mocked', id: '' })

    const permissions = await getCurrentUserPermissionsByModel(mockUser, mockModelId)

    expect(ModelModelMock.findOne).toHaveBeenCalled()
    expect(permissions).toEqual(mockPermissions)
  })

  test('popularTagsForEntries > returns a list of tags', async () => {
    ModelModelMock.aggregate.mockResolvedValueOnce([{ _id: 'test-tag' }])
    const tags = await popularTagsForEntries(10)
    expect(tags).toEqual(['test-tag'])
    expect(ModelModelMock.aggregate).toHaveBeenCalledWith(expect.arrayContaining([{ $limit: 10 }]))
  })

  test('getModelSystemRoles > should handle case-insensitive entity matching', async () => {
    const mockModel = {
      collaborators: [
        {
          entity: 'Bobs_User_Group',
          roles: ['owner'],
        },
      ],
    } as any

    const mockUser = { dn: 'user' } as any

    authenticationMocks.getEntities.mockResolvedValueOnce(['BOBS_USER_GROUP'])

    const response = await getModelSystemRoles(mockUser, mockModel)

    expect(response).toContain('owner')
  })

  test('getRoleEntities > basic mapping', () => {
    const roles = ['owner', 'contributor'] as const
    const collaborators = [
      { entity: 'user:alice', roles: ['owner'] },
      { entity: 'user:bob', roles: ['contributor'] },
    ]

    const result = getRoleEntities(roles, collaborators)

    expect(result).toEqual({
      owner: ['user:alice'],
      contributor: ['user:bob'],
    })
  })

  test('getRoleEntities > role with no matching collaborators returns empty array', () => {
    const roles = ['owner', 'reviewer'] as const
    const collaborators = [{ entity: 'user:alice', roles: ['owner'] }]

    const result = getRoleEntities(roles, collaborators)

    expect(result).toEqual({
      owner: ['user:alice'],
      reviewer: [],
    })
  })

  test('getRoleEntities > empty collaborators returns empty arrays for all roles', () => {
    const roles = ['owner', 'contributor'] as const
    const collaborators: { entity: string; roles: string[] }[] = []

    const result = getRoleEntities(roles, collaborators)

    expect(result).toEqual({
      owner: [],
      contributor: [],
    })
  })

  test('getRoleEntities > empty roles returns empty object', () => {
    const roles = [] as const
    const collaborators = [{ entity: 'user:alice', roles: ['owner'] }]

    const result = getRoleEntities(roles, collaborators)

    expect(result).toEqual({})
  })

  test('getRoleEntities > collaborator with multiple roles appears in all relevant role arrays', () => {
    const roles = ['owner', 'contributor'] as const
    const collaborators = [{ entity: 'user:alice', roles: ['owner', 'contributor'] }]

    const result = getRoleEntities(roles, collaborators)

    expect(result).toEqual({
      owner: ['user:alice'],
      contributor: ['user:alice'],
    })
  })
})
