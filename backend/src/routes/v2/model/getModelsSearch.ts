import { z } from '../../../lib/zod.js'
import { registerPath } from '../../../services/specification.js'
import { EntrySearchOptionsWithoutPaginationSchema } from '../../../types/types.js'
import { createGetModelsSearch, getModelsSearchPathSpec } from '../../v3/model/getModelsSearch.js'

const getModelsSearchSchema = z.object({
  query: EntrySearchOptionsWithoutPaginationSchema.transform((query) => ({
    ...query,
    sort: 'updatedAt' as const,
    cursor: 0,
    limit: null,
  })),
})

const getModelsSearchPathSpecV2 = {
  ...getModelsSearchPathSpec,
  schema: getModelsSearchSchema,
}

registerPath({
  ...getModelsSearchPathSpecV2,
  path: '/api/v2/models/search',
  deprecated: true,
})

export const getModelsSearch = createGetModelsSearch(getModelsSearchSchema)
export { getModelsSearchSchema }
