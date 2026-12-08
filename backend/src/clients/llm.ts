import { z } from '../lib/zod.js'
import { checkHttpReachable } from '../services/http.js'
import log from '../services/log.js'
import { type ServiceCheck } from '../types/types.js'
import config from '../utils/config.js'
import { ConfigurationError, InternalError } from '../utils/error.js'

export enum ChatMessageRole {
  SYSTEM = 'system',
  USER = 'user',
  ASSISTANT = 'assistant',
}

export interface ChatMessage {
  role: ChatMessageRole
  content: string
}

const CHAT_COMPLETIONS_PATH = '/chat/completions'

// OpenAI-compatible `GET /models` response. Only the model IDs are needed.
const LlmModelListSchema = z.object({
  data: z.array(z.object({ id: z.string() })),
})

/** Turn an OpenAI-compatible `.../chat/completions` URL into the matching `.../models` URL */
function getModelsUrl(endpoint: string): URL | undefined {
  const url = new URL(endpoint)
  const path = url.pathname.replace(/\/+$/, '')
  if (!path.endsWith(CHAT_COMPLETIONS_PATH)) {
    return undefined
  }
  url.pathname = `${path.slice(0, -CHAT_COMPLETIONS_PATH.length)}/models`
  return url
}

/** Check the LLM API is reachable and serves the configured model */
export async function pingLlm(signal?: AbortSignal): Promise<{ message: string }> {
  const headers = { ...(config.llm.apiKey && { Authorization: `Bearer ${config.llm.apiKey}` }) }
  const modelsUrl = getModelsUrl(config.llm.endpoint)

  if (!modelsUrl) {
    await checkHttpReachable(config.llm.endpoint, { signal, headers })
    return { message: `Model not verified, as the endpoint does not end with ${CHAT_COMPLETIONS_PATH}` }
  }

  const res = await fetch(modelsUrl, { method: 'GET', headers, signal })
  if (!res.ok) {
    await res.body?.cancel()
    if (res.status === 401 || res.status === 403) {
      throw InternalError('LLM authentication failed.', { status: res.status })
    }
    throw InternalError('LLM returned an unexpected response.', { status: res.status })
  }

  const modelList = LlmModelListSchema.safeParse(await res.json().catch(() => undefined))
  if (!modelList.success) {
    throw InternalError('LLM returned an invalid model list.')
  }
  if (!modelList.data.data.some((model) => model.id === config.llm.model)) {
    throw InternalError(`Model ${config.llm.model} not found.`, { model: config.llm.model })
  }
  return { message: `Model ${config.llm.model} available` }
}

export const llmServiceCheck = {
  id: 'llm',
  name: 'LLM',
  category: 'Integrations',
  isEnabled: () => config.ui.llmImport.enabled,
  check: pingLlm,
} satisfies ServiceCheck

export async function callLlmChatCompletion(messages: ChatMessage[]): Promise<string> {
  if (!config.ui.llmImport.enabled) {
    throw ConfigurationError('LLM integration is not enabled.')
  }

  if (!config.llm.endpoint || !config.llm.model) {
    throw ConfigurationError('LLM endpoint and model must be configured.')
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), config.llm.timeoutMs)

  let res: Response
  try {
    res = await fetch(config.llm.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.llm.apiKey && { Authorization: `Bearer ${config.llm.apiKey}` }),
      },
      body: JSON.stringify({
        model: config.llm.model,
        messages,
        max_tokens: config.llm.maxTokens,
        temperature: config.llm.temperature,
        response_format: { type: 'json_object' },
      }),
      signal: controller.signal as AbortSignal,
    })
  } catch (err) {
    if ((err as Error).name === 'AbortError') {
      throw InternalError('LLM request timed out.', { timeoutMs: config.llm.timeoutMs })
    }
    throw InternalError('Unable to communicate with the LLM service.', { err })
  } finally {
    clearTimeout(timeout)
  }

  if (!res.ok) {
    const body = await res.text().catch(() => 'Unable to read response body')
    log.error({ statusCode: res.status, body }, 'LLM service returned an error response.')
    throw InternalError('LLM service returned an error response.', { statusCode: res.status })
  }

  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> }
  const content = data.choices?.[0]?.message?.content

  if (!content) {
    throw InternalError('LLM service returned an empty response.')
  }

  return content
}
