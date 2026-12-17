import { type QueryFilter } from 'mongoose'

import ModelModel, { type EntryKindKeys, type EntryVisibilityKeys, type ModelInterface } from '../models/Model.js'
import { FUZZY_MATCH_THRESHOLD, toSearchGrams } from '../utils/search.js'

export interface SearchModelsParams {
  kind?: EntryKindKeys[]
  organisations?: string[]
  states?: string[]
  libraries?: string[]
  task?: string
  schemaId?: string
  allowTemplating?: boolean
  visibility?: EntryVisibilityKeys
  /** Entities that must all be collaborators on the entry. */
  collaboratorEntities?: string[]
  /** For each group, at least one of its entities (the group and its members) must be a collaborator. */
  collaboratorGroups?: string[][]
  /** At least one of the entities must be a collaborator, optionally holding one of the roles. */
  collaboratorMatch?: { entities: string[]; roles?: string[] }
  search?: string
  /** Skips the full text pass, so a search term only matches on name, description and tags. */
  titleOnly?: boolean
  sort?: 'createdAt' | 'updatedAt'
}

// Plain exclusions so the same object works as a find() projection and an aggregation $project
const searchProjection = {
  settings: false,
  card: false,
  deleted: false,
  _id: false,
  __v: false,
  deletedBy: false,
  deletedAt: false,
}

function buildModelsQuery(params: SearchModelsParams): QueryFilter<ModelInterface> {
  const query: QueryFilter<ModelInterface> = {}

  if (params.kind?.length) {
    query.kind = { $in: params.kind }
  }

  if (params.organisations?.length) {
    query.organisation = { $in: params.organisations }
  }

  if (params.states?.length) {
    query.state = { $in: params.states }
  }

  const tags = [...(params.libraries ?? []), ...(params.task ? [params.task] : [])]
  if (tags.length) {
    query.tags = { $all: tags }
  }

  if (params.schemaId) {
    query['card.schemaId'] = { $all: [params.schemaId] }
  }

  if (params.allowTemplating) {
    query['settings.allowTemplating'] = true
  }

  if (params.visibility) {
    query.visibility = params.visibility
  }

  if (params.collaboratorEntities?.length) {
    query['collaborators.entity'] = { $all: params.collaboratorEntities }
  }

  if (params.collaboratorGroups?.length) {
    query.$and = params.collaboratorGroups.map((entities) => ({ 'collaborators.entity': { $in: entities } }))
  }

  if (params.collaboratorMatch) {
    query.collaborators = {
      $elemMatch: {
        ...(params.collaboratorMatch.roles?.length && {
          roles: { $elemMatch: { $in: params.collaboratorMatch.roles } },
        }),
        entity: { $in: params.collaboratorMatch.entities },
      },
    }
  }

  return query
}

/**
 * Streams entries matching the filters, so callers only pull the batches they need. A search term is matched in two ways:
 *  - fuzzy: trigram similarity over name, description and tags, so typos and part-words match, ranked best first
 *  - stemmed: the full text index, streamed after the fuzzy matches
 * With titleOnly, the term is instead a case-insensitive name match. Without a term, results are newest first.
 */
export async function* findModelsCursor(params: SearchModelsParams): AsyncGenerator<ModelInterface> {
  const query = buildModelsQuery(params)
  const sortField = params.sort ?? 'updatedAt'

  if (!params.search) {
    yield* ModelModel.find(query, searchProjection)
      .sort({ [sortField]: -1 })
      .lean<ModelInterface>()
      .cursor()
    return
  }

  const queryGrams = toSearchGrams(params.search)
  const escapedSearch = params.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

  // titleOnly is only reachable from the v2 route, to maintain legacy behaviour
  if (params.titleOnly) {
    // shortcut: an unanchored regex scans the filtered set, add a name-only index or grams if it gets slow
    yield* ModelModel.find({ ...query, name: { $regex: escapedSearch, $options: 'i' } }, searchProjection)
      .sort({ [sortField]: -1 })
      .lean<ModelInterface>()
      .cursor()
    return
  }

  const seen = new Set<string>()

  if (queryGrams.length) {
    // Scored, filtered and ranked inside MongoDB, so only the batches the caller reads are sent to Node
    const fuzzyCursor = ModelModel.aggregate<ModelInterface>([
      {
        $match: {
          ...query,
          searchGrams: params.search.trim().length < 3 ? { $regex: escapedSearch, $options: 'i' } : { $in: queryGrams },
        },
      },
      {
        $addFields: {
          searchScore: { $divide: [{ $size: { $setIntersection: ['$searchGrams', queryGrams] } }, queryGrams.length] },
        },
      },
      {
        $match: {
          $or: [{ searchScore: { $gte: FUZZY_MATCH_THRESHOLD } }, { name: { $regex: escapedSearch, $options: 'i' } }],
        },
      },
      // Drop the large fields before sorting so the in-memory sort stays small
      { $project: { ...searchProjection, searchGrams: false } },
      { $sort: { searchScore: -1, [sortField]: -1 } },
      { $unset: 'searchScore' },
    ]).cursor()

    for await (const model of fuzzyCursor) {
      seen.add(model.id)
      yield model
    }
  }

  const fullTextCursor = ModelModel.find({ ...query, $text: { $search: params.search } }, searchProjection)
    .sort({ score: { $meta: 'textScore' } })
    .lean<ModelInterface>()
    .cursor()

  for await (const model of fullTextCursor) {
    if (!seen.has(model.id)) {
      yield model
    }
  }
}
