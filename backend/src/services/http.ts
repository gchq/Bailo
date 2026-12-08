import type { ConnectionOptions } from 'node:tls'

import { Agent, EnvHttpProxyAgent, ProxyAgent as UndiciProxyAgent } from 'undici'

import config from '../utils/config.js'
import { ConfigurationError, GenericError } from '../utils/error.js'

// Pull in default options once
const defaultOpts = config.httpClient?.defaultOpts || {}

export function getHttpsUndiciAgent(opts?: Agent.Options) {
  return new Agent(opts)
}

export type HttpsDispatcherOptions = Pick<ConnectionOptions, 'rejectUnauthorized' | 'ca' | 'cert' | 'key'> & {
  /** `http(s)://` proxy URL. When omitted, `HTTP_PROXY`, `HTTPS_PROXY` and `NO_PROXY` are used. */
  proxy?: string
}

export function getHttpsDispatcher(opts: HttpsDispatcherOptions = {}) {
  const { proxy, ...overrides } = opts
  const tls = { ...defaultOpts, ...overrides }

  if (!proxy) {
    // `connect` applies to direct requests and `requestTls` to requests sent through an environment proxy.
    // undici supports `requestTls` here at runtime but its types omit it, so only that key bypasses type checking.
    return new EnvHttpProxyAgent({ connect: tls, ...({ requestTls: tls } as object) })
  }

  const proxyProtocol = URL.parse(proxy)?.protocol
  if (proxyProtocol !== 'http:' && proxyProtocol !== 'https:') {
    throw ConfigurationError('Only http:// and https:// proxy URLs are supported.', { proxy })
  }
  return new UndiciProxyAgent({ uri: proxy, requestTls: tls })
}

/**
 * Check that a HTTP service is reachable. Any response below 500 counts as reachable, as the
 * endpoint may only accept other methods or require authentication.
 */
export async function checkHttpReachable(url: string, init: RequestInit & { dispatcher?: unknown } = {}) {
  const timeoutSignal = AbortSignal.timeout(config.serviceStatus.checkTimeoutMs)
  const res = await fetch(url, {
    method: 'GET',
    ...init,
    signal: init.signal ? AbortSignal.any([init.signal, timeoutSignal]) : timeoutSignal,
  } as RequestInit)
  // Release the connection as the body is not needed
  await res.body?.cancel()
  if (res.status >= 500) {
    throw GenericError(res.status, 'Service returned a server error.', { status: res.status })
  }
}
