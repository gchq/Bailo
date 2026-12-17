import traverse from 'json-schema-traverse'
import { type Schema as JsonSchema, Validator } from 'jsonschema'
import _ from 'lodash'
import NodeCache from 'node-cache'

import { SchemaAction } from '../connectors/authorisation/actions.js'
import authorisation from '../connectors/authorisation/index.js'
import ModelModel, { type CollaboratorEntry, EntryKind, type EntryKindKeys } from '../models/Model.js'
import ReviewRoleModel from '../models/ReviewRole.js'
import SchemaModel, { type SchemaDoc, type SchemaInterface } from '../models/Schema.js'
import { type UserInterface } from '../models/User.js'
import { SchemaKind, type SchemaKindKeys } from '../types/enums.js'
import config from '../utils/config.js'
import { BadReq, Forbidden, NotFound } from '../utils/error.js'
import { handleDuplicateKeys } from '../utils/mongo.js'
import log from './log.js'
import { addReviewsForNewRole } from './review.js'

const jsonSchemaValidator = new Validator()
const schemaCacheTtlSeconds = 60 * 60 // 1 hour
const schemaCache = new NodeCache({ stdTTL: schemaCacheTtlSeconds })
export interface DefaultSchema {
  /** Name of the schema that appears */
  name: string
  /** Unique identifier for the schema */
  id: string
  /** Description of the schemas functions */
  description: string
  /** The file to mount the contents of each schema eg. `require('../src/scripts/example_schemas/minimal_model_schema.json')` */
  jsonSchema: JsonSchema
  /** Roles required to review  */
  reviewRoles?: string[]
}

function deleteCacheKeys(schemaId: string) {
  schemaCache.del(schemaCache.keys().filter((key) => JSON.parse(key).schemaId === schemaId))
}

export async function searchSchemas(
  kind?: SchemaKindKeys,
  hidden?: boolean,
  reviewRoles?: string,
  ids?: string[],
): Promise<SchemaDoc[]> {
  const schemas = await SchemaModel.find({
    ...(kind && { kind }),
    ...(hidden != undefined && { hidden }),
    ...(reviewRoles && { reviewRoles }),
    ...(ids && { id: ids }),
  }).sort({ createdAt: -1 })

  return schemas.map((schema) => {
    if (schema.kind === SchemaKind.DeploymentAssessment) {
      schema.jsonSchema = addMandatoryDeploymentAssessmentSections(schema.jsonSchema)
    }
    return schema
  })
}

/** Adds the hard-coded Model Overview and Deployment Sign-Off sections the application relies on, merging them with any matching sections in the schema. */
function addMandatoryDeploymentAssessmentSections(jsonSchema: JsonSchema) {
  const requiredProperties = Array.isArray((jsonSchema as any).required)
    ? ((jsonSchema as any).required as string[])
    : []

  const existingModelOverviewRequired: string[] = Array.isArray((jsonSchema as any).properties?.modelOverview?.required)
    ? (((jsonSchema as any).properties!.modelOverview as any).required as string[])
    : []

  const mergedModelOverviewRequired = Array.from(new Set<string>(['modelIds', ...existingModelOverviewRequired]))

  const existingSignOffRequired: string[] = Array.isArray((jsonSchema as any).properties?.signOff?.required)
    ? (((jsonSchema as any).properties!.signOff as any).required as string[])
    : []

  const mergedSignOffRequired = Array.from(new Set<string>(['riskOwners', ...existingSignOffRequired]))

  return {
    ...structuredClone(jsonSchema),
    properties: {
      ...((jsonSchema as any).properties ?? {}),
      modelOverview: {
        title: 'Model Overview',
        type: 'object',
        properties: {
          modelIds: {
            title: 'List all models assigned to this Deployment Assessment',
            type: 'array',
            items: {
              type: 'string',
              minLength: 1,
            },
            minItems: 1,
            uniqueItems: true,
            widget: 'modelSelector',
          },
          ...(((jsonSchema as any).properties?.modelOverview?.properties as object) ?? {}),
        },
        required: mergedModelOverviewRequired,
        additionalProperties: false,
      },
      signOff: {
        title: 'Deployment Sign-Off',
        type: 'object',
        properties: {
          riskOwners: {
            title: 'Who is the Deployment Risk Owner attached to this Deployment Assessment?',
            type: 'array',
            items: {
              type: 'string',
              minLength: 1,
            },
            minItems: 1,
            maxItems: 1,
            uniqueItems: true,
            widget: 'entitySelector',
          },
          ...(((jsonSchema as any).properties?.signOff?.properties as object) ?? {}),
        },
        required: mergedSignOffRequired,
        additionalProperties: false,
      },
    },
    required: [
      'signOff',
      'modelOverview',
      ...requiredProperties.filter((property) => !['signOff', 'modelOverview'].includes(property)),
    ],
  }
}

export async function getSchemaById(schemaId: string, modelState?: string): Promise<SchemaInterface> {
  const cachedSchema = schemaCache.get<SchemaInterface>(JSON.stringify({ schemaId, modelState }))
  if (cachedSchema) {
    return cachedSchema
  }

  const schema = await SchemaModel.findOne({
    id: schemaId,
  })

  if (!schema) {
    throw NotFound(`The requested schema was not found.`, { schemaId })
  }

  schema.jsonSchema = enforceModelStateFields(schema.jsonSchema, modelState)

  const schemaObject = schema.toObject()
  schemaObject.jsonSchema = structuredClone(schema.jsonSchema)

  if (schema.kind === SchemaKind.DeploymentAssessment) {
    schemaObject.jsonSchema = addMandatoryDeploymentAssessmentSections(schemaObject.jsonSchema)
  }

  schemaCache.set(JSON.stringify({ schemaId, modelState }), schemaObject)
  return schemaObject
}

export async function getRawSchemaById(schemaId: string): Promise<SchemaInterface> {
  const schema = await SchemaModel.findOne({
    id: schemaId,
  })

  if (!schema) {
    throw NotFound(`The requested schema was not found.`, { schemaId })
  }

  return schema
}

function addToParentRequired(
  pointer: string,
  modifiedSchemas: WeakSet<object>,
  parentKeyword?: string,
  parentSchema?: traverse.SchemaObject,
) {
  if (parentKeyword === 'properties' && parentSchema) {
    const propertyName = pointer.replace(/~1/g, '/').replace(/~0/g, '~').split('/').pop()

    if (!parentSchema.required) {
      parentSchema.required = []
    }

    if (!parentSchema.required.includes(propertyName)) {
      parentSchema.required.push(propertyName)
      modifiedSchemas.add(parentSchema)
    }
  }
}

function addUniqueStates(root: traverse.SchemaObject, states: string[]) {
  const validStates = new Set(config.ui.modelDetails.states)
  root.stateList = Array.from(new Set([...(root.stateList ?? []), ...states.filter((state) => validStates.has(state))]))
}

function enforceModelStateFields(schema: object, targetState?: string) {
  const validStates = config.ui.modelDetails.states
  if (targetState && !validStates.includes(targetState)) {
    throw BadReq('The value for modelState is not a valid model state', { validStates, modelState: targetState })
  }
  const jsonSchema = structuredClone(schema)
  const modifiedSchemas = new WeakSet<object>()

  // Post-order traversal
  traverse(jsonSchema, {
    allKeys: true,
    cb: {
      post: (subschema, pointer, root, _parentPointer, parentKeyword, parentSchema) => {
        if (!subschema || typeof subschema !== 'object') {
          return
        }

        if (Array.isArray(subschema.requiredByModelStates)) {
          if (subschema.requiredByModelStates.includes(targetState)) {
            addToParentRequired(pointer, modifiedSchemas, parentKeyword, parentSchema)
          }
          addUniqueStates(root, subschema.requiredByModelStates)
        }

        if (modifiedSchemas.has(subschema)) {
          addToParentRequired(pointer, modifiedSchemas, parentKeyword, parentSchema)
        }
      },
    },
  })

  return jsonSchema
}

export async function deleteSchemaById(user: UserInterface, schemaId: string): Promise<SchemaDoc> {
  const schema = await SchemaModel.findOne({
    id: schemaId,
  })

  if (!schema) {
    throw NotFound(`The requested schema was not found.`, { schemaId })
  }

  const auth = await authorisation.schema(user, schema, SchemaAction.Delete)
  if (!auth.success) {
    throw Forbidden(auth.info, {
      userDn: user.dn,
      schemaId: schema.id,
    })
  }

  await schema.deleteOne()

  deleteCacheKeys(schemaId)

  return schema
}

export async function createSchema(user: UserInterface, schema: Partial<SchemaInterface>, overwrite = false) {
  const schemaDoc = new SchemaModel(schema)

  const auth = await authorisation.schema(user, schemaDoc, SchemaAction.Create)
  if (!auth.success) {
    throw Forbidden(auth.info, {
      userDn: user.dn,
      schemaId: schemaDoc.id,
    })
  }

  if (overwrite) {
    await SchemaModel.replaceOne({ id: schema.id }, { ...schema, deleted: false }, { upsert: true })
    const replaced = await SchemaModel.findOne({ id: schema.id })
    if (!replaced) {
      throw NotFound('The schema could not be found after upsert.', { schemaId: schema.id })
    }
    return replaced
  }

  try {
    return await schemaDoc.save()
  } catch (error) {
    handleDuplicateKeys(error)
    throw error
  }
}

export type UpdateSchemaParams = Partial<
  Pick<SchemaInterface, 'active' | 'hidden' | 'name' | 'description' | 'reviewRoles' | 'jsonSchema'>
>

export async function updateSchema(user: UserInterface, schemaId: string, diff: UpdateSchemaParams) {
  const schema = await SchemaModel.findOne({
    id: schemaId,
  })

  if (!schema) {
    throw NotFound(`The requested schema was not found.`, { schemaId })
  }

  const auth = await authorisation.schema(user, schema, SchemaAction.Update)
  if (!auth.success) {
    throw Forbidden(auth.info, {
      userDn: user.dn,
      schemaId: schema.id,
    })
  }

  // Check if any review roles have been removed
  let removedRoles: string[] = []
  if (diff.reviewRoles) {
    removedRoles = schema.reviewRoles.filter((role) => !diff.reviewRoles?.includes(role))
  }

  Object.assign(schema, diff)
  await schema.save()

  deleteCacheKeys(schemaId)

  if (diff.reviewRoles) {
    const models = await ModelModel.find({ 'card.schemaId': schemaId })
    const reviewRoles = await ReviewRoleModel.find({ shortName: { $in: diff.reviewRoles } })
    const roleMap = new Map(reviewRoles.map((role) => [role.shortName, role]))
    for (const model of models) {
      // Remove any roles from model collaborators that have been removed from the schema
      for (const collaborator of model.collaborators) {
        collaborator.roles = collaborator.roles.filter((role) => !removedRoles.includes(role))
      }
      // Update add users/roles based on new defaultEntities
      const updatedCollaborators: CollaboratorEntry[] = [...model.collaborators]
      for (const reviewRoleDiff of diff.reviewRoles) {
        const reviewRole = roleMap.get(reviewRoleDiff)
        if (reviewRole) {
          addReviewsForNewRole(user, reviewRole.toObject(), model)
        }
        if (reviewRole && reviewRole.defaultEntities) {
          for (const defaultEntity of reviewRole.defaultEntities) {
            const existingUser = model.collaborators.find((collaborator) => collaborator.entity === defaultEntity)
            if (existingUser) {
              const existingIndex = updatedCollaborators.findIndex(
                (collaborator) => collaborator.entity === defaultEntity,
              )
              if (existingIndex > -1) {
                updatedCollaborators[existingIndex] = {
                  entity: defaultEntity,
                  roles: [...new Set([...updatedCollaborators[existingIndex].roles, reviewRole.shortName])],
                }
              } else {
                updatedCollaborators.push({
                  entity: defaultEntity,
                  roles: [...new Set([...existingUser.roles, reviewRole.shortName])],
                })
              }
            } else {
              const existingIndex = updatedCollaborators.findIndex(
                (collaborator) => collaborator.entity === defaultEntity,
              )
              if (existingIndex > -1) {
                updatedCollaborators[existingIndex] = {
                  entity: defaultEntity,
                  roles: [...new Set([...updatedCollaborators[existingIndex].roles, reviewRole.shortName])],
                }
              } else {
                updatedCollaborators.push({ entity: defaultEntity, roles: [reviewRole.shortName] })
              }
            }
          }
        }
      }
      model.collaborators = updatedCollaborators
      await model.save()
    }
  }

  return schema
}

async function addSchemas(schemas: DefaultSchema[], kind: SchemaKindKeys) {
  for (const schema of schemas) {
    log.info({ name: schema.name, reference: schema.id }, `Ensuring schema ${schema.id} exists`)
    await SchemaModel.replaceOne(
      { id: schema.id },
      { ...schema, kind, active: true, hidden: false, deleted: false },
      { upsert: true },
    )
  }
}

export async function addDefaultSchemas() {
  await addSchemas(config.defaultSchemas.modelCards, SchemaKind.Model)
  await addSchemas(config.defaultSchemas.dataCards, SchemaKind.DataCard)
  await addSchemas(config.defaultSchemas.accessRequests, SchemaKind.AccessRequest)
  await addSchemas(config.defaultSchemas.deploymentAssessments, SchemaKind.DeploymentAssessment)
}

function makeSchemaOptional(jsonSchema: JsonSchema) {
  const optionalSchema = structuredClone(jsonSchema)
  const requiredForDraft = new WeakSet<object>()
  traverse(optionalSchema, {
    allKeys: true,
    cb: (subschema) => {
      if (subschema && typeof subschema === 'object') {
        delete subschema.required
        delete subschema.minItems
      }
    },
  })
  traverse(optionalSchema, {
    allKeys: true,
    cb: {
      post: (subschema, pointer, _root, _parentPointer, parentKeyword, parentSchema) => {
        if (!subschema || typeof subschema !== 'object') {
          return
        }

        if (subschema.requiredForDraft === true || requiredForDraft.has(subschema)) {
          addToParentRequired(pointer, requiredForDraft, parentKeyword, parentSchema)
        }
      },
    },
  })
  return optionalSchema
}

interface ValidateContentAgainstSchemaOptions {
  modelState?: string
  draft?: boolean
}

export async function validateContentAgainstSchema(
  schemaId: string,
  content: unknown,
  options: ValidateContentAgainstSchemaOptions = {},
) {
  const schema = await getSchemaById(schemaId, options.modelState)
  const jsonSchema = options.draft ? makeSchemaOptional(schema.jsonSchema) : schema.jsonSchema
  const result = jsonSchemaValidator.validate(content, jsonSchema, {
    required: true,
  })
  return {
    valid: result.valid,
    errors: result.errors,
  }
}

export function getSchemaKindForEntryKind(entryKind: EntryKindKeys): SchemaKindKeys {
  switch (entryKind) {
    case EntryKind.Model:
    case EntryKind.MirroredModel:
    case EntryKind.UntrustedModel:
      return SchemaKind.Model
    case EntryKind.DataCard:
    case EntryKind.MirroredDataCard:
      return SchemaKind.DataCard
    default:
      throw BadReq('Unable to determine the schema kind for this entry kind.', { entryKind })
  }
}

export function checkSchemaKind(schema: Pick<SchemaInterface, 'id' | 'kind'>, expectedKind: SchemaKindKeys) {
  if (schema.kind !== expectedKind) {
    throw BadReq('The schema kind does not match the expected kind.', {
      schemaId: schema.id,
      expectedKind,
      schemaKind: schema.kind,
    })
  }
}
