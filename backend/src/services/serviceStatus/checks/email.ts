import { type ServiceCheck } from '../../../types/types.js'
import config from '../../../utils/config.js'
import { verifyTransporter } from '../../smtp/smtp.js'

export const emailCheck: ServiceCheck = {
  id: 'email',
  name: 'Email',
  category: 'Notifications',
  isEnabled: () => config.smtp.enabled,
  check: verifyTransporter,
}
