import mergeWith from 'lodash-es/mergeWith.js'

import { Roles } from '../connectors/authentication/constants.js'
import authentication from '../connectors/authentication/index.js'
import { ModelAction, type ModelActionKeys, ReleaseAction } from '../connectors/authorisation/actions.js'
import authorisation from '../connectors/authorisation/index.js'
import peers from '../connectors/peer/index.js'
import ModelModel, {
  type CollaboratorEntry,
  EntryKind,
  type EntryKindKeys,
  EntryVisibility,
  type EntryVisibilityKeys,
  type ModelDoc,
  type ModelInterface,
} from '../models/Model.js'
import ModelCardRevisionModel, { type ModelCardRevisionDoc } from '../models/ModelCardRevision.js'
import ReviewModel from '../models/Review.js'
import ReviewRoleModel from '../models/ReviewRole.js'
import { type UserInterface } from '../models/User.js'
import { findModels, findModelsCursor } from '../repositories/model.js'
import { GetModelCardVersionOptions, type GetModelCardVersionOptionsKeys } from '../types/enums.js'
import { isBailoError } from '../types/error.js'
import {
  EntityKind,
  type EntrySearchOptionsParams,
  type EntrySearchResultWithErrors,
  type EntryUserPermissions,
  type MirrorImportLogData,
  type Optional,
} from '../types/types.js'
import { fromEntity, toEntity } from '../utils/entity.js'
import { BadReq, Forbidden, InternalError, NotFound } from '../utils/error.js'
import { convertStringToId } from '../utils/id.js'
import { deepMergePreferFirst } from '../utils/object.js'
import { authResponseToUserPermission } from '../utils/permissions.js'
import { useTransaction } from '../utils/transactions.js'
import { getAccessRequestsByModel, removeAccessRequests } from './accessRequest.js'
import { getFilesByModel, removeFiles } from './file.js'
import { getInferencesByModel, removeInferences } from './inference.js'
import log from './log.js'
import { listModelImages, softDeleteImage } from './registry.js'
import { deleteReleases, getModelReleases } from './release.js'
import { findReviews } from './review.js'
import { cancelLifecycleJobsForModel } from './schedule/scheduler.js'
import { checkSchemaKind, getSchemaById, getSchemaKindForEntryKind, validateContentAgainstSchema } from './schema.js'
import { dropModelIdFromTokens, getTokensForModel } from './token.js'
import { getWebhooksByModel } from './webhook.js'

function checkMirroredModelRestriction(model: ModelInterface) {
  if (EntryKind.MirroredModel === model.kind) {
    throw BadReq(`Cannot alter a mirrored model.`)
  }
}

type UntrustedModelRestrictionCheck = {
  state?: string | undefined
  visibility?: EntryVisibilityKeys
  [key: string]: any
}
function checkUntrustedModelRestrictions(modelKind: EntryKindKeys, partialModel: UntrustedModelRestrictionCheck) {
  if (modelKind === EntryKind.UntrustedModel) {
    if (partialModel.visibility === EntryVisibility.Public) {
      throw BadReq('Untrusted models cannot be made public.')
    }
  }
}

type OptionalCreateModelParams = Optional<Pick<ModelInterface, 'tags'>, 'tags'>

export type CreateModelParams = Pick<
  ModelInterface,
  'name' | 'description' | 'visibility' | 'settings' | 'kind' | 'collaborators'
> &
  OptionalCreateModelParams
export async function createModel(user: UserInterface, modelParams: CreateModelParams) {
  const modelId = convertStringToId(modelParams.name)

  if (modelParams.collaborators) {
    await validateCollaborators(modelParams.collaborators)
  }

  if (modelParams.tags) {
    const tagSet = new Set(modelParams.tags.map((tag) => tag.trim().toLowerCase()))
    if (tagSet.size !== modelParams.tags.length) {
      throw BadReq('You cannot have duplicate tags.')
    }
  }

  checkUntrustedModelRestrictions(modelParams.kind, modelParams)

  let collaborators: CollaboratorEntry[]
  if (modelParams.collaborators && modelParams.collaborators.length > 0) {
    const collaboratorListContainsOwner = modelParams.collaborators.some((collaborator) =>
      collaborator.roles.some((role) => role === 'owner'),
    )
    if (collaboratorListContainsOwner) {
      collaborators = modelParams.collaborators
    } else {
      throw BadReq('At least one collaborator must be given the owner role.')
    }
  } else {
    collaborators = [
      {
        entity: toEntity('user', user.dn),
        roles: ['owner'],
      },
    ]
  }

  const model = new ModelModel({
    ...modelParams,
    id: modelId,
    collaborators,
  })

  const auth = await authorisation.model(user, model, ModelAction.Create)

  if (!auth.success) {
    throw Forbidden(auth.info, { userDn: user.dn })
  }

  if (modelParams?.settings?.mirror?.destinationModelId && modelParams?.settings?.mirror?.sourceModelId) {
    throw BadReq('You cannot select both mirror settings simultaneously.')
  }

  await model.save()

  return model
}

/**
 * Get a model by its ID without doing any auth checks.
 *
 * @remarks
 * _Only_ use this function when an auth check would break expected functionality, otherwise use `getModelById`.
 */
export async function getModelByIdNoAuth(modelId: string, kinds?: EntryKindKeys[] | EntryKindKeys): Promise<ModelDoc> {
  const kindArray = kinds ? (Array.isArray(kinds) ? kinds : [kinds]) : undefined

  const model = await ModelModel.findOne({
    id: modelId,
    ...(kindArray && { kind: { $in: kindArray } }),
  })

  if (!model) {
    throw NotFound('The requested entry was not found.', { modelId })
  }

  return model
}

export async function getModelById(
  user: UserInterface,
  modelId: string,
  kind?: EntryKindKeys[] | EntryKindKeys,
): Promise<ModelDoc> {
  const model = await getModelByIdNoAuth(modelId, kind)

  const auth = await authorisation.model(user, model, ModelAction.View)
  if (!auth.success) {
    throw Forbidden(auth.info, { userDn: user.dn, modelId })
  }

  return model
}

export async function removeModel(user: UserInterface, modelId: string, kind?: EntryKindKeys) {
  const model = await ModelModel.findOne({
    id: modelId,
    ...(kind && { kind }),
  })

  if (!model) {
    throw NotFound('The requested entry was not found.', { modelId })
  }

  const auth = await authorisation.model(user, model, ModelAction.Delete)
  if (!auth.success) {
    throw Forbidden(auth.info, { userDn: user.dn, modelId })
  }

  const [
    allModelReviews,
    allModelImages,
    allModelReleases,
    allModelTokens,
    allModelWebhooks,
    allModelCardRevisions,
    allModelFiles,
    allModelInferences,
    allModelAccessRequests,
  ] = await Promise.all([
    findReviews(user, false, undefined, modelId),
    listModelImages(user, modelId),
    getModelReleases(user, modelId),
    getTokensForModel(user, modelId),
    getWebhooksByModel(user, modelId),
    getModelCardRevisions(user, modelId),
    getFilesByModel(user, modelId),
    getInferencesByModel(user, modelId),
    getAccessRequestsByModel(user, modelId),
  ])

  await useTransaction([
    // Initial concurrency has no overlapping Documents.
    (session) =>
      Promise.all([
        // ModelCardRevision
        Promise.all(allModelCardRevisions.map((modelCardRevision) => modelCardRevision.delete(session))),
        // Review
        Promise.all(allModelReviews.map((review) => ReviewModel.findByIdAndDelete(review._id, session))),
        // Token
        dropModelIdFromTokens(user, modelId, allModelTokens, session),
        // Webhook
        Promise.all(allModelWebhooks.map((webhook) => webhook.delete(session))),
        // Inference
        removeInferences(
          user,
          allModelInferences.flatMap((inference) => ({
            modelId: inference.modelId,
            image: inference.image,
            tag: inference.tag,
          })),
          session,
        ),
      ]),
    // Only delete Releases after deleting Reviews as deleteReleases modifies Release, Review and Response Documents.
    (session) =>
      deleteReleases(
        user,
        modelId,
        allModelReleases.flatMap((release) => release.semver),
        true,
        session,
      ),
    (session) =>
      Promise.all([
        // Only delete AccessRequests after deleting Releases as removeAccessRequests modifies AccessRequest, Review & Response Documents.
        // Reviews are already deleted but Responses are only partially deleted and may overlap so cannot be concurrent.
        removeAccessRequests(
          user,
          allModelAccessRequests.flatMap((accessRequest) => accessRequest.id),
          session,
        ),
        // Only delete Files after deleting Releases as removeFiles modifies File, Scan & Release Documents.
        removeFiles(
          user,
          modelId,
          allModelFiles.flatMap((file) => file.id),
          true,
          undefined,
          session,
        ),
        // Only delete Images after deleting Releases as softDeleteImage modifies Releases.
        Promise.all(
          allModelImages.flatMap((modelImage) =>
            modelImage.tags.map((tag) =>
              softDeleteImage(
                user,
                {
                  repository: modelImage.repository,
                  name: modelImage.name,
                  tag,
                },
                true,
                session,
              ),
            ),
          ),
        ),
      ]),
    // The Mongo implementations for this data is handled using a third-party library so we don't need to pass in the session.
    () => cancelLifecycleJobsForModel(model.id),
    // Finally, delete the Model
    (session) => model.delete(session),
  ])

  return model
}

export async function canUserActionModelById(user: UserInterface, modelId: string, action: ModelActionKeys) {
  // In most cases this function could be done in a single trip by the previous
  // query to the database.  An aggregate query with a 'lookup' can access this
  // data without having to wait.
  //
  // This function is made for simplicity, most functions that call this will
  // only be infrequently called.
  const model = await getModelById(user, modelId)

  const auth = await authorisation.model(user, model, action)
  return auth
}

export async function searchModels(
  user: UserInterface,
  opts: EntrySearchOptionsParams,
): Promise<EntrySearchResultWithErrors> {
  const results: EntrySearchResultWithErrors = {
    models: [],
  }
  let localHasMore = false
  let peerHasMore = false

  const localModelsPromise = searchLocalModels(user, opts)

  localModelsPromise.catch((e) => {
    if (!results.errors) {
      results.errors = {}
    }
    if (isBailoError(e)) {
      results.errors['local'] = e
    } else {
      results.errors['local'] = InternalError('Search error', { err: e })
    }
  })

  const processLocalModels = localModelsPromise.then((localModels) => {
    for (const model of localModels.models) {
      results.models.push({
        id: model.id,
        name: model.name,
        description: model.description,
        tags: model.tags,
        kind: model.kind,
        organisation: model.organisation,
        state: model.state,
        collaborators: model.collaborators,
        createdAt: model.createdAt,
        updatedAt: model.updatedAt,
        sourceModelId: model.settings?.mirror?.sourceModelId,
        visibility: model.visibility,
      })
    }
    if (opts.limit !== null && opts.limit !== undefined) {
      localHasMore = localModels.hasMore
    }
  })

  const promises: Promise<any>[] = [processLocalModels]

  if (opts.peers && opts.peers.length > 0) {
    const remotePromise = peers.searchEntries(user, opts)

    const processRemoteModels = remotePromise.then((remoteResponses) => {
      for (const response of remoteResponses.flat()) {
        if (response.models) {
          for (const model of response.models) {
            results.models.push(model)
          }
        }
        if (response.hasMore) {
          peerHasMore = true
        }
        if (response.errors) {
          for (const [peerId, error] of Object.entries(response.errors)) {
            if (!results.errors) {
              results.errors = {}
            }
            results.errors[peerId] = error
            results.errors[peerId].message = error.message
          }
        }
      }
    })
    promises.push(processRemoteModels)
  }

  await Promise.all(promises)
  if (opts.limit !== null && opts.limit !== undefined) {
    const hasTrimmedModels = results.models.length > opts.limit
    results.hasMore = localHasMore || peerHasMore || hasTrimmedModels
    results.models = results.models.slice(0, opts.limit)
  }
  return results
}

async function searchLocalModels(
  user: UserInterface,
  opts: EntrySearchOptionsParams,
): Promise<{ models: Array<ModelInterface>; hasMore: boolean }> {
  if (opts.adminAccess) {
    if (!(await authentication.hasRole(user, Roles.Admin))) {
      throw Forbidden('You do not have the required role.', {
        userDn: user.dn,
        requiredRole: Roles.Admin,
      })
    }
  }

  const collaboratorEntities = opts.users?.filter((entity) => entity.startsWith('user:'))
  const collaboratorGroups = opts.users
    ? await Promise.all(
        opts.users
          .filter((entity) => entity.startsWith('group:'))
          .map(async (entity) => [entity, ...(await authentication.getEntityMembers(entity))]),
      )
    : undefined

  const collaboratorMatch = opts.filters?.length
    ? {
        entities: await authentication.getEntities(user),
        roles: opts.filters.includes('mine') ? undefined : opts.filters,
      }
    : undefined

  const limit = opts.limit ?? null
  const pageCursor = opts.cursor ?? 0

  if (limit === null) {
    const allModels = await findModels({
      kind: opts.kind,
      organisations: opts.organisations,
      states: opts.states,
      libraries: opts.libraries,
      task: opts.task,
      schemaId: opts.schemaId,
      allowTemplating: opts.allowTemplating,
      visibility: opts.visibility,
      collaboratorEntities,
      collaboratorGroups,
      collaboratorMatch,
      search: opts.search,
      titleOnly: opts.titleOnly,
      sort: opts.sort,
    })
    const auths = opts.adminAccess ? [] : await authorisation.models(user, allModels, ModelAction.View)
    const models = opts.adminAccess ? allModels : allModels.filter((_, i) => auths[i]?.success)
    return { models, hasMore: false }
  }

  const pageOffset = pageCursor * limit

  // A cursor keeps MongoDB and Node from materialising every matching model.
  // Search terms use the existing batched implementation because its fuzzy
  // scoring and full-text result merge must be preserved for correct ordering.
  const cursor = !opts.search
    ? findModelsCursor({
        kind: opts.kind,
        organisations: opts.organisations,
        states: opts.states,
        libraries: opts.libraries,
        task: opts.task,
        schemaId: opts.schemaId,
        allowTemplating: opts.allowTemplating,
        visibility: opts.visibility,
        collaboratorEntities,
        collaboratorGroups,
        collaboratorMatch,
        titleOnly: opts.titleOnly,
        sort: opts.sort,
      })
    : undefined

  if (cursor) {
    const models: ModelInterface[] = []
    let authorisedSeen = 0
    let batch: ModelInterface[] = []

    const processBatch = async (modelsBatch: ModelInterface[]) => {
      const auths = opts.adminAccess ? [] : await authorisation.models(user, modelsBatch, ModelAction.View)
      const authorised = opts.adminAccess ? modelsBatch : modelsBatch.filter((_, i) => auths[i]?.success)

      for (const model of authorised) {
        if (authorisedSeen++ < pageOffset) {
          continue
        }
        if (models.length === limit) {
          return true
        }
        models.push(model)
      }
      return false
    }

    for await (const model of cursor) {
      batch.push(model)
      if (batch.length < limit) {
        continue
      }

      if (await processBatch(batch)) {
        return { models, hasMore: true }
      }
      batch = []
    }

    if (batch.length > 0 && (await processBatch(batch))) {
      return { models, hasMore: true }
    }
    return { models, hasMore: false }
  }

  let databaseCursor = 0
  let authorisedSkipped = 0
  let authorisedSeen = 0
  const models: ModelInterface[] = []

  while (models.length < limit) {
    const batch = await findModels({
      kind: opts.kind,
      organisations: opts.organisations,
      states: opts.states,
      libraries: opts.libraries,
      task: opts.task,
      schemaId: opts.schemaId,
      allowTemplating: opts.allowTemplating,
      visibility: opts.visibility,
      collaboratorEntities,
      collaboratorGroups,
      collaboratorMatch,
      search: opts.search,
      titleOnly: opts.titleOnly,
      sort: opts.sort,
      cursor: databaseCursor,
      limit,
    })

    if (batch.length === 0) {
      return { models, hasMore: false }
    }

    const auths = opts.adminAccess ? [] : await authorisation.models(user, batch, ModelAction.View)
    const authorised = opts.adminAccess ? batch : batch.filter((_, i) => auths[i]?.success)
    authorisedSeen += authorised.length

    const remainingToSkip = pageOffset - authorisedSkipped
    const pageModels = remainingToSkip > 0 ? authorised.slice(remainingToSkip) : authorised

    if (remainingToSkip > 0) {
      authorisedSkipped += Math.min(remainingToSkip, authorised.length)
    }

    for (const model of pageModels) {
      models.push(model)
    }
    databaseCursor += batch.length

    // A short batch is the end of the database results. It can still contain
    // enough authorised models to start the next page after this page is filled.
    if (batch.length < limit) {
      return {
        models: models.slice(0, limit),
        hasMore: authorisedSeen > pageOffset + limit,
      }
    }

    if (models.length >= limit) {
      while (true) {
        const nextBatch = await findModels({
          kind: opts.kind,
          organisations: opts.organisations,
          states: opts.states,
          libraries: opts.libraries,
          task: opts.task,
          schemaId: opts.schemaId,
          allowTemplating: opts.allowTemplating,
          visibility: opts.visibility,
          collaboratorEntities,
          collaboratorGroups,
          collaboratorMatch,
          search: opts.search,
          titleOnly: opts.titleOnly,
          sort: opts.sort,
          cursor: databaseCursor,
          limit,
        })

        if (nextBatch.length === 0) {
          return { models: models.slice(0, limit), hasMore: false }
        }

        const nextAuths = opts.adminAccess ? [] : await authorisation.models(user, nextBatch, ModelAction.View)
        const nextAuthorised = opts.adminAccess ? nextBatch : nextBatch.filter((_, i) => nextAuths[i]?.success)

        if (nextAuthorised.length > 0) {
          return { models: models.slice(0, limit), hasMore: true }
        }

        databaseCursor += nextBatch.length
        if (nextBatch.length < limit) {
          return { models: models.slice(0, limit), hasMore: false }
        }
      }
    }
  }
  return { models: models.slice(0, limit), hasMore: true }
}

export async function getModelCard(
  user: UserInterface,
  modelId: string,
  version: number | GetModelCardVersionOptionsKeys,
  mirrored: boolean = false,
) {
  if (version === GetModelCardVersionOptions.Latest) {
    const card = (await getModelById(user, modelId)).card

    if (!card) {
      throw NotFound('This model has no model card setup', { modelId, version })
    }

    return card
  } else {
    return getModelCardRevision(user, modelId, version, mirrored)
  }
}

export async function getModelCardRevision(
  user: UserInterface,
  modelId: string,
  version: number,
  mirrored: boolean = false,
) {
  const modelCard = await ModelCardRevisionModel.findOne({ modelId, version, mirrored })
  const model = await getModelById(user, modelId)

  if (!modelCard) {
    throw NotFound(`Version '${version}' does not exist on the requested model`, { modelId, version })
  }

  const auth = await authorisation.model(user, model, ModelAction.View)
  if (!auth.success) {
    throw Forbidden(auth.info, { userDn: user.dn, modelId })
  }

  return modelCard
}

export async function getModelCardRevisions(user: UserInterface, modelId: string) {
  const modelCardRevisions = await ModelCardRevisionModel.find({ modelId })

  if (!modelCardRevisions) {
    throw NotFound(`Version '${modelId}' does not exist on the requested model`, { modelId })
  }

  // We don't track the classification of individual model cards.  Instead, we should
  // ensure that the model is accessible to the user.
  const _model = await getModelById(user, modelId)

  return modelCardRevisions
}

// This is an internal function.  Use an equivalent like 'updateModelCard' or 'createModelCardFromSchema'
// if interacting with this from another service.
//
// This function would benefit from transactions, but we currently do not rely on the underlying
// database being a replica set.
export async function _setModelCard(
  user: UserInterface,
  modelId: string,
  schemaId: string,
  version: number,
  metadata: unknown,
) {
  // This function could cause a race case in the 'ModelCardRevision' model.  This
  // is prevented by ensuring there is a compound index on 'modelId' and 'version'.
  //
  // In the event that a race case occurs, the database will throw an error mentioning
  // that there is a duplicate item already found.  This prevents any requirement for
  // a lock on the collection that would likely be a significant slowdown to the query.
  //
  // It is assumed that this race case will occur infrequently.
  const model = await getModelById(user, modelId)

  const auth = await authorisation.model(user, model, ModelAction.Write)
  if (!auth.success) {
    throw Forbidden(auth.info, { userDn: user.dn, modelId })
  }

  // We don't want to copy across other values

  const newDocument = {
    schemaId: schemaId,

    version,
    metadata,
    mirrored: false,
  }

  const revision = new ModelCardRevisionModel({ ...newDocument, modelId, createdBy: user.dn })

  const [savedRevision, _updatedModel] = await useTransaction([
    (session) => revision.save({ session }),
    (session) => ModelModel.updateOne({ id: modelId }, { $set: { card: newDocument } }, { session }),
  ])

  return savedRevision
}

export async function updateModelCard(
  user: UserInterface,
  modelId: string,
  metadata: unknown,
): Promise<ModelCardRevisionDoc> {
  const model = await getModelById(user, modelId)

  if (!model.card) {
    throw BadReq(`This model must first be instantiated before it can be `, { modelId })
  }

  const { valid, errors } = await validateContentAgainstSchema(model.card.schemaId, metadata, {
    modelState: model.state,
  })
  if (!valid) {
    throw BadReq(
      `Model metadata could not be validated against the schema${model.state && `, for ${model.state} state`}.`,
      {
        validationErrors: errors,
      },
    )
  }

  const revision = await _setModelCard(user, modelId, model.card.schemaId, model.card.version + 1, metadata)
  return revision
}

export type UpdateModelParams = Pick<
  ModelInterface,
  'name' | 'description' | 'visibility' | 'collaborators' | 'state' | 'organisation' | 'tags'
> & {
  settings: Partial<ModelInterface['settings']>
}
export async function updateModel(user: UserInterface, modelId: string, modelDiff: Partial<UpdateModelParams>) {
  const model = await getModelById(user, modelId)
  if (modelDiff.settings?.mirror?.destinationModelId && modelDiff.settings?.mirror?.sourceModelId) {
    throw BadReq('You cannot select both mirror settings simultaneously.')
  }
  if (modelDiff.settings?.mirror?.sourceModelId) {
    if (model.kind !== EntryKind.MirroredModel) {
      throw BadReq('Cannot set a source model ID on a non-mirrored model.')
    }
    if (model.mirroredCard?.metadata !== undefined) {
      throw BadReq('Cannot change the source model ID after the model has been imported.')
    }
  }
  if (EntryKind.MirroredModel === model.kind && modelDiff.settings?.mirror?.destinationModelId) {
    throw BadReq('Cannot set a destination model ID for a mirrored model.')
  }
  if (modelDiff.collaborators) {
    await validateCollaborators(modelDiff.collaborators, model.collaborators)
  }
  if (modelDiff.tags) {
    const tagSet = new Set(modelDiff.tags.map((tag) => tag.trim().toLowerCase()))
    if (tagSet.size !== modelDiff.tags.length) {
      throw BadReq('You cannot have duplicate tags')
    }
  }

  checkUntrustedModelRestrictions(model.kind, modelDiff)

  const auth = await authorisation.model(user, model, ModelAction.Update)
  if (!auth.success) {
    throw Forbidden(auth.info, { userDn: user.dn })
  }

  if (modelDiff.state && model.card) {
    const card =
      model.kind === EntryKind.MirroredModel && model.mirroredCard?.metadata
        ? deepMergePreferFirst(model.card.metadata, model.mirroredCard?.metadata)
        : model.card.metadata
    const { valid } = await validateContentAgainstSchema(model.card.schemaId, card, { modelState: modelDiff.state })

    if (!valid) {
      throw BadReq(`Model metadata could not be validated against the schema, for ${modelDiff.state} state.`)
    }
  }

  mergeWith(model, modelDiff, (a, b) => (Array.isArray(b) ? b : undefined))

  // Re-check the authorisation after model has updated
  const recheckAuth = await authorisation.model(user, model, ModelAction.Update)
  if (!recheckAuth.success) {
    throw Forbidden(recheckAuth.info, { userDn: user.dn })
  }

  await model.save()
  log.debug({ updates: modelDiff, modelId }, 'Model updated')

  return model
}

async function validateCollaborators(
  updatedCollaborators: CollaboratorEntry[],
  previousCollaborators: CollaboratorEntry[] = [],
) {
  const previousCollaboratorEntities: string[] = previousCollaborators.map((collaborator) => collaborator.entity)
  const duplicates = updatedCollaborators.reduce<string[]>(
    (duplicates, currentCollaborator, currentCollaboratorIndex) => {
      if (
        updatedCollaborators.find(
          (collaborator, index) =>
            index !== currentCollaboratorIndex && collaborator.entity === currentCollaborator.entity,
        ) &&
        !duplicates.includes(currentCollaborator.entity)
      ) {
        duplicates.push(currentCollaborator.entity)
      }
      return duplicates
    },
    [],
  )
  if (duplicates.length > 0) {
    throw BadReq(`The following duplicate collaborators have been found: ${duplicates.join(', ')}`)
  }
  const newCollaborators = updatedCollaborators.reduce<string[]>((acc, currentCollaborator) => {
    if (!previousCollaboratorEntities.includes(currentCollaborator.entity)) {
      acc.push(currentCollaborator.entity)
    }
    return acc
  }, [])
  await Promise.all(
    newCollaborators.map(async (collaborator) => {
      if (collaborator === '') {
        throw BadReq('Collaborator name must be a valid string')
      }
      // TODO we currently only check for users, we should consider how we want to handle groups
      const { kind } = fromEntity(collaborator)
      if (kind === EntityKind.USER) {
        await authentication.getUserInformation(collaborator)
      }
    }),
  )
}

export async function createModelCardFromSchema(
  user: UserInterface,
  modelId: string,
  schemaId: string,
): Promise<ModelCardRevisionDoc> {
  const model = await getModelById(user, modelId)
  checkMirroredModelRestriction(model)

  const auth = await authorisation.model(user, model, ModelAction.Write)
  if (!auth.success) {
    throw Forbidden(auth.info, { userDn: user.dn, modelId })
  }

  if (model.card?.schemaId) {
    throw BadReq('This model already has a model card.', { modelId })
  }

  // Ensure schema exists
  const schema = await getSchemaById(schemaId)
  if (schema.hidden) {
    throw BadReq('Cannot create a new Card using a hidden schema.', { schemaId, kind: schema.kind })
  }
  checkSchemaKind(schema, getSchemaKindForEntryKind(model.kind))

  // Check schema review roles for any default entities
  const reviewRolesForSchema = await ReviewRoleModel.find({ shortName: schema.reviewRoles })
  const updatedCollaborators: CollaboratorEntry[] = [...model.collaborators]
  for (const reviewRole of reviewRolesForSchema) {
    if (reviewRole.defaultEntities) {
      reviewRole.defaultEntities.forEach((defaultEntity) => {
        const existingDefault = updatedCollaborators.find(
          (existingCollaborator) => existingCollaborator.entity === defaultEntity,
        )
        return existingDefault
          ? existingDefault.roles.includes(reviewRole.shortName)
            ? null
            : existingDefault.roles.push(reviewRole.shortName)
          : updatedCollaborators.push({ entity: defaultEntity, roles: [reviewRole.shortName] })
      })
    }
  }
  model.collaborators = updatedCollaborators
  await model.save()

  const revision = await _setModelCard(user, modelId, schemaId, 1, {})
  return revision
}

export async function createModelCardFromTemplate(
  user: UserInterface,
  modelId: string,
  templateId: string,
): Promise<ModelCardRevisionDoc> {
  if (modelId === templateId) {
    throw BadReq('The model and template ID must be different', { modelId, templateId })
  }
  const model = await getModelById(user, modelId)
  if (model.card?.schemaId) {
    throw BadReq('This model already has a model card.', { modelId })
  }
  checkMirroredModelRestriction(model)
  const template = await getModelById(user, templateId)
  // Check to make sure user can access the template. We already check for the model auth later on in _setModelCard
  const templateAuth = await authorisation.model(user, template, ModelAction.View)
  if (!templateAuth.success) {
    throw Forbidden(templateAuth.info, { userDn: user.dn, templateId })
  }

  if (!template.card?.schemaId) {
    throw BadReq('The template model is missing a model card', { modelId, templateId })
  }
  const templateSchema = await getSchemaById(template.card.schemaId)
  checkSchemaKind(templateSchema, getSchemaKindForEntryKind(model.kind))
  const revision = await _setModelCard(user, modelId, template.card.schemaId, 1, template.card.metadata)
  return revision
}

export async function saveImportedModelCard(modelCardRevision: Omit<ModelCardRevisionDoc, '_id'>) {
  // Special case for the first model card revision when a schema is set but `metadata` is still `undefined`
  // This only happens when created from a schema, but when created from a template the first revision will not be undefined
  if (modelCardRevision.version !== 1 || modelCardRevision.metadata !== undefined) {
    const { valid, errors } = await validateContentAgainstSchema(
      modelCardRevision.schemaId,
      modelCardRevision.metadata || {},
    )
    if (!valid) {
      throw BadReq('Model metadata could not be validated against the schema.', {
        validationErrors: errors,
      })
    }
  }

  const foundModelCardRevision = await ModelCardRevisionModel.findOne({
    modelId: modelCardRevision.modelId,
    version: modelCardRevision.version,
    mirrored: true,
  })

  if (!foundModelCardRevision) {
    // This model card did not already exist in Mongo, so it is a new model card. Return it to be audited.
    const newModelCardRevision = new ModelCardRevisionModel({ ...modelCardRevision, mirrored: true })
    await newModelCardRevision.save()
    return modelCardRevision
  }
}

/**
 * @remarks
 * Note that we do _not_ authorise that the user can access the model here.
 * This function should only be used during the import model card process.
 * Do not expose this functionality to users.
 */
export async function setLatestImportedModelCard(modelId: string) {
  const latestModelCard = await ModelCardRevisionModel.findOne({ modelId, mirrored: true }, undefined, {
    sort: { version: -1 },
  })

  if (!latestModelCard) {
    throw NotFound('Cannot find latest model card.', { modelId })
  }

  const updatedModel = await ModelModel.findOne({
    id: modelId,
    'settings.mirror.sourceModelId': { $exists: true, $ne: '' },
  })

  if (!updatedModel) {
    throw InternalError('Unable to set latest model card of mirrored model.', {
      modelId,
      version: latestModelCard.version,
    })
  }

  updatedModel.mirroredCard = { ...latestModelCard }
  if (updatedModel.card === undefined || updatedModel.card.metadata === undefined) {
    const newCard = new ModelCardRevisionModel({
      modelId: updatedModel.id,
      schemaId: latestModelCard.schemaId,
      version: 1,
      mirrored: false,
      metadata: {},
    })
    updatedModel.card = newCard
  }
  await updatedModel.save()
  return updatedModel
}

export async function validateMirroredModel(
  mirroredModelId: string,
  sourceModelId: string,
  logData: MirrorImportLogData,
) {
  const model = await ModelModel.findOne({
    id: mirroredModelId,
    'settings.mirror.sourceModelId': { $ne: null },
  })

  if (!model) {
    throw NotFound(`The requested mirrored model entry was not found.`, { modelId: mirroredModelId, ...logData })
  }

  if (model.settings.mirror.sourceModelId !== sourceModelId) {
    throw InternalError('The source model ID of the mirrored model does not match the model Id of the imported model', {
      sourceModelId: model.settings.mirror.sourceModelId,
      importedModelId: sourceModelId,
      ...logData,
    })
  }

  return model
}

export function isModelCardRevisionDoc(data: unknown): data is ModelCardRevisionDoc {
  if (typeof data !== 'object' || data === null) {
    return false
  }
  // Hard to debug
  if (
    !('modelId' in data) ||
    !('schemaId' in data) ||
    !('version' in data) ||
    !('createdBy' in data) ||
    !('updatedAt' in data) ||
    !('createdAt' in data) ||
    !('_id' in data)
  ) {
    return false
  }
  return true
}

export async function getCurrentUserPermissionsByModel(
  user: UserInterface,
  modelId: string,
): Promise<EntryUserPermissions> {
  const model = await getModelById(user, modelId)

  const editEntryAuth = await authorisation.model(user, model, ModelAction.Update)
  const editEntryCardAuth = await authorisation.model(user, model, ModelAction.Write)
  const createReleaseAuth = await authorisation.release(user, model, ReleaseAction.Create)
  const editReleaseAuth = await authorisation.release(user, model, ReleaseAction.Update)
  const deleteReleaseAuth = await authorisation.release(user, model, ReleaseAction.Delete)
  const pushModelImageAuth = await authorisation.image(user, model, {
    type: 'repository',
    name: modelId,
    actions: ['push'],
  })
  // Inferencing uses model authorisation
  const createInferenceServiceAuth = await authorisation.model(user, model, ModelAction.Create)
  const editInferenceServiceAuth = await authorisation.model(user, model, ModelAction.Update)
  const exportMirroredModelAuth = await authorisation.model(user, model, ModelAction.Update)

  return {
    editEntry: authResponseToUserPermission(editEntryAuth),
    editEntryCard: authResponseToUserPermission(editEntryCardAuth),

    createRelease: authResponseToUserPermission(createReleaseAuth),
    editRelease: authResponseToUserPermission(editReleaseAuth),
    deleteRelease: authResponseToUserPermission(deleteReleaseAuth),

    pushModelImage: authResponseToUserPermission(pushModelImageAuth),

    createInferenceService: authResponseToUserPermission(createInferenceServiceAuth),
    editInferenceService: authResponseToUserPermission(editInferenceServiceAuth),

    exportMirroredModel: authResponseToUserPermission(exportMirroredModelAuth),
  }
}

export async function getModelSystemRoles(
  user: UserInterface,
  model: Pick<ModelInterface, 'collaborators'>,
): Promise<string[]> {
  const entities = await authentication.getEntities(user)
  const normalisedEntities = entities.map((entity) => entity.toLowerCase())

  return (model.collaborators ?? [])
    .filter((collaborator) => normalisedEntities.includes(collaborator.entity.toLowerCase()))
    .map((collaborator) => collaborator.roles)
    .flat()
}

export async function popularTagsForEntries(limit: number) {
  const tags = await ModelModel.aggregate([
    { $unwind: '$tags' },
    { $sortByCount: '$tags' },
    { $sort: { count: -1, _id: 1 } },
    { $limit: limit },
  ])

  return tags.map((tag) => tag._id) as string[]
}

export function getRoleEntities<T extends string>(
  roles: readonly T[],
  collaborators: CollaboratorEntry[],
): Record<T, string[]> {
  return roles.reduce(
    (acc, role) => {
      acc[role] = collaborators
        .filter((collaborator) => collaborator.roles.includes(role))
        .map((collaborator) => collaborator.entity)
      return acc
    },
    {} as Record<T, string[]>,
  )
}

export async function getModelsByIds(
  user: UserInterface,
  modelIds: string[],
  kinds?: EntryKindKeys[] | EntryKindKeys,
): Promise<ModelDoc[]> {
  const models = await getModelsByIdsNoAuth(modelIds, kinds)

  const auths = await authorisation.models(user, models, ModelAction.View)
  return models.filter((_, i) => auths[i].success)
}

export async function getModelsByIdsNoAuth(
  modelIds: string[],
  kinds?: EntryKindKeys[] | EntryKindKeys,
): Promise<ModelDoc[]> {
  const kindArray = kinds ? (Array.isArray(kinds) ? kinds : [kinds]) : undefined

  const models = await ModelModel.find({
    id: { $in: modelIds },
    ...(kindArray && { kind: { $in: kindArray } }),
  })

  const foundModelIds = new Set(models.map((model) => model.id))
  const missingModelIds = modelIds.filter((modelId) => !foundModelIds.has(modelId))

  if (missingModelIds.length > 0) {
    throw NotFound('Some requested entries were not found.', {
      missingModelIds,
    })
  }

  return models
}
