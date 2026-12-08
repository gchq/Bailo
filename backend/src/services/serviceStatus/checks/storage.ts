import { checkBucketExists } from '../../../clients/s3.js'
import { type ServiceCheck } from '../../../types/types.js'
import config from '../../../utils/config.js'

export const s3UploadsCheck: ServiceCheck = {
  id: 's3-uploads',
  name: 'Object storage (uploads bucket)',
  category: 'Storage',
  isEnabled: () => true,
  check: (signal) => checkBucketExists(config.s3.buckets.uploads, signal),
}

export const s3RegistryCheck: ServiceCheck = {
  id: 's3-registry',
  name: 'Object storage (registry bucket)',
  category: 'Storage',
  isEnabled: () => true,
  check: (signal) => checkBucketExists(config.s3.buckets.registry, signal),
}
