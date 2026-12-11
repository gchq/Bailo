import { type Dayjs } from '@dayjs'
import qs from 'querystring'
import useSWR from 'swr'
import {
  type AccessRequestInterface,
  type DecisionKeys,
  type EntryInterface,
  type ReleaseInterface,
  type ReviewKindKeys,
  type ReviewRequestInterface,
} from 'types/types'
import { toSafePathId } from 'utils/stringUtils'

import { type ErrorInfo, fetcher } from '../utils/fetcher'

const emptyReviewList = []

export function useHeadReviewRequestsForUser({ open, kinds }: { open?: boolean; kinds?: ReviewKindKeys[] } = {}) {
  const queryParams = { ...(open !== undefined && { open }), ...(kinds?.length && { kind: kinds }) }

  const { data, isLoading, error, mutate } = useSWR<
    {
      headers: any
    },
    ErrorInfo
  >(['head', `/api/v3/reviews?${qs.stringify(queryParams)}`], ([, url]: string) => fetcher(url, true))

  return {
    mutateReviews: mutate,
    reviewCountHeader: data?.headers['x-count'] ? parseInt(data.headers['x-count']) : 0,
    isReviewsLoading: isLoading,
    isReviewsError: error,
  }
}

export function useGetReviewRequestsForUser(open?: boolean, kind?: ReviewKindKeys) {
  const queryParams = { ...(open !== undefined && { open }), ...(kind !== undefined && { kind }) }
  const { data, isLoading, error, mutate } = useSWR<
    {
      reviews: ReviewRequestInterface[]
    },
    ErrorInfo
  >(`/api/v2/reviews?${qs.stringify(queryParams)}`, fetcher)

  return {
    mutateReviews: mutate,
    reviews: data ? data.reviews : emptyReviewList,
    isReviewsLoading: isLoading,
    isReviewsError: error,
  }
}

type additionalParameters =
  | {
      semver: ReleaseInterface['semver']
      accessRequestId?: never
      reviewId?: never
    }
  | {
      semver?: never
      accessRequestId: AccessRequestInterface['id']
      reviewId?: never
    }
  | {
      semver?: never
      accessRequestId?: never
      reviewId?: string
    }

type GetReviewRequestsForModelQuery = {
  modelId: EntryInterface['id']
  kind?: ReviewKindKeys
  open?: boolean
} & additionalParameters

export function useHeadReviewRequestsForModel({ modelId, semver, accessRequestId }: GetReviewRequestsForModelQuery) {
  const queryParams = {
    modelId,
    ...(semver && { semver }),
    ...(accessRequestId && { accessRequestId }),
  }
  const { data, isLoading, error, mutate } = useSWR<
    {
      headers: Record<string, string>
    },
    ErrorInfo
  >(['head', `/api/v2/reviews?${qs.stringify(queryParams)}`], ([, url]: string) => fetcher(url, true))

  return {
    mutateReviews: mutate,
    reviewCountHeader: data?.headers['x-count'] ? parseInt(data.headers['x-count']) : 0,
    isReviewsLoading: isLoading,
    isReviewsError: error,
  }
}

export function useGetReviewRequestsForModel({
  modelId,
  semver,
  accessRequestId,
  reviewId,
  kind,
  open,
}: GetReviewRequestsForModelQuery) {
  const { data, isLoading, error, mutate } = useSWR<
    {
      reviews: ReviewRequestInterface[]
    },
    ErrorInfo
  >(
    modelId
      ? `/api/v2/reviews?${qs.stringify({
          mine: false,
          modelId,
          ...(semver && { semver }),
          ...(accessRequestId && { accessRequestId }),
          ...(reviewId && { reviewId }),
          ...(kind && { kind }),
          ...(open !== undefined && { open }),
        })}`
      : null,
    fetcher,
  )

  return {
    reviews: data ? data.reviews : [],
    isReviewsLoading: isLoading,
    isReviewsError: error,
    mutateReviews: mutate,
  }
}

export function useGetAccessRequestReviewRequestsForModel({ modelId, accessRequestId }) {
  const { data, isLoading, error, mutate } = useSWR<
    {
      reviews: ReviewRequestInterface[]
    },
    ErrorInfo
  >(
    modelId && accessRequestId
      ? `/api/v2/reviews?${qs.stringify({
          mine: false,
          modelId,
          accessRequestId,
        })}`
      : null,
    fetcher,
  )

  return {
    reviews: data ? data.reviews : [],
    isReviewsLoading: isLoading,
    isReviewsError: error,
    mutateReviews: mutate,
  }
}

type PostReviewResponseParams = {
  modelId: string
  decision: DecisionKeys
  comment: string
  role: string
} & additionalParameters

export async function postReviewResponse({
  modelId,
  role,
  comment,
  decision,
  semver,
  accessRequestId,
}: PostReviewResponseParams) {
  return fetch(
    `/api/v2/model/${modelId}/${semver ? 'release' : 'access-request'}/${semver || accessRequestId}/review`,
    {
      method: 'post',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ comment, decision, role }),
    },
  )
}

type PostGenericReviewResponseParams = {
  kind: ReviewKindKeys
  reviewId: string
  decision: DecisionKeys
  comment: string
  dueDate?: Dayjs | null
}
export async function postGenericReviewResponse({
  kind,
  reviewId,
  comment,
  decision,
  dueDate,
}: PostGenericReviewResponseParams) {
  const safeReviewId = toSafePathId(reviewId)
  return fetch(`/api/v3/review/${safeReviewId}/response`, {
    method: 'post',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ comment, decision, dueDate, kind }),
  })
}

type PostReviewParams = {
  modelId: string
  kind: ReviewKindKeys
  dueDate?: Dayjs | null
  semver?: string
  accessRequestId?: string
}
export async function postReview({ modelId, kind, dueDate, semver, accessRequestId }: PostReviewParams) {
  return fetch(`/api/v3/review/${modelId}`, {
    method: 'post',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, dueDate, semver, accessRequestId }),
  })
}

export async function postNotifyReviewer(reviewId: string) {
  return fetch(`/api/v3/review/${reviewId}/notify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  })
}
