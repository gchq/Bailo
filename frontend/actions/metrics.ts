import qs from 'querystring'
import useSWR from 'swr'
import {
  type BaseLifecycleMetrics,
  type BaseNoReleaseMetrics,
  type BaseUnapprovedReleaseMetrics,
  type CollaboratorEntry,
  type DeploymentAssessmentSummary,
  type EntryKindKeys,
  type ModelVolume,
  type OverviewMetrics,
  type PolicyRoleMetrics,
} from 'types/types'
import { type ErrorInfo, fetcher } from 'utils/fetcher'

export function useGetVolumeForModel(interval: string = 'month', startDate?: string, endDate?: string) {
  const queryParams = {
    interval,
    ...(startDate != undefined && { startDate }),
    ...(endDate != undefined && { endDate }),
  }
  const { data, isLoading, error, mutate } = useSWR<ModelVolume>(
    `/api/v3/metrics/entryVolume?${qs.stringify(queryParams)}`,
    fetcher,
  )

  return {
    mutateModelVolume: mutate,
    modelVolume: data,
    isModelVolumeLoading: isLoading,
    isModelVolumeError: error,
  }
}

export function useGetOverviewMetrics() {
  const { data, isLoading, error, mutate } = useSWR<OverviewMetrics, ErrorInfo>('/api/v3/metrics/usage', fetcher)

  return {
    mutateOverviewMetrics: mutate,
    overviewMetrics: data,
    isOverviewMetricsLoading: isLoading,
    isOverviewMetricsError: error,
  }
}

export function useGetRolePolicyMetrics() {
  const { data, isLoading, error, mutate } = useSWR<PolicyRoleMetrics, ErrorInfo>(
    '/api/v3/metrics/compliance/roles',
    fetcher,
  )

  return {
    mutateRolePolicyMetrics: mutate,
    rolePolicyMetrics: data,
    isRolePolicyMetricsLoading: isLoading,
    isRolePolicyMetricsError: error,
  }
}

export function useGetNoReleasesPolicyMetrics() {
  const { data, isLoading, error, mutate } = useSWR<BaseNoReleaseMetrics, ErrorInfo>(
    '/api/v3/metrics/compliance/no-releases',
    fetcher,
  )

  return {
    mutateNoReleasesPolicyMetrics: mutate,
    noReleasesPolicyMetrics: data,
    isNoReleasesPolicyMetricsLoading: isLoading,
    isNoReleasesPolicyMetricsError: error,
  }
}

export interface ModelBreakdownResponse {
  entryId: string
  entryName: string
  entryKind: EntryKindKeys
  collaborators: CollaboratorEntry[]
}

interface UseGetModelBreakdownParams {
  organisation?: string
  state?: string
  schemaId?: string
  release?: string
  accessRequest?: string
  startMonth?: string
  endMonth?: string
}

export function useGetModelBreakdown({
  organisation,
  state,
  schemaId,
  release,
  accessRequest,
  startMonth,
  endMonth,
}: UseGetModelBreakdownParams) {
  const queryParams = {
    ...(organisation && { organisation }),
    ...(state && { state }),
    ...(schemaId && { schemaId }),
    ...(release && { release }),
    ...(accessRequest && { accessRequest }),
    ...(startMonth && { startMonth }),
    ...(endMonth && { endMonth }),
  }

  const { data, isLoading, error, mutate } = useSWR<ModelBreakdownResponse[], ErrorInfo>(
    `/api/v3/metrics/breakdown?${qs.stringify(queryParams)}`,
    fetcher,
  )

  return {
    mutateEntries: mutate,
    entries: data,
    isEntriesLoading: isLoading,
    isEntriesError: error,
  }
}

export function useGetUnapprovedReleasesPolicyMetrics() {
  const { data, isLoading, error, mutate } = useSWR<BaseUnapprovedReleaseMetrics, ErrorInfo>(
    '/api/v3/metrics/compliance/unapproved',
    fetcher,
  )

  return {
    mutateUnapprovedReleasesPolicyMetrics: mutate,
    unapprovedReleasesPolicyMetrics: data,
    isUnapprovedReleasesPolicyMetricsLoading: isLoading,
    isUnapprovedReleasesPolicyMetricsError: error,
  }
}

export interface DeploymentAssessmentMetricsFilters {
  draft?: boolean
  schemaId?: string
  modelIds?: string[]
  riskOwner?: string
  createdBy?: string
  createdAfter?: string
  createdBefore?: string
}

export function useGetDeploymentAssessmentMetrics(filters: DeploymentAssessmentMetricsFilters = {}) {
  const queryParams = {
    ...(filters.draft !== undefined && { draft: filters.draft }),
    ...(filters.schemaId && { schemaId: filters.schemaId }),
    ...(filters.modelIds?.length && { modelIds: filters.modelIds }),
    ...(filters.riskOwner && { riskOwner: filters.riskOwner }),
    ...(filters.createdBy && { createdBy: filters.createdBy }),
    ...(filters.createdAfter && { createdAfter: filters.createdAfter }),
    ...(filters.createdBefore && { createdBefore: filters.createdBefore }),
  }
  const { data, isLoading, error, mutate } = useSWR<
    { deploymentAssessments: DeploymentAssessmentSummary[] },
    ErrorInfo
  >(`/api/v3/metrics/compliance/deployment-assessments?${qs.stringify(queryParams)}`, fetcher)

  return {
    mutateDeploymentAssessmentMetrics: mutate,
    deploymentAssessmentMetrics: data ? data.deploymentAssessments : [],
    isDeploymentAssessmentMetricsLoading: isLoading,
    isDeploymentAssessmentMetricsError: error,
  }
}

export function useLifecyclePolicyMetrics(weeksUntilDue: number) {
  const queryParams = {
    weeksUntilDue,
  }
  const { data, isLoading, error, mutate } = useSWR<BaseLifecycleMetrics, ErrorInfo>(
    `/api/v3/metrics/compliance/lifecycle?${qs.stringify(queryParams)}`,
    fetcher,
  )

  return {
    mutateLifecyclePolicyMetrics: mutate,
    lifecyclePolicyMetrics: data,
    isLifecyclePolicyMetricsLoading: isLoading,
    isLifecyclePolicyMetricsError: error,
  }
}
