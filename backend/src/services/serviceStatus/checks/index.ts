import { type ServiceCheck } from '../../../types/types.js'
import { mongoCheck } from './database.js'
import { emailCheck } from './email.js'
import { inferenceCheck, kmsCheck, llmCheck } from './integrations.js'
import { registryCheck } from './registry.js'
import { s3RegistryCheck, s3UploadsCheck } from './storage.js'

/** Checks for services that are not tied to a connector. Add new built-in checks here. */
export const builtInChecks: ServiceCheck[] = [
  mongoCheck,
  s3UploadsCheck,
  s3RegistryCheck,
  registryCheck,
  emailCheck,
  llmCheck,
  inferenceCheck,
  kmsCheck,
]
