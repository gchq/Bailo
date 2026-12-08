import { getApiVersion } from '../../../clients/registry.js'
import { issueAccessToken } from '../../../routes/v1/registryAuth.js'
import { type ServiceCheck } from '../../../types/types.js'

export const registryCheck: ServiceCheck = {
  id: 'registry',
  name: 'Registry',
  category: 'Storage',
  isEnabled: () => true,
  check: async (signal) => {
    const token = await issueAccessToken({ dn: 'service-status' }, [])
    const apiVersion = await getApiVersion(token, signal)
    return { message: `API version ${apiVersion}` }
  },
}
