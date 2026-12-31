import { artefactScanServiceCheck } from '../../clients/artefactScan.js'
import { clamAvServiceCheck } from '../../clients/clamAv.js'
import { cognitoServiceCheck } from '../../clients/cognito.js'
import { inferenceServiceCheck } from '../../clients/inferencing.js'
import { kmsServiceCheck } from '../../clients/kms.js'
import { llmServiceCheck } from '../../clients/llm.js'
import { getApiVersion } from '../../clients/registry.js'
import { s3RegistryServiceCheck, s3UploadsServiceCheck } from '../../clients/s3.js'
import { stroomServiceCheck } from '../../clients/stroom.js'
import { issueAccessToken } from '../../routes/v1/registryAuth.js'
import { type ServiceCheck } from '../../types/types.js'
import { mongoServiceCheck } from '../../utils/database.js'
import { emailServiceCheck } from '../smtp/smtp.js'

// Kept here rather than in the registry client, as issuing a token from the client creates an import cycle
const registryServiceCheck: ServiceCheck = {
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

/** Checks for the services Bailo connects to. Add new built-in checks here. */
export const builtInChecks: ServiceCheck[] = [
  mongoServiceCheck,
  s3UploadsServiceCheck,
  s3RegistryServiceCheck,
  registryServiceCheck,
  emailServiceCheck,
  clamAvServiceCheck,
  artefactScanServiceCheck,
  cognitoServiceCheck,
  stroomServiceCheck,
  llmServiceCheck,
  inferenceServiceCheck,
  kmsServiceCheck,
]
