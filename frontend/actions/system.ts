import useSWR from 'swr'
import useSWRImmutable from 'swr/immutable'

import { type PeerConfigStatus, type ServiceStatus, type SystemStatus } from '../types/types'
import { type ErrorInfo, fetcher } from '../utils/fetcher'

export function useGetPeers() {
  const { data, isLoading, error, mutate } = useSWRImmutable<
    {
      peers: Map<string, PeerConfigStatus>
    },
    ErrorInfo
  >('/api/v2/system/peers', fetcher)

  const peers: Map<string, PeerConfigStatus> = data?.peers ? new Map(Object.entries(data.peers)) : new Map()

  return {
    mutatePeersConfig: mutate,
    peers,
    isPeersLoading: isLoading,
    isPeersError: error,
  }
}

export function useGetStatus() {
  const { data, isLoading, error, mutate } = useSWRImmutable<SystemStatus, ErrorInfo>('/api/v2/system/status', fetcher)

  return {
    mutateStatus: mutate,
    status: data,
    isStatusLoading: isLoading,
    isStatusError: error,
  }
}

const emptyServicesList: ServiceStatus[] = []
const serviceStatusUrl = '/api/v3/system/services'
export type ServiceStatusResponse = { services: ServiceStatus[]; checkedAt: string }

export function useGetServiceStatus() {
  const { data, isLoading, isValidating, error, mutate } = useSWR<ServiceStatusResponse, ErrorInfo>(
    serviceStatusUrl,
    fetcher,
  )

  return {
    mutateServiceStatus: mutate,
    services: data ? data.services : emptyServicesList,
    checkedAt: data?.checkedAt,
    isServiceStatusLoading: isLoading,
    isServiceStatusValidating: isValidating,
    isServiceStatusError: error,
  }
}

/** Run the service checks again instead of returning the cached results */
export function getRefreshedServiceStatus(): Promise<ServiceStatusResponse> {
  return fetcher(`${serviceStatusUrl}?refresh=true`)
}
