import NodeClam from 'clamscan'

import { type ServiceCheck } from '../types/types.js'
import config from '../utils/config.js'

export async function pingClamAv() {
  const clam = await new NodeClam().init({ clamdscan: config.artefactScanning.clamdscan })
  const socket = await clam.ping()
  socket.end()
}

export const clamAvServiceCheck = {
  id: 'clamav',
  name: 'ClamAV',
  category: 'Artefact scanning',
  isEnabled: () => config.connectors.artefactScanners.kinds.includes('clamAV'),
  check: pingClamAv,
} satisfies ServiceCheck
