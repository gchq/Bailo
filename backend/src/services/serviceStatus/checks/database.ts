import { type ServiceCheck } from '../../../types/types.js'
import { pingMongo } from '../../../utils/database.js'

export const mongoCheck: ServiceCheck = {
  id: 'mongo',
  name: 'MongoDB',
  category: 'Database',
  isEnabled: () => true,
  check: pingMongo,
}
