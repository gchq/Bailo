import { type Request } from 'express'
import os from 'os'

import { pingStroom } from '../../clients/stroom.js'
import { type AccessRequestDoc } from '../../models/AccessRequest.js'
import { type DeploymentAssessmentDoc } from '../../models/DeploymentAssessment.js'
import { type FileInterface, type FileInterfaceDoc, type FileWithScanResultsAggregate } from '../../models/File.js'
import { type InferenceDoc } from '../../models/Inference.js'
import { type ModelCardInterface, type ModelDoc, type ModelInterface } from '../../models/Model.js'
import { type ImageTagRef, type ReleaseDoc } from '../../models/Release.js'
import { type ReactionKindKeys, type ResponseInterface } from '../../models/Response.js'
import { type ReviewInterface } from '../../models/Review.js'
import { type ReviewRoleDoc } from '../../models/ReviewRole.js'
import { type SchemaDoc, type SchemaInterface } from '../../models/Schema.js'
import { type SchemaMigrationInterface } from '../../models/SchemaMigration.js'
import { type StroomEventObject } from '../../models/StroomEvent.js'
import { type TokenDoc } from '../../models/Token.js'
import { type WebhookDoc } from '../../models/Webhook.js'
import { type DeploymentAssessmentSummary } from '../../services/deploymentAssessment.js'
import log from '../../services/log.js'
import { type MongoDocumentMirrorInformation } from '../../services/mirroredModel/importers/documents.js'
import { type FileMirrorInformation } from '../../services/mirroredModel/importers/file.js'
import { type ImageMirrorInformation } from '../../services/mirroredModel/importers/image.js'
import { processBatch, saveEvent } from '../../services/stroom.js'
import { type BailoError } from '../../types/error.js'
import {
  type EntrySearchResult,
  isFileMirrorInformation,
  isMongoDocumentMirrorInformation,
  type ServiceCheck,
} from '../../types/types.js'
import config from '../../utils/config.js'
import { ConfigurationError } from '../../utils/error.js'
import { AuditKind, BaseAuditConnector } from './Base.js'

export type EventDetail = {
  TypeId: string
  Description?: string
} & EventDetailVariant

type EventDetailVariant =
  | {
      Create: EventObject | EventFile
    }
  | {
      Delete: EventObject | EventFile
    }
  | {
      View: EventObject | { Object: Array<ObjectInfo> } | { File: Array<FileInfo> } | { Object: { Id: null } }
    }
  | UpdateEventDetail
  | SearchEventDetail
  | ImportEventDetail
  | ExportEventDetail

type EventObject =
  | {
      Object: ObjectInfo
    }
  | ErrorEventInfo

type ObjectInfo = {
  Id: string
  Name: string
  Description: string
}

type ErrorEventInfo = {
  Object: {
    Name: string
  }
  Outcome: {
    Success: false
    Description: string
  }
}

type EventFile = {
  File: FileInfo
}

type FileInfo = {
  Id: string
  Name: string
  Description: string

  Path: string
  Created: Date
  Modified: Date
  Size: number
}

type UpdateEventDetail =
  | {
      Update: {
        After: {
          Object: {
            Name: string
          }
        }
      }
    }
  | UpdateErrorEventInfo

type UpdateErrorEventInfo = {
  After: {
    Object: {
      Name: string
    }
  }
  Outcome: {
    Success: false
    Description: string
  }
}

type SearchEventDetail = {
  TypeId: string
} & SearchEventVariant

type SearchEventVariantPartial = {
  Description: string
  Query: { Advanced: { And: { Term: Array<SearchTerm> } } } | { Raw: string }
}

type SearchEventVariant =
  | {
      Search: SearchEventVariantPartial & {
        TotalResults: number
        Results?: SearchResult
      }
    }
  | {
      Search: SearchEventVariantPartial & {
        Outcome: {
          Success: false
          Description: string
        }
      }
    }

type SearchResult = {
  SearchResult: Array<{ Id: string }>
}

type SearchTerm = { Name: string; Condition: string; Value: string }

type ExportEventDetail = {
  TypeId: string
  Export:
    | { Source: EventFile }
    | {
        Outcome: {
          Success: false
          Description: string
        }
      }
}

type ImportEventDetail = {
  TypeId: string
  Import:
    | {
        Source: {
          Object: {
            Id: string
            Description: string
          }
          User: {
            Id: string
            Description: string
          }
        }
        Destination: {
          Object: {
            Id: string
            Description: string
          }
        }
        Data: Array<{ '@Name': string; '@Value': string }>
      }
    | {
        Outcome: {
          Success: false
          Description: string
        }
      }
}

export class StroomAuditConnector extends BaseAuditConnector {
  hostIP: string

  constructor() {
    super()
    this.hostIP = this.getHostDeviceIP()[0] ?? '0.0.0.0'
    if (!Number.isInteger(config.stroom.interval)) {
      throw ConfigurationError('Unable to initialise Stroom Audit Connector as the interval is not a number.', {
        interval: config.stroom.interval,
      })
    }
    setInterval(() => {
      processBatch().catch((err) => {
        log.error({ err }, 'Failed to process batch of STROOM events.')
      })
    }, config.stroom.interval)
  }

  getServiceChecks(): ServiceCheck[] {
    return [
      {
        id: 'stroom',
        name: 'STROOM',
        category: 'Audit',
        isEnabled: () => config.stroom.sendEvents,
        check: pingStroom,
      },
    ]
  }

  getReadableFileId(file: FileInterface | FileInterfaceDoc) {
    return `${file.name} (${file._id.toString()})`
  }

  async onCreateModel(req: Request, model: ModelDoc): Promise<void> {
    this.auditGenericEvent(req, model.id)
  }

  async onViewModel(req: Request, model: ModelDoc): Promise<void> {
    this.auditGenericEvent(req, model.id)
  }

  async onSearchModel(req: Request, models: EntrySearchResult[]): Promise<void> {
    this.auditSearchEvent(
      req,
      models.map((model) => ({ Id: model.id })),
    )
  }

  async onUpdateModel(req: Request, model: ModelDoc): Promise<void> {
    this.auditGenericEvent(req, model.id)
  }

  async onDeleteModel(req: Request, model: ModelDoc): Promise<void> {
    this.auditGenericEvent(req, model.id)
  }

  async onCreateModelCard(req: Request, model: ModelDoc, modelCard: ModelCardInterface): Promise<void> {
    this.auditGenericEvent(req, `${model.id}:${modelCard.version}`)
  }

  async onViewModelCard(req: Request, modelId: string, modelCard: ModelCardInterface): Promise<void> {
    this.auditGenericEvent(req, `${modelId}:${modelCard.version}`)
  }

  async onViewModelCardRevisions(req: Request, modelId: string, modelCards: ModelCardInterface[]): Promise<void> {
    this.auditMultipleViewEvent(
      req,
      modelCards.map((modelCard) => ({ Id: `${modelId}:${modelCard.version}` })),
      'model card revision',
    )
  }

  async onUpdateModelCard(req: Request, modelId: string, modelCard: ModelCardInterface): Promise<void> {
    this.auditGenericEvent(req, `${modelId}:${modelCard.version}`)
  }

  async onImportModelCardText(req: Request, modelId: string): Promise<void> {
    this.auditGenericEvent(req, modelId)
  }

  async onCreateFile(req: Request, file: FileInterfaceDoc): Promise<void> {
    this.auditFileEvent(req, [file])
  }

  async onViewFile(req: Request, file: FileInterfaceDoc): Promise<void> {
    this.auditFileEvent(req, [file])
  }

  async onViewFiles(req: Request, modelId: string, files: FileInterface[]): Promise<void> {
    this.auditFileEvent(req, files)
  }

  async onUpdateFile(req: Request, modelId: string, fileId: string): Promise<void> {
    this.auditGenericEvent(req, `${modelId} - ${fileId}`)
  }

  async onDeleteFile(req: Request, file: FileWithScanResultsAggregate): Promise<void> {
    this.auditFileEvent(req, [file])
  }

  async onCreateRelease(req: Request, release: ReleaseDoc): Promise<void> {
    this.auditGenericEvent(req, `${release.modelId}:${release.semver}`)
  }

  async onViewRelease(req: Request, release: ReleaseDoc): Promise<void> {
    this.auditGenericEvent(req, `${release.modelId}:${release.semver}`)
  }

  async onViewReleases(req: Request, releases: ReleaseDoc[]): Promise<void> {
    this.auditMultipleViewEvent(
      req,
      releases.map((release) => ({ Id: `${release.modelId}:${release.semver}` })),
      'release',
    )
  }

  async onUpdateRelease(req: Request, release: ReleaseDoc): Promise<void> {
    this.auditGenericEvent(req, `${release.modelId}:${release.semver}`)
  }

  async onDeleteRelease(req: Request, release: ReleaseDoc): Promise<void> {
    this.auditGenericEvent(req, `${release.modelId}:${release.semver}`)
  }

  async onCreateReviewResponse(req: Request, response: ResponseInterface): Promise<void> {
    this.auditGenericEvent(req, `${response._id}`)
  }

  async onCreateCommentResponse(req: Request, response: ResponseInterface): Promise<void> {
    this.auditGenericEvent(req, `${response._id}`)
  }

  async onViewResponses(req: Request, responses: ResponseInterface[]): Promise<void> {
    this.auditMultipleViewEvent(
      req,
      responses.map((response) => ({ Id: `${response._id}` })),
      req.audit.resourceKind,
    )
  }

  async onUpdateResponse(req: Request, responseId: string): Promise<void> {
    this.auditGenericEvent(req, responseId)
  }

  async onUpdateResponseReaction(req: Request, responseId: string, _kind: ReactionKindKeys): Promise<void> {
    this.auditGenericEvent(req, responseId)
  }

  async onCreateUserToken(req: Request, token: TokenDoc): Promise<void> {
    this.auditGenericEvent(req, token.accessKey)
  }

  async onViewUserTokens(req: Request, tokens: TokenDoc[]): Promise<void> {
    this.auditMultipleViewEvent(
      req,
      tokens.map((token) => ({ Id: token.accessKey })),
      'token',
    )
  }

  async onDeleteUserToken(req: Request, token: TokenDoc): Promise<void> {
    this.auditGenericEvent(req, token.accessKey)
  }

  async onCreateAccessRequest(req: Request, accessRequest: AccessRequestDoc): Promise<void> {
    this.auditGenericEvent(req, accessRequest.id)
  }

  async onViewAccessRequest(req: Request, accessRequest: AccessRequestDoc): Promise<void> {
    this.auditGenericEvent(req, accessRequest.id)
  }

  async onViewAccessRequests(req: Request, accessRequests: AccessRequestDoc[]): Promise<void> {
    this.auditMultipleViewEvent(
      req,
      accessRequests.map((accessRequest) => ({
        Id: accessRequest.id,
      })),
      'access Request',
    )
  }

  async onUpdateAccessRequest(req: Request, accessRequest: AccessRequestDoc): Promise<void> {
    this.auditGenericEvent(req, accessRequest.id)
  }

  async onDeleteAccessRequest(req: Request, accessRequest: AccessRequestDoc): Promise<void> {
    this.auditGenericEvent(req, accessRequest.id)
  }

  async onSearchReviews(req: Request, reviews: (ReviewInterface & { model: ModelInterface })[]): Promise<void> {
    this.auditSearchEvent(
      req,
      reviews.map((review) => ({ Id: `${review.modelId}:${review.semver ? review.semver : review.accessRequestId}` })),
    )
  }

  async onCreateSchema(req: Request, schema: SchemaInterface): Promise<void> {
    this.auditGenericEvent(req, schema.id)
  }

  async onViewSchema(req: Request, schema: SchemaInterface): Promise<void> {
    this.auditGenericEvent(req, schema.id)
  }

  async onSearchSchemas(req: Request, schemas: SchemaInterface[]): Promise<void> {
    this.auditSearchEvent(
      req,
      schemas.map((schema) => ({ Id: `${schema.id}` })),
    )
  }

  async onUpdateSchema(req: Request, schema: SchemaDoc): Promise<void> {
    this.auditGenericEvent(req, schema.id)
  }

  async onDeleteSchema(req: Request, schema: SchemaDoc): Promise<void> {
    this.auditGenericEvent(req, schema.id)
  }

  async onCreateSchemaMigration(req: Request, schemaMigration: SchemaMigrationInterface): Promise<void> {
    this.auditGenericEvent(req, schemaMigration.id)
  }

  async onViewSchemaMigration(req: Request, schemaMigration: SchemaMigrationInterface): Promise<void> {
    this.auditGenericEvent(req, schemaMigration.id)
  }

  async onViewSchemaMigrations(req: Request, schemaMigrations: SchemaMigrationInterface[]): Promise<void> {
    this.auditMultipleViewEvent(
      req,
      schemaMigrations.map((schemaMigration) => ({ Id: schemaMigration.id })),
      'schema migration',
    )
  }

  async onUpdateSchemaMigration(req: Request, schemaMigration: SchemaMigrationInterface): Promise<void> {
    this.auditGenericEvent(req, schemaMigration.id)
  }

  async onCreateInference(req: Request, inference: InferenceDoc): Promise<void> {
    this.auditGenericEvent(req, `${inference.modelId}/${inference.image}:${inference.tag}`)
  }

  async onViewInference(req: Request, inference: InferenceDoc): Promise<void> {
    this.auditGenericEvent(req, `${inference.modelId}/${inference.image}:${inference.tag}`)
  }

  async onViewInferences(req: Request, inferences: InferenceDoc[]): Promise<void> {
    this.auditMultipleViewEvent(
      req,
      inferences.map((inference) => ({ Id: `${inference.modelId}/${inference.image}:${inference.tag}` })),
      'inference',
    )
  }

  async onUpdateInference(req: Request, inference: InferenceDoc): Promise<void> {
    this.auditGenericEvent(req, `${inference.modelId}/${inference.image}:${inference.tag}`)
  }

  async onDeleteInference(req: Request, inference: InferenceDoc): Promise<void> {
    this.auditGenericEvent(req, `${inference.modelId}/${inference.image}:${inference.tag}`)
  }

  async onViewScanners(req: Request): Promise<void> {
    this.auditGenericEvent(req, 'Viewing scanners')
  }

  async onViewModelImages(
    req: Request,
    modelId: string,
    images: { repository: string; name: string; tags: string[] }[],
  ): Promise<void> {
    this.auditMultipleViewEvent(
      req,
      images.map((image) => ({ Id: `${image.repository}/${image.name}:${image.tags}` })),
      'docker image',
    )
  }

  async onViewModelImage(req: Request, modelId: string, name: string, tag: string): Promise<void> {
    this.auditGenericEvent(req, `${modelId}/${name}:${tag}`)
  }

  async onUpdateImage(
    req: Request,
    modelId: string,
    image: { repository: string; name: string; tag: string },
  ): Promise<void> {
    this.auditGenericEvent(req, `${image.repository}/${image.name}:${image.tag}`)
  }

  async onDeleteImage(req: Request, modelId: string, image: ImageTagRef): Promise<void> {
    this.auditGenericEvent(req, `${image.repository}/${image.name}:${image.tag}`)
  }

  async onCreateS3Export(req: Request, modelId: string, semvers?: string[] | undefined): Promise<void> {
    this.auditGenericEvent(req, `${modelId} - ${semvers?.join(', ') ?? 'all'}`)
  }

  async onCreateImport(
    req: Request,
    mirroredModel: ModelInterface,
    sourceModelId: string,
    exporter: string,
    importResult: MongoDocumentMirrorInformation | FileMirrorInformation | ImageMirrorInformation,
  ): Promise<void> {
    this.auditImportEvent(req, sourceModelId, exporter, mirroredModel.id, { ...importResult })
  }

  async onCreateReviewRole(req: Request, reviewRole: ReviewRoleDoc): Promise<void> {
    this.auditGenericEvent(req, reviewRole.id)
  }

  async onViewReviewRoles(req: Request, reviewRoles: ReviewRoleDoc[]): Promise<void> {
    this.auditMultipleViewEvent(
      req,
      reviewRoles.map((reviewRole) => ({ Id: reviewRole.id })),
      'review role',
    )
  }

  async onUpdateReviewRole(req: Request, reviewRole: ReviewRoleDoc): Promise<void> {
    this.auditGenericEvent(req, reviewRole.id)
  }

  async onDeleteReviewRole(req: Request, reviewRole: ReviewRoleDoc): Promise<void> {
    this.auditGenericEvent(req, reviewRole.id)
  }

  async onViewMetric(req: Request): Promise<void> {
    this.auditGenericEvent(req, 'Viewing metric')
  }

  async onViewServiceStatus(req: Request): Promise<void> {
    this.auditGenericEvent(req, 'Viewing service status')
  }

  async onCreateReview(req: Request, modelId: string): Promise<void> {
    this.auditGenericEvent(req, `Review created for ${modelId}`)
  }

  async onCreateDeploymentAssessment(req: Request, deploymentAssessment: DeploymentAssessmentDoc): Promise<void> {
    this.auditGenericEvent(req, deploymentAssessment.id)
  }

  async onUpdateDeploymentAssessment(req: Request, deploymentAssessment: DeploymentAssessmentDoc): Promise<void> {
    this.auditGenericEvent(req, deploymentAssessment.id)
  }

  async onDeleteDeploymentAssessment(req: Request, deploymentAssessment: DeploymentAssessmentDoc): Promise<void> {
    this.auditGenericEvent(req, deploymentAssessment.id)
  }

  async onSearchDeploymentAssessments(
    req: Request,
    deploymentAssessments: DeploymentAssessmentSummary[],
  ): Promise<void> {
    this.auditSearchEvent(
      req,
      deploymentAssessments.map((deploymentAssessment) => ({ Id: deploymentAssessment.id })),
    )
  }

  async onViewDeploymentAssessment(req: Request, deploymentAssessment: DeploymentAssessmentDoc): Promise<void> {
    this.auditGenericEvent(req, deploymentAssessment.id)
  }

  async onCommentOnDeploymentAssessment(req: Request, response: ResponseInterface): Promise<void> {
    this.auditGenericEvent(req, `${response._id}`)
  }

  async onNotifyReviewers(req: Request, reviewId: string): Promise<void> {
    this.auditGenericEvent(req, reviewId)
  }

  async onRegistryImagePulled(req: Request, registryImage: string): Promise<void> {
    this.auditGenericEvent(req, registryImage)
  }

  async onRegistryImagePushed(req: Request, registryImage: string): Promise<void> {
    this.auditGenericEvent(req, registryImage)
  }

  async onRegistryImageDeleted(req: Request, registryImage: string): Promise<void> {
    this.auditGenericEvent(req, registryImage)
  }

  async onCreateWebhook(req: Request, webhook: WebhookDoc): Promise<void> {
    this.auditGenericEvent(req, webhook.id)
  }

  async onViewWebhooks(req: Request, webhooks: WebhookDoc[]): Promise<void> {
    this.auditMultipleViewEvent(
      req,
      webhooks.map((webhook) => ({ Id: webhook.id })),
      'webhook',
    )
  }

  async onUpdateWebhook(req: Request, webhook: WebhookDoc): Promise<void> {
    this.auditGenericEvent(req, webhook.id)
  }

  async onDeleteWebhook(req: Request, webhook: WebhookDoc): Promise<void> {
    this.auditGenericEvent(req, webhook.id)
  }

  async onError(req: Request, error: BailoError): Promise<void> {
    if (!req.audit) {
      log.warn({ url: req.url }, 'Unable to audit')
      return
    }
    const eventInfo: ErrorEventInfo = {
      Object: { Name: req.audit.resourceKind },
      Outcome: { Success: false, Description: `${error.message} - ${JSON.stringify(error.context)}` },
    }
    const updateEventInfo: UpdateErrorEventInfo = {
      After: {
        Object: eventInfo.Object,
      },
      Outcome: eventInfo.Outcome,
    }
    let eventDetail: EventDetail
    switch (req.audit.auditKind) {
      case AuditKind.Create:
        eventDetail = { TypeId: req.audit.typeId, Create: eventInfo }
        break
      case AuditKind.View:
        eventDetail = { TypeId: req.audit.typeId, View: eventInfo }
        break
      case AuditKind.Delete:
        eventDetail = { TypeId: req.audit.typeId, Delete: eventInfo }
        break
      case AuditKind.Update:
        eventDetail = { TypeId: req.audit.typeId, Update: updateEventInfo }
        break
      case AuditKind.Search: {
        eventDetail = {
          TypeId: req.audit.typeId,
          Search: {
            ...this.getSearchDescriptionAndQuery(req),
            Outcome: { Success: false, Description: `${error.message} - ${JSON.stringify(error.context)}` },
          },
        }
        break
      }
      case AuditKind.Download: {
        eventDetail = {
          TypeId: req.audit.typeId,
          Export: {
            Outcome: { Success: false, Description: `${error.message} - ${JSON.stringify(error.context)}` },
          },
        }
        break
      }
      case AuditKind.CreateImport: {
        eventDetail = {
          TypeId: req.audit.typeId,
          Import: {
            Outcome: { Success: false, Description: `${error.message} - ${JSON.stringify(error.context)}` },
          },
        }
        break
      }
      default:
        log.error(
          {
            auditKind: req.audit.auditKind,
            typeId: req.audit.typeId,
            url: req.originalUrl,
          },
          'Unable to create Event Detail for an error event.',
        )
        return
    }
    this.generateEvent(req, eventDetail)
  }

  async generateEvent(req: Request, eventDetail: EventDetail): Promise<void> {
    const event: StroomEventObject = {
      EventTime: { TimeCreated: new Date().toISOString() },
      EventSource: {
        System: { Name: 'bailo', Environment: config.stroom.environment },
        Generator: config.stroom.generator,
        Device: { IPAddress: this.hostIP },
        User: { Id: req.user.dn },
      },
      EventDetail: eventDetail,
    }
    if (config.stroom.sendEvents) {
      await saveEvent(event)
    } else {
      log.info(
        { stroomConfig: config.stroom, event },
        'STROOM is not enabled. The audit event will not be saved and sent to STROOM',
      )
    }
  }

  auditGenericEvent(req: Request, Id: string): void {
    const eventInfo: EventObject = {
      Object: {
        Id,
        Name: req.audit.resourceKind,
        Description: req.audit.description,
      },
    }
    let eventDetail: EventDetail
    switch (req.audit.auditKind) {
      case AuditKind.Create:
        eventDetail = { TypeId: req.audit.typeId, Create: eventInfo }
        break
      case AuditKind.View:
        eventDetail = { TypeId: req.audit.typeId, View: eventInfo }
        break
      case AuditKind.Delete:
        eventDetail = { TypeId: req.audit.typeId, Delete: eventInfo }
        break
      case AuditKind.Update:
        eventDetail = { TypeId: req.audit.typeId, Update: { After: eventInfo } }
        break
      case AuditKind.Download:
        log.error(
          {
            auditKind: req.audit.auditKind,
            typeId: req.audit.typeId,
            eventInfo: eventInfo,
          },
          'Incorrect method called for a Download Event.',
        )
        return
      case AuditKind.Search: {
        log.error(
          {
            auditKind: req.audit.auditKind,
            typeId: req.audit.typeId,
            eventInfo: eventInfo,
          },
          'Incorrect method called for a Search Event.',
        )
        return
      }
      default:
        log.error(
          {
            auditKind: req.audit.auditKind,
            typeId: req.audit.typeId,
            eventInfo: eventInfo,
          },
          'Unable to create Event Detail.',
        )
        return
    }
    this.generateEvent(req, eventDetail)
  }

  auditFileEvent(req: Request, files: FileInterfaceDoc[] | FileInterface[]): void {
    let eventDetail: EventDetail
    switch (req.audit.auditKind) {
      case AuditKind.Create: {
        const file = files.at(0)
        if (!file) {
          log.error(
            {
              auditkind: req.audit.auditKind,
              typeId: req.audit.typeId,
              files: files,
            },
            'Missing file',
          )
          return
        }
        eventDetail = {
          TypeId: req.audit.typeId,
          Create: {
            File: {
              Id: this.getReadableFileId(file),
              Name: req.audit.resourceKind,
              Description: req.audit.description,
              Path: `${config.s3.buckets.uploads}/${file.path}`,
              Created: file.createdAt,
              Modified: file.updatedAt,
              Size: file.size,
            },
          },
        }
        break
      }
      case AuditKind.Delete: {
        const file = files.at(0)
        if (!file) {
          log.error(
            {
              auditkind: req.audit.auditKind,
              typeId: req.audit.typeId,
              files: files,
            },
            'Missing file',
          )
          return
        }
        eventDetail = {
          TypeId: req.audit.typeId,
          Delete: {
            File: {
              Id: this.getReadableFileId(file),
              Name: req.audit.resourceKind,
              Description: req.audit.description,
              Path: `${config.s3.buckets.uploads}/${file.path}`,
              Created: file.createdAt,
              Modified: file.updatedAt,
              Size: file.size,
            },
          },
        }
        break
      }
      case AuditKind.View: {
        const infos = files.map((file) => ({
          Id: this.getReadableFileId(file),
          Name: req.audit.resourceKind,
          Description: req.audit.description,
          Path: `${config.s3.buckets.uploads}/${file.path}`,
          Created: file.createdAt,
          Modified: file.updatedAt,
          Size: file.size,
        }))
        eventDetail = { TypeId: req.audit.typeId, View: { File: infos } }
        break
      }
      case AuditKind.Download: {
        const file = files.at(0)
        if (!file) {
          log.error(
            {
              auditkind: req.audit.auditKind,
              typeId: req.audit.typeId,
              files: files,
            },
            'Missing file',
          )
          return
        }
        eventDetail = {
          TypeId: req.audit.typeId,
          Export: {
            Source: {
              File: {
                Id: this.getReadableFileId(file),
                Name: req.audit.resourceKind,
                Description: req.audit.description,
                Path: `${config.s3.buckets.uploads}/${file.path}`,
                Created: file.createdAt,
                Modified: file.updatedAt,
                Size: file.size,
              },
            },
          },
        }
        break
      }
      default:
        log.error(
          {
            auditkind: req.audit.auditKind,
            typeId: req.audit.typeId,
            files: files,
          },
          'Unable to create Event Detail',
        )
        return
    }
    this.generateEvent(req, eventDetail)
  }

  auditMultipleViewEvent(req: Request, ids: Array<{ Id: string }>, name: string): void {
    if (req.audit.auditKind !== AuditKind.View) {
      log.error(
        {
          auditkind: req.audit.auditKind,
          typeId: req.audit.typeId,
        },
        `View Multiple Event method incorrectly called for ${req.audit.auditKind} Event`,
      )
      return
    }
    if (ids.length === 0) {
      this.generateEvent(req, {
        TypeId: req.audit.typeId,
        Description: 'No items viewed',
        View: { Object: { Id: null } },
      })
      return
    }
    const infos = ids.map((info) => ({
      Id: info.Id,
      Name: name,
      Description: req.audit.description,
    }))
    this.generateEvent(req, { TypeId: req.audit.typeId, View: { Object: infos } })
  }

  auditSearchEvent(req: Request, ids: Array<{ Id: string }>): void {
    const eventDetail: SearchEventDetail = {
      TypeId: req.audit.typeId,
      Search: {
        ...this.getSearchDescriptionAndQuery(req),
        TotalResults: ids.length,
        ...(ids.length > 0 && {
          Results: { SearchResult: ids },
        }),
      },
    }
    this.generateEvent(req, eventDetail)
  }

  getSearchDescriptionAndQuery(req: Request): SearchEventVariantPartial {
    if (req.audit.auditKind !== AuditKind.Search) {
      log.error(
        {
          auditKind: req.audit.auditKind,
          typeId: req.audit.typeId,
        },
        `Search Event method incorrectly called for ${req.audit.auditKind} Event`,
      )
    }
    const searchTerms: SearchTerm[] = []
    for (const query in req.query) {
      const requestQuery = req.query[query]

      if (Array.isArray(requestQuery)) {
        for (const q of requestQuery) {
          if (typeof q === 'string') {
            searchTerms.push({
              Name: query,
              Condition: 'Contains',
              Value: q,
            })
          }
        }
      } else if (typeof requestQuery === 'string') {
        searchTerms.push({
          Name: query,
          Condition: 'Equals',
          Value: requestQuery,
        })
      }
    }

    if (searchTerms.length > 0) {
      return {
        Description: req.audit.description,
        Query: {
          Advanced: { And: { Term: searchTerms } },
        },
      }
    }

    return {
      Description: req.audit.description,
      Query: {
        Raw: `All ${req.audit.resourceKind}s`,
      },
    }
  }

  auditImportEvent(
    req: Request,
    sourceId: string,
    exporter: string,
    mirroredModelId: string,
    importResult: MongoDocumentMirrorInformation | FileMirrorInformation | ImageMirrorInformation,
  ): void {
    const eventDetail: ImportEventDetail = {
      TypeId: req.audit.typeId,
      Import: {
        Source: {
          Object: { Id: sourceId, Description: 'Model from Source Bailo.' },
          User: { Id: exporter, Description: 'User on Source Bailo.' },
        },
        Destination: {
          Object: { Id: mirroredModelId, Description: 'Mirrored model on Destination Bailo.' },
        },
        Data: isMongoDocumentMirrorInformation(importResult)
          ? [
              {
                '@Name': 'Model card versions',
                '@Value': importResult.modelCardVersions.toString(),
              },
              {
                '@Name': 'Release semvers',
                '@Value': importResult.releaseSemvers.toString(),
              },
              {
                '@Name': 'File IDs',
                '@Value': importResult.fileIds.toString(),
              },
            ]
          : isFileMirrorInformation(importResult)
            ? [
                {
                  '@Name': 'File paths',
                  '@Value': importResult.newPath.toString(),
                },
              ]
            : [
                {
                  '@Name': 'Image Name',
                  '@Value': importResult.image.imageName.toString(),
                },
                {
                  '@Name': 'Image Tag',
                  '@Value': importResult.image.imageTag.toString(),
                },
              ],
      },
    }
    this.generateEvent(req, eventDetail)
  }

  getHostDeviceIP(): string[] {
    const addresses: string[] = []
    const interfaces = os.networkInterfaces()
    for (const k in interfaces) {
      const int = interfaces[k]
      if (!int) {
        continue
      }
      for (const k2 in int) {
        const address = int[k2]
        if (address.family === 'IPv4' && !address.internal) {
          addresses.push(address.address)
        }
      }
    }
    return addresses
  }
}
