import { type Request } from 'express'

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
import { type TokenDoc } from '../../models/Token.js'
import { type WebhookDoc } from '../../models/Webhook.js'
import { type DeploymentAssessmentSummary } from '../../services/deploymentAssessment.js'
import { type BailoError } from '../../types/error.js'
import { type EntrySearchResult, type MirrorInformation, type ModelImages } from '../../types/types.js'
import { BaseAuditConnector } from './Base.js'

export class SillyAuditConnector extends BaseAuditConnector {
  constructor() {
    super()
  }

  async onCreateModel(_req: Request, _model: ModelDoc) {}
  async onViewModel(_req: Request, _model: ModelDoc) {}
  async onSearchModel(_req: Request, _models: EntrySearchResult[]) {}
  async onUpdateModel(_req: Request, _model: ModelDoc) {}
  async onDeleteModel(_req: Request, _model: ModelDoc) {}
  async onCreateModelCard(_req: Request, _model: ModelDoc, _modelCard: ModelCardInterface) {}
  async onViewModelCard(_req: Request, _modelId: string, _modelCard: ModelCardInterface) {}
  async onViewModelCardRevisions(_req: Request, _modelId: string, _modelCards: ModelCardInterface[]) {}
  async onUpdateModelCard(_req: Request, _modelId: string, _modelCard: ModelCardInterface) {}
  async onImportModelCardText(_req: Request, _modelId: string) {}
  async onCreateFile(_req: Request, _file: FileInterfaceDoc) {}
  async onViewFile(_req: Request, _file: FileInterfaceDoc) {}
  async onViewFiles(_req: Request, _modelId: string, _files: FileInterface[]) {}
  async onUpdateFile(_req: Request, _modelId: string, _fileId: string) {}
  async onDeleteFile(_req: Request, _file: FileWithScanResultsAggregate) {}
  async onCreateRelease(_req: Request, _release: ReleaseDoc) {}
  async onViewRelease(_req: Request, _release: ReleaseDoc) {}
  async onViewReleases(_req: Request, _releases: ReleaseDoc[]) {}
  async onUpdateRelease(_req: Request, _release: ReleaseDoc) {}
  async onDeleteRelease(_req: Request, _release: ReleaseDoc) {}
  async onCreateReviewResponse(_req: Request, _response: ResponseInterface) {}
  async onCreateCommentResponse(_req: Request, _responseInterface: ResponseInterface) {}
  async onViewResponses(_req: Request, _responseInters: ResponseInterface[]) {}
  async onUpdateResponse(_req: Request, _responseId: string) {}
  async onUpdateResponseReaction(_req: Request, _responseId: string, _kind: ReactionKindKeys) {}
  async onCreateUserToken(_req: Request, _token: TokenDoc) {}
  async onViewUserTokens(_req: Request, _tokens: TokenDoc[]) {}
  async onDeleteUserToken(_req: Request, _token: TokenDoc) {}
  async onCreateAccessRequest(_req: Request, _accessRequest: AccessRequestDoc) {}
  async onViewAccessRequest(_req: Request, _accessRequest: AccessRequestDoc) {}
  async onViewAccessRequests(_req: Request, _accessRequests: AccessRequestDoc[]) {}
  async onUpdateAccessRequest(_req: Request, _accessRequest: AccessRequestDoc) {}
  async onDeleteAccessRequest(_req: Request, _accessRequest: AccessRequestDoc) {}
  async onSearchReviews(_req: Request, _reviews: (ReviewInterface & { model: ModelInterface })[]) {}
  async onCreateSchema(_req: Request, _schema: SchemaInterface) {}
  async onViewSchema(_req: Request, _schema: SchemaInterface) {}
  async onSearchSchemas(_req: Request, _schemas: SchemaInterface[]) {}
  async onUpdateSchema(_req: Request, _schema: SchemaDoc) {}
  async onDeleteSchema(_req: Request, _schema: SchemaDoc) {}
  async onCreateSchemaMigration(_req: Request, _schemaMigration: SchemaMigrationInterface) {}
  async onViewSchemaMigration(_req: Request, _schemaMigration: SchemaMigrationInterface) {}
  async onViewSchemaMigrations(_req: Request, _schemaMigrations: SchemaMigrationInterface[]) {}
  async onUpdateSchemaMigration(_req: Request, _schemaMigration: SchemaMigrationInterface) {}
  async onCreateInference(_req: Request, _inferences: InferenceDoc) {}
  async onViewInference(_req: Request, _inferences: InferenceDoc) {}
  async onViewInferences(_req: Request, _inferences: InferenceDoc[]) {}
  async onUpdateInference(_req: Request, _inferences: InferenceDoc) {}
  async onDeleteInference(_req: Request, _inferences: InferenceDoc) {}
  async onViewScanners(_req: Request) {}
  async onViewModelImages(_req: Request, _modelId: string, _images: ModelImages) {}
  async onViewModelImage(_req: Request, _modelId: string, _name: string, _tag: string) {}
  async onUpdateImage(_req: Request, _modelId: string, _image: ImageTagRef) {}
  async onDeleteImage(_req: Request, _modelId: string, _image: ImageTagRef) {}
  async onCreateS3Export(_req: Request, _modelId: string, _semvers?: string[]) {}
  async onCreateImport(
    _req: Request,
    _mirroredModel: ModelInterface,
    _sourceModelId: string,
    _exporter: string,
    _importResult: MirrorInformation,
  ) {}
  async onCreateReviewRole(_req: Request, _reviewRole: ReviewRoleDoc) {}
  async onViewReviewRoles(_req: Request, _reviewRole: ReviewRoleDoc[]) {}
  async onUpdateReviewRole(_req: Request, _reviewRole: ReviewRoleDoc) {}
  async onDeleteReviewRole(_req: Request, _reviewRole: ReviewRoleDoc) {}
  async onViewMetric(_req: Request): Promise<void> {}
  async onViewServiceStatus(_req: Request): Promise<void> {}
  async onCreateReview(_req: Request, _modelId: string) {}
  async onCreateDeploymentAssessment(_req: Request, _deploymentAssessment: DeploymentAssessmentDoc) {}
  async onUpdateDeploymentAssessment(_req: Request, _deploymentAssessment: DeploymentAssessmentDoc) {}
  async onDeleteDeploymentAssessment(_req: Request, _deploymentAssessment: DeploymentAssessmentDoc): Promise<void> {}
  async onSearchDeploymentAssessments(_req: Request, _deploymentAssessments: DeploymentAssessmentSummary[]) {}
  async onViewDeploymentAssessment(_req: Request, _deploymentAssessment: DeploymentAssessmentDoc): Promise<void> {}
  async onCommentOnDeploymentAssessment(_req: Request, _response: ResponseInterface): Promise<void> {}
  async onNotifyReviewers(_req: Request, _reviewId: string): Promise<void> {}
  async onRegistryImagePulled(_req: Request, _registryImage: string): Promise<void> {}
  async onRegistryImagePushed(_req: Request, _registryImage: string): Promise<void> {}
  async onRegistryImageDeleted(_req: Request, _registryImage: string): Promise<void> {}
  async onCreateWebhook(_req: Request, _webhook: WebhookDoc): Promise<void> {}
  async onViewWebhooks(_req: Request, _webhooks: WebhookDoc[]): Promise<void> {}
  async onUpdateWebhook(_req: Request, _webhook: WebhookDoc): Promise<void> {}
  async onDeleteWebhook(_req: Request, _webhook: WebhookDoc): Promise<void> {}
  async onError(_req: Request, _error: BailoError): Promise<void> {}
}
