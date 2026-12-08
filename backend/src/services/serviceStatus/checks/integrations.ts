import { pingInference } from '../../../clients/inferencing.js'
import { describeKey } from '../../../clients/kms.js'
import { pingLlm } from '../../../clients/llm.js'
import { type ServiceCheck } from '../../../types/types.js'
import config from '../../../utils/config.js'

export const llmCheck: ServiceCheck = {
  id: 'llm',
  name: 'LLM',
  category: 'Integrations',
  isEnabled: () => config.ui.llmImport.enabled,
  check: pingLlm,
}

export const inferenceCheck: ServiceCheck = {
  id: 'inference',
  name: 'Inference',
  category: 'Integrations',
  isEnabled: () => config.ui.inference.enabled,
  check: pingInference,
}

export const kmsCheck: ServiceCheck = {
  id: 'kms',
  name: 'KMS signing key',
  category: 'Integrations',
  isEnabled: () => config.modelMirror.export.kmsSignature.enabled,
  check: async (signal) => {
    await describeKey(undefined, signal)
  },
}
