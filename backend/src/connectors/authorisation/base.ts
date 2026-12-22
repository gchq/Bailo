import { type AccessRequestDoc } from '../../models/AccessRequest.js'
import { type DeploymentAssessmentDoc, type DeploymentAssessmentInterface } from '../../models/DeploymentAssessment.js'
import { type FileInterface } from '../../models/File.js'
import { EntryKind, EntryVisibility, type ModelDoc, type ModelInterface } from '../../models/Model.js'
import { type ReleaseDoc, type ReleaseInterface } from '../../models/Release.js'
import { type ResponseDoc } from '../../models/Response.js'
import ReviewRoleModel from '../../models/ReviewRole.js'
import { type SchemaDoc } from '../../models/Schema.js'
import { type SchemaMigrationDoc } from '../../models/SchemaMigration.js'
import { type UserInterface } from '../../models/User.js'
import { type Access } from '../../routes/v1/registryAuth.js'
import { getModelAccessRequestsForUser } from '../../services/accessRequest.js'
import { getModelSystemRoles } from '../../services/model.js'
import { checkAccessRequestsApproved } from '../../services/response.js'
import { validateTokenForModel, validateTokenForUse } from '../../services/token.js'
import { isBailoError } from '../../types/error.js'
import { type ServiceCheck } from '../../types/types.js'
import { toEntity } from '../../utils/entity.js'
import { BadReq } from '../../utils/error.js'
import { Roles } from '../authentication/constants.js'
import authentication from '../authentication/index.js'
import {
  AccessRequestAction,
  type AccessRequestActionKeys,
  ActionLookup,
  DeploymentAssessmentAction,
  type DeploymentAssessmentActionKeys,
  FileAction,
  type FileActionKeys,
  ImageAction,
  type ImageActionKeys,
  ModelAction,
  type ModelActionKeys,
  ReleaseAction,
  type ReleaseActionKeys,
  ResponseAction,
  type ResponseActionKeys,
  ReviewRoleAction,
  type ReviewRoleActionKeys,
  type SchemaActionKeys,
  SchemaMigrationAction,
  type SchemaMigrationActionKeys,
} from './actions.js'

export type Response = { id: string; success: true } | { id: string; success: false; info: string }

// Admin is required for every action except these so a newly added action is admin-only until deliberately exempt
const NON_ADMIN_SCHEMA_ACTIONS: SchemaActionKeys[] = []
const NON_ADMIN_SCHEMA_MIGRATION_ACTIONS: SchemaMigrationActionKeys[] = [SchemaMigrationAction.View]
const NON_ADMIN_REVIEW_ROLE_ACTIONS: ReviewRoleActionKeys[] = [ReviewRoleAction.View]

export class BasicAuthorisationConnector {
  /** Health checks for upstream services used by this connector, shown on the admin service status page */
  getServiceChecks(): ServiceCheck[] {
    return []
  }

  async hasModelVisibilityAccess(user: UserInterface, model: Pick<ModelInterface, 'visibility' | 'collaborators'>) {
    if (model.visibility === EntryVisibility.Public) {
      return true
    }

    const roles = await getModelSystemRoles(user, model)
    if (roles.length === 0) {
      return false
    }

    return true
  }

  async hasApprovedAccessRequest(user: UserInterface, model: ModelDoc) {
    const accessRequests = await getModelAccessRequestsForUser(user, model.id)
    if (accessRequests.length === 0) {
      return false
    }
    return await checkAccessRequestsApproved(accessRequests.map((accessRequest) => accessRequest.id))
  }

  async model(user: UserInterface, model: ModelDoc, action: ModelActionKeys) {
    return (await this.models(user, [model], action))[0]
  }

  async schema(user: UserInterface, schema: SchemaDoc, action: SchemaActionKeys) {
    return (await this.schemas(user, [schema], action))[0]
  }

  async schemaMigration(
    user: UserInterface,
    schemaMigrationDoc: SchemaMigrationDoc,
    action: SchemaMigrationActionKeys,
  ) {
    return (await this.schemaMigrations(user, [schemaMigrationDoc], action))[0]
  }

  async release(user: UserInterface, model: ModelDoc, action: ReleaseActionKeys, release?: ReleaseDoc) {
    return (await this.releases(user, model, release ? [release] : [], action))[0]
  }

  async reviewRole(user: UserInterface, reviewRoleShortName: string, action: ReviewRoleActionKeys) {
    return (await this.reviewRoles(user, [reviewRoleShortName], action))[0]
  }

  async accessRequest(
    user: UserInterface,
    model: ModelDoc,
    accessRequest: AccessRequestDoc,
    action: AccessRequestActionKeys,
  ) {
    return (await this.accessRequests(user, model, [accessRequest], action))[0]
  }

  async deploymentAssessment(
    user: UserInterface,
    deploymentAssessment: DeploymentAssessmentDoc,
    action: DeploymentAssessmentActionKeys,
  ) {
    return (await this.deploymentAssessments(user, [deploymentAssessment], action))[0]
  }

  async response(user: UserInterface, response: ResponseDoc, action: ResponseActionKeys) {
    return (await this.responses(user, [response], action))[0]
  }

  async file(user: UserInterface, model: ModelDoc, file: FileInterface, action: FileActionKeys) {
    return (await this.files(user, model, [file], action))[0]
  }

  async image(user: UserInterface, model: ModelDoc, access: Access, admin?: boolean) {
    return (await this.images(user, model, [access], admin))[0]
  }

  async models(
    user: UserInterface,
    models: Array<Pick<ModelInterface, 'id' | 'kind' | 'visibility' | 'collaborators'>>,
    action: ModelActionKeys,
  ): Promise<Array<Response>> {
    return Promise.all(
      models.map(async (model) => {
        // Is this a constrained user token.
        const tokenAuth = await validateTokenForModel(user.token, model.id, ActionLookup[action])
        if (!tokenAuth.success) {
          return tokenAuth
        }

        if (model.kind === EntryKind.UntrustedModel && !(await authentication.hasRole(user, Roles.UntrustedModel))) {
          return { id: model.id, success: false, info: 'You do not have permission to manage untrusted models.' }
        }

        // Prohibit non-collaborators from interacting with private models
        if (ModelAction.Import !== action && !(await this.hasModelVisibilityAccess(user, model))) {
          return {
            id: model.id,
            success: false,
            info: 'You cannot interact with a private model that you do not have access to.',
          }
        }

        // Check a user has a role before allowing write actions
        if (ModelAction.Write === action && (await missingRequiredRole(user, model, ['owner', 'contributor']))) {
          return { id: model.id, success: false, info: 'You do not have permission to update a model card.' }
        }

        if (ModelAction.Delete === action && (await missingRequiredRole(user, model, ['owner']))) {
          return { id: model.id, success: false, info: 'You do not have permission to delete a model card.' }
        }

        if (
          ModelAction.Update === action &&
          (await missingRequiredRole(user, model, ['owner'])) &&
          !(await authentication.hasRole(user, Roles.Admin))
        ) {
          return { id: model.id, success: false, info: 'You do not have permission to update a model.' }
        }

        if (ModelAction.Import === action && (await missingRequiredRole(user, model, ['owner']))) {
          return { id: model.id, success: false, info: 'You do not have permission to import a model.' }
        }

        if (ModelAction.Export === action && (await missingRequiredRole(user, model, ['owner']))) {
          return { id: model.id, success: false, info: 'You do not have permission to export a model.' }
        }

        return { id: model.id, success: true }
      }),
    )
  }

  async responses(user: UserInterface, responses: ResponseDoc[], action: ResponseActionKeys): Promise<Array<Response>> {
    return Promise.all(
      responses.map(async (response) => {
        if (action === ResponseAction.Update && toEntity('user', user.dn) !== response.entity) {
          return { id: user.dn, success: false, info: 'Only the author can update a comment' }
        }
        return {
          id: user.dn,
          success: true,
        }
      }),
    )
  }

  async schemas(user: UserInterface, schemas: Array<SchemaDoc>, action: SchemaActionKeys): Promise<Array<Response>> {
    return Promise.all(
      schemas.map(async (schema) => {
        // Is this a constrained user token.
        const tokenAuth = await validateTokenForUse(user.token, ActionLookup[action])
        if (!tokenAuth.success) {
          return tokenAuth
        }

        if (!NON_ADMIN_SCHEMA_ACTIONS.includes(action)) {
          const isAdmin = await authentication.hasRole(user, Roles.Admin)

          if (!isAdmin) {
            return {
              id: schema.id,
              success: false,
              info: 'You cannot upload or modify a schema if you are not an admin.',
            }
          }
        }

        return {
          id: schema.id,
          success: true,
        }
      }),
    )
  }

  async schemaMigrations(
    user: UserInterface,
    schemaMigrations: Array<SchemaMigrationDoc>,
    action: SchemaMigrationActionKeys,
  ): Promise<Array<Response>> {
    return Promise.all(
      schemaMigrations.map(async (schema) => {
        // Is this a constrained user token.
        const tokenAuth = await validateTokenForUse(user.token, ActionLookup[action])
        if (!tokenAuth.success) {
          return tokenAuth
        }

        if (!NON_ADMIN_SCHEMA_MIGRATION_ACTIONS.includes(action)) {
          const isAdmin = await authentication.hasRole(user, Roles.Admin)

          if (!isAdmin) {
            return {
              id: schema.id,
              success: false,
              info: 'You cannot upload or modify a schema migration if you are not an admin.',
            }
          }
        }

        return {
          id: schema.id,
          success: true,
        }
      }),
    )
  }

  async releases(
    user: UserInterface,
    model: ModelDoc,
    releases: Array<ReleaseDoc | ReleaseInterface>,
    action: ReleaseActionKeys,
  ): Promise<Array<Response>> {
    const actionMap: Record<Exclude<ReleaseActionKeys, typeof ReleaseAction.View>, ModelActionKeys> = {
      [ReleaseAction.Create]: ModelAction.Write,
      [ReleaseAction.Delete]: ModelAction.Write,
      [ReleaseAction.Update]: ModelAction.Update,
      [ReleaseAction.Import]: ModelAction.Import,
      [ReleaseAction.Export]: ModelAction.Export,
    }

    // We don't have any specific roles dedicated to releases, so we pass it through to the model authorisation checker.
    // We do need to map some actions to other model actions.
    const releaseActionMap: Record<ReleaseActionKeys, ModelActionKeys> = {
      ...actionMap,
      [ReleaseAction.View]: ModelAction.View,
    }

    //If release is draft, map view action to update instead
    const draftActionMap: Record<ReleaseActionKeys, ModelActionKeys> = {
      ...actionMap,
      [ReleaseAction.View]: ModelAction.Update,
    }

    // Is this a constrained user token.
    const tokenAuth = await validateTokenForModel(user.token, model.id, ActionLookup[action])
    if (!tokenAuth.success) {
      return releases.length ? releases.map(() => tokenAuth) : [tokenAuth]
    }

    if (!releases || releases.length === 0) {
      const response = await this.model(user, model, actionMap[action])
      return [response]
    }

    const draftResponse = await this.model(user, model, draftActionMap[action])
    const response = await this.model(user, model, releaseActionMap[action])

    return releases.map((release) => (release.draft ? draftResponse : response))
  }

  async accessRequests(
    user: UserInterface,
    model: ModelDoc,
    accessRequests: Array<AccessRequestDoc>,
    action: AccessRequestActionKeys,
  ): Promise<Array<Response>> {
    const entities = await authentication.getEntities(user)

    return Promise.all(
      accessRequests.map(async (request) => {
        // Is this a constrained user token.
        const tokenAuth = await validateTokenForModel(user.token, model.id, ActionLookup[action])
        if (!tokenAuth.success) {
          return tokenAuth
        }

        // Does any individual in the access request share an entity with our user?
        const isNamed = request.metadata.overview.entities.some((value) => entities.includes(value))

        /**
         * Reject if:
         *  - user is not named on the access request
         *  - user is not the owner of the model
         *  - the user is trying to delete or update an existing AR
         */
        if (
          !isNamed &&
          (await missingRequiredRole(user, model, ['owner'])) &&
          ([AccessRequestAction.Delete, AccessRequestAction.Update] as AccessRequestActionKeys[]).includes(action)
        ) {
          return { success: false, info: 'You cannot change an access request you do not own.', id: request.id }
        }

        if (
          !isNamed &&
          !(await this.model(user, model, ModelAction.View)).success &&
          ([AccessRequestAction.View] as AccessRequestActionKeys[]).includes(action)
        ) {
          return {
            success: false,
            info: 'You cannot view an access request for a model you cannot view.',
            id: request.id,
          }
        }

        // Otherwise they either own the model, access request or this is a read-only action.
        return { success: true, id: request.id }
      }),
    )
  }

  async deploymentAssessments(
    user: UserInterface,
    deploymentAssessments: Array<DeploymentAssessmentInterface>,
    action: DeploymentAssessmentActionKeys,
  ): Promise<Array<Response>> {
    return Promise.all(
      deploymentAssessments.map(async (deploymentAssessment) => {
        const isNamedUser =
          deploymentAssessment.createdBy === user.dn ||
          (deploymentAssessment.metadata.signOff?.riskOwners ?? []).includes(`user:${user.dn}`)

        let errorInfo: string | undefined
        switch (action) {
          case DeploymentAssessmentAction.View: {
            // Only allow GET requests if the DA is not a draft, otherwise restrict to creator or risk owner
            if (deploymentAssessment.draft && !isNamedUser) {
              errorInfo =
                'You are not the creator or the Deployment Risk Owner of this draft Deployment Assessment, so you do not have permission to view it.'
            }
            break
          }
          case DeploymentAssessmentAction.Delete: {
            if (!isNamedUser) {
              errorInfo = 'You do not have permission to delete this Deployment Assessment.'
            }
            break
          }
          case DeploymentAssessmentAction.Update: {
            if (!isNamedUser) {
              errorInfo = 'You do not have permission to update this Deployment Assessment.'
            }
            break
          }
        }

        if (errorInfo !== undefined) {
          return {
            success: false,
            info: errorInfo,
            id: deploymentAssessment.id,
          }
        }

        return { success: true, id: deploymentAssessment.id }
      }),
    )
  }

  async files(
    user: UserInterface,
    model: ModelDoc,
    files: Array<FileInterface>,
    action: FileActionKeys,
  ): Promise<Array<Response>> {
    // Does the user have a valid access request for this model?
    const hasApprovedAccessRequest = await this.hasApprovedAccessRequest(user, model)
    return Promise.all(
      files.map(async (file) => {
        // Bind the file to the model it was requested against. Without this a caller can pair a
        // model they have roles on with a file belonging to another model, and have the action
        // authorised by the wrong model's roles.
        if (file.modelId !== model.id) {
          return {
            success: false,
            info: 'The requested file does not belong to this model.',
            id: file._id.toString(),
          }
        }

        // Is this a constrained user token.
        const tokenAuth = await validateTokenForModel(user.token, model.id, ActionLookup[action])
        if (!tokenAuth.success) {
          return tokenAuth
        }

        // If they are not listed on the model, don't let them upload or delete files.
        if (
          ([FileAction.Delete, FileAction.Upload] as FileActionKeys[]).includes(action) &&
          (await missingRequiredRole(user, model, ['owner', 'contributor']))
        ) {
          let errorInfo: string
          switch (action) {
            case FileAction.Delete: {
              errorInfo = 'You do not have permission to delete a file.'
              break
            }
            case FileAction.Upload: {
              errorInfo = 'You do not have permission to upload a file.'
              break
            }
            default: {
              errorInfo = 'You not have permission to perform this action'
            }
          }
          return {
            success: false,
            info: errorInfo,
            id: file._id.toString(),
          }
        }

        if (
          ([FileAction.Download] as FileActionKeys[]).includes(action) &&
          !model.settings.ungovernedAccess &&
          !hasApprovedAccessRequest &&
          (await missingRequiredRole(user, model, ['owner', 'contributor', 'consumer']))
        ) {
          return {
            success: false,
            info: 'You need to have an approved access request or have permission to download a file.',
            id: file._id.toString(),
          }
        }

        if (
          ([FileAction.Update] as FileActionKeys[]).includes(action) &&
          (await missingRequiredRole(user, model, ['owner', 'contributor']))
        ) {
          return {
            success: false,
            info: 'You are missing the required roles in order to update tags on this file.',
            id: file._id.toString(),
          }
        }

        return { success: true, id: file._id.toString() }
      }),
    )
  }

  async images(
    user: UserInterface,
    model: ModelDoc,
    accesses: Array<Access>,
    admin: boolean = false,
  ): Promise<Array<Response>> {
    // Does the user have a valid access request for this model?
    const hasAccessRequest = await this.hasApprovedAccessRequest(user, model)

    return Promise.all(
      accesses.map(async (access) => {
        let actions: ImageActionKeys[]
        try {
          actions = access.actions.map((action) => {
            switch (action) {
              case '*':
                return ImageAction.Wildcard
              case 'delete':
                return ImageAction.Delete
              case 'list':
                return ImageAction.List
              case 'pull':
                return ImageAction.Pull
              case 'push':
                return ImageAction.Push
              default:
                throw BadReq('Unrecognised action included in the access request.', { id: access.name })
            }
          })
        } catch (err) {
          if (isBailoError(err)) {
            return {
              success: false,
              info: err.message,
              id: access.name,
            }
          }
          return {
            success: false,
            info: String(err),
            id: access.name,
          }
        }

        // Enforce users are explicit on the actions they wish to perform but allow admins to use wildcard `*`
        if (!admin && actions.some((action) => action === ImageAction.Wildcard)) {
          return {
            success: false,
            info: 'No use of `*` action without an admin token.',
            id: access.name,
          }
        }

        // Is this a constrained user token.
        for (const action of actions) {
          const tokenAuth = await validateTokenForModel(user.token, model.id, ActionLookup[action])
          if (!tokenAuth.success) {
            return tokenAuth
          }
        }

        // If they are not listed on the model, don't let them upload or delete images.
        if (
          (await missingRequiredRole(user, model, ['owner', 'contributor'])) &&
          actions.some((action) =>
            ([ImageAction.Push, ImageAction.Delete, ImageAction.Wildcard] as ImageActionKeys[]).includes(action),
          )
        ) {
          return {
            success: false,
            info: 'You do not have permission to write to an image.',
            id: access.name,
          }
        }

        if (
          !hasAccessRequest &&
          (await missingRequiredRole(user, model, ['owner', 'contributor', 'consumer'])) &&
          actions.some((action) => ([ImageAction.Pull, ImageAction.Wildcard] as ImageActionKeys[]).includes(action)) &&
          !model.settings.ungovernedAccess
        ) {
          return {
            success: false,
            info: 'You need to have an approved access request to download an image.',
            id: access.name,
          }
        }

        return { success: true, id: access.name }
      }),
    )
  }

  async reviewRoles(
    user: UserInterface,
    reviewRoles: string[],
    action: ReviewRoleActionKeys,
  ): Promise<Array<Response>> {
    return Promise.all(
      reviewRoles.map(async (reviewRoleShortName) => {
        // Is this a constrained user token.
        const tokenAuth = await validateTokenForUse(user.token, ActionLookup[action])
        if (!tokenAuth.success) {
          return tokenAuth
        }

        if (!NON_ADMIN_REVIEW_ROLE_ACTIONS.includes(action)) {
          const isAdmin = await authentication.hasRole(user, Roles.Admin)

          if (!isAdmin) {
            return {
              id: reviewRoleShortName,
              success: false,
              info: 'You cannot upload or modify a review role if you are not an admin.',
            }
          }
        }

        return {
          id: reviewRoleShortName,
          success: true,
        }
      }),
    )
  }
}

async function missingRequiredRole(
  user: UserInterface,
  model: Pick<ModelInterface, 'collaborators'>,
  roles: Array<string>,
) {
  const modelRoles = await getModelSystemRoles(user, model)
  const reviewRoles = await ReviewRoleModel.find({ shortName: modelRoles })
  const collaboratorRoles = reviewRoles.map((role) => role.systemRole)
  return (
    !modelRoles.some((value) => roles.includes(value)) &&
    !collaboratorRoles.some((value) => value && roles.includes(value))
  )
}

export async function partials<T>(
  data: Array<T>,
  responses: Array<Response>,
  func: (items: Array<T>) => Array<Response>,
): Promise<Array<Response>> {
  const items = data.filter((_, i) => responses[i].success)
  const newResponses = await Promise.resolve(func(items))

  if (newResponses.length !== items.length) {
    throw new Error('The function did not return a response for every item.')
  }

  let responsesIndex = 0
  const mergedResponses = responses.map((response) => {
    if (response.success) {
      return newResponses[responsesIndex++]
    }

    return response
  })

  return mergedResponses
}
