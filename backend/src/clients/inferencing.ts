import { checkHttpReachable } from '../services/http.js'
import { type ServiceCheck } from '../types/types.js'
import config from '../utils/config.js'
import { BadReq, InternalError, Unauthorized } from '../utils/error.js'

interface InferenceService {
  modelId: string
  image: string
  tag: string
  port: number
}

export async function pingInference(signal?: AbortSignal) {
  await checkHttpReachable(config.ui.inference.connection.host, { signal })
}

export const inferenceServiceCheck = {
  id: 'inference',
  name: 'Inference',
  category: 'Integrations',
  isEnabled: () => config.ui.inference.enabled,
  check: pingInference,
} satisfies ServiceCheck

export async function createInferenceService(inferenceServiceParams: InferenceService) {
  const authorisationToken = config.inference.authorisationToken

  if (authorisationToken === '') {
    throw Unauthorized('No authentication key exists.')
  }

  let res: Response
  try {
    res = await fetch(`${config.ui.inference.connection.host}/api/deploy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Basic ${authorisationToken}` },
      body: JSON.stringify(inferenceServiceParams),
    })
  } catch (err) {
    throw InternalError('Unable to communicate with the inferencing service.', { err })
  }
  if (!res.ok) {
    throw BadReq('Unrecognised response returned by the inferencing service.')
  }
  // TODO - Update return object. For now, we are just checking the status
  return res.json()
}

export async function updateInferenceService(inferenceServiceParams: InferenceService) {
  const authorisationToken = config.inference.authorisationToken

  if (authorisationToken === '') {
    throw Unauthorized('No authentication key exists.')
  }

  let res: Response

  try {
    res = await fetch(`${config.ui.inference.connection.host}/api/update`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Basic ${authorisationToken}` },
      body: JSON.stringify(inferenceServiceParams),
    })
  } catch (err) {
    throw InternalError('Unable to communicate with the inferencing service.', { err })
  }

  if (!res.ok) {
    throw BadReq('Unrecognised response returned by the inferencing service.')
  }
  // TODO - Update return object. For now, we are just checking the status
  return res.json()
}

export async function deleteInferenceService(image: string) {
  const authorisationToken = config.inference.authorisationToken

  if (authorisationToken === '') {
    throw Unauthorized('No authentication key exists.')
  }

  let res: Response

  try {
    res = await fetch(`${config.ui.inference.connection.host}/api/delete`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Basic ${authorisationToken}` },
      body: JSON.stringify(image),
    })
  } catch (err) {
    throw InternalError('Unable to communicate with the inferencing service.', { err })
  }

  if (!res.ok) {
    throw BadReq('Unrecognised response returned by the inferencing service.')
  }

  return res.json()
}
